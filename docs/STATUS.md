# 0.7.0 の配布状況と検証範囲

確認日: 2026-12-31 / [開発ガイド](README.md) ・ [変更履歴](HISTORY.md)

## 正式版と開発版

| 配布元 | 版と内容 | 用途 |
|---|---|---|
| [製品版](https://github.com/PawKemo-Viewer/PawKemo-Viewer/releases/tag/pawkemoviewer-v0.7.0) | 0.7.0 / 10 ファイル | 通常利用 |
| [上流](https://github.com/nsmr0604/PawKemoViewer/releases/tag/pawkemoviewer-v0.7.0) | 0.7.0 / 10 ファイル | 上流の正式版 |
| [開発ビルド](https://github.com/nsmr0604/PawKemoViewer/releases/tag/debug-latest) | 版番号にコミット数が付く診断版 | 動作検証 |

両方の 0.7.0 で Windows 2、Linux 3、macOS 2、Android 2、iOS / iPadOS 1 件を確認しました。
[製品版 IPA](https://github.com/PawKemo-Viewer/PawKemo-Viewer/releases/download/pawkemoviewer-v0.7.0/PawKemoViewer.ipa) は製品版の 0.7.0 タグからビルドしています。
同じ版番号でも配布元ごとにビルドと署名を管理します。更新時は配布元を変えないでください。IPA は未署名です。

## 検証済みの範囲

[main 統合時の変更](https://github.com/nsmr0604/PawKemoViewer/commit/f52977ef048fc56ca41c1c7063e9cadfe0bd35cc) では Node.js 65 件、Rust 18 件、Python 4 件が成功しました。
[Windows / Linux](https://github.com/nsmr0604/PawKemoViewer/actions/runs/52802823133) と
[Android](https://github.com/nsmr0604/PawKemoViewer/actions/runs/52802822934) は開発版 0.7.0+1330 を公開しました。
macOS と iOS は手動ビルドです。開発版のファイルがすべて同じコミットとは限りません。

画面例は Edge 上のフロントエンドで、通信先をテストデータに置き換えて撮影しました。
実機でのログイン、保存、インストールは別の確認項目です。

## 既知の制約・残課題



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
- **投稿のサービス絞り込み**: 絞り込み後 0 件が続くと、無限スクロールが次ページを自動取得し続ける場合がある。
- **クリエイター索引のアトミック性**: パックとメタデータの書き込みは別トランザクション。中断時に古いメタデータと新しいパックが併存し得る。
- **session とログの機密性**: session は localStorage に平文保存。Full の response body と製品版の API error body には秘密情報が残り得る。

### 優先度: 低

- Windows / macOS の実行ファイルは未署名。
- Android APK は標準 debug.keystore で署名。Play ストア配布ではない。
- iOS IPA は未署名。実機導入には再署名が必要。
- `target="_blank"` の外部リンクの開き方は OS / WebView に依存する。
- iOS の代替アイコン切替では OS の確認ダイアログが出る場合がある。
- CI の Windows インストール・起動スモーク（任意 input）は WebView2 の CDP に接続できず失敗する。同じインストーラを使ったローカル実行は成功している。

## 維持する設計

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


## 次の実機確認

Windows のインストール後の起動、Android 設定画面、iPhone と iPad それぞれの保存、
ログイン後の同期を[検証手順](verification.md)に沿って記録します。
