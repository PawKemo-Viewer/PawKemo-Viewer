#!/usr/bin/env node
// DESIGN.md のトークン、CSS 変数、コントラスト比、生 px 指定を検査する。
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const design = readFileSync(resolve(root, "DESIGN.md"), "utf8");
function readCss(directory) {
  let css = "";
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) css += readCss(path);
    else if (entry.name.endsWith(".css")) css += `\n${readFileSync(path, "utf8")}`;
  }
  return css;
}
const css = readCss(resolve(root, "src"));

const errors = [];
function fail(message) {
  errors.push(message);
}

const front = design.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
if (!front) {
  console.error("DESIGN check failed: DESIGN.md に YAML front matter がありません");
  process.exit(1);
}

const tokens = {
  colors: { dark: {}, light: {} },
  rounded: {},
  spacing: {},
  type: { size: {}, leading: {} },
  control: {},
};

let section = "";
let subsection = "";
let theme = "";
for (const line of front[1].split(/\r?\n/)) {
  const top = line.match(/^([a-z]+):\s*$/);
  if (top) {
    section = top[1];
    subsection = "";
    theme = "";
    continue;
  }
  if (section === "colors") {
    const themeLine = line.match(/^  (dark|light):\s*$/);
    if (themeLine) {
      theme = themeLine[1];
      continue;
    }
    const color = line.match(/^    "?([a-z0-9-]+)"?:\s+"(#[0-9A-Fa-f]{6})"\s*$/);
    if (color && theme) tokens.colors[theme][color[1]] = color[2].toUpperCase();
  } else if (section === "rounded") {
    const m = line.match(/^  "?([a-z0-9-]+)"?:\s+"([^"]+)"\s*$/);
    if (m) tokens.rounded[m[1]] = m[2];
  } else if (section === "spacing" || section === "control") {
    const m = line.match(/^  "?([a-z0-9-]+)"?:\s+"([^"]+)"\s*$/);
    if (m) tokens[section][m[1]] = m[2];
  } else if (section === "type") {
    const sub = line.match(/^  ([a-z]+):\s*$/);
    if (sub) {
      subsection = sub[1];
      continue;
    }
    const m = line.match(/^    "?([a-z0-9-]+)"?:\s+"([^"]+)"\s*$/);
    if (m && tokens.type[subsection]) tokens.type[subsection][m[1]] = m[2];
  }
}

if (Object.keys(tokens.colors.dark).length === 0 || Object.keys(tokens.colors.light).length === 0) {
  fail("colors.dark / colors.light のトークンを読めません");
}

function extractBlock(selectorPattern) {
  const match = css.match(selectorPattern);
  return match ? match[1] : null;
}

function declarations(block) {
  const map = {};
  if (!block) return map;
  const re = /--([a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const m of block.matchAll(re)) map[m[1]] = m[2].trim();
  return map;
}

const darkRoot = extractBlock(/(?:^|\r?\n):root\s*\{([\s\S]*?)\r?\n\}/);
const lightRoot = extractBlock(/(?:^|\r?\n):root\[data-theme="light"\]\s*\{([\s\S]*?)\r?\n\}/);
if (!darkRoot) fail("src/styles/ に :root ブロックがありません");

const darkCss = declarations(darkRoot);
const lightCss = { ...darkCss, ...declarations(lightRoot) };

function tokenValue(cssMap, name, expected, label) {
  const actual = cssMap[name];
  if (!actual) return fail(`${label} に --${name} がありません`);
  if (actual.trim().toUpperCase() !== expected.trim().toUpperCase()) {
    fail(`--${name} が DESIGN.md (${expected}) と CSS (${actual}) で一致しません`);
  }
}

for (const [name, expected] of Object.entries(tokens.colors.dark)) {
  tokenValue(darkCss, name, expected, ":root");
}
for (const [name, expected] of Object.entries(tokens.colors.light)) {
  tokenValue(lightCss, name, expected, "ライトテーマ");
}

const radiusVars = { sm: "radius-sm", md: "radius", lg: "radius-lg", pill: "radius-pill" };
for (const [name, expected] of Object.entries(tokens.rounded)) {
  const variable = radiusVars[name];
  if (!variable) {
    fail(`rounded.${name} の CSS 変数対応が未定義です`);
    continue;
  }
  tokenValue(darkCss, variable, expected, ":root");
}
for (const [name, expected] of Object.entries(tokens.spacing)) {
  tokenValue(darkCss, `space-${name}`, expected, ":root");
}
for (const [name, expected] of Object.entries(tokens.type.size)) {
  tokenValue(darkCss, `text-${name}`, expected, ":root");
}
for (const [name, expected] of Object.entries(tokens.type.leading)) {
  tokenValue(darkCss, `leading-${name}`, expected, ":root");
}
for (const [name, expected] of Object.entries(tokens.control)) {
  tokenValue(darkCss, `control-${name}`, expected, ":root");
}
if (Object.keys(tokens.spacing).length === 0) fail("spacing トークンが空です");
if (Object.keys(tokens.type.size).length === 0) fail("type.size トークンが空です");

// --- Contrast (WCAG 2.2 AA) ---
function luminance(hex) {
  const v = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const contrastPairs = [
  ["fg", "bg"],
  ["fg", "bg2"],
  ["fg2", "bg"],
  ["fg2", "bg2"],
  ["accent", "bg"],
  ["accent", "bg2"],
  ["on-accent", "accent"],
  ["danger", "bg2"],
  ["success", "bg2"],
  ["warn", "bg2"],
];
let contrastChecks = 0;
for (const themeName of ["dark", "light"]) {
  const c = tokens.colors[themeName];
  for (const [fgName, bgName] of contrastPairs) {
    if (!c[fgName] || !c[bgName]) continue;
    const ratio = contrast(c[fgName], c[bgName]);
    contrastChecks++;
    if (ratio < 4.5) {
      fail(`コントラスト不足 ${themeName}: ${fgName} on ${bgName} = ${ratio.toFixed(2)}:1 (4.5:1 以上が必要)`);
    }
  }
}

// --- CSS hygiene: no raw px in spacing / type / radius ---
const spacingProps =
  /([;{]\s*)(gap|row-gap|column-gap|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|font-size|border-radius)(\s*:\s*)([^;}]+)(?=[;}])/g;
let hygieneChecks = 0;
for (const m of css.matchAll(spacingProps)) {
  const prop = m[2];
  const value = m[4].trim();
  hygieneChecks++;
  const withoutEnv = value.replace(/env\([^)]*\)/g, "env()");
  if (/\d+(?:\.\d+)?px/.test(withoutEnv)) {
    fail(`生の px 指定 ${prop}: ${value} (トークン var(--...) を使ってください)`);
  }
}
for (const m of css.matchAll(/([;{]\s*)line-height(\s*:\s*)([^;}]+)(?=[;}])/g)) {
  const value = m[3].trim();
  hygieneChecks++;
  if (!value.startsWith("var(--") && !/^(1|normal|inherit|initial|unset)$/.test(value)) {
    fail(`line-height はトークンを使ってください: ${value}`);
  }
}

if (errors.length > 0) {
  for (const message of errors) console.error(`DESIGN check failed: ${message}`);
  process.exit(1);
}

console.log(
  `DESIGN check OK: colors dark=${Object.keys(tokens.colors.dark).length} light=${Object.keys(tokens.colors.light).length} spacing=${Object.keys(tokens.spacing).length} type=${Object.keys(tokens.type.size).length} radius=${Object.keys(tokens.rounded).length} contrast=${contrastChecks} hygiene=${hygieneChecks}`,
);
