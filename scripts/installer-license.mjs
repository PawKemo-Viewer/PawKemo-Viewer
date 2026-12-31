import { mkdirSync, readFileSync, writeFileSync } from "node:fs"

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").trimEnd()
const terms = read("../src-tauri/installer-license.txt")
const license = read("../LICENSE")

// WiX interprets raw UTF-8 in an ANSI RTF document as Western text.
// RTF Unicode escapes use signed UTF-16 code units, including surrogate pairs.
const body = `${terms}\n\n${license}`
  .replace(/[\\{}]/g, "\\$&")
  // WiX adds its own paragraph for each physical line break.
  .replace(/\r?\n/g, "\\par ")
  .replace(/[^\x00-\x7f]/g, (unit) => `\\u${(unit.charCodeAt(0) << 16) >> 16}?`)

const output = new URL("../src-tauri/gen/", import.meta.url)
mkdirSync(output, { recursive: true })
const header = String.raw`{\rtf1\ansi\ansicpg932\deff0\deflang1041{\fonttbl{\f0\fnil\fcharset128 Meiryo;}}\uc1\f0\fs18 `
writeFileSync(new URL("installer-license.rtf", output), header + body + "}", "ascii")
