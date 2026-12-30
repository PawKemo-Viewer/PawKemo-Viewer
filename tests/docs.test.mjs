import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"

test("README and developer documentation link to existing local files", () => {
  const files = readdirSync("docs", { recursive: true })
    .filter((file) => file.endsWith(".md") && !file.startsWith(join("wiki", "/")))
    .map((file) => join("docs", file))
  for (const file of ["README.md", ...files]) {
    const text = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "")
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^(?:[a-z]+:|\/|\{\{)/i.test(target)) continue
      if (file === "README.md" && /^\.\.\/\.\.\/(actions|issues|releases|wiki)(\/|$)/.test(target)) continue
      assert.ok(existsSync(resolve(dirname(file), decodeURIComponent(target))), file + ": " + target)
    }
  }
})

test("Wiki renders repository links and preserves translation examples", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "pkv-wiki-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const generate = () =>
    spawnSync(process.execPath, ["scripts/sync-wiki.mjs", dir], {
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "example/viewer",
        REPOSITORY_DEFAULT_BRANCH: "trunk",
      },
    })
  writeFileSync(join(dir, "Build.md"), "stale")
  const run = generate()
  assert.equal(run.status, 0, run.stderr)
  assert.deepEqual(
    readdirSync(dir).sort(),
    readdirSync("docs/wiki")
      .filter((f) => f.endsWith(".md"))
      .sort(),
  )
  const read = (file) => readFileSync(join(dir, file), "utf8")
  assert.ok(read("Home.md").includes("https://github.com/example/viewer/releases/latest"))
  assert.ok(read("Languages.md").includes("/blob/trunk/src/locales/ja.json"))
  assert.ok(read("Languages.md").includes("{{path}}"))
  for (const file of readdirSync(dir)) assert.doesNotMatch(read(file), /最新の公開版[:：]\s*\**\d+\./)
})

test("Wiki rejects invalid links and variables before touching existing pages", (t) => {
  const root = mkdtempSync(join(tmpdir(), "pkv-invalid-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, "docs/wiki")
  mkdirSync(source, { recursive: true })
  const output = join(root, "out")
  mkdirSync(output)
  writeFileSync(join(output, "Build.md"), "preserve")
  for (const text of ["[missing](Absent)", "{{UNDEFINED_URL}}"]) {
    writeFileSync(join(source, "Home.md"), text)
    const result = spawnSync(process.execPath, [resolve("scripts/sync-wiki.mjs"), output], {
      cwd: root,
      encoding: "utf8",
    })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Home\.md:/)
    assert.deepEqual(readdirSync(output), ["Build.md"])
  }
})

test("dependency table and workflow inventory match the repository", () => {
  const packages = JSON.parse(readFileSync("package-lock.json", "utf8")).packages
  const notices = readFileSync("docs/LICENSES.md", "utf8")
  for (const name of Object.keys({ ...packages[""].dependencies, ...packages[""].devDependencies })) {
    const resolved = packages["node_modules/" + name]
    assert.ok(
      notices.includes("| `" + name + "` | " + resolved.version + " | " + resolved.license + " |"),
      name,
    )
  }
  const build = readFileSync("docs/BUILD.md", "utf8")
  for (const file of readdirSync(".github/workflows").filter((f) => /\.ya?ml$/.test(f))) {
    assert.ok(build.includes("`" + file + "`"), file)
  }
})
