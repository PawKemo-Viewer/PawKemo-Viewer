export const THUMBNAIL_CACHE_LIMITS = [100, 250, 500, 1000, 2000] as const

/** 端末に保存する設定。バックアップからは ageVerified を復元しない。 */
export interface Settings {
  sessionKey: string
  accountId: string
  theme: "dark" | "light"
  layoutMode: "auto" | "desktop" | "mobile"
  noImageMode: boolean
  thumbnailCacheLimit: number
  postViewMode: "grid" | "list"
  timeoutSecs: number
  proxyImages: boolean
  postFileListMode: boolean
  userAgentMode: "device" | "app" | "desktop"
  excludeFanboxCover: boolean
  excludeAiPosts: boolean
  developerToolsEnabled: boolean
  locale: string
  ageVerified: boolean
}

export function defaultSettings(): Settings {
  return {
    sessionKey: "",
    accountId: "",
    theme: "dark",
    layoutMode: "auto",
    noImageMode: false,
    thumbnailCacheLimit: 500,
    postViewMode: "grid",
    timeoutSecs: 30,
    proxyImages: false,
    postFileListMode: false,
    userAgentMode: "device",
    excludeFanboxCover: false,
    excludeAiPosts: false,
    developerToolsEnabled: false,
    locale: "ja",
    ageVerified: false,
  }
}

const LOCALE_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/

/** 検証できたフィールドだけを返す。不正な値や未知のキーは無視する。 */
export function validateSettingsPatch(value: unknown): Partial<Settings> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const source = value as Record<string, unknown>
  const patch: Partial<Settings> = {}
  if (typeof source.sessionKey === "string" && source.sessionKey.length <= 8192)
    patch.sessionKey = source.sessionKey
  if (typeof source.accountId === "string" && source.accountId.length <= 256)
    patch.accountId = source.accountId
  if (source.theme === "dark" || source.theme === "light") patch.theme = source.theme
  if (source.layoutMode === "auto" || source.layoutMode === "desktop" || source.layoutMode === "mobile")
    patch.layoutMode = source.layoutMode
  if (typeof source.noImageMode === "boolean") patch.noImageMode = source.noImageMode
  if (THUMBNAIL_CACHE_LIMITS.some((limit) => limit === source.thumbnailCacheLimit))
    patch.thumbnailCacheLimit = source.thumbnailCacheLimit as number
  if (source.postViewMode === "grid" || source.postViewMode === "list")
    patch.postViewMode = source.postViewMode
  if (
    typeof source.timeoutSecs === "number" &&
    Number.isFinite(source.timeoutSecs) &&
    source.timeoutSecs >= 1 &&
    source.timeoutSecs <= 300
  )
    patch.timeoutSecs = source.timeoutSecs
  if (typeof source.proxyImages === "boolean") patch.proxyImages = source.proxyImages
  if (typeof source.postFileListMode === "boolean") patch.postFileListMode = source.postFileListMode
  if (
    source.userAgentMode === "device" ||
    source.userAgentMode === "app" ||
    source.userAgentMode === "desktop"
  )
    patch.userAgentMode = source.userAgentMode
  if (typeof source.excludeFanboxCover === "boolean") patch.excludeFanboxCover = source.excludeFanboxCover
  if (typeof source.excludeAiPosts === "boolean") patch.excludeAiPosts = source.excludeAiPosts
  if (typeof source.developerToolsEnabled === "boolean")
    patch.developerToolsEnabled = source.developerToolsEnabled
  if (typeof source.locale === "string" && LOCALE_PATTERN.test(source.locale)) patch.locale = source.locale
  if (typeof source.ageVerified === "boolean") patch.ageVerified = source.ageVerified
  return patch
}

export function parseSettings(raw: string | null): Settings {
  const base = defaultSettings()
  if (!raw) return base
  try {
    return { ...base, ...validateSettingsPatch(JSON.parse(raw)) }
  } catch {
    return base
  }
}
