import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { isAbsolute, join, relative } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { isValidPostContext } from "../src/domain/post-identity.ts"
import { normalizeFanboxSlug, originalPostReferer } from "../src/domain/post-referer.ts"
import { accountIdFromSession } from "../src/domain/session-account.ts"
import { stripSessionFromBackup } from "../src/domain/backup-secrets.ts"
import {
  classifyDownload,
  decodeDownloadHistory,
  DOWNLOAD_HISTORY_LIMIT,
} from "../src/domain/download-history.ts"
import { defaultSettings, parseSettings, validateSettingsPatch } from "../src/domain/settings.ts"
import { isSafeHttpUrl } from "../src/safe-url.ts"
import { isAllowedExternalPageUrl } from "../src/external-page-url.ts"

const context = { service: "fanbox", creatorId: "creator", postId: "post" }
const portable = JSON.parse(
  readFileSync(new URL("./fixtures/portable-contracts.json", import.meta.url), "utf8"),
)

test("download history keeps valid recent results and distinguishes cancellation", () => {
  for (const { json, expected } of portable.downloadHistory) {
    assert.deepEqual(decodeDownloadHistory(json), expected, json)
  }
  const record = portable.downloadHistory.find(({ expected }) => expected.length).expected[0]
  assert.equal(DOWNLOAD_HISTORY_LIMIT, portable.historyLimit)
  const rows = Array.from({ length: portable.historyLimit + 1 }, (_, finishedAt) => ({
    ...record,
    finishedAt,
  }))
  assert.deepEqual(decodeDownloadHistory(JSON.stringify(rows)), rows.slice(0, portable.historyLimit))
  for (const { failed, cancelled, expected } of portable.downloadResults) {
    assert.equal(classifyDownload(failed, cancelled), expected)
  }
  assert.equal(classifyDownload(0), "done")
})

test("external page URLs reject local and private destinations", () => {
  for (const allowed of [
    "https://www.fanbox.cc/@creator/posts/1",
    "http://192.0.2.10/page",
    "https://example.com/",
  ]) {
    assert.equal(isAllowedExternalPageUrl(allowed), true, allowed)
  }
  for (const blocked of [
    "http://localhost/",
    "http://app.localhost/",
    "http://printer.local/",
    "http://127.0.0.1/",
    "http://10.0.0.1/",
    "http://172.16.5.4/",
    "http://192.168.0.10/",
    "http://169.254.169.254/latest/meta-data",
    "http://0.0.0.0/",
    "http://[::1]/",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "not a url",
  ]) {
    assert.equal(isAllowedExternalPageUrl(blocked), false, blocked)
  }
})

test("post identity accepts supported services without changing persisted or encoded IDs", () => {
  assert.equal(isValidPostContext(context), true)
  assert.equal(isValidPostContext({ service: "patreon", creatorId: "42", postId: "123" }), true)
  assert.equal(isValidPostContext({ ...context, postId: "%2F" }), true)
  assert.equal(isValidPostContext({ ...context, postId: " id " }), true)
})

test("post identity rejects unsupported services and incomplete or ambiguous identifiers", () => {
  for (const service of ["", "FANBOX", "youtube"]) {
    assert.equal(isValidPostContext({ ...context, service }), false)
  }
  for (const value of ["", " ", "undefined", "null", "a/b", undefined, null, 123]) {
    assert.equal(isValidPostContext({ ...context, creatorId: value }), false)
    assert.equal(isValidPostContext({ ...context, postId: value }), false)
  }
})

test("original post referer uses the creator slug for FANBOX and the bare ID for Patreon", () => {
  for (const { service, postId, slug, expected } of portable.referers) {
    assert.equal(originalPostReferer(service, postId, slug), expected ?? undefined)
  }
})

test("fanbox slug normalization rejects values that cannot be a subdomain", () => {
  assert.equal(normalizeFanboxSlug(" tateha "), "tateha")
  assert.equal(normalizeFanboxSlug("@tateha"), "tateha")
  assert.equal(normalizeFanboxSlug("www"), "")
  assert.equal(normalizeFanboxSlug("tateha.fanbox.cc"), "")
  assert.equal(normalizeFanboxSlug("a/b"), "")
  assert.equal(normalizeFanboxSlug(undefined), "")
})

test("session account decodes the account_id embedded in the session cookie", () => {
  // {"_permanent":true,"account_id":558155}
  const token = "eyJfcGVybWFuZW50Ijp0cnVlLCJhY2NvdW50X2lkIjo1NTgxNTV9.av23Tw.1-signature"
  assert.equal(accountIdFromSession(token), "558155")
  assert.equal(accountIdFromSession("eyJhY2NvdW50X2lkIjoiIDQyICJ9.x.y"), "42")
  assert.equal(accountIdFromSession("eyJhY2NvdW50X2lkIjo3fQ"), "7")
})

test("session account returns null when the payload has no usable account_id", () => {
  for (const value of [
    "",
    "not-a-session",
    "e30.x.y", // {}
    "eyJhY2NvdW50X2lkIjoiIn0.x.y", // 遨ｺ譁・ｭ・
    "eyJhY2NvdW50X2lkIjpudWxsfQ.x.y", // null
    "!!!.x.y",
    "eyJfcGVybWFuZW50Ijp0cnVlfQ.x.y", // account_id 縺ｪ縺・
  ]) {
    assert.equal(accountIdFromSession(value), null)
  }
})

test("safe url accepts http and https and rejects other schemes", () => {
  assert.equal(isSafeHttpUrl("https://example.com/a.png"), true)
  assert.equal(isSafeHttpUrl("http://example.com/a.png"), true)
  assert.equal(isSafeHttpUrl("//example.com/a.png"), true)
  for (const value of [
    "javascript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "vbscript:msgbox(1)",
    "",
  ]) {
    assert.equal(isSafeHttpUrl(value), false, value)
  }
})

test("backup clipboard copy removes the session key only", () => {
  const json = JSON.stringify({ settings: { sessionKey: "secret", theme: "dark" }, follows: [] })
  const stripped = JSON.parse(stripSessionFromBackup(json))
  assert.equal(stripped.settings.sessionKey, undefined)
  assert.equal(stripped.settings.theme, "dark")
  assert.equal(stripSessionFromBackup("not json"), "not json")
  assert.equal(stripSessionFromBackup(JSON.stringify({ follows: [] })), JSON.stringify({ follows: [] }))
})

test("domain compiles with ES2022 alone and resolves only domain and standard library files", () => {
  const root = fileURLToPath(new URL("../src/domain/", import.meta.url))
  const sources = []
  const walk = (directory) => {
    for (const entry of readdirSync(directory)) {
      const path = join(directory, entry)
      if (statSync(path).isDirectory()) walk(path)
      else if (path.endsWith(".ts")) sources.push(path)
    }
  }
  walk(root)
  assert.ok(sources.length > 0)
  const temporary = mkdtempSync(join(tmpdir(), "pawkemo-domain-"))
  try {
    const config = join(temporary, "tsconfig.json")
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          lib: ["ES2022"],
          module: "ESNext",
          moduleResolution: "Bundler",
          types: [],
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        files: sources.map((path) => path.replaceAll("\\", "/")),
      }),
    )
    const tsc = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url))
    const output = execFileSync(process.execPath, [tsc, "-p", config, "--listFiles"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
    const files = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.includes("node_modules"))
    assert.ok(files.length > 0)
    for (const file of files) {
      const path = relative(root, file)
      assert.ok(!isAbsolute(path) && path.split(/[\\/]/)[0] !== "..", file)
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})

test("settings validation keeps valid fields and ignores broken values", () => {
  assert.deepEqual(parseSettings(null), defaultSettings())
  assert.deepEqual(parseSettings("not json"), defaultSettings())
  assert.deepEqual(parseSettings("[]"), defaultSettings())
  assert.deepEqual(parseSettings(JSON.stringify({ theme: "light", timeoutSecs: 0, unknown: true })), {
    ...defaultSettings(),
    theme: "light",
  })
  const patch = validateSettingsPatch({
    accountId: "42",
    userAgentMode: "app",
    thumbnailCacheLimit: 1000,
    locale: "en-US",
    ageVerified: true,
    theme: "neon",
    timeoutSecs: 301,
    sessionKey: "x".repeat(8193),
  })
  assert.deepEqual(patch, {
    accountId: "42",
    userAgentMode: "app",
    thumbnailCacheLimit: 1000,
    locale: "en-US",
    ageVerified: true,
  })
})
