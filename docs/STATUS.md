# 開発状況と残課題

最終更新: 2026-12-30 / 対象バージョン: **0.7.0（上流で公開済み）**

この文書は現在の事実だけをまとめます。公開済み版と開発版を混同しないでください。

## 1. リリース状態

| 項目 | 状態 |
|---|---|
| 配布元 | [製品版](https://github.com/PawKemo-Viewer/PawKemo-Viewer/releases/latest) と [上流](https://github.com/nsmr0604/PawKemoViewer/releases/latest) は別配布。2026-12-30 確認時の製品版は 0.6.2 |
| 上流の最新公開版 | **`pawkemoviewer-v0.7.0`**（Latest、2026-12-30、10 アセット） |
| 0.6.2 | `029cc86b`（0.6.2）のビルド。APK はリリース鍵で署名済み |
| 0.6.3 | `9b941131`。画面刷新、保存コントローラー、外部ビューのイベント受け渡し。2026-12-29 公開 |
| 0.7.0 | 公開版（2026-12-30）。`e768509c` を基に 4 系統のリリースビルドを公開。React + Tauri を維持した全面刷新。基盤依存の現行化、デザインシステム刷新 (`DESIGN.md`)、画面遷移・画面設計の見直し、API / IndexedDB / 画面 / Rust のモジュール分割、ビルド経路の整理、UI ロジックのテスト追加を実施 |
| 開発版 | **0.7.0**（main）。`package.json` と `src-tauri/Cargo.toml` は 0.7.0 のまま |
| 開発ビルド | `debug-latest` プレリリース。プラットフォームごとに最新の更新時刻が異なる |
| 開発ブランチ | `0.7.0`。番号ブランチへの push で Windows / Linux / Android の開発ビルドを実行 |
| 正式リリース | `main` へ統合後、4 つのビルドワークフローを `release=true` で実行 |

`debug-latest` の macOS DMG と iOS IPA は自動更新対象外です。ファイル名だけを見て全プラットフォームが同じ版と判断しないでください。

### 0.6.3 の検証（2026-12-05）

- **保存データと移植性（M3）**。Edge の実ストレージで旧バックアップの復元とサムネイル DB の更新を確認。Node テスト 53 件、共有フィクスチャを使った Python テスト 4 件、製品・診断フロントエンドビルドが成功。
- **ネイティブ回帰（M4）**。Android 11 と Windows 11 の実機、および Ubuntu 24.04 と macOS 15 の CI で、外部ビューを維持したまま画像を連続保存し、「閉じる」で元の投稿へ復帰することを確認。Android と Windows ではログインと投稿お気に入り一覧を確認。Windows・Linux・macOS では初回 Referer の投稿 URL 全体が届き、Android の別オリジン遷移ではオリジンまでが届いた。残る実機検証は[ロードマップ](architecture/modernization-roadmap.md#2026-12-05-時点)に記録。
- **iOS Simulator（M4）**。iPhone Simulator で PNG・JPEG を連続保存し、保存ファイル、履歴、投稿への復帰、初回 Referer の投稿 URL 全体を確認。署名済み iPhone / iPad での外部ビュー検証は残件。[Simulator CI](https://github.com/nsmr0604/PawKemoViewer/actions/runs/47467750129/job/145508662217)

## 2. 0.6.0 の主な変更

- 投稿本文、添付、外部リンク先の画像を一括保存。
- 保存前の対象選択、右下の常時表示ボタン、進捗・中止・失敗理由の表示。
- 外部ページを全 OS で実オリジンのまま表示し、表示中の画像をチェック式で選んで保存。デスクトップは専用ウィンドウ + ツールバー。
- User-Agent を「端末 / アプリ / Chrome」から選択。
- 投稿の前後移動後でも、一覧へ戻る「ホーム」導線。
- 開発版の表示を `X.Y.Z+コミット数 (SHA)` に統一。

詳細は[一括画像保存](features/image-download.md)と[変更履歴](HISTORY.md)を参照してください。

## 3. プラットフォームの確認状況

| 対象 | 確認済み | 未確認・制約 |
|---|---|---|
| Windows | パッケージ、起動、公開 API、一括画像保存（本文・添付・外部ページ）、外部ページの Referer / チェック式保存 | 認証付き操作の全ケース |
| Linux | DEB インストール、起動、公開 API、外部ページのビルド | 一括画像保存と外部ページの実機確認 |
| macOS | Apple Silicon の DMG 起動、公開 API、外部ページのビルド | 一括画像保存、外部ページの実機確認、認証付き操作 |
| Android | Redmi K20 Pro / Android 11 で起動、設定、投稿、外部ページ、画像保存（共有 `Download/PawKemoViewer`）、前後移動とホームへ戻る操作 | 他機種差、設定レイアウトの再確認 |
| iOS / iPadOS | iPadOS 16.5 + TrollStore で外部ページ、診断ログ、投稿リンクの表示と復帰 | 一括画像保存、iPhone、署名配布 |
| Web / ブラウザー | モック IPC による画面とレイアウト確認 | 製品配布対象ではない。ネイティブ機能の代替にはならない |

## 4. 自動検証（2026-12-29）

| 確認 | 結果 |
|---|---|
| `npm run test` | 61 件成功（domain 12 / application 17 / platform 20 / post-download 7 / ui 5） |
| `npm run test:python` | 未実行（ローカルに Python なし）。CI の Python 3.12 でのみ実行 |
| `npm run check` | 成功（boundaries / locales / design / version:check） |
| `npm run check:design` | 成功（トークン一致、コントラスト 20 組、生 px 検査） |
| `npm run verify` | 成功（check + test + 製品版 / 診断版フロントエンドビルド） |
| `npm run build` / `npm run build:debug` | 成功 |
| コード監査 (0.7.0) | 未使用コード 27 件の翻訳キーと 8 関数を削除、CSS を 13 ファイルへ分割、Rust を rustfmt で整形。詳細は [2026-12-29 監査](audit/2026-12-29-code-audit-0.7.0.md) |
| `cargo test --lib --manifest-path src-tauri/Cargo.toml` | 18 件成功 |
| ローカル `cargo check --manifest-path src-tauri/Cargo.toml` / `--features debug-diag` | 成功（`src-tauri/icons` を作業コピーへ配置した環境。通常 / 診断とも警告なし） |
| CI: Build Tauri / Android Build（`d1a81e90`） | 成功（`52579751813` / `52579751735`） |
| CI: macOS Build / iOS Build（手動 debug、`52583693978` / `52583688286`） | 成功 |
| CI: Linux インストール・外部保存スモーク（`52588609256`） | 成功 |
| ブラウザー UI スモーク（`tests/ui_layout_smoke.py`、Edge） | 全マトリクス成功（アプリ内確認ダイアログ、ルート遷移のフォーカスとタイトル、ショートカット一覧、画像ビューア） |
| Windows インストール・起動スモーク（ローカル） | 成功（debug-latest 0.7.0+1317 を別フォルダーへ導入し Home 表示と公開 API HTTP 200） |
| リリースビルド（main `e768509c`、`release=true`） | Build Tauri `52590144136` / Android `52590149472` / macOS `52590160747` / iOS `52593019168` がすべて成功。10 アセットを確認し Latest へ昇格 |

デスクトップの外部ページは Windows 実機で Referer 送信と画像保存を確認しました。macOS / Linux は CI のビルド確認までです。

## 5. 既知の制約・残課題

### 優先度: 高

- **iOS / iPadOS の一括画像保存**: 実機で未確認。外部ページのチェック式選択と `Documents/Downloads` への保存を確認する。
- **iPhone**: 実機確認がない。iPad の結果を iPhone の確認として扱わない。
- **認証付き操作のプラットフォーム Matrix**: ログイン、お気に入り、フォロー、ログアウトを全対象で確認する。
- **Android の設定レイアウト**: Redmi K20 Pro で項目名が 1 文字幅へ潰れる事象を確認。縦積みへ変更済みだが、最新ビルドでの再確認が必要。

### 優先度: 中

- **デスクトップの外部ページ**: 全 OS で実オリジンのビューを使う。macOS / Linux は実機で未確認。Linux は Referer 付き取得後に `load_html` するため、初回応答の Set-Cookie が WebView の Cookie ジャーに入らない。
- **pkv の HTML 中継**: `text/html` は 415 で拒否する（pkv がローカルオリジン扱いになるため）。画像・バイト列のみ中継する。
- **pkv の宛先制約**: Rust 側は外部ホストを広く許可し、投稿文脈を検証しない。内部 IP と DNS 解決先は検査し、名前解決失敗は拒否するが、DNS rebinding の TOCTOU が残る。
- **ネイティブ外部ページの宛先制約**: `open_external_page` は http(s) と Referer を検証する。デスクトップ (Linux) の Rust 取得は `host_is_public` と各リダイレクトを検査するが、モバイルのネイティブビューは内部 IP の検査を通さない。
- **HTTP による外部ページの画像抽出**: JavaScript 描画のギャラリーは HTML だけでは取得できない。ネイティブ外部ページの「画像を保存」は表示中 DOM を使う。
- **pawchive のサムネイルのみ投稿**: 原画 URL が 404 の場合、一括保存は失敗理由を表示する。サムネイルを本体として保存しない。
- **ホームのサービス絞り込み**: 絞り込み後 0 件が続くと、無限スクロールが次ページを自動取得し続ける場合がある。
- **クリエイター索引のアトミック性**: パックとメタデータの書き込みは別トランザクション。中断時に古いメタデータと新しいパックが併存し得る。
- **session とログの機密性**: session は localStorage に平文保存。Full の response body と製品版の API error body には秘密情報が残り得る。

### 優先度: 低

- Windows / macOS の実行ファイルは未署名。
- Android APK は標準 debug.keystore で署名。Play ストア配布ではない。
- iOS IPA は未署名。実機導入には再署名が必要。
- `target="_blank"` の外部リンクの開き方は OS / WebView に依存する。
- iOS の代替アイコン切替では OS の確認ダイアログが出る場合がある。
- CI の Windows インストール・起動スモーク（任意 input）は WebView2 の CDP に接続できず失敗する。同じインストーラを使ったローカル実行は成功している。

## 6. 維持する設計

- React + Tauri 2 + Rust + reqwest の直接通信。Cloudflare 系の中継は禁止。
- reqwest は `default-features = false` + `rustls-tls`。OpenSSL を使用しない。
- pawchive API は `pawchive.pw/api/v1`。`fancards` / `links` / GET flag は実装しない。
- フォローは pawchive を正とし、ローカルをミラーとして扱う。
- API スケジューラ（同時 3 / 最小間隔 250ms / GET キャッシュ）と Favorites のクールダウンを維持。
- pawchive の session Cookie は pawchive ホストにだけ送る。
- Full 診断はフロントの `VITE_DEBUG_DIAG` と Cargo の `debug-diag` でビルド時に分離。
- アプリの CSP は `script-src 'self'` などを明示し、`object-src`/`frame-src`/`base-uri` を禁止。
- 正式リリースの公開は main からのみ行い、タグのコミットと成果物が一致しない場合は失敗する。
- 秘密情報をコード、文書、ログ、コミットへ含めない。
- CI の成功、ソースレビュー、実機確認を区別して報告する。

## 7. 0.7.0 公開後の残課題

1. iPhone / iPad と Android 実機で 0.7.0 の回帰確認を行い、結果を記録する（公開時点で接続端末なし）。
2. Android の設定レイアウトを最新ビルドで再確認する。
3. 認証付き操作のプラットフォーム Matrix を埋める。
4. CI の任意の Windows インストール・起動スモークの接続失敗を切り分ける。

手順は[ビルドガイド](BUILD.md#正式リリース手順)と[検証ガイド](verification.md)を参照してください。
