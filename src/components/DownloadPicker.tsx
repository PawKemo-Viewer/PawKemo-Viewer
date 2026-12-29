import type { Dispatch, SetStateAction } from "react"
import type { DownloadImage } from "../domain/download"
import { t } from "../i18n"

export interface DownloadPickerData {
  article: DownloadImage[]
  attachments: DownloadImage[]
  pages: string[]
}

export interface DownloadSources {
  article: boolean
  attachments: boolean
  external: boolean
}

interface DownloadPickerProps {
  picker: DownloadPickerData
  sources: DownloadSources
  setSources: Dispatch<SetStateAction<DownloadSources>>
  onStart: () => void
  onCancel: () => void
}

/** 一括保存の対象を選ぶチェックボックスと実行ボタン。 */
export function DownloadPicker({ picker, sources, setSources, onStart, onCancel }: DownloadPickerProps) {
  return (
    <div className="download-picker" role="group" aria-label={t("post.downloadPickTitle")}>
      <p className="small">{t("post.downloadPickTitle")}</p>
      <label>
        <input
          type="checkbox"
          checked={sources.article}
          disabled={picker.article.length === 0}
          onChange={(e) => setSources((current) => ({ ...current, article: e.target.checked }))}
        />
        {t("post.downloadSourceArticle", { n: picker.article.length })}
      </label>
      <label>
        <input
          type="checkbox"
          checked={sources.attachments}
          disabled={picker.attachments.length === 0}
          onChange={(e) => setSources((current) => ({ ...current, attachments: e.target.checked }))}
        />
        {t("post.downloadSourceAttachments", { n: picker.attachments.length })}
      </label>
      <label>
        <input
          type="checkbox"
          checked={sources.external}
          disabled={picker.pages.length === 0}
          onChange={(e) => setSources((current) => ({ ...current, external: e.target.checked }))}
        />
        {t("post.downloadSourceExternal", { n: picker.pages.length })}
      </label>
      <div className="creator-actions">
        <button className="btn" onClick={onStart}>
          {t("post.downloadStart")}
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>
          {t("common.close")}
        </button>
      </div>
    </div>
  )
}
