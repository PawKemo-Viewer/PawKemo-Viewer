# ビルドガイド

PawKemoViewer 0.7.0 のローカルビルド、GitHub Actions、パッケージ、リリースの手順です。

## 基本方針

- 通常の配布ビルドは GitHub Actions に委任します。ローカルビルドは検証用です。
- 開発版は `debug-latest` プレリリースへ公開します。
- 正式版は `main` へ統合後、4 つのビルドワークフローを `release=true` で実行します。
- CI はビルド、静的検査、Node / Rust の単体テスト、任意のスモーク確認を行います。

## ワークフロー

[紹介サイトと Wiki の更新手順](distribution/pages.md)

[命名と整形](DEVELOPMENT.md) に従います。Actions 成果物の旧名 `pawchive-android` と `pawchive-ios` は、それぞれ `PawKemoViewer-android` と `PawKemoViewer-ios` に変わりました。過去の実行分には旧名を使います。

| ワークフロー | 自動実行 | 手動 input | 主な成果物 |
|---|---|---|---|
| Build Desktop (`tauri.yml`) | `main` と `X.Y.Z` ブランチ、対象パス変更時 | `release` / `replace_windows` / `windows_smoke` / `linux_smoke` / `artifact_only` | Windows setup / msi、Linux AppImage / deb / rpm |
| Build Android (`android.yml`) | 同上 | `release` / `locale_test` / `artifact_only` | universal / ABI APK |
| Build iOS (`ios.yml`) | なし | `release` / `locale_test` / `simulator_smoke` / `artifact_only` | 未署名 IPA |
| Build macOS (`macos.yml`) | なし | `release` / `installed_smoke` / `artifact_only` | DMG / app.tar.gz |
| Verify changes (`verify.yml`) | PR 時 | なし | 検証のみ |
| Publish AltStore (`altstore.yml`) | 正式 iOS ビルド成功時、正式公開時、毎時 23 分 (UTC)、同期処理の変更時 | `tag` (任意) | [AltStore](distribution/altstore-livecontainer.md) |
| Publish F-Droid (`fdroid.yml`) | リリース公開時 | `tag` | F-Droid |
| Publish Linux repositories (`linux-repo.yml`) | リリース公開時 | `tag` | apt / rpm |
| Sync Wiki (`wiki.yml`) | default branch の `docs/wiki/*.md`、同期スクリプト、同期 workflow | なし | GitHub Wiki |
| Publish Pages (`pages.yml`) | 4 ビルドの成功時 | なし | `gh-pages/release.json` |

`pull_request` では Verify changes が整形、規約、文書リンクと Wiki の検査、テスト、フロントエンドのビルドを検証します。公開は行いません。

## ローカルビルド（検証用）

```bash
npm ci
npm run check
npm run test
npm run test:python
npm run build
npm run build:debug
cargo check --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --features debug-diag
npm run tauri:dev
npm run tauri:android:dev
npm run icons:generate
```

- `npm run check`: 依存境界、辞書、デザイントークン、バージョン同期を検査。
- `npm run test`: domain / application / platform / post-download の Node テストを一括実行。
- `npm run test:python`: 共有フィクスチャを使った移植性テスト。
- `npm run verify`: check、Node テスト、製品版 / 診断版フロントエンドビルドをまとめて実行。Python 3 がある環境では `npm run test:python` を別途実行。
- `npm run build`: check、型検査、製品版フロントエンド。
- `npm run build:debug`: check、型検査、`VITE_DEBUG_DIAG=1` のフロントエンド。
- `npm run tauri:dev`: アイコン生成 + Tauri + Cargo `debug-diag`。
- `npm run tauri:android:dev`: Android 開発実行 + `debug-diag`。
- Rust テスト: `cargo test --lib --manifest-path src-tauri/Cargo.toml`。
- メモリ不足時: `CARGO_PROFILE_TEST_DEBUG=0` を指定。

## 診断のビルド分離

| ビルド | フロント | Rust | 公開先 |
|---|---|---|---|
| 開発版 | `VITE_DEBUG_DIAG=1` | `--features debug-diag` | `debug-latest` |
| 製品版 | `VITE_DEBUG_DIAG=0` | feature なし | `pawkemoviewer-vX.Y.Z` |

Full 診断には API / login / icon / pkv の HTTP 詳細、`debug-app.log`、pkv 疎通テスト、iOS 外部ページ診断が含まれます。製品版には含めません。

Android の開発版は `bundle.android.debugApplicationIdSuffix` により、applicationId が
`com.nsmr0604.pawkemoviewer.debug` になります。製品版とは別アプリとして共存でき、
署名が異なっても上書きインストールの競合は起きません。開発版は debug keystore、
製品版は release key で署名します。

製品版の Lite 機能として、手動 session の入力・検証と開発項目トグルは残ります。

## バージョニング

- 形式: `X.Y.Z`。`main` と開発ブランチには次にリリースする番号を置きます。
- 不具合修正のみ: PATCH +1。機能追加: MINOR +1、PATCH を 0 に戻します。
- 単一の正本は `package.json`。`src-tauri/tauri.conf.json` はそれを参照し、Cargo.toml・Cargo.lock・package-lock.json は `npm run sync:version` で同期します。

```bash
npm version 0.7.0 --no-git-tag-version
npm run sync:version
npm run check:version
```

### 開発版の表示

CI は `scripts/dev-version.mjs` で `git rev-list --count HEAD` を使い、`X.Y.Z+<コミット数>` に書き換えます。

- 更新: `package.json`、`package-lock.json` の root version、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` の `pawkemoviewer` エントリ
- アプリ表示: `X.Y.Z+<コミット数> (<短縮SHA>)`
- 製品版表示: `X.Y.Z (<短縮SHA>)`
- `VITE_BUILD_REV` / run number は現行の表示には使用しない

`+` は Linux バンドラーが `-` の build metadata を拒否するため使います。全プラットフォームで同じコミット数になるよう、checkout は `fetch-depth: 0` です。

### Cargo.lock

`src-tauri/Cargo.lock` は追跡しています。clean checkout の CI でも同じ依存集合を使います。`npm run sync:version` は `Cargo.toml`・`Cargo.lock`・`package-lock.json` の版を `package.json` に合わせ、`npm run check:version` が差分を検査します。

## 開発ブランチとリリース

1. 次期番号（例: `0.7.0`）のブランチで開発します。
2. 番号ブランチへの push で Windows / Linux / Android の開発版が走ります。
3. 製品版を出す前に `main` へ統合します。
4. 4 つのビルドワークフローを `release=true` で実行します。
5. すべての success とリリースアセットを確認してから公開完了とします。

ワークフロー自体はブランチを強制しません。運用として `main` から実行してください。

## 成果物とファイル名

Windows のインストーラは EXE (NSIS) と MSI (WiX) のどちらも日本語です。
[Windows 専用設定](../src-tauri/tauri.windows.conf.json) で NSIS に `Japanese`、
WiX に `ja-JP` と [追加の日本語文言](../src-tauri/installer-ja.wxl) を指定しています。
PC 版の [pc.png](../src-tauri/app-icons/pc.png) から、`npm run icons:generate` が
EXE 用の ICO を、[Windows PowerShell スクリプト](../scripts/installer-images.ps1) が
両形式のヘッダーと開始・完了画面用の BMP を生成します。
MSI ファイル自体はエクスプローラーで Windows Installer のアイコンになります。

Windows の対話型セットアップでは、[使用許諾と利用上の注意](../src-tauri/installer-license.txt) に
[MIT ライセンス原文](../LICENSE) を続けて表示します。
`beforeBundleCommand` が
[生成スクリプト](../scripts/installer-license.mjs) を実行するため、生成先の
`src-tauri/gen/installer-license.rtf` は直接編集しません。
サイレントインストールでは同意画面は表示されません。

### 0.5.8 以降の正式版

publish スクリプトは固定名で公開します。

| プラットフォーム | ファイル名 |
|---|---|
| Windows | `PawKemoViewer.exe` / `PawKemoViewer.msi` |
| Linux | `PawKemoViewer.AppImage` / `PawKemoViewer.deb` / `PawKemoViewer.rpm` |
| macOS | `PawKemoViewer.dmg` / `PawKemoViewer.app.tar.gz` |
| Android | `PawKemoViewer.apk`（universal） / `PawKemoViewer_arm64.apk` |
| iOS / iPadOS | `PawKemoViewer.ipa`（未署名） |

### 開発版

版とコミット数を含む名前です。例:

- `PawKemoViewer_0.7.0+<commit-count>_x64-setup.exe`
- `PawKemoViewer_0.7.0+<commit-count>_amd64.deb`
- `PawKemoViewer_0.7.0+<commit-count>_universal_debug.apk`
- `PawKemoViewer_0.7.0+<commit-count>_ios-unsigned.ipa`

Android の開発版 APK は `_universal_debug.apk` と `_arm64_debug.apk` の 2 種類です。

macOS の debug app.tar.gz は `PawKemoViewer_aarch64.app.tar.gz`、DMG は Tauri が生成した版入り名です。

### 0.5.7 の実例（旧形式）

0.5.7 は固定名ポリシー移行前の版入り名です。

- `PawKemoViewer_0.5.7_x64-setup.exe`
- `PawKemoViewer_0.5.7_amd64.deb`
- `PawKemoViewer_0.5.7_aarch64.dmg`
- `PawKemoViewer_0.5.7_universal_debug.apk`
- `PawKemoViewer_0.5.7_ios-unsigned.ipa`

`debug-latest` はプラットフォームごとに更新時刻が異なります。macOS DMG と iOS IPA は push では更新されません。

## Actions artifact と公開条件

| workflow | artifact | publish をスキップする条件 |
|---|---|---|
| Build Desktop | `PawKemoViewer-windows-latest` / `PawKemoViewer-ubuntu-24.04` | `artifact_only=true`、`windows_smoke=true`、`linux_smoke=true` |
| Build Android | `PawKemoViewer-android` | `artifact_only=true`、`locale_test=true` |
| Build iOS | `PawKemoViewer-ios` | `artifact_only=true`、`locale_test=true` |
| Build macOS | `PawKemoViewer-macos` | `artifact_only=true`、`installed_smoke=true` |

`release=true` と smoke / locale_test の併用は拒否されます。成果物だけを検証する場合は `release=false` にしてください。

## 検証モード

- `windows_smoke`: その実行の NSIS をインストールして起動し、公開投稿 API の HTTP 200 を確認。
- `linux_smoke`: その実行の DEB をインストールし、Xvfb / AT-SPI で Home と公開 API を確認。
- `installed_smoke`: macOS の DMG から起動し、公開 API を確認。
- `locale_test`: Android / iOS のアプリ ID を `com.nsmr0604.pawkemoviewer.localetest` に変更。テストスクリプト自体は実行しない。

## プラットフォーム別のビルド

### Windows / Linux

- `tauri.yml` が `windows-latest` と `ubuntu-24.04` で並列ビルド。
- Windows NSIS の MZ ヘッダー、Linux DEB の実行ファイルと PNG アイコンを常設検査。
- Windows の NSIS フックは外向き通信の firewall rule を登録。失敗してもインストールは続行。

### Android

- Node 24 / Java 17 / Android SDK 35 / Build Tools 35.0.0。
- `--apk` で universal を、`--apk --split-per-abi --target aarch64` で arm64 をビルドする。
- APK を zipalign し、`apksigner` で署名、`apksigner verify`。
- 製品版は release key (GitHub Secrets)、開発版は `src-tauri/android-debug.keystore`。
- Play ストア配布ではありません。

### iOS / iPadOS

- 実機用は `macos-15-intel`、XcodeGen、`aarch64-apple-ios`。Simulator は `macos-15`。
- main からの正式ビルドで同じ版のタグがある場合は、main の履歴に含まれることを確認し、そのタグから IPA を再ビルド。既存の配布物は上書きしません。
- iPhone / iPad 共通の unsigned IPA。
- Files 用 3 キー、既定 / 代替アイコン、`UIDeviceFamily`、診断コマンドの有無を静的に検査。
- 実機導入には再署名が必要。

### macOS

- `macos-15`、Apple Silicon。
- DMG と `.app` の実行ファイル・アイコンを検査。
- 未署名のため Gatekeeper の右クリック実行が必要になる場合があります。

## アイコン生成

マスターは `src-tauri/app-icons/{pc,dark,light}.png` の 3 枚です。`src-tauri/icons/` は gitignore 対象の生成物です。

- desktop: `pc.png`
- Android / iOS 既定: `dark.png`
- Android / iOS 代替: `light.png`

CI は init / build 前に生成し、Android / iOS では init 後に dark を再適用して代替アイコンと Manifest / XcodeGen を仕上げます。詳細は[アイコン設計](architecture/icons.md)を参照してください。

## Sync Wiki

- 正本: `docs/wiki/` のトップレベル Markdown
- 生成物: GitHub Wiki remote
- placeholder: `{{REPOSITORY_URL}}`、`{{DEFAULT_BRANCH}}`
- default branch でのみ実行

ローカル生成 (PowerShell):

```powershell
$env:GITHUB_SERVER_URL = "https://github.com"
$env:GITHUB_REPOSITORY = "PawKemo-Viewer/PawKemo-Viewer"
$env:REPOSITORY_DEFAULT_BRANCH = "main"
node scripts/sync-wiki.mjs .agent-work/wiki-preview
```

スクリプトは `notes/`、`.agent-work`、`secret.md`、Windows 絶対パス、`docs/` へのリンクを公開禁止として検査します。

## 紹介サイト（gh-pages）

- Pages の公開元は `gh-pages`（legacy）。Actions artifact deploy ではありません。
- `pages.yml` は正式リリースからプラットフォーム別の最新アセットを選び、`release.json` を commit / push します。
- draft / prerelease は除外し、5 プラットフォーム未揃いでも更新します。
- 全体の version は見つかったプラットフォームのセマンティックバージョン最大値です。
- `release.json` だけが自動更新対象です。サイト本文・スクリーンショットは `gh-pages` 側で管理します。

## フォークからの配布

`PawKemo-Viewer/PawKemo-Viewer` は上流のフォークです。配布元にする場合は、上流 `nsmr0604/PawKemoViewer` の `main` を更新してから GitHub の **Sync fork** で同期します。フォーク側には次の設定が必要です。

1. **Settings → Actions → General → Workflow permissions** を **Read and write permissions** にする（gh-pages と Release への書き込み）。
2. **Settings → Secrets and variables → Actions** に署名鍵を登録する。
   - Android 正式版: `ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD`
   - F-Droid: `FDROID_KEYSTORE_BASE64` / `FDROID_KEYSTORE_PASSWORD` / `FDROID_KEY_PASSWORD`
   - apt / rpm: `LINUX_REPO_GPG_PRIVATE_KEY` / `LINUX_REPO_GPG_PASSPHRASE`
3. **Variables** に `PAGES_BASE_URL` を登録する（リポジトリごとに独立。Sync fork では同期されない）。
   - 製品版フォーク (`PawKemo-Viewer/PawKemo-Viewer`): `https://pawkemoviewer.nsmr0604.com`
   - デバッグ用の上流 (`nsmr0604/PawKemoViewer`): `https://www.nsmr0604.geek.jp/PawKemoViewer`
   - 未設定の場合は `<owner>.github.io/<repo>`
4. **Settings → Pages** の公開元を `gh-pages` ブランチにする。
5. 同期後、Build Desktop / Build Android / Build iOS / Build macOS を `release=true` で実行する。デスクトップと Android は push でも開発ビルドが走る。

各リポジトリの `pages.yml` / `fdroid.yml` / `altstore.yml` は `PAGES_BASE_URL` を基準に
サイト・F-Droid index・AltStore の URL を生成します。上流とフォークで別々の場所を指すため、
gh-pages は同期せず、それぞれのリポジトリで生成してください。アプリ ID は
`com.nsmr0604.pawkemoviewer` のままなので、上流版から更新するには同じ Android 署名鍵が必要です。

## 正式リリース手順

1. 版本、Cargo.toml、lock ファイルを同期し、コミット / push。
2. ローカルで[検証コマンド](verification.md#自動テスト)を実行。
3. `main` へ統合。
4. Build Desktop / Build Android / Build iOS / Build macOS を `release=true` で実行。
5. 4 workflow の success を確認。
6. `pawkemoviewer-vX.Y.Z` の 10 アセット（固定名 10 件: exe / msi / deb / rpm / AppImage / dmg / app.tar.gz / apk / arm64 apk / ipa）を確認。
7. 紹介サイトの `release.json` と各リンクを確認。
8. 未確認・既知の制約を [STATUS](STATUS.md) に残す。

### 公開済み Windows インストーラだけの更新

各リポジトリの Build Desktop を `main` から `release=true`、`replace_windows=true`、
他の入力は false で実行します。例: `gh workflow run tauri.yml --ref main -f release=true -f replace_windows=true`。
通常の正式公開では同名ファイルを上書きしません。

差し替えは現在の main と同じ版の Latest が対象です。タグは移動せず、Windows のみ
実行時の main から再ビルドします。新旧の SHA-256 とビルド元は実行サマリーで確認できます。
一時名で両方を検証してから順に切り替えます。切り替え中は固定 URL が一時的に使えない
場合があります。強制停止時はリリースの `.previous` と `.pending` を確認し、固定名が
欠けている場合は旧版の `.previous` を元の名前に戻してください。

## 既知の CI 障害

- Maven Central 429 / Gradle プラグイン解決失敗: 一時障害。Android の APK ビルドは `scripts/ci/retry-transient.sh` が 429 を検出して最大 3 回まで自動再試行する。それでも失敗した場合は失敗ジョブを再実行。
- macOS runner cancelled: runner 起因のフレーク。再実行で解消することがある。
- フロントエンドのビルドは各 Tauri ビルドの `beforeBuildCommand`（`npm run build`）に任せる。Android / iOS のワークフローに個別の `npm run build` は置かない（Android は universal / arm64 の 2 回 `tauri build` を呼ぶため、その分は実行される）。
