# 紹介サイトと Wiki の更新

| 公開先 | 編集する場所 | 更新方法 |
|---|---|---|
| [製品版 Wiki](https://github.com/PawKemo-Viewer/PawKemo-Viewer/wiki) / [上流 Wiki](https://github.com/nsmr0604/PawKemoViewer/wiki) | main の `docs/wiki/*.md` | Sync Wiki が既定ブランチの変更を同期 |
| 紹介サイト | gh-pages の `ja/`、`en/`、`assets/` | gh-pages を更新。ルートは日本語版への入口 |
| 配布情報 | 各配布元の GitHub Releases | Publish Pages が `release.json` を再生成 |

## 画面変更を反映する

1. `npm run build:frontend` で診断なしの画面を作る。実アカウント、実際の投稿、認証情報を撮影しない。
2. 画面幅とテーマ、日英の表示を確認する。0.7.0 の例は Edge でテストデータを使用し、PC 1210 x 810、モバイル 390 x 820 で撮影した。実機テストとは区別する。
3. 開発資料と Wiki では main の `docs/images/` を使う。Wiki では配布元と既定ブランチの変数を使い、更新前に `npm test` でリンクと生成を検査する。
4. サイトは別の作業ツリーで編集する。`python -m http.server 8080 --bind 127.0.0.1` で gh-pages のルートを配信し、`/ja/` と `/en/` のギャラリー、キーボード操作、配布リンク、狭い画面での折り返しを確認する。
5. 公開後は Sync Wiki のログと生成した Markdown、サイトの両言語、各 OS の版とリンク先を照合する。

## 配布元を混ぜない

サイトは正式版を対象にする。開発ビルドの成功と配布版の更新は別。ファイルが揃わない場合は OS ごとに版が異なることがある。
`repo/`、`fdroid/`、署名済みインデックス、ドメイン設定をデザイン変更で置換しない。
製品版フォークの gh-pages は別管理。上流のブランチ全体を複製しない。
