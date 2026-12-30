import { formatDate } from "../format-date"
import { t } from "../i18n"
import type { PawRevision } from "../types"
import { Empty, ErrorBox, Spinner } from "./Feedback"

interface PostRevisionsProps {
  revisions: PawRevision[] | null
  error: unknown
  selectedRevisionId: number | null
  onSelect: (revisionId: number | null) => void
}

/** 投稿詳細の改訂履歴と版の選択。 */
export function PostRevisions({ revisions, error, selectedRevisionId, onSelect }: PostRevisionsProps) {
  const activeRevision = revisions?.find((revision) => revision.revision_id === selectedRevisionId)
  return (
    <div className="section">
      <div className="section-row">
        <h3>
          {t("post.revisions")}
          {revisions && revisions.length > 0 ? ` (${revisions.length})` : ""}
        </h3>
        {revisions && revisions.length > 0 && (
          <label className="revision-selector-label">
            <span className="small">{t("post.revisionSelect")}</span>
            <select
              className="revision-selector"
              value={String(activeRevision?.revision_id ?? "latest")}
              onChange={(event) => {
                const nextId = event.target.value === "latest" ? null : Number(event.target.value)
                onSelect(nextId === null || !Number.isFinite(nextId) ? null : nextId)
              }}
            >
              <option value="latest">{t("post.latestOption")}</option>
              {revisions.map((revision, index) => (
                <option key={revision.revision_id} value={String(revision.revision_id)}>
                  {t("post.oldOption", { i: index + 1 })} · {formatDate(revision.added)} ·{" "}
                  {revision.title || t("common.untitled")}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {revisions === null && <Spinner label={t("post.revisionsLoading")} />}
      {error !== null && error !== undefined && <ErrorBox error={error} />}
      {revisions && revisions.length === 0 && !error && <Empty text={t("post.noRevisions")} />}
      {revisions && revisions.length > 0 && <p className="small revision-hint">{t("post.revisionHint")}</p>}
    </div>
  )
}
