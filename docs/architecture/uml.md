# PawKemoViewer 0.7.0 の UML 図

[開発ガイド](../README.md) / [設計資料](README.md)

| 調べたいこと | 図 | 見るポイント |
|---|---|---|
| 起動時にどこで OS 差分を吸収するか | [1. 実行環境](#1-実行環境) / [2. 起動順序](#2-起動順序) | サービスの有無と初期化順 |
| クリエイターの検索結果が古い | [3. 検索の依存関係](#3-検索の依存関係) / [4. 索引の構築](#4-索引の構築) | 既存行の再利用と再取得の条件 |
| 本文は見えるのに履歴やコメントがない | [5. 投稿詳細](#5-投稿詳細) | 取得順、404 と部分失敗 |
| API 呼び出しが通信ログに現れない | [6. GET の通信経路](#6-get-の通信経路) | キャッシュ、実行中の要求、ネイティブ境界 |
| 中止した保存が完了表示になる | [7. 一括保存の状態](#7-一括保存の状態) | 画面の状態と履歴の結果 |

GitHub の描画環境に依存しないよう、図は PNG で掲載しています。
図を変更するときは、各図の Mermaid 原稿を編集し、同名の PNG も更新してください。
例 (リポジトリのルートから実行):

```sh
npx --yes -p @mermaid-js/mermaid-cli@11.17.1 mmdc -i docs/architecture/uml/runtime.mmd -o docs/architecture/uml/runtime.png -w 1600 -s 2
```

クラス図は TypeScript の型とオブジェクトを表し、
`class` 宣言の存在を意味しません。操作と属性は説明に必要なものに絞っています。
シーケンス図の実線は呼び出し、破線は応答です。

## 1. 実行環境

**クラス図。** `PlatformRuntime` は環境の説明とサービス群を別々に保持します。
`0..1` はサービスが提供されない場合を表します。OS 名だけで利用可否を決めず、必要なサービスを確認します。

![実行環境とサービスの契約](uml/runtime.png)

[拡大表示](uml/runtime.png) / [Mermaid 原稿](uml/runtime.mmd)

例えば、ブラウザで画面が表示されてもネイティブ API が使えるとは限りません。
`network` がない場合、[図6](#6-get-の通信経路) の要求はブラウザの `fetch` に切り替わらず失敗します。

実装: [型と契約](../../src/platform/contracts.ts) / [環境判定](../../src/platform/runtime.ts) /
[環境別サービス](../../src/platform/families) ・ 詳細: [プラットフォーム](platform.md)

## 2. 起動順序

**シーケンス図。** `bootstrap` は React を描画する前に、実行環境、ユースケース、設定、言語の順で準備します。

![アプリの起動と年齢確認](uml/startup.png)

[拡大表示](uml/startup.png) / [Mermaid 原稿](uml/startup.mmd)

- Tauri がなければ `web`、あれば端末判定で `mobile` または `desktop` を選びます。
- `getPlatformRuntime()` と `getApplication()` は初期化前に呼ぶと例外になります。
  テストで起動順を再現する場合も、先に実行環境を用意します。

実装: [bootstrap と Root](../../src/main.tsx) / [依存関係の組み立て](../../src/application/composition.ts) /
[言語](../../src/i18n.ts) ・ 詳細: [レイヤー構成](application.md)

## 3. 検索の依存関係

**クラス図。** `CreatorsPage` が利用する操作と、データを読み書きする契約を分けて示します。
`CreatorUseCases` は `createCreatorUseCases` が返すオブジェクトを指す図中の名前です。

![クリエイター検索の依存関係](uml/creator-model.png)

[拡大表示](uml/creator-model.png) / [Mermaid 原稿](uml/creator-model.mmd)

`CreatorIndexDB` は IndexedDB とメモリ上の検索索引を扱う関数群、`CreatorAPI` は `api.creators()` を指します。
API 応答は `toCreatorIndexRows` で検索用の行に変換されます。検索は `repository.search` を使い、
文字入力のたびに一覧をダウンロードするわけではありません。

実装: [画面](../../src/pages/CreatorsPage.tsx) / [ユースケース](../../src/application/creators.ts) /
[契約と行の型](../../src/application/creator-index-repository.ts) /
[実装](../../src/infrastructure/creator-index-repository.ts) /
[変換](../../src/infrastructure/creator-index-dto.ts) / [索引](../../src/db/creator-index.ts)

## 4. 索引の構築

**シーケンス図。** 初回表示では、索引の更新が必要かを調べる前に、現在のデータで一度検索します。

![検索索引の初期化と再構築](uml/creator-index.png)

[拡大表示](uml/creator-index.png) / [Mermaid 原稿](uml/creator-index.mmd)

再利用には、既存行が 1 件以上あり、全行の `publicIdLower` と `updated` がともに
`undefined` でないことが必要です。手動更新の `refreshCreatorIndex` はこの判定を通らず、
API キャッシュと索引を無効化してから再取得します。

実装: [画面の初期化](../../src/pages/CreatorsPage.tsx) / [構築と手動更新](../../src/application/creators.ts) ・
詳細: [データとキャッシュ](data.md)

## 5. 投稿詳細

**シーケンス図。** 本文、改訂履歴、コメントは順に取得します。本文だけが必須で、補助情報は失敗しても本文を残します。

![投稿詳細の取得と部分失敗](uml/post-detail.png)

[拡大表示](uml/post-detail.png) / [Mermaid 原稿](uml/post-detail.mmd)

- 識別子が不正なら `InvalidPostContextError` で止まり、本文取得に進みません。
- 履歴の 404 と異なり、コメントの取得失敗は空配列に加えてエラーも返します。空配列だけで「コメントなし」と判定しないでください。
- 画面切り替え時は `signal.aborted` を確認し、古い応答で次の投稿の表示を更新しません。
  これは全通信を途中で切断するという意味ではありません。

実装: [画面](../../src/pages/PostPage.tsx) / [詳細取得](../../src/application/post-detail.ts) /
[識別子](../../src/domain/post-identity.ts) / [エンドポイント](../../src/api/endpoints.ts)

## 6. GET の通信経路

**シーケンス図。** [図5](#5-投稿詳細) の `api.post` を例に、キャッシュを使う GET が Rust まで進む条件を示します。

![キャッシュを利用する GET の経路](uml/get-cache.png)

[拡大表示](uml/get-cache.png) / [Mermaid 原稿](uml/get-cache.mmd)

図は論理的な処理順です。実行枠が空いていれば `scheduled` 内で通信が始まるため、
`cachePut` が通信開始より必ず早いわけではありません。失敗した要求はキャッシュから削除され、再試行できます。
画像用の `pkv` プロトコルや[一括保存](#7-一括保存の状態)は、この JSON API 経路とは別です。

実装: [HTTP とスケジューラ](../../src/api/http.ts) / [GET キャッシュ](../../src/api/cache.ts) /
[ネイティブ接続](../../src/platform/families/native.ts) / [コマンド登録](../../src-tauri/src/lib.rs) /
[Rust API](../../src-tauri/src/api.rs) ・ 詳細: [API 仕様](../API.md)

## 7. 一括保存の状態

**状態遷移図。** 状態名は `DownloadStatus.phase` です。保存履歴の `DownloadRecord.result` とは別の値です。

![一括保存の画面状態](uml/bulk-save.png)

[拡大表示](uml/bulk-save.png) / [Mermaid 原稿](uml/bulk-save.mmd)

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
