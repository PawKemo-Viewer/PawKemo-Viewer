import { globSync, readFileSync } from "node:fs"
import { basename } from "node:path"
import { parse } from "yaml"

function check(ok, path, message) {
  if (!ok) {
    console.error(path + ": " + message)
    process.exitCode = 1
  }
}

const rules = [
  ["src/pages/**/*.tsx", /^[A-Z][a-zA-Z0-9]*Page\.tsx$/],
  ["src/**/*.tsx", /^(?:main|[A-Z][a-zA-Z0-9]*)\.tsx$/],
  ["src-tauri/assets/*.js", /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.js$/],
  ["src/**/*.{ts,css}", /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.d)?\.(?:ts|css)$/],
  ["{scripts,tests}/**/*.{mjs,sh}", /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.test)?\.(?:mjs|sh)$/],
  ["{scripts,tests}/**/*.py", /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.py$/],
  ["src-tauri/{src,examples,plugins/*/src}/**/*.rs", /^[a-z][a-z0-9_]*\.rs$/],
  ["src-tauri/plugins/*/{android/src,ios}/**/*.{swift,kt}", /^[A-Z][a-zA-Z0-9]*\.(?:kt|swift)$/],
  [".github/workflows/*.{yml,yaml}", /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.yml$/],
]
for (const [glob, pattern] of rules) {
  for (const path of globSync(glob)) check(pattern.test(basename(path)), path, "Expected " + pattern)
}

const workflows = new Map()
const builds = []
const guide = readFileSync("docs/BUILD.md", "utf8")
const idPattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/
for (const path of globSync(".github/workflows/*.yml")) {
  const workflow = parse(readFileSync(path, "utf8"))
  const { name, jobs } = workflow
  check(/^(Build|Publish|Sync|Verify) [A-Za-z0-9 -]+$/.test(name), path, "Invalid workflow name")
  check(!workflows.has(name), path, "Duplicate workflow name")
  workflows.set(name, workflow)
  check(guide.includes("| " + name + " (`" + basename(path) + "`) |"), path, "Update docs/BUILD.md")
  const build = !!jobs.build
  const mode = build ? " - ${{ inputs.release == true && 'release' || 'debug' }}" : ""
  check(
    workflow["run-name"] === "${{ github.workflow }}" + mode + " - ${{ github.ref_name }}",
    path,
    "Invalid run-name",
  )
  if (build) builds.push(name)
  for (const key of Object.keys(workflow.on?.workflow_dispatch?.inputs ?? {})) {
    check(idPattern.test(key), path, "Invalid input: " + key)
  }
  const uploads = new Set()
  const downloads = []
  for (const [key, job] of Object.entries(jobs)) {
    check(idPattern.test(key), path, "Invalid job ID: " + key)
    for (const step of job.steps ?? []) {
      check(/^[A-Z][ -~]*$/.test(step.name ?? ""), path, "Use an English step name in " + key)
      if (step.id) check(idPattern.test(step.id), path, "Invalid step ID: " + step.id)
      if (step.uses?.startsWith("actions/upload-artifact@")) {
        const artifact = step.with.name
        check(artifact?.startsWith("PawKemoViewer-"), path, "Invalid artifact name")
        uploads.add(artifact)
      }
      if (step.uses?.startsWith("actions/download-artifact@")) downloads.push(step.with)
    }
  }
  for (const { name, pattern } of downloads) {
    check(
      name ? uploads.has(name) : pattern === "PawKemoViewer-*" && uploads.size > 0,
      path,
      "Artifact download does not match upload",
    )
  }
}

// Pages の workflow_run はファイル名ではなく表示名でビルドを識別する。
const triggers = workflows.get("Publish Pages")?.on.workflow_run?.workflows ?? []
check(
  triggers.length === builds.length && builds.every((name) => triggers.includes(name)),
  "pages.yml",
  "Expected workflow_run: " + builds.join(", "),
)
if (!process.exitCode) console.log("Naming checks passed: " + workflows.size + " workflows")
