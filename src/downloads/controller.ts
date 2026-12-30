import { logInfo } from "../log"
import { getSettings } from "../api"
import type { DownloadOutcome } from "../domain/download"
import type { DownloadRequest } from "../platform/contracts"
import { getPlatformRuntime } from "../platform/runtime"
import { completeDownload, getDownloadStatus, reportDownloadProgress, startDownload } from "./status"

const pendingExternalSelections: Omit<DownloadRequest, "sessionKey">[] = []

export function observeDownloads() {
  const { downloads, externalPages } = getPlatformRuntime().services
  const stopProgress = downloads?.onProgress(({ done, total }) => {
    reportDownloadProgress(done, total)
  })
  const stopSelections = externalPages?.onImages((selection) => {
    if (
      !selection?.referer ||
      !selection.service ||
      !selection.creatorId ||
      !Array.isArray(selection.images) ||
      !selection.images.length
    )
      return
    pendingExternalSelections.push({
      creatorName: selection.creatorName ?? "",
      service: selection.service,
      creatorId: selection.creatorId,
      referer: selection.referer,
      imageReferer: selection.pageUrl || null,
      images: selection.images.map((url) => ({ url })),
      pages: [],
    })
    startNextExternalSelection()
  })
  return () => {
    stopProgress?.()
    stopSelections?.()
  }
}

function startNextExternalSelection() {
  if (getDownloadStatus().phase === "running") return
  const selection = pendingExternalSelections.shift()
  if (!selection) return
  void saveImages({
    ...selection,
    sessionKey: getSettings().sessionKey || null,
  })
}

/** Start one task. A null return means another task already owns the download service. */
export function saveImages(request: DownloadRequest): Promise<DownloadOutcome> | null {
  if (
    !startDownload(request.images.length, {
      creator: request.creatorName || `${request.service} / ${request.creatorId}`,
      source: request.imageReferer ? "external" : "post",
    })
  )
    return null
  return runDownload(request)
}

async function runDownload(request: DownloadRequest): Promise<DownloadOutcome> {
  const downloads = getPlatformRuntime().services.downloads
  let outcome: DownloadOutcome
  try {
    if (!downloads) throw new Error("Download service unavailable")
    const summary = await downloads.save(request)
    outcome = { kind: "finished", summary }
  } catch (error) {
    outcome = { kind: "error", reason: error instanceof Error ? error.message : String(error) }
  }
  completeDownload(outcome)
  if (outcome.kind === "finished") {
    const { saved, failed, skipped, cancelled } = outcome.summary
    logInfo(
      `画像ダウンロード saved=${saved} failed=${failed.length} skipped=${skipped} cancelled=${cancelled}`,
    )
  }
  startNextExternalSelection()
  return outcome
}

export async function cancelImageDownload(): Promise<void> {
  await getPlatformRuntime().services.downloads?.cancel()
}
