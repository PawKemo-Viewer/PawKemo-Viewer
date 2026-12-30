# 検証ガイド

自動テスト、ビルド、実機確認の進め方です。結果の正本は[開発状況](STATUS.md)にまとめます。

## 自動テスト

リポジトリルートで実行します。

| コマンド | 確認内容 |
|---|---|
| `npm run check` | 依存境界、辞書、デザイントークン、バージョン同期を一括検査 |
| `npm run test` | domain / application / platform / post-download / ui / docs の Node テストを一括実行 |
| `npm run test:python` | 標準ライブラリのみの別実装で、元記事 URL と保存履歴を TypeScript と同じ JSON フィクスチャで検証 |
| `npm run test:domain` | 投稿識別子、元記事 URL、Referer、言語コードなどの純粋ルールと Domain の依存境界 |
| `npm run test:application` | ユースケース、部分成功、キャンセル、API / リポジトリの契約 |
| `npm run test:platform` | 実行環境の選択、Tauri IPC、Web Storage、IndexedDB、ファイル選択、ライフサイクル |
| `node --test tests/post-download.test.mjs` | 本文・添付・外部リンクの画像 URL 抽出。`npm run test` に含む |
| `node --test tests/docs.test.mjs` | README と docs の相対リンク、Wiki の生成と書き込み前の検査 |
| `node --test tests/ui.test.mjs` | `PostLightbox` の SSR 描画 (画像 / 動画、前後ボタンの境界、位置表示)、`ShortcutHelp` のグループ定義とキー判定、ルートラベルと `document.title`。`npm run test` に含む |
| `npm run check:boundaries` | 層間の静的インポート規約 |
| `npm run check:locales` | 日本語・英語辞書のキーと差し込み変数の一致 |
| `npm run check:design` | `DESIGN.md` と CSS トークンの一致、コントラスト比、生 px 指定の有無 |
| `npm run check:format` | Prettier の書式 |
| `npm run check:conventions` | ファイル名、ワークフロー名、ビルドと Pages の対応 |
| `npm run check:version` | `package.json` / `Cargo.toml` / `Cargo.lock` / `package-lock.json` の版一致 |
| `cargo test --lib --manifest-path src-tauri/Cargo.toml` | Rust の保存、HTML 抽出、ヘッダー、URL 検証などの単体テスト |

LLVM がメモリ不足になる環境では、テストの debuginfo を落とします。

```powershell
$env:CARGO_PROFILE_TEST_DEBUG = "0"
cargo test --lib --manifest-path src-tauri/Cargo.toml
```

## ビルド確認

```bash
npm run build
npm run build:debug
cargo check --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --features debug-diag
```

- `npm run build`: check（境界・辞書・デザイン・バージョン同期）、型検査、製品版フロントエンド。
- `npm run build:debug`: check、型検査、`VITE_DEBUG_DIAG=1` のフロントエンド。
- `npm run test:python` は Python 3 が必要。CI は setup-python で実行し、ローカルに Python が無い場合は他テストのみで可。
- Cargo は通常と `debug-diag` の両方を確認します。
- 製品版に Full 診断の実装が混入しないことを、生成物とコマンド登録でも確認します。

CI の実行方法、パッケージ名、検証モードは[ビルドガイド](BUILD.md)を参照してください。

## ブラウザー確認

ブラウザーでは Tauri IPC をモックし、外部 API へ接続しないで画面を確認します。

- ホームの検索、サービス絞り込み、グリッド / リスト
- クリエイター検索とキャッシュ済み索引の再表示
- 正常な投稿、不正な投稿ルート、改訂なしの 404
- 設定変更と即時反映
- 旧バックアップ（バージョン省略）の復元、既定値と端末設定の保持、サムネイル IndexedDB v1 → v2 の更新
- 320 / 390 / 768 / 1024 px のレイアウト
- レイアウト切り替え後のフォーカス・入力・結果の保持
- キーボードショートカットと戻る操作
- ルート遷移後の `document.title` と `main#main-content` へのフォーカス、`?` で開くショートカット一覧のフォーカス循環と戻り先、`PostLightbox` の開閉
- ログアウト、履歴消去、バックアップ読み込みのアプリ内確認ダイアログ（キャンセル / 続行）

`tests/ui_layout_smoke.py` で上記のマトリクスを自動実行できます。ローカルに Playwright が無くても `uv` で一時環境を作れます。

```powershell
npm run dev -- --host 127.0.0.1 --port 5181 --strictPort
$env:CHROMIUM_BIN = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
uv run --with playwright python tests/ui_layout_smoke.py
```

2026-12-29 に Edge で `PASS: adaptive UI, settings, account, mirrored links, external page, downloads, legacy storage and keyboard navigation` を確認済みです。ブラウザーの成功はネイティブ IPC、OS のファイル選択、WebView のキー処理、実機の保存を保証しません。

## 実機確認の記録

各ケースに次を記録します。秘密情報は記録しません。

```text
端末 / OS:
アプリ版 / コミット:
ビルド種別（製品 / debug / 診断）:
操作:
期待結果:
実際の結果:
保存先・ログの場所:
結果（成功 / 失敗 / 未実施）:
```

### Windows / macOS / Linux

- インストールまたは起動
- 新規プロファイルの初回起動は年齢確認画面を経てホームを開く。Windows の CI は WebView2、Linux の CI は AT-SPI で確認ボタンを操作する。
- 公開投稿の取得と表示
- ログイン、お気に入り、フォロー（認証付き確認は別途記録）
- バックアップ / ログ / 言語ファイルの選択と保存
- 一括画像保存（本文、添付、外部ページ）
- 外部ページ（Referer 付与、URL バー、戻る、画像を保存、閉じる）
- 外部リンク、テーマ、レイアウト、アイコンキャッシュ

### Android

- インストールと起動
- 物理戻る、ホームへ戻る導線
- SAF の選択・キャンセル・保存・再読込
- 共有 `Download/PawKemoViewer/<クリエイター名>/` への保存（Android 10 以降。結果表示も同じパス）
- 外部ページの表示とチェック式画像保存
- 設定画面の縦積み、長いパスの折り返し
- DNS フィルタによる API / 画像失敗の切り分け

### iOS / iPadOS

- Files の `PawKemoViewer/Documents` 配下の表示
- JSON のコピー取り込み、書き出し、再読込
- 外部ページの表示と投稿への復帰
- 外部ページからの画像保存
- 横向き、セーフエリア、テーマアイコン
- iPhone と iPad を別の端末として記録

### 外部ビューの連続保存と復帰

Linux の `linux_smoke` は診断用 DEB で起動確認と外部ビュー確認を実行します。外部ビュー確認は一時プロファイルを使い、ループバックの WebKitGTK Inspector で投稿画面と外部ビューを操作します。公開サンプルの PNG・JPEG を1枚ずつ保存し、ファイルの SHA-256、履歴、元の投稿への復帰を確認します。最初のリクエストに付く Referer は、受信ヘッダーを返す公開テストページで照合します。

macOS の `installed_smoke` では DMG から起動と外部ビューを検証します。CI 専用の `macos-installed-smoke` フィーチャーを使い、`--native-external-smoke` で固定の検証シナリオを実行します。WKWebView 上で公開サンプルの連続保存、SHA-256、保存履歴、投稿への復帰、初回 Referer を照合します。

iOS の `simulator_smoke` では iPhone Simulator 用のアプリで、UIKit のツールバーからの連続保存と閉じる操作、SHA-256、保存履歴、投稿への復帰、初回 Referer を確認します。このモードは CI 専用の `ios-simulator-smoke` フィーチャーを使います。iPhone / iPad 実機の結果は実機で検証した際に記録します。

1. 投稿詳細を開き、投稿のルートとタイトルを控える。投稿リンクから、保存確認に使える画像が複数ある外部ページを開く。
2. 「画像を保存」で 1 枚を選択する。保存先にファイルができ、URL と外部ビューがそのまま表示されていることを確認する。
3. 同じビューからもう 1 枚を保存する。両方のファイルの内容を確認する。記録する場合は、取得元と保存済みファイルのハッシュか、デコード後の寸法・画素を比較する。
4. 外部ビューの「閉じる」で、控えたルートとタイトルの投稿詳細へ復帰することを確認する。保存パネルに外部ページ由来の成功履歴が 2 件増えていることを確認する。

## 言語ファイルの実機確認

検証用データは[`docs/fixtures/`](fixtures/README.md)を使います。**製品版と診断版で実施項目を分けます。**

### 製品版

製品版で使えるのは、追加フォルダーの読み込みと言語フォルダーの同期です。

1. `qab.json` を追加フォルダーへ置き、「言語フォルダーを同期」で `QA Folder` が選べることを確認します。
2. アプリを再起動し、追加フォルダーの言語が再読込されることを確認します。

### 診断版

フロント `VITE_DEBUG_DIAG=1` と Cargo `debug-diag` の両方を有効にしたビルドを使います。

1. `qaa.json` をアプリ専用領域へ取り込み、`QA Import` が選べることを確認します。
2. `qac.json` を選び、数値である `nav.home` が理由として拒否され、一覧が変わらないことを確認します。
3. ファイル選択をキャンセルし、ファイルと言語一覧が変化しないことを確認します。
4. 書き出した JSON を開き直し、内容とサイズ上限を確認します。
5. アプリを再起動し、アプリ専用ファイルと追加フォルダーの両方が再読込されることを確認します。

## ドキュメントの確認

- 新規・削除した Markdown へのリンクが存在することを確認します。
- Wiki の正本 `docs/wiki/` を更新し、`scripts/sync-wiki.mjs` で GitHub Wiki 側を生成します。
- 版番号、ファイル名、コマンド、設定名をコードと照合します。
- `git diff --check` で空白と改行の差分を確認します。
- 公開手順や実測値を記載する場合は、その時点の Actions / Release と端末結果を確認します。

## 結果の報告

「CI が成功した」「実機で確認した」「ソースレビューだけ」を区別します。実行できなかった検証は、未実施として明記します。
