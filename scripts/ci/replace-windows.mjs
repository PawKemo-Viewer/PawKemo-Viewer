import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { appendFileSync, copyFileSync, readFileSync } from "node:fs"
import { join } from "node:path"

const { GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_STEP_SUMMARY, RUNNER_TEMP } = process.env
const tag = "pawkemoviewer-v" + JSON.parse(readFileSync("package.json")).version
const repo = "repos/" + GITHUB_REPOSITORY
const gh = (...args) =>
  execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  })
const api = (path) => JSON.parse(gh("api", repo + path))
const latest = () => api("/releases/latest")
const release = latest()
assert.equal(release.tag_name, tag)
assert.ok(!release.immutable && !release.draft && !release.prerelease)
const tagSha = api("/commits/" + tag).sha
function checkSource() {
  assert.equal(api("/commits/main").sha, GITHUB_SHA, "main advanced; rebuild before publishing")
  assert.equal(api("/commits/" + tag).sha, tagSha)
  assert.equal(latest().id, release.id)
}
checkSource()
assert.ok(
  ["ahead", "identical"].includes(
    gh("api", repo + "/compare/" + tagSha + "..." + GITHUB_SHA + "?per_page=1", "--jq", ".status").trim(),
  ),
)

const files = ["exe", "msi"].map((ext) => {
  const name = "PawKemoViewer." + ext
  const old = release.assets.find((a) => a.name === name)
  assert.ok(old?.digest && old.state === "uploaded", "Missing original " + name)
  const source = join("artifacts/PawKemoViewer-windows-latest", name)
  const data = readFileSync(source)
  assert.ok(
    data.length > 1024 &&
      data.subarray(0, ext === "exe" ? 2 : 8).toString("hex") ===
        (ext === "exe" ? "4d5a" : "d0cf11e0a1b11ae1"),
  )
  const digest = "sha256:" + createHash("sha256").update(data).digest("hex")
  const pending = name + ".pending"
  const backup = name + ".previous"
  assert.ok(
    !release.assets.some((a) => [pending, backup].includes(a.name)),
    "Inspect unfinished replacement: " + name,
  )
  const path = join(RUNNER_TEMP, pending)
  copyFileSync(source, path)
  return { name, old, digest, pending, backup, path }
})

const endpoint = (asset) => repo + "/releases/assets/" + asset.id
const remove = (asset) => gh("api", "-X", "DELETE", endpoint(asset))
const rename = (asset, name) => gh("api", "-X", "PATCH", endpoint(asset), "-f", "name=" + name, "--silent")
function verify(assets, file, name, id) {
  const asset = assets.find((a) => a.name === name)
  assert.ok(asset && asset.state === "uploaded" && asset.digest === file.digest, "Digest mismatch: " + name)
  if (id) assert.equal(asset.id, id)
  return asset
}
try {
  gh("release", "upload", tag, ...files.map((f) => f.path))
  const staged = latest().assets
  for (const f of files) {
    f.next = verify(staged, f, f.pending)
    assert.equal(staged.find((a) => a.name === f.name)?.id, f.old.id)
  }
  checkSource()
  // Keep both originals until both replacements have been verified under their final names.
  for (const f of files) {
    rename(f.old, f.backup)
    rename(f.next, f.name)
  }
  const published = latest().assets
  for (const f of files) verify(published, f, f.name, f.next.id)
} catch (error) {
  for (const f of files) {
    const current = api("/releases/" + release.id).assets
    if (!f.next) continue
    if (current.some((a) => a.id === f.next.id && a.name === f.name)) rename(f.next, f.pending)
    if (current.some((a) => a.id === f.old.id && a.name === f.backup)) rename(f.old, f.name)
  }
  const restored = api("/releases/" + release.id).assets
  for (const f of files) {
    assert.ok(
      restored.some((a) => a.id === f.old.id && a.name === f.name),
      "Inspect " + f.backup,
    )
  }
  for (const f of files) {
    const temp = restored.find((a) => a.name === f.pending && a.digest === f.digest)
    if (temp) remove(temp)
  }
  throw error
}
for (const f of files) {
  const result = [tag, GITHUB_SHA, f.name, f.old.digest, "->", f.digest].join(" ")
  console.log(result)
  appendFileSync(GITHUB_STEP_SUMMARY, result + "\n\n")
  remove(f.old)
}
