// Use each platform's own release, not the newest tag across all platforms.
async function updateDownloads() {
  const metadata = new URL("../release.json", document.currentScript.src)
  const res = await fetch(metadata, { cache: "no-cache" })
  if (!res.ok) return
  const release = await res.json()
  const repo = release.repository_url
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repo)) return
  if (
    location.hostname.endsWith(".github.io") &&
    repo.toLowerCase() !==
      (
        "https://github.com/" +
        location.hostname.split(".")[0] +
        "/" +
        location.pathname.split("/")[1]
      ).toLowerCase()
  )
    return
  for (const link of document.querySelectorAll("[data-repository-path]"))
    link.href = repo + link.dataset.repositoryPath
  if (release.version) document.querySelector("[data-version]").textContent = release.version
  for (const link of document.querySelectorAll("[data-os]")) {
    const asset = release.assets?.[link.dataset.os]
    if (!asset?.release_url?.startsWith(repo + "/releases/tag/") || !asset.version) {
      link.href = repo + "/releases"
      continue
    }
    link.href = asset.release_url.replace("/releases/tag/", "/releases/download/") + "/" + link.dataset.file
    document.querySelector('[data-asset-version="' + link.dataset.os + '"]').textContent = asset.version
  }
}
updateDownloads().catch(() => {
  /* Static release links remain available offline. */
})
