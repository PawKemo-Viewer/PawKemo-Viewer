import { t } from "../../i18n"
import { Toggle } from "../Toggle"
import { SettingsSection } from "./SettingsSection"

interface PostSectionProps {
  active: boolean
  postViewMode: "grid" | "list"
  postFileListMode: boolean
  excludeAiPosts: boolean
  excludeFanboxCover: boolean
  onPostViewMode: (value: "grid" | "list") => void
  onPostFileListMode: (value: boolean) => void
  onExcludeAiPosts: (value: boolean) => void
  onExcludeFanboxCover: (value: boolean) => void
}

export function PostSection({
  active,
  postViewMode,
  postFileListMode,
  excludeAiPosts,
  excludeFanboxCover,
  onPostViewMode,
  onPostFileListMode,
  onExcludeAiPosts,
  onExcludeFanboxCover,
}: PostSectionProps) {
  return (
    <SettingsSection id="post" active={active} title={t("settings.postTitle")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.postView")}</span>
          <small>{t("settings.postViewDesc")}</small>
        </div>
        <div className="segmented">
          <button
            className={`seg ${postViewMode === "grid" ? "seg-active" : ""}`}
            aria-pressed={postViewMode === "grid"}
            onClick={() => onPostViewMode("grid")}
          >
            {t("settings.gridBtn")}
          </button>
          <button
            className={`seg ${postViewMode === "list" ? "seg-active" : ""}`}
            aria-pressed={postViewMode === "list"}
            onClick={() => onPostViewMode("list")}
          >
            {t("settings.listBtn")}
          </button>
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.fileList")}</span>
          <small>{t("settings.fileListDesc")}</small>
        </div>
        <Toggle
          checked={postFileListMode}
          onChange={onPostFileListMode}
          label={t("settings.fileList")}
          onLabel={t("settings.fileListOn")}
          offLabel={t("settings.fileListOff")}
        />
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.excludeAiTitle")}</span>
          <small>{t("settings.excludeAiDesc")}</small>
        </div>
        <Toggle
          checked={excludeAiPosts}
          onChange={onExcludeAiPosts}
          label={t("settings.excludeAiTitle")}
          onLabel={t("settings.excludeAiOn")}
          offLabel={t("settings.excludeAiOff")}
        />
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.coverTitle")}</span>
          <small>{t("settings.coverDesc")}</small>
        </div>
        <Toggle
          checked={excludeFanboxCover}
          onChange={onExcludeFanboxCover}
          label={t("settings.coverTitle")}
          onLabel={t("settings.coverOn")}
          offLabel={t("settings.coverOff")}
        />
      </div>
    </SettingsSection>
  )
}
