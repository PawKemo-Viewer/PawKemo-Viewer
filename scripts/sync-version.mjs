// Cargo.toml / Cargo.lock / package-lock.json のバージョンを package.json (単一情報源) から同期する。
// tauri.conf.json は "../package.json" を参照するため同期不要。
// `npm version <x.y.z>` の postversion フック、または手動実行で使う。
// `--check` は差分があれば終了コード 1 を返す (CI / npm run check から使う)。
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const check = process.argv.includes("--check")
const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Invalid version in package.json: ${version}`)
}

let failed = false

function report(label, changed, write) {
  if (!changed) {
    console.log(`${label} already at ${version}`)
    return
  }
  if (check) {
    console.error(`${label} version does not match package.json (${version})`)
    failed = true
    return
  }
  write()
  console.log(`${label} version -> ${version}`)
}

const cargoPath = join(root, "src-tauri", "Cargo.toml")
const cargoBefore = readFileSync(cargoPath, "utf8")
const cargoAfter = cargoBefore.replace(/^version = "[^"]+"/m, `version = "${version}"`)
report("Cargo.toml", cargoAfter !== cargoBefore, () => writeFileSync(cargoPath, cargoAfter))

const cargoLockPath = join(root, "src-tauri", "Cargo.lock")
try {
  const lockBefore = readFileSync(cargoLockPath, "utf8")
  const packagePattern = /(\[\[package\]\]\r?\nname = "pawkemoviewer"\r?\nversion = ")[^"]+(")/
  if (!packagePattern.test(lockBefore)) {
    throw new Error("pawkemoviewer package not found")
  }
  const lockAfter = lockBefore.replace(packagePattern, `$1${version}$2`)
  report("Cargo.lock", lockAfter !== lockBefore, () => writeFileSync(cargoLockPath, lockAfter))
} catch (error) {
  if (check) {
    console.error(`Cargo.lock version check failed: ${error.message}`)
    failed = true
  } else {
    console.warn(`Cargo.lock was not updated: ${error.message}`)
  }
}

const lockPath = join(root, "package-lock.json")
try {
  const lock = JSON.parse(readFileSync(lockPath, "utf8"))
  const rootPackage = lock.packages?.[""]
  const lockVersion = rootPackage?.version ?? lock.version
  report("package-lock.json", lockVersion !== version, () => {
    lock.version = version
    if (rootPackage) rootPackage.version = version
    writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n")
  })
} catch (error) {
  if (check) {
    console.error(`package-lock.json version check failed: ${error.message}`)
    failed = true
  } else {
    console.warn(`package-lock.json was not updated: ${error.message}`)
  }
}

if (failed) process.exitCode = 1
