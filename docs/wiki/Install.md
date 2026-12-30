# インストールとログイン

初めての方は正式版を選んでください。すでに使っている方は[更新手順](Releases)を先に確認します。

## ダウンロード

[GitHub Releases]({{REPOSITORY_URL}}/releases/latest) から、お使いの環境のファイルを取得します。

正式版のファイル名は次のとおりです。更新時は、前回と同じ配布元を選んでください。

| 環境 | ファイル名 |
|---|---|
| Windows | `PawKemoViewer.exe` / `PawKemoViewer.msi` |
| Linux | `PawKemoViewer.AppImage` / `PawKemoViewer.deb` / `PawKemoViewer.rpm` |
| macOS | `PawKemoViewer.dmg` / `PawKemoViewer.app.tar.gz` |
| Android | `PawKemoViewer.apk`（universal） / `PawKemoViewer_arm64.apk` |
| iOS / iPadOS | `PawKemoViewer.ipa` |

## インストール

### Windows

1. `PawKemoViewer.exe` または `PawKemoViewer.msi` を実行します。
2. 配布元とファイル名を確認します。Windows 向けのファイルは未署名です。入手元を確認できない場合は実行しないでください。

### Linux

- `.deb`: `sudo apt install ./PawKemoViewer.deb`
- `.rpm`: お使いのディストリビューションのパッケージ操作でインストールします。
- `.AppImage`: 実行権限を付けて起動します（`chmod +x`）。

### macOS

1. `.dmg` を開き、アプリを Applications へ移します。
2. 未署名のため、初回はアプリを右クリック →「開く」で起動します。

### Android

1. APK を端末へコピーします。
2. 「提供元不明のアプリ」を一時的に許可し、インストールします。
3. インストール後は許可を戻して構いません。

正式版と開発版の署名鍵は異なります。通常は universal 版、arm64 端末では arm64 版も選べます。上書きできない場合、削除する前に[バックアップ](Files)と配布元を確認してください。

### iOS / iPadOS

[製品版 0.7.0 の IPA](https://github.com/PawKemo-Viewer/PawKemo-Viewer/releases/download/pawkemoviewer-v0.7.0/PawKemoViewer.ipa) は iPhone / iPad 共通です。AltStore では [製品版ソース](https://pawkemoviewer.nsmr0604.com/repo/apps.json) を追加してください。

配布 IPA は未署名です。そのままでは実機にインストールできないため、Apple Developer の証明書で再署名するか、署名済みの手段で導入してください。

## ログイン

設定 → アカウントから、pawchive の ID / パスワードでログインします。ログインは任意で、未ログインでも投稿とクリエイターの閲覧はできます。

1. **ID / パスワードでログイン** を押します。
2. pawchive の ID とパスワードを入力します。
3. 成功するとセッションが保存され、お気に入りとフォローが使えます。

ログイン状態は設定 → アカウントの **ログイン状態** で確認できます。

### 手動 session を使う場合

通常のログインで問題がある場合だけ、次から入力します。

1. 設定 → 情報 → **開発項目を表示** を有効にします。
2. 開発・診断 → **手動 session** を開きます。
3. pawchive の session を入力して検証・保存します。

session は認証情報です。他人へ共有したり、バックアップやログと一緒に公開したりしないでください。

## 最初に確認すること

1. 「投稿」に新着が表示されるか
2. 設定 → 情報のアプリバージョン
3. 設定 → 表示のテーマとレイアウト
4. 必要なら設定 → 言語・翻訳ファイルで表示言語を切り替える

画像が表示されない場合は[困ったとき](Troubleshooting)を参照してください。

---

[ガイドの目次](Home) ・ [次へ: 画面と使い方](Usage)
