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
  "2xs": "2px"
  "xs": "4px"
  "sm": "8px"
  "md": "12px"
  "lg": "16px"
  "xl": "24px"
  "2xl": "32px"
  "3xl": "40px"
  "4xl": "48px"
  "5xl": "64px"
type:
  size:
    "2xs": "11px"
    "xs": "12px"
    "sm": "13px"
    "md": "14px"
    "lg": "16px"
    "xl": "18px"
    "2xl": "20px"
    "3xl": "24px"
    "4xl": "28px"
    "5xl": "32px"
    "6xl": "40px"
  leading:
    tight: "1.2"
    snug: "1.35"
    normal: "1.5"
    relaxed: "1.65"
control:
  sm: "32px"
  md: "40px"
  lg: "44px"
  xl: "48px"
breakpoints:
  compact: "767px"
  medium: "768px"
  expanded: "901px"
  wide: "1000px"
typography:
  display:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "{type.size.6xl}"
    fontWeight: 700
    lineHeight: "{type.leading.tight}"
    letterSpacing: "-0.03em"
  heading:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "{type.size.3xl}"
    fontWeight: 700
    lineHeight: "{type.leading.snug}"
    letterSpacing: "-0.02em"
  body:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "{type.size.md}"
    fontWeight: 400
    lineHeight: "{type.leading.relaxed}"
    letterSpacing: "0"
  label:
    fontFamily: "DM Sans, Hiragino Sans, Noto Sans JP, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "{type.size.xs}"
    fontWeight: 700
    lineHeight: "{type.leading.snug}"
    letterSpacing: "0.08em"
  mono:
    fontFamily: "ui-monospace, Consolas, monospace"
    fontSize: "{type.size.xs}"
    fontWeight: 400
    lineHeight: "{type.leading.normal}"
    letterSpacing: "0"
components:
  button:
    radius: "{rounded.md}"
    height: "{control.md}"
    paddingX: "{spacing.lg}"
    fontWeight: 600
  input:
    radius: "{rounded.md}"
    height: "{control.lg}"
    paddingX: "{spacing.lg}"
  card:
    radius: "{rounded.lg}"
    padding: "{spacing.lg}"
    border: "1px solid {colors.dark.surface-border}"
    background: "{colors.dark.bg2}"
  dialog:
    radius: "{rounded.lg}"
    padding: "{spacing.xl}"
---

# PawKemo Viewer Design System

## Overview

PawKemo Viewer は、投稿画像を主役に据えた編集的ギャラリー UI である。画面全体は温かみのあるニュートラルで構成し、アクセントは陶土色 (clay) の一種だけに絞る。余白と文字の階層で情報を整理し、装飾的な光やグラデーションに頼らない。

この仕様は 6 つの公式デザインシステムを参照し、1 つの規則へ統合したものである。

- **Apple Human Interface Guidelines**: 適合の基礎とする。階層 (Hierarchy)、明瞭さ (Clarity)、控えめな装飾 (Deference)、44 px 以上のタップ領域、セーフエリア、アクセシビリティを優先する。
- **Microsoft Fluent 2**: 意味トークンと 4 px ベースの間隔ランプ、面と境界の階層化。
- **Google Material 3**: コンパクト / ミディアム / 拡張の適応レイアウト、トーン付きサーフェス、状態レイヤー。
- **Atlassian Design System**: 8 px のリズムと余白の一貫性、密度と可読性のバランス。
- **IBM Carbon**: 2x グリッド、間隔トークン (2 / 4 / 8 / 12 / 16 / 24 / 32 / 40 / 48 / 64)、文字スケール。
- **Ant Design**: 操作部品の高さ (32 / 40 / 48)、24 カラムのグリッド思想、情報密度の高い画面での整列。

このファイルは AI エージェントと開発者が同じ視覚規則を共有するための正本である。YAML front matter のトークンは `src/styles.css` の CSS 変数と一致させ、`npm run check:design` が差分・生の px 指定・コントラスト比を検査する。画面や部品を追加するときは、この文書のトークンと規則を先に参照する。

## Colors

- **背景 (`bg`)**: アプリ全体の地。ダークは墨色、ライトは温かい紙色。
- **面 (`bg2`)**: カード、パネル、入力欄。背景より一段持ち上げる。
- **隆起 (`bg3`)**: ホバー、選択前の控えめな面、無効状態の下地。
- **文字 (`fg` / `fg2`)**: 主文字と補助文字。本文と背景のコントラスト比 4.5:1 以上を維持する。
- **アクセント (`accent`)**: 主要ボタン、選択状態、リンク、フォーカスリング。ダークでは明るい陶土色、ライトでは深い陶土色。
- **アクセント面 (`accent-surface`)**: 選択中のナビゲーションや情報バナー。彩度を抑えたアクセントの淡い面。
- **副アクセント (`accent2`)**: 補助的な状態表示だけに使う。主要操作には使わない。
- **危険 (`danger`)**: エラー、削除、拒否。面全体を赤く染めず、枠と文字で示す。
- **成功 (`success`) / 注意 (`warn`)**: 完了と注意喚起。アイコンや文字色に限定する。
- **境界 (`surface-border`)**: カードと区切り線のヘアライン。影より境界を優先する。

すべての文字色と主要な面の組み合わせは WCAG 2.2 AA (4.5:1) を満たす。`scripts/check-design.mjs` がダーク / ライト両方で検査する。

## Spacing

IBM Carbon の 2x グリッドを基準にした単一の間隔スケールだけを使う。別系統のスケールを混在させない。2 px はヘアラインとアイコンの光学調整だけに許す。

| トークン | 値 | 用途 |
|---|---|---|
| `--space-2xs` | 2 px | バッジ内側、光学調整 |
| `--space-xs` | 4 px | 密なギャップ、アイコン間 |
| `--space-sm` | 8 px | 関連要素の間隔、チップ内側 |
| `--space-md` | 12 px | カード内側、入力欄の左右 |
| `--space-lg` | 16 px | 標準の部品間隔、カード内側 |
| `--space-xl` | 24 px | セクション間、ページ余白 |
| `--space-2xl` | 32 px | ブロック間、広いページ余白 |
| `--space-3xl` | 40 px | 空状態、大きな区切り |
| `--space-4xl` | 48 px | 読み物ページの余白 |
| `--space-5xl` | 64 px | ヒーロー、下部ナビゲーションの逃げ幅 |

CSS の `gap` / `padding` / `margin` に生の px を書かない。`check:design` が違反を検出する。セーフエリアの `calc()` もこのトークンと `env()` を組み合わせる。

## Typography

見出しとラテン文字は同梱の DM Sans (可変ウェイト) を使い、日本語は端末のヒラギノ角ゴシック、Noto Sans JP、Yu Gothic UI、Meiryo にフォールバックする。外部フォント CDN は使わない (Tauri の CSP とオフライン動作を守るため)。

| トークン | 値 | 用途 |
|---|---|---|
| `--text-2xs` | 11 px | 最小キャプション、バッジ |
| `--text-xs` | 12 px | ラベル、メタ情報 |
| `--text-sm` | 13 px | ボタン、補助本文、コンパクト本文 |
| `--text-md` | 14 px | 標準本文、設定項目 |
| `--text-lg` | 16 px | 本文の強調、見出し |
| `--text-xl` | 18 px | セクション見出し |
| `--text-2xl` | 20 px | カード見出し、小見出し |
| `--text-3xl` | 24 px | ページ見出し |
| `--text-4xl` | 28 px | モバイルのページ見出し |
| `--text-5xl` | 32 px | デスクトップのページ見出し |
| `--text-6xl` | 40 px | 最大表示 |

行間は `--leading-tight` (1.2)、`--leading-snug` (1.35)、`--leading-normal` (1.5)、`--leading-relaxed` (1.65) の 4 段階。見出しは tight / snug、本文は relaxed、UI ラベルは snug を使う。`font-size` は生の px を書かずトークンを使う。

## Layout and Responsive

Apple HIG のサイズクラスと Material 3 の適応レイアウトを 4 つのブレークポイントへ統合する。

| 名前 | 幅 | レイアウト |
|---|---|---|
| compact | 0 - 767 px | 上部バー + 下部ナビゲーション、1 カラム、横スクロールなし |
| medium | 768 - 900 px | 左レール 204 px、コンテンツは 1 カラム |
| expanded | 901 px 以上 | 左レール 204 px、コンテンツ最大 1320 px |
| wide | 1000 px 以上 | ホームの検索パネルを 2 カラム化 |

余白とグリッドは 4 px の倍数で揃え、主要領域は 24 カラムのグリッドを 4 カラム単位で束ねる考え方に合わせる。投稿グリッドは `auto-fill` で流動的にし、ギャップは 16 px (compact は 8 px)、ページ余白は expanded で 32 px、compact で 16 / 12 px とする。読み物ページは最大 920 px。360 px 幅でも横スクロールを発生させない。

## Elevation and Shape

カードとパネルは `bg2` の面に `surface-border` の 1 px 枠を付ける。影は `--surface-shadow` (静止) と `--shadow-lift` (ホバー / モーダル) の 2 段階だけにし、ダークでは弱く、ライトでは薄くする。角丸は 6 / 10 / 14 px とピル (999 px) の 4 段階。同じ役割の部品は同じ角丸を使う。ガラス調のぼかしはトップバーとモーダルの背景だけに限定する。

## Components

- **Button**: 高さは `--control-md` (40 px) を標準とし、コンパクトな操作は `--control-sm` (32 px)、モバイルのタップ対象は `--control-lg` (44 px) 以上。主要操作は `accent` の塗りに `on-accent` の文字。フォーカス時は 2 px の `accent` リングを 3 px 外側に出す。
- **Input / Select**: 高さ `--control-lg` (44 px)、`bg2` の面に 1 px の境界線。フォーカスで境界線を `accent` に変え、3 px の薄い外周を付ける。プレースホルダは `fg2` と同程度の明度。
- **Navigation**: 選択中の項目は `accent-surface` の面と `accent` の文字で示す。左レールは medium / expanded で 204 px、compact では下部ナビゲーションを使う。アイコンだけのボタンにも `aria-label` を付ける。
- **Post card**: 画像を主役にし、カード全体を `surface-border` で囲む。ホバーでは境界線を `accent` 寄りにし、2 px だけ持ち上げる。情報部は `--space-md` の内側余白、表題は 2 行まで。
- **Post detail**: 表題カードは `--space-4xl` までの可変余白、本文は 1.65 の行間。ギャラリーは auto-fill、画像の周囲に 12 px の間隔。
- **Chip / Tab / Segmented**: ピル形のチップ、面で囲ったタブ。選択中は `accent-surface` と `accent` の組み合わせ。セグメントは高さ `--control-sm` 以上、ラベルは折り返さない。
- **Settings**: カテゴリー一覧は `surface-border` の枠内に行を並べ、選択中の行だけ `accent-surface`。各セクションは `--space-lg` から `--space-xl` の可変余白。
- **Dialog / Age gate**: 背景は暗い幕と弱いぼかし。本体は `bg2`、`rounded.lg`、`--space-xl` の内側余白、`--shadow-lift`。危険な操作の確定ボタンだけ `danger` を使う。
- **Status**: 成功は `success`、注意は `warn`、エラーは `danger` の文字と薄い面で示す。グラデーションや発光は使わない。

## Motion

遷移は 150 ms 前後、イージングは ease とする。ホバーでの移動量は 2 px 以下に抑える。`prefers-reduced-motion` ではすべてのアニメーションを無効にする。

## Accessibility

- 文字と背景のコントラスト比は 4.5:1 以上を保つ (Apple HIG / WCAG 2.2 AA)。
- フォーカスリングは `:focus-visible` で表示し、キーボード操作で追跡できるようにする。
- タップ対象は 44 px 以上を確保する (Apple HIG)。
- 画像には代替テキストを付け、アイコンだけのボタンには `aria-label` を付ける。
- 色だけで状態を伝えず、文字またはアイコンを併用する。

## Do and Don't

- Do: 新しい値を使う前に、このファイルと `src/styles.css` のトークンを再利用する。
- Do: 間隔は `--space-*`、文字は `--text-*` / `--leading-*`、角丸は `--radius-*`、操作部品は `--control-*` だけを使う。
- Do: ダークとライト、compact と expanded の両方で確認し、`npm run check:design` を通す。
- Do: 日本語の文章は UTF-8、Shift_JIS の文字範囲に収める。
- Don't: 紫からピンクへのグラデーションや発光する影を使わない。
- Don't: 外部フォントや CDN から CSS を読み込まない。
- Don't: 3 種類を超えるアクセント色や、役割の異なる角丸を混在させない。
- Don't: 間隔・文字サイズ・角丸に生の px を書き込まない。
- Don't: 色だけで状態を伝えたり、44 px 未満のタップ対象を作ったりしない。

## Token Sync

`DESIGN.md` の `colors.dark` と `colors.light` は `src/styles.css` の `:root` と `:root[data-theme="light"]` に対応する。`rounded` は `--radius-sm` / `--radius` / `--radius-lg` / `--radius-pill`、`spacing` は `--space-*`、`type.size` は `--text-*`、`type.leading` は `--leading-*`、`control` は `--control-*` に対応する。同期検査、CSS の生 px 検査、コントラスト比の検査は `scripts/check-design.mjs` が行い、`npm run build` から実行される。
