---
name: PawKemo Viewer
version: "0.7.0"
colors:
  dark:
    bg: "#111214"
    bg2: "#1A1C1F"
    bg3: "#272A2F"
    fg: "#F5F3EF"
    fg2: "#A9ABB2"
    accent: "#E89578"
    accent2: "#7FB8B0"
    danger: "#FF8F8A"
    on-accent: "#1A1310"
    accent-surface: "#34231D"
    surface-border: "#2E3136"
    success: "#6FCF97"
    warn: "#E8B664"
  light:
    bg: "#F7F5F2"
    bg2: "#FFFFFF"
    bg3: "#ECEAE5"
    fg: "#16181B"
    fg2: "#62666D"
    accent: "#A94730"
    accent2: "#2E6E68"
    danger: "#B3261E"
    on-accent: "#FFFFFF"
    accent-surface: "#F3E7E1"
    surface-border: "#E2DED8"
    success: "#237A57"
    warn: "#8A5A12"
rounded:
  sm: "6px"
  md: "10px"
  lg: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
typography:
  display:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "clamp(1.75rem, 4vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.03em"
  heading:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "clamp(1.25rem, 2.5vw, 1.625rem)"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0"
  label:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.08em"
  mono:
    fontFamily: "ui-monospace, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0"
components:
  button:
    radius: "{rounded.md}"
    minHeight: "38px"
    paddingX: "{spacing.md}"
    fontWeight: 600
  input:
    radius: "{rounded.md}"
    minHeight: "44px"
    paddingX: "{spacing.md}"
  card:
    radius: "{rounded.lg}"
    border: "1px solid {colors.dark.surface-border}"
    background: "{colors.dark.bg2}"
  dialog:
    radius: "{rounded.lg}"
    padding: "{spacing.lg}"
---

# PawKemo Viewer Design System

## Overview

PawKemo Viewer は、投稿画像を主役に据えた編集的ギャラリー UI である。画面全体は温かみのあるニュートラルで構成し、アクセントは陶土色 (clay) の一種だけに絞る。余白と文字の階層で情報を整理し、装飾的な光やグラデーションに頼らない。

このファイルは AI エージェントと開発者が同じ視覚規則を共有するための正本である。YAML front matter のトークンは `src/styles.css` の CSS 変数と一致させ、`npm run check:design` で差分を検出する。画面や部品を追加するときは、この文書のトークンと規則を先に参照する。

## Colors

- **背景 (`bg`)**: アプリ全体の地。ダークは墨色、ライトは温かい紙色。
- **面 (`bg2`)**: カード、パネル、入力欄。背景より一段持ち上げる。
- **隆起 (`bg3`)**: ホバー、選択前の控えめな面、無効状態の下地。
- **文字 (`fg` / `fg2`)**: 主文字と補助文字。コントラスト比 4.5:1 以上を維持する。
- **アクセント (`accent`)**: 主要ボタン、選択状態、リンク、フォーカスリング。ダークでは明るい陶土色、ライトでは深い陶土色。
- **アクセント面 (`accent-surface`)**: 選択中のナビゲーションや情報バナー。彩度を抑えたアクセントの淡い面。
- **副アクセント (`accent2`)**: 補助的な状態表示だけに使う。主要操作には使わない。
- **危険 (`danger`)**: エラー、削除、拒否。面全体を赤く染めず、枠と文字で示す。
- **成功 (`success`) / 注意 (`warn`)**: 完了と注意喚起。アイコンや文字色に限定する。
- **境界 (`surface-border`)**: カードと区切り線のヘアライン。影より境界を優先する。

## Typography

見出しとラテン文字は同梱の DM Sans (可変ウェイト) を使い、日本語は端末のヒラギノ角ゴシック、Noto Sans JP、Yu Gothic UI、Meiryo にフォールバックする。外部フォント CDN は使わない (Tauri の CSP とオフライン動作を守るため)。

- **display**: ページの主見出しと空状態の大きな見出し。行間を詰め、字間をわずかに負にする。
- **heading**: セクション見出しとカードの主見出し。
- **body**: 本文と設定項目。行間は 1.65 を基準にする。
- **label**: ナビゲーションの分類、バッジ、メタ情報。大文字と字間で区別する。
- **mono**: ログ、識別子、技術的な補足。

## Layout and Spacing

余白は 4 / 8 / 16 / 24 / 32 px の 5 段階だけを使う。コンテンツ幅は最大 1320 px、投稿詳細は最大 920 px とし、デスクトップでは左ナビゲーション、モバイルでは下部ナビゲーションを維持する。320 px 幅でも横スクロールを発生させず、タップ対象は 44 px 以上を確保する。

## Surfaces and Elevation

カードとパネルは `bg2` の面に `surface-border` の 1 px 枠を付ける。影はダークではほぼ使わず、ライトではごく薄い落ち影に留める。角丸は 6 / 10 / 14 px とピルの 4 段階で、同じ役割の部品は同じ角丸を使う。ガラス調のぼかしはトップバーとモーダルの背景だけに限定する。

## Components

- **Button**: 通常は `bg3` の面と境界線。主要操作は `accent` の塗りに `on-accent` の文字。押せる範囲は最小 38 px、モバイルでは 44 px。フォーカス時は 2 px の `accent` リングを 3 px 外側に出す。
- **Input / Select**: `bg2` の面に 1 px の境界線。フォーカスで境界線を `accent` に変える。プレースホルダは `fg2` と同程度の明度にする。
- **Navigation**: 選択中の項目は `accent-surface` の面と `accent` の文字で示す。左レールは 232 px、狭い画面では 176 px、680 px 未満では 58 px のアイコン中心に折りたたむ。
- **Post card**: 画像を主役にし、カード全体を `surface-border` で囲む。ホバーでは境界線を `accent` 寄りにし、ごく小さく持ち上げる。情報部は 12 px の内側余白、表題は 2 行まで。
- **Chip / Tab**: ピル形のチップ、面で囲ったタブ。選択中は `accent-surface` と `accent` の組み合わせ。
- **Dialog**: 背景は暗い幕と弱いぼかし。本体は `bg2`、`rounded.lg`、24 px の内側余白。危険な操作の確定ボタンだけ `danger` を使う。
- **Toast / Inline status**: 画面上部やパネル内に文字と枠で示す。グラデーションや発光は使わない。

## Motion

遷移は 150 ms 前後、イージングは ease とする。ホバーでの移動量は 2 px 以下に抑える。`prefers-reduced-motion` ではすべてのアニメーションを無効にする。

## Accessibility

- 文字と背景のコントラストは 4.5:1 以上を保つ。
- フォーカスリングは `:focus-visible` で表示し、キーボード操作で追跡できるようにする。
- 画像には代替テキストを付け、アイコンだけのボタンには `aria-label` を付ける。
- 色だけで状態を伝えず、文字またはアイコンを併用する。

## Do and Don't

- Do: 新しい色や影を追加する前に、このファイルと `src/styles.css` のトークンを再利用する。
- Do: 新しい部品は既存の `button`、`card`、`dialog` の規則に合わせる。
- Do: ダークとライトの両方で確認し、`npm run check:design` を通す。
- Do: 日本語の文章は UTF-8、Shift_JIS の文字範囲に収める。
- Don't: 紫からピンクへのグラデーションや発光する影を使わない。
- Don't: 外部フォントや CDN から CSS を読み込まない。
- Don't: 3 種類を超えるアクセント色や、役割の異なる角丸を混在させない。
- Don't: 枠なしの低コントラスト面だけで操作要素を表現しない。

## Token Sync

`DESIGN.md` の `colors.dark` と `colors.light` は `src/styles.css` の `:root` と `:root[data-theme="light"]` に対応する。`rounded` の `sm` / `md` / `lg` / `pill` は `--radius-sm` / `--radius` / `--radius-lg` / `--radius-pill` に対応する。同期検査は `scripts/check-design.mjs` が行い、`npm run build` から実行される。
