import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../src/", import.meta.url))

function walk(directory) {
  const files = []
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) files.push(...walk(path))
    else if (/\.(ts|tsx)$/.test(entry)) files.push(path)
  }
  return files
}

const modulePath = (path) => relative(root, path).split(sep).join("/")
const composition = "application/composition.ts"
const isPresentation = (path) => /^(pages\/|components\/|App\.tsx$|main\.tsx$)/.test(path)

function allows(from, to, specifier) {
  const isBare = !specifier.startsWith(".") && !specifier.startsWith("/")
  if (isBare) {
    // ドメインとアプリケーションは React / Tauri に依存しない。
    if (from.startsWith("domain/")) return false
    if ((from.startsWith("application/") && from !== composition) || from.startsWith("infrastructure/")) {
      return !/^(react(?:-dom)?|@tauri-apps\/|i18next|react-i18next)/.test(specifier)
    }
    return true
  }
  if (from.startsWith("domain/")) return to.startsWith("domain/")
  if (from.startsWith("application/") && from !== composition) {
    return (
      to.startsWith("domain/") || (to.startsWith("application/") && to !== composition) || to === "types.ts"
    )
  }
  if (from.startsWith("infrastructure/")) {
    if (isPresentation(to)) return false
    if (to.startsWith("application/")) return /^application\/[^/]+-repository\.ts$/.test(to)
  }
  if (from.startsWith("components/") && (to.startsWith("pages/") || to === "App.tsx" || to === "main.tsx"))
    return false
  if (from.startsWith("pages/") && (to.startsWith("pages/") || to === "App.tsx" || to === "main.tsx"))
    return false
  if (isPresentation(from) && to.startsWith("infrastructure/")) return false
  if (from.startsWith("downloads/")) {
    return (
      !isPresentation(to) && to !== "i18n.ts" && !/^(react(?:-dom)?(?:\/|$)|@tauri-apps\/)/.test(specifier)
    )
  }
  if (from.startsWith("platform/") && /^(application|infrastructure)\//.test(to)) return false
  return true
}

const specifierPatterns = [
  /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?["']([^"']+)["']/g,
  /\bexport\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
]

function importedSpecifiers(contents) {
  const found = new Set()
  for (const pattern of specifierPatterns) {
    for (const match of contents.matchAll(pattern)) found.add(match[1])
  }
  return found
}

function resolveRelative(fromFile, specifier) {
  if (!specifier.startsWith(".") && !specifier.startsWith("/")) return null
  const base = resolve(dirname(fromFile), specifier)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.json`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

const errors = []
for (const source of walk(root)) {
  const contents = readFileSync(source, "utf8")
  const from = modulePath(source)
  for (const name of importedSpecifiers(contents)) {
    const target = resolveRelative(source, name)
    const to = target ? modulePath(target) : name
    if (!allows(from, to, name)) errors.push(`${from} -> ${name} (${to})`)
  }
}

if (errors.length) {
  process.exitCode = 1
  console.error(`Invalid architecture imports:\n${errors.join("\n")}`)
} else {
  console.log("Architecture import boundaries passed")
}
