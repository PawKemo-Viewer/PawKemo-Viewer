import { t } from "../i18n"
import { cancelImageDownload } from "../downloads/controller"
import type { DownloadOutcome } from "../domain/download"
import type { DownloadStatus } from "../downloads/status"
import { downloadFailureDetails, downloadResultMessage } from "./download-presentation"

export function PostDownloadFeedback({
  progress,
  result,
}: {
  progress: DownloadStatus
  result: DownloadOutcome | "empty" | null
}) {
  const message = result === "empty" ? t("post.downloadEmpty") : result && downloadResultMessage(result)
  const failures = result && result !== "empty" ? downloadFailureDetails(result) : []

  return (
    <>
      {progress.phase === "running" && (
        <div className="hint-row" role="status">
          <span>
            {progress.total > 0
              ? t("post.downloadProgress", { done: progress.done, total: progress.total })
              : t("common.loading")}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => void cancelImageDownload()}>
            {t("post.downloadCancel")}
          </button>
        </div>
      )}
      {message && (
        <div className="hint-row" role="status">
          {message}
        </div>
      )}
      {failures.length > 0 && (
        <ul className="download-failures small">
          {failures.map((failure, index) => (
            <li key={`${failure.host}-${index}`}>{t("post.downloadFailure", failure)}</li>
          ))}
        </ul>
      )}
    </>
  )
}
