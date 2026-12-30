import { useSyncExternalStore } from "react"
import { confirmAction } from "../confirm"
import { clearDownloadHistory, getDownloadHistory, subscribeDownloadHistory } from "../downloads/history"
import { t } from "../i18n"

export function DownloadHistory() {
  const history = useSyncExternalStore(subscribeDownloadHistory, getDownloadHistory)
  return (
    <section className="download-history" aria-labelledby="download-history-title">
      <div className="section-row">
        <h2 id="download-history-title">{t("download.history")}</h2>
        {history.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              if (await confirmAction({ message: t("download.clearHistoryConfirm"), danger: true }))
                clearDownloadHistory()
            }}
          >
            {t("common.clear")}
          </button>
        )}
      </div>
      {history.length === 0 ? (
        <p className="small">{t("download.historyEmpty")}</p>
      ) : (
        <ul className="download-history-list">
          {history.map((item, index) => (
            <li key={`${item.finishedAt}:${index}`}>
              <strong>{item.creator}</strong>
              <span className="small">
                {t(`download.source.${item.source}`)} · {new Date(item.finishedAt).toLocaleString()}
              </span>
              <span>{t(`download.result.${item.result}`, { saved: item.saved, failed: item.failed })}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
