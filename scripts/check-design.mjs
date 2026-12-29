#!/usr/bin/env node
// DESIGN.md のデザイントークンと src/styles.css の CSS 変数が一致するか検査する。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const design = readFileSync(resolve(root, "DESIGN.md"), "utf8");
const css = readFileSync(resolve(root, "src/styles.css"), "utf8");

function fail(message) {
  console.error(`DESIGN check failed: ${message}`);
  process.exit(1);
}

const front = design.match(/^---\n([\s\S]*?)\n---\n/);
if (!front) fail("DESIGN.md に YAML front matter がありません");

const lines = front[1].split(/\r?\n/);
const tokens = { dark: {}, light: {} };
const radiusTokens = {};
let section = "";
let theme = "";

for (const line of lines) {
  const top = line.match(/^([a-z]+):\s*$/);
  if (top) {
    section = top[1];
    theme = "";
    continue;
  }
  if (section === "colors") {
    const themeLine = line.match(/^  (dark|light):\s*$/);
    if (themeLine) {
      theme = themeLine[1];
      continue;
    }
    const color = line.match(/^    ([a-z0-9-]+):\s+"(#[0-9A-Fa-f]{6})"\s*$/);
    if (color && theme) tokens[theme][color[1]] = color[2].toUpperCase();
  } else if (section === "rounded") {
    const radius = line.match(/^  (sm|md|lg|pill):\s+"([^"]+)"\s*$/);
    if (radius) radiusTokens[radius[1]] = radius[2];
  }
}

if (Object.keys(tokens.dark).length === 0 || Object.keys(tokens.light).length === 0) {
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

const darkRoot = extractBlock(/(?:^|\n):root\s*\{([\s\S]*?)\n\}/);
const lightRoot = extractBlock(/(?:^|\n):root\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/);
if (!darkRoot) fail("src/styles.css に :root ブロックがありません");

const darkCss = declarations(darkRoot);
const lightCss = { ...darkCss, ...declarations(lightRoot) };

function normalizeHex(value) {
  return value.trim().toUpperCase();
}

for (const [name, expected] of Object.entries(tokens.dark)) {
  const actual = darkCss[name];
  if (!actual) fail(`:root に --${name} がありません`);
  if (normalizeHex(actual) !== expected) {
    fail(`--${name} が DESIGN.md (${expected}) と CSS (${actual}) で一致しません`);
  }
}

for (const [name, expected] of Object.entries(tokens.light)) {
  const actual = lightCss[name];
  if (!actual) fail(`ライトテーマに --${name} がありません`);
  if (normalizeHex(actual) !== expected) {
    fail(`ライトテーマの --${name} が DESIGN.md (${expected}) と CSS (${actual}) で一致しません`);
  }
}

const radiusVars = { sm: "radius-sm", md: "radius", lg: "radius-lg", pill: "radius-pill" };
for (const [name, expected] of Object.entries(radiusTokens)) {
  const variable = radiusVars[name];
  const actual = darkCss[variable];
  if (!actual) fail(`:root に --${variable} がありません`);
  if (actual !== expected) {
    fail(`--${variable} が DESIGN.md (${expected}) と CSS (${actual}) で一致しません`);
  }
}

console.log(
  `DESIGN check OK: colors dark=${Object.keys(tokens.dark).length} light=${Object.keys(tokens.light).length} radius=${Object.keys(radiusTokens).length}`,
);
