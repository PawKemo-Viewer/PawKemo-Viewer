# PawKemoViewer / 0.7.0 開発ガイド

[製品版ガイド](https://github.com/PawKemo-Viewer/PawKemo-Viewer/wiki) ・ [上流ガイド](https://github.com/nsmr0604/PawKemoViewer/wiki) ・ [開発状況](STATUS.md) ・ [検証](verification.md) ・ [リリース手順](BUILD.md) ・ [履歴](HISTORY.md)

![0.7.0 の投稿一覧。左にナビゲーション、右に検索と新着投稿](images/posts.png)

0.7.0 では「投稿」「クリエイター」「ライブラリ」「設定」が共通の入口です。
画面の写真は 0.7.0 のフロントエンドを架空のデータで動かした例です。実アカウントや実機の検証結果ではありません。

## 変更したいところから読む

| 作業 | 最初に読む | 次に確認する |
|---|---|---|
| 初めて起動する | [開発環境](DEVELOPMENT.md) | [ビルドと依存関係](BUILD.md) |
| 処理の流れを追う | [UML 図集](architecture/uml.md) | [レイヤーと起動時の構成](architecture/application.md) |
| 画面を変更する | [画面とルート](screens/README.md) | [デザイン規約](../DESIGN.md) / [レイアウト](architecture/adaptive-ui.md) |
| 検索やライブラリを変更する | [アプリケーション層](architecture/application.md) | [フロントエンド](reference/frontend.md) / [API](API.md) |
| 保存や移行を変更する | [データ設計](architecture/data.md) | [IndexedDB](data/schema.md) / [端末のファイル](data/files.md) |
| OS 別の処理を変更する | [プラットフォーム](architecture/platform.md) | [Rust](reference/rust.md) / [画像保存](features/image-download.md) |
| 公開前に確認する | [検証手順](verification.md) | [既知の制約](STATUS.md) / [ライセンス](LICENSES.md) |

## 変更を検証する

```sh
npm ci
npm run verify
python tests/portable_contracts.py
```

`npm run verify` は書式、依存方向、翻訳、デザイン、版、命名、単体テスト、文書リンク、通常版と診断版のフロントエンドを検査します。
ネイティブ側の検証は[検証ガイド](verification.md)を参照してください。

## 分野別リファレンス

| 知りたいこと | 資料 |
|---|---|
| アプリの導入・操作 | [README](../README.md) / [製品版 Wiki](https://github.com/PawKemo-Viewer/PawKemo-Viewer/wiki) / [上流 Wiki](https://github.com/nsmr0604/PawKemoViewer/wiki) |
| 現在の実装範囲、検証結果、残課題 | [開発状況](STATUS.md) |
| ローカル実行、CI、パッケージ、リリース | [ビルドガイド](BUILD.md) |
| コード構成、実装規約、テスト | [開発ガイド](DEVELOPMENT.md) |
| pawchive API、Tauri コマンド、pkv | [API 仕様](API.md) |
| 画面一覧、画面遷移、各画面の仕様 | [画面設計](screens/README.md) |
| デザインシステムのトークンと規則 | [DESIGN.md](../DESIGN.md) |
| データベース（IndexedDB）、Web Storage、ファイル配置 | [データ設計](data/schema.md) |
| フロントエンドの全モジュールと関数 | [フロントエンドリファレンス](reference/frontend.md) |
| Rust のコマンド・関数・資源制約 | [Rust リファレンス](reference/rust.md) |
| 一括画像保存の現行仕様 | [一括画像保存](features/image-download.md) |
| 層分割、プラットフォーム、データ、HTTP、UI | [設計資料](architecture/README.md) |
| 自動テストと実機確認の進め方 | [検証ガイド](verification.md) |
| 作業の引き継ぎ | [引き継ぎ手順](handoff/README.md) |
| アプリと依存ソフトウェアのライセンス | [ライセンス](LICENSES.md) |
| 利用規約・プライバシーポリシー | [法務文書](legal/README.md) |
| ストア掲載文・スクリーンショット方針 | [ストア掲載情報](store/README.md) |
| 自己ホスト F-Droid / Obtainium | [配布手順](distribution/self-hosted-fdroid.md) |
| apt / rpm リポジトリ | [Linux リポジトリ](distribution/linux-repositories.md) |
| AltStore / LiveContainer | [iOS ソース](distribution/altstore-livecontainer.md) |
| 署名鍵の生成 | [署名鍵](distribution/signing-keys.md) |
| バージョンごとの変更 | [変更履歴](HISTORY.md) |
| コード監査の結果と対応順 | [2026-12-29 監査 (0.7.0)](audit/2026-12-29-code-audit-0.7.0.md) / [2026-11-26 監査](audit/2026-11-26-code-audit.md) |


## 文書を更新するとき

- 実装と文書は同じ変更で更新します。過去の判断は [履歴](HISTORY.md) と監査記録に残します。
- 利用者の操作手順は `docs/wiki/` を編集します。GitHub Wiki 側を直接編集せず、[同期手順](BUILD.md#sync-wiki) で確認してください。
- 紹介サイトの日本語・英語ページと画像は `gh-pages` で管理します。[公開と更新](distribution/pages.md) を参照してください。
