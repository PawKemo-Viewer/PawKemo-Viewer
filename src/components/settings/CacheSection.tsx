import { t, type Locale } from "../../i18n"
import { THUMBNAIL_CACHE_LIMITS } from "../../post-thumbnail-cache"
import type { CreatorCacheInfo } from "../../db"
import { SettingsSection } from "./SettingsSection"
import { fmtBytes, fmtTs } from "./format"

interface CacheSectionProps {
  active: boolean
  thumbnailCacheLimit: number
  locale: Locale
  cache: CreatorCacheInfo | null
  iconCache: { count: number; bytes: number } | null
  onThumbnailCacheLimit: (limit: number) => void
  onClearCache: () => void
  onClearIconCache: () => void
}

export function CacheSection({
  active,
  thumbnailCacheLimit,
  locale,
  cache,
  iconCache,
  onThumbnailCacheLimit,
  onClearCache,
  onClearIconCache,
}: CacheSectionProps) {
  return (
    <SettingsSection id="cache" active={active} title={t("settings.storageTitle")}>
      <label className="setting-item">
        <span className="setting-text">
          <span>{t("settings.thumbnailCacheLimit")}</span>
          <small>{t("settings.thumbnailCacheLimitDesc")}</small>
        </span>
        <select
          className="locale-select"
          value={thumbnailCacheLimit}
          onChange={(event) => onThumbnailCacheLimit(Number(event.target.value))}
        >
          {THUMBNAIL_CACHE_LIMITS.map((limit) => (
            <option key={limit} value={limit}>
              {limit.toLocaleString(locale)}
            </option>
          ))}
        </select>
      </label>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.creatorIndex")}</span>
          <small>
            {cache
              ? `${cache.count.toLocaleString()} 件 · ${fmtBytes(cache.bytes)} · ${t("settings.lastFetched")} ${fmtTs(cache.fetchedAt)}`
              : t("common.loading")}
          </small>
        </div>
        <button className="btn" onClick={onClearCache}>
          {t("settings.clear")}
        </button>
      </div>
      <div className="setting-subsection">
        <div className="section-label">{t("settings.iconTitle")}</div>

        <div className="setting-item">
          <div className="setting-text">
            <span>{t("settings.creatorIcon")}</span>
            <small>
              {iconCache
                ? t("settings.iconInfo", {
                    count: iconCache.count.toLocaleString(),
                    size: fmtBytes(iconCache.bytes),
                  })
                : t("common.loading")}
            </small>
          </div>
          <button className="btn" onClick={onClearIconCache}>
            {t("settings.clear")}
          </button>
        </div>
      </div>
    </SettingsSection>
  )
}
