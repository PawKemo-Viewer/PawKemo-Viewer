# AltStore / LiveContainer ソース

AltStore Classic と LiveContainer の両方で使える、AltStore 形式のソース JSON です。
同じ URL を両方に追加できます。

## ソース URL

```
https://pawkemoviewer.nsmr0604.com/repo/apps.json
```

## 公開

AltStore ソースの正本は `gh-pages` の `repo/apps.json` です（main には置きません）。

```
gh-pages/
└─ repo/
   └─ apps.json
```

## AltStore Classic での追加

1. PC で AltServer を起動し、iOS 端末を接続
2. AltStore の **Sources** → **+**
3. 上記のソース URL を入力
4. PawKemoViewer を選び **Install**

AltStore は未署名 IPA を、利用者の Apple ID で署名してインストールします。
無料の Apple ID の場合、7 日ごとの再署名(AltStore の Refresh)が必要です。

## LiveContainer での追加

1. LiveContainer の **Sources** タブ → **+**
2. 上記のソース URL を入力
3. PawKemoViewer の **Install**

LiveContainer は未署名 IPA をそのまま実行するためのアプリです。
JIT / entitlements の設定が必要な場合があります。

ディープリンク:

```
livecontainer://source?url=https%3A%2F%2Fpawkemoviewer.nsmr0604.com%2Frepo%2Fapps.json
```

## バージョン更新

各リポジトリの **Publish AltStore** が、同じリポジトリの正式版から `gh-pages` の `repo/apps.json` を生成します。上流と製品版の IPA は混在させません。

- **自動更新**: main の Build iOS 正式版が成功したとき、正式リリース公開時、および main の同期処理変更時に照合します。公開時に IPA がない場合は待機せずに終了します。
- **後から手動で添付した場合**: 毎時 23 分 (UTC) の定期実行で再照合します。フォークでは Actions と定期実行が有効か確認してください。混雑時には遅れることがあります。
- **手動更新**: 対象リポジトリの Actions → Publish AltStore → Run workflow で main を選択。タグ欄を空にすると、アップロード済みの `PawKemoViewer.ipa` がある正式版のうち版番号が最大のものを選びます。タグ指定時は未添付・公開前・現在の配布版より古い版をエラーとします。
- **画面での受付確認**: ダイアログが閉じただけでは実行済みとは限りません。受付通知と新しい実行番号を確認してください。ボタンで履歴が増えない場合は、重複実行がないことを確認してからフォームを開き直し、タグ入力欄で Enter を押します。空欄でも送信できます。
- **CLI で実行する場合**: 対象リポジトリに書き込めるアカウントで次を実行し、返された実行 URL とログを確認します。上流では `-R nsmr0604/PawKemoViewer` に変更します。

```sh
gh workflow run altstore.yml -R PawKemo-Viewer/PawKemo-Viewer --ref main -f tag=pawkemoviewer-v0.7.0
```

更新日は IPA の追加日 (UTC) です。同じ内容の再実行ではコミットしません。更新結果は GitHub Releases のサイズ・URL と、公開ソースの先頭およびアプリ直下の値を照合します。

1. `versions` の先頭に新しいエントリを追加
   - `version`: IPA の `CFBundleShortVersionString`
   - `buildVersion`: IPA の `CFBundleVersion`
   - `downloadURL`: 新しい IPA の URL
   - `size`: IPA のバイト数
   - `minOSVersion`: 例 `15.0`
2. 互換性のため、アプリ直下の `version` / `downloadURL` / `size` も最新に更新
3. `news` にリリース告知を追加(任意)
4. `gh-pages` の `repo/apps.json` を更新

## 注意

- IPA は**未署名**の `PawKemoViewer.ipa` を使用します。AltStore が署名します。
- アプリは **iOS 15.0 以上**が対象です。
- 本アプリは 18 歳以上向けで、成人向け内容を含みます。AltStore / LiveContainer は
  App Store ではないため、各自の判断と責任で利用してください。
- 公式・提携を示す表現は使わず、「非公式」であることを維持してください。
