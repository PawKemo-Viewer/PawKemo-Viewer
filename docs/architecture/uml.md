# PawKemoViewer 0.7.0 の UML 図

[開発ガイド](../README.md) / [設計資料](README.md)

| 調べたいこと | 図 | 見るポイント |
|---|---|---|
| 起動時にどこで OS 差分を吸収するか | [1. 実行環境](#1-実行環境) / [2. 起動順序](#2-起動順序) | サービスの有無と初期化順 |
| クリエイターの検索結果が古い | [3. 検索の依存関係](#3-検索の依存関係) / [4. 索引の構築](#4-索引の構築) | 既存行の再利用と再取得の条件 |
| 本文は見えるのに履歴やコメントがない | [5. 投稿詳細](#5-投稿詳細) | 取得順、404 と部分失敗 |
| API 呼び出しが通信ログに現れない | [6. GET の通信経路](#6-get-の通信経路) | キャッシュ、実行中の要求、ネイティブ境界 |
| 中止した保存が完了表示になる | [7. 一括保存の状態](#7-一括保存の状態) | 画面の状態と履歴の結果 |

図は GitHub で表示できる Mermaid 形式です。クラス図は TypeScript の型とオブジェクトを表し、
`class` 宣言の存在を意味しません。操作と属性は説明に必要なものに絞っています。
シーケンス図の実線は呼び出し、破線は応答です。

## 1. 実行環境

**クラス図。** `PlatformRuntime` は環境の説明とサービス群を別々に保持します。
`0..1` はサービスが提供されない場合を表します。OS 名だけで利用可否を決めず、必要なサービスを確認します。

```mermaid
classDiagram
    accTitle: 実行環境とサービスの契約
    direction TB
    class PlatformRuntime {
        +PlatformDescriptor descriptor
        +PlatformServices services
    }
    class PlatformDescriptor {
        +PlatformFamily family
        +PlatformType os
        +boolean isNative
    }
    class PlatformServices {
        <<interface>>
    }
    class PawchiveApiTransport {
        +request(request)
    }
    class DownloadService {
        +save(request)
        +cancel()
        +onProgress(handler)
    }
    class LocaleService
    PlatformRuntime "1" --> "1" PlatformDescriptor : descriptor
    PlatformRuntime "1" --> "1" PlatformServices : services
    PlatformServices --> "0..1" PawchiveApiTransport : network
    PlatformServices --> "0..1" DownloadService : downloads
    PlatformServices --> "0..1" LocaleService : locale
```

例えば、ブラウザで画面が表示されてもネイティブ API が使えるとは限りません。
`network` がない場合、[図6](#6-get-の通信経路) の要求はブラウザの `fetch` に切り替わらず失敗します。

実装: [型と契約](../../src/platform/contracts.ts) / [環境判定](../../src/platform/runtime.ts) /
[環境別サービス](../../src/platform/families) ・ 詳細: [プラットフォーム](platform.md)

## 2. 起動順序

**シーケンス図。** `bootstrap` は React を描画する前に、実行環境、ユースケース、設定、言語の順で準備します。

```mermaid
sequenceDiagram
    accTitle: アプリの起動と年齢確認
    participant B as main.tsx
    participant P as PlatformRuntime
    participant A as composition
    participant S as 設定と通信
    participant I as i18n
    participant R as React
    B->>P: initializePlatformRuntime()
    P->>P: family を決定してサービスを生成
    B->>A: initializeApplication()
    A->>P: getPlatformRuntime()
    P-->>A: runtime
    A->>A: リポジトリとユースケースを接続
    B->>S: initializeSettingsStorage()
    B->>S: applyHttpUserAgent()
    B->>A: refreshLocales()
    A->>I: refreshLocales(locales)
    B->>I: loadLocale(getSettings().locale)
    B->>R: Root を描画
    alt 年齢確認済み
        R->>R: App を表示
    else 未確認
        R->>R: AgeGate を表示
        opt 同意したとき
            R->>S: ageVerified を保存
            R->>R: App に切り替え
        end
    end
```

- Tauri がなければ `web`、あれば端末判定で `mobile` または `desktop` を選びます。
- `getPlatformRuntime()` と `getApplication()` は初期化前に呼ぶと例外になります。
  テストで起動順を再現する場合も、先に実行環境を用意します。

実装: [bootstrap と Root](../../src/main.tsx) / [依存関係の組み立て](../../src/application/composition.ts) /
[言語](../../src/i18n.ts) ・ 詳細: [レイヤー構成](application.md)

## 3. 検索の依存関係

**クラス図。** `CreatorsPage` が利用する操作と、データを読み書きする契約を分けて示します。
`CreatorUseCases` は `createCreatorUseCases` が返すオブジェクトを指す図中の名前です。

```mermaid
classDiagram
    accTitle: クリエイター検索の依存関係
    direction TB
    class CreatorsPage
    class CreatorUseCases {
        +countCreators()
        +searchCreatorIndex(value)
        +needsCreatorIndexBuild(count)
        +buildCreatorIndex(count, signal)
        +refreshCreatorIndex(signal)
    }
    class CreatorIndexRepository {
        <<interface>>
        +count()
        +isCurrent()
        +search(query, limit)
        +legacyRows()
        +fetchRows()
        +save(rows)
        +resetIndex()
        +clearApiCache()
    }
    class CreatorRow {
        +string key
        +string service
        +string id
        +string name
        +string nameLower
    }
    class creatorIndexRepository
    class CreatorIndexDB
    class CreatorAPI
    CreatorsPage ..> CreatorUseCases : 利用
    CreatorUseCases ..> CreatorIndexRepository : 契約に依存
    CreatorIndexRepository ..> CreatorRow : 入出力
    creatorIndexRepository ..|> CreatorIndexRepository : 実装
    creatorIndexRepository ..> CreatorIndexDB : 検索と保存
    creatorIndexRepository ..> CreatorAPI : 一覧取得
```

`CreatorIndexDB` は IndexedDB とメモリ上の検索索引を扱う関数群、`CreatorAPI` は `api.creators()` を指します。
API 応答は `toCreatorIndexRows` で検索用の行に変換されます。検索は `repository.search` を使い、
文字入力のたびに一覧をダウンロードするわけではありません。

実装: [画面](../../src/pages/CreatorsPage.tsx) / [ユースケース](../../src/application/creators.ts) /
[契約と行の型](../../src/application/creator-index-repository.ts) /
[実装](../../src/infrastructure/creator-index-repository.ts) /
[変換](../../src/infrastructure/creator-index-dto.ts) / [索引](../../src/db/creator-index.ts)

## 4. 索引の構築

**シーケンス図。** 初回表示では、索引の更新が必要かを調べる前に、現在のデータで一度検索します。

```mermaid
sequenceDiagram
    accTitle: 検索索引の初期化と再構築
    participant P as CreatorsPage
    participant U as creators
    participant R as creatorIndexRepository
    participant A as api
    P->>U: countCreators()
    U->>R: count()
    R-->>U: count
    U-->>P: count
    P->>P: 空の検索語で初期表示
    P->>U: needsCreatorIndexBuild(count)
    opt count が正
        U->>R: isCurrent()
        R-->>U: 索引の版が一致するか
    end
    U-->>P: 0 件または旧版なら構築が必要
    opt 構築が必要
        P->>U: buildCreatorIndex(count, signal)
        opt count が正
            U->>R: legacyRows()
            R-->>U: 既存行
        end
        alt 既存行を再利用できる
            U->>R: resetIndex()
            U->>R: save(既存行)
        else 行がない、または必要な属性が不足
            U->>R: fetchRows()
            R->>A: creators()
            A-->>R: 一覧
            R-->>U: 変換済みの行
            U->>R: save(変換済みの行)
        end
        U-->>P: 保存した件数
        P->>P: 現在の検索語で再検索
    end
```

再利用には、既存行が 1 件以上あり、全行の `publicIdLower` と `updated` がともに
`undefined` でないことが必要です。手動更新の `refreshCreatorIndex` はこの判定を通らず、
API キャッシュと索引を無効化してから再取得します。

実装: [画面の初期化](../../src/pages/CreatorsPage.tsx) / [構築と手動更新](../../src/application/creators.ts) ・
詳細: [データとキャッシュ](data.md)

## 5. 投稿詳細

**シーケンス図。** 本文、改訂履歴、コメントは順に取得します。本文だけが必須で、補助情報は失敗しても本文を残します。

```mermaid
sequenceDiagram
    accTitle: 投稿詳細の取得と部分失敗
    participant P as PostPage
    participant U as postDetail
    participant A as api
    P->>U: loadPostDetail(context, signal)
    U->>U: 投稿識別子を検証
    U->>A: post(service, creatorId, postId)
    alt 本文の取得に失敗
        A-->>U: 例外
        U-->>P: 取得失敗
    else 本文を取得
        A-->>U: post
        U->>A: postRevisions(...)
        alt 履歴取得に成功
            A-->>U: 改訂一覧
            U->>U: added の新しい順に整列
        else HTTP 404
            A-->>U: 404
            U->>U: 履歴なしとして扱う
        else その他の取得失敗
            A-->>U: 例外
            U->>U: revisionsError に保持
        end
        U-->>P: post, revisions, revisionsError
        P->>P: 本文と履歴の状態を更新
        P->>U: loadPostComments(context)
        U->>A: postComments(...)
        alt 成功
            A-->>U: コメント一覧
            U-->>P: comments とエラーなし
        else 失敗
            A-->>U: 例外
            U-->>P: 空配列と commentsError
        end
    end
```

- 識別子が不正なら `InvalidPostContextError` で止まり、本文取得に進みません。
- 履歴の 404 と異なり、コメントの取得失敗は空配列に加えてエラーも返します。空配列だけで「コメントなし」と判定しないでください。
- 画面切り替え時は `signal.aborted` を確認し、古い応答で次の投稿の表示を更新しません。
  これは全通信を途中で切断するという意味ではありません。

実装: [画面](../../src/pages/PostPage.tsx) / [詳細取得](../../src/application/post-detail.ts) /
[識別子](../../src/domain/post-identity.ts) / [エンドポイント](../../src/api/endpoints.ts)

## 6. GET の通信経路

**シーケンス図。** [図5](#5-投稿詳細) の `api.post` を例に、キャッシュを使う GET が Rust まで進む条件を示します。

```mermaid
sequenceDiagram
    accTitle: キャッシュを利用する GET の経路
    participant A as endpoints
    participant H as http
    participant C as cache
    participant N as native
    participant R as Rust
    participant S as pawchive
    A->>H: request(path)
    H->>H: セッションと世代を確定
    H->>C: cacheGet(世代と URL)
    alt 実行中
        C-->>H: promise
        H-->>A: 実行中の結果を共有
    else 有効なデータあり
        C-->>H: data
        H-->>A: 保存済みの結果
    else 未登録または期限切れ
        H->>H: scheduled で実行を予約
        H->>C: cachePut(実行中の Promise)
        Note over H,N: network 経由で送信
        H->>N: transport.request(...)
        N->>R: invoke api_request
        R->>S: reqwest で GET
        alt 成功
            S-->>R: 応答
            R-->>N: 文字列
            N-->>H: 文字列
            H->>H: entry.data を更新
            H-->>A: JSON または文字列
        else 通信失敗
            R-->>N: エラー
            N-->>H: 例外
            H->>C: cacheDelete(key)
            H-->>A: ApiError
        end
    end
```

図は論理的な処理順です。実行枠が空いていれば `scheduled` 内で通信が始まるため、
`cachePut` が通信開始より必ず早いわけではありません。失敗した要求はキャッシュから削除され、再試行できます。
画像用の `pkv` プロトコルや[一括保存](#7-一括保存の状態)は、この JSON API 経路とは別です。

実装: [HTTP とスケジューラ](../../src/api/http.ts) / [GET キャッシュ](../../src/api/cache.ts) /
[ネイティブ接続](../../src/platform/families/native.ts) / [コマンド登録](../../src-tauri/src/lib.rs) /
[Rust API](../../src-tauri/src/api.rs) ・ 詳細: [API 仕様](../API.md)

## 7. 一括保存の状態

**状態遷移図。** 状態名は `DownloadStatus.phase` です。保存履歴の `DownloadRecord.result` とは別の値です。

```mermaid
stateDiagram-v2
    accTitle: 一括保存の画面状態
    [*] --> idle
    idle --> running : 保存開始
    running --> running : 進捗通知
    running --> done : 成功または中止
    running --> error : 一部失敗または例外
    done --> running : 次の保存を開始
    error --> running : 次の保存を開始
    done --> idle : 表示をリセット
    error --> idle : 表示をリセット
```

| 完了時の条件 (上から優先) | 画面の phase | 履歴の result |
|---|---|---|
| サービス未提供、または保存処理が例外を返した | `error` | `error` |
| 集計結果の `cancelled` が真 (失敗件数を問わない) | `done` | `cancelled` |
| 中止ではなく、失敗が 1 件以上 | `error` | `error` |
| 中止でも失敗でもない (スキップを含む) | `done` | `done` |

- 実行中の `saveImages` 再呼び出しは `null` を返します。外部ページでの選択は別途キューに入り、完了後に次の保存を開始します。
- `cancel_download` は中止の要求です。中止ボタンを押した時点ではなく、`download_post_images` の結果を受けて状態と履歴を確定します。
- `DownloadFab` は完了・失敗から 20 秒後、`updatedAt` が変わっていない場合だけ表示を初期化します。履歴は消しません。

実装: [制御とキュー](../../src/downloads/controller.ts) / [進捗ストア](../../src/downloads/status.ts) /
[結果の分類](../../src/domain/download-history.ts) / [表示とリセット](../../src/components/DownloadFab.tsx) /
[ネイティブ接続](../../src/platform/families/native.ts) ・ 詳細: [一括画像保存](../features/image-download.md)
