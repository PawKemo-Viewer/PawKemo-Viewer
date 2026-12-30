import { getApplication } from "../application/composition"
import { confirmAction } from "../confirm"
import { useEffect, useRef, useState } from "react"
import { getSettings, updateSettings, api, apiStatus, SETTINGS_CHANGED_EVENT } from "../api"
import { getThumbnailCacheLimit, trimThumbnailCache } from "../post-thumbnail-cache"
import { clearCreatorCache, creatorCacheInfo, type CreatorCacheInfo } from "../db"
import { getLogEntries, clearLog, formatLog, logInfo } from "../log"
import { DEBUG_DIAG } from "../build-flags"
import { navigate, goBack } from "../router"
import type { LayoutMode, ResolvedLayout } from "../platform/environment"
import { getSettingsGroups, SettingsNavigation } from "../components/SettingsNavigation"
import { applyBackup, buildBackup, MAX_BACKUP_BYTES } from "../backup"
import { stripSessionFromBackup } from "../domain/backup-secrets"
import { clearIconCache, creatorIconInfo } from "../icons"
import { t, loadLocale, availableLocales, secondaryLocaleFolder, type Locale, type LocaleInfo } from "../i18n"
import { getPlatformRuntime } from "../platform/runtime"
import { applyHttpUserAgent, type UserAgentMode } from "../http-user-agent"
import { AccountSection, type LoginStatus } from "../components/settings/AccountSection"
import { DisplaySection } from "../components/settings/DisplaySection"
import { LanguageSection } from "../components/settings/LanguageSection"
import { PostSection } from "../components/settings/PostSection"
import { ConnectionSection } from "../components/settings/ConnectionSection"
import { DataSection } from "../components/settings/DataSection"
import { CacheSection } from "../components/settings/CacheSection"
import { InfoSection } from "../components/settings/InfoSection"
import { DiagnosticsSection } from "../components/settings/DiagnosticsSection"

export function SettingsPage({ layout, section }: { layout: ResolvedLayout; section: string | null }) {
  const s = getSettings()
  const [thumbnailCacheLimit, setThumbnailCacheLimit] = useState(getThumbnailCacheLimit)
  const { descriptor: platform, services } = getPlatformRuntime()
  const appDirectory = services.userFiles?.appDirectory
  const mobileFolderLabel = t(platform.os === "ios" ? "settings.appFilesIos" : "settings.appFilesAndroid")
  const secondaryFolder = secondaryLocaleFolder()
  const folderLabel =
    secondaryFolder && platform.isNative && platform.os === "ios"
      ? t("settings.localeFolderIos")
      : secondaryFolder.replace(/^.*\/(Android\/data\/)/, "$1")

  const [theme, setTheme] = useState<"dark" | "light">(s.theme)
  const [layoutMode, setLayoutModeState] = useState(s.layoutMode || "auto")
  const [noImageMode, setNoImageModeState] = useState<boolean>(s.noImageMode || false)
  const [proxyImages, setProxyImagesState] = useState<boolean>(s.proxyImages || false)
  const [postFileListMode, setPostFileListModeState] = useState<boolean>(s.postFileListMode || false)
  const [excludeFanboxCover, setExcludeFanboxCoverState] = useState<boolean>(s.excludeFanboxCover || false)
  const [excludeAiPosts, setExcludeAiPostsState] = useState<boolean>(s.excludeAiPosts || false)
  const [locale, setLocaleState] = useState<Locale>(s.locale || "ja")
  const [iconCache, setIconCache] = useState<{ count: number; bytes: number } | null>(null)
  const [postViewMode, setPostViewModeState] = useState<"grid" | "list">(s.postViewMode || "grid")
  const [loginStatus, setLoginStatus] = useState<LoginStatus>(s.sessionKey ? "checking" : "loggedOut")
  const [developerToolsEnabled, setDeveloperToolsEnabled] = useState(s.developerToolsEnabled || false)
  const [version, setVersion] = useState<string>("")
  const [appVersion, setAppVersion] = useState<string>("")
  const [cache, setCache] = useState<CreatorCacheInfo | null>(null)
  const [logText, setLogText] = useState<string | null>(null)
  const [logResult, setLogResult] = useState<string | null>(null)
  const [timeoutSecs, setTimeoutSecsState] = useState<number>(s.timeoutSecs || 30)
  const [userAgentMode, setUserAgentModeState] = useState<UserAgentMode>(s.userAgentMode || "device")
  const [backupResult, setBackupResult] = useState<string | null>(null)
  const [backupPaste, setBackupPaste] = useState("")
  const [showBackupPaste, setShowBackupPaste] = useState(false)
  const [localeList, setLocaleList] = useState<LocaleInfo[]>(() => availableLocales())
  const [filePickerBusy, setFilePickerBusy] = useState(false)
  const [localeFolderResult, setLocaleFolderResult] = useState<string | null>(null)

  useEffect(() => {
    const versionRequest = services.nativeApp?.version()
    if (versionRequest)
      versionRequest.then(setAppVersion).catch(() => setAppVersion(t("settings.loadFailed")))
    else setAppVersion(t("settings.loadFailed"))
    creatorCacheInfo()
      .then(setCache)
      .catch(() => setCache(null))
    creatorIconInfo()
      .then(setIconCache)
      .catch(() => setIconCache(null))
  }, [services.nativeApp])

  // 保存済みセッションを検証し、セッション変更後も表示を更新する。
  useEffect(() => {
    let active = true
    let lastSessionKey = getSettings().sessionKey
    const verifySession = (force = false) => {
      const sessionKey = getSettings().sessionKey
      if (!force && sessionKey === lastSessionKey) return
      lastSessionKey = sessionKey
      if (!sessionKey) {
        setLoginStatus("loggedOut")
        return
      }
      setLoginStatus("checking")
      api
        .accountFavorites("artist", sessionKey, false)
        .then(() => {
          if (active && getSettings().sessionKey === sessionKey) setLoginStatus("loggedIn")
        })
        .catch((e) => {
          if (!active || getSettings().sessionKey !== sessionKey) return
          setLoginStatus(apiStatus(e) === 401 ? "loggedOut" : "unknown")
        })
    }
    verifySession(true)
    const onSettingsChanged = () => verifySession()
    window.addEventListener(SETTINGS_CHANGED_EVENT, onSettingsChanged)
    return () => {
      active = false
      window.removeEventListener(SETTINGS_CHANGED_EVENT, onSettingsChanged)
    }
  }, [])

  const applyTheme = (value: "dark" | "light") => {
    setTheme(value)
    updateSettings({ theme: value })
    document.documentElement.dataset.theme = value
  }

  const applyLayoutMode = (lm: LayoutMode) => {
    setLayoutModeState(lm)
    updateSettings({ layoutMode: lm })
  }

  const applyPostViewMode = (vm: "grid" | "list") => {
    setPostViewModeState(vm)
    updateSettings({ postViewMode: vm })
  }

  const toggleNoImageMode = (val: boolean) => {
    setNoImageModeState(val)
    updateSettings({ noImageMode: val })
  }

  const togglePostFileListMode = (val: boolean) => {
    setPostFileListModeState(val)
    updateSettings({ postFileListMode: val })
  }

  const toggleExcludeFanboxCover = (val: boolean) => {
    setExcludeFanboxCoverState(val)
    updateSettings({ excludeFanboxCover: val })
  }

  const toggleExcludeAiPosts = (val: boolean) => {
    setExcludeAiPostsState(val)
    updateSettings({ excludeAiPosts: val })
  }

  // 言語ファイルを読み込んでから設定に保存する。
  // 読込失敗時は loadLocale() が日本語へフォールバックするため、
  // その結果を state と設定に反映する (存在しない言語が残らない)。
  const applyLocale = async (value: Locale) => {
    const applied = await loadLocale(value)
    setLocaleState(applied)
    updateSettings({ locale: applied })
  }

  const reloadLocales = async () => {
    await getApplication().refreshLocales()
    setLocaleList(availableLocales())
    // 外部の ja.json 等を反映させるため、現在の言語を読み直す
    await applyLocale(locale)
  }

  const syncLocaleFolder = async () => {
    if (filePickerBusy) return
    setFilePickerBusy(true)
    setLocaleFolderResult(null)
    try {
      let exported = false
      try {
        exported = await getApplication().exportLocaleToFolder(locale)
      } finally {
        await reloadLocales()
      }
      setLocaleFolderResult(t(exported ? "settings.localeFolderExported" : "settings.localeFolderUpdated"))
    } catch (error) {
      setLocaleFolderResult(
        t("settings.failedMsg", { msg: error instanceof Error ? error.message : String(error) }),
      )
    } finally {
      setFilePickerBusy(false)
    }
  }

  const doClearIconCache = async () => {
    await clearIconCache()
    setIconCache(await creatorIconInfo().catch(() => null))
    logInfo("クリエイターアイコンのキャッシュを消去しました")
  }

  const toggleProxyImages = (val: boolean) => {
    setProxyImagesState(val)
    updateSettings({ proxyImages: val })
    // 表示中の URL は設定反映済みなので、リロードして新しい URL 形式を適用する
    setTimeout(() => window.location.reload(), 300)
  }

  const applyTimeoutSecs = (v: number) => {
    setTimeoutSecsState(v)
    updateSettings({ timeoutSecs: v })
  }

  const applyUserAgentMode = (mode: UserAgentMode) => {
    setUserAgentModeState(mode)
    updateSettings({ userAgentMode: mode })
    void applyHttpUserAgent()
  }

  const applyThumbnailCacheLimit = (limit: number) => {
    updateSettings({ thumbnailCacheLimit: limit })
    setThumbnailCacheLimit(limit)
    void trimThumbnailCache()
  }

  const applyDeveloperTools = (next: boolean) => {
    setDeveloperToolsEnabled(next)
    updateSettings({ developerToolsEnabled: next })
    if (!next) {
      setLogText(null)
      setLogResult(null)
    }
  }

  const describeExportPath = (path: string, inAppFolder: boolean) => {
    if (!inAppFolder) return path
    return platform.os === "ios"
      ? `${mobileFolderLabel} / ${path}`
      : path.replace(/^.*\/(Android\/data\/)/, "$1")
  }

  const saveUserFile = async (
    purpose: "backup" | "log",
    filename: string,
    text: string,
    chooseLocation: boolean,
  ) => {
    if (appDirectory && !chooseLocation) return appDirectory.save(purpose, filename, text)
    if (services.userFiles) return services.userFiles.save(purpose, filename, text)
    if (!services.files) throw new Error("File export service unavailable")
    return { kind: "saved" as const, path: await services.files.exportText(filename, text) }
  }

  const doExportBackup = async (chooseLocation = false) => {
    if (filePickerBusy) return
    setFilePickerBusy(true)
    setBackupResult(null)
    try {
      const json = await buildBackup()
      if (new TextEncoder().encode(json).length > MAX_BACKUP_BYTES) {
        throw new Error(t("settings.backupTooLarge"))
      }
      const result = await saveUserFile("backup", "pawkemoviewer-backup.json", json, chooseLocation)
      if (result.kind === "cancelled") return

      let clip = ""
      try {
        // sessionKey は資格情報なのでクリップボードへは渡さない
        if (await services.clipboard?.writeText(stripSessionFromBackup(json))) clip = t("settings.clipCopied")
      } catch {
        /* ファイル保存の結果を優先する */
      }
      setBackupResult(
        result.path
          ? t("settings.exported", {
              path: describeExportPath(result.path, Boolean(appDirectory && !chooseLocation)),
              clip,
            })
          : t("settings.backupSaved", { clip }),
      )
      logInfo("バックアップを書き出しました")
    } catch (e) {
      setBackupResult(t("settings.exportFailed", { msg: e instanceof Error ? e.message : String(e) }))
    } finally {
      setFilePickerBusy(false)
    }
  }

  const doImportBackupFile = async (file?: File, fromAppFolder = false) => {
    if (filePickerBusy || (!file && !services.userFiles)) return
    setFilePickerBusy(true)
    setBackupResult(null)
    try {
      if (file) {
        if (file.size > MAX_BACKUP_BYTES) throw new Error(t("settings.backupTooLarge"))
        await doImport(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()))
      } else {
        const result = fromAppFolder
          ? await appDirectory?.openBackup()
          : await services.userFiles?.open("backup")
        if (result?.kind === "missing") setBackupResult(t("settings.backupMissing"))
        if (result?.kind === "selected") await doImport(result.json)
      }
    } catch (e) {
      setBackupResult(t("settings.importFailed", { msg: e instanceof Error ? e.message : String(e) }))
    } finally {
      setFilePickerBusy(false)
    }
  }

  const doImportFromClipboard = async () => {
    const text = await getPlatformRuntime().services.clipboard?.readText()
    if (!text) {
      setBackupResult(t("settings.clipEmpty"))
      return
    }
    await doImport(text)
  }

  const doImport = async (text: string) => {
    if (!(await confirmAction({ message: t("settings.importConfirm"), danger: true }))) return
    try {
      const r = await applyBackup(text)
      setBackupResult(
        t("settings.imported", {
          follows: r.follows,
          seen: r.seen,
          settings: r.settings ? t("settings.settingsApplied") : t("settings.settingsUnchanged"),
        }),
      )
      logInfo("バックアップを読み込みました")
      // フォロー数表示を即反映させるため再読み込み
      setTimeout(() => window.location.reload(), 900)
    } catch (e) {
      setBackupResult(t("settings.importFailed", { msg: e instanceof Error ? e.message : String(e) }))
    }
  }

  const doImportPaste = () => {
    void doImport(backupPaste)
    setShowBackupPaste(false)
    setBackupPaste("")
  }

  const doClearCache = async () => {
    await clearCreatorCache()
    setCache({ count: 0, bytes: 0, fetchedAt: undefined })
    logInfo("クリエイターキャッシュを消去しました")
  }

  const showLog = () => setLogText(formatLog() || t("settings.noLog"))

  const clearLogView = () => {
    clearLog()
    setLogText(null)
    setLogResult(t("settings.logCleared"))
  }

  const exportLog = async (chooseLocation = false) => {
    if (filePickerBusy) return
    setFilePickerBusy(true)
    setLogResult(null)
    try {
      const result = await saveUserFile("log", "pawkemoviewer-log.txt", formatLog(), chooseLocation)
      if (result.kind === "saved") {
        setLogResult(
          result.path
            ? t("settings.exported", {
                path: describeExportPath(result.path, Boolean(appDirectory && !chooseLocation)),
                clip: "",
              })
            : t("settings.logSaved"),
        )
      }
    } catch (e) {
      setLogResult(t("settings.exportFailed", { msg: e instanceof Error ? e.message : String(e) }))
    } finally {
      setFilePickerBusy(false)
    }
  }

  const showVersion = async () => {
    try {
      setVersion(await api.version())
    } catch {
      setVersion(t("settings.loadFailed"))
    }
  }

  const showDiagnostics = DEBUG_DIAG || developerToolsEnabled
  const logCount = showDiagnostics ? getLogEntries().length : 0

  const groups = getSettingsGroups(showDiagnostics)
  const mobile = layout === "mobile"
  const validSection = groups.some(({ items }) => items.some(([id]) => id === section)) ? section : null
  const activeSection = validSection ?? (mobile ? null : "display")
  const previousMobileSection = useRef<string | null>(null)

  useEffect(() => {
    if (!mobile) {
      previousMobileSection.current = null
      return
    }
    const previous = previousMobileSection.current
    previousMobileSection.current = activeSection
    if (!activeSection && !previous) return
    window.scrollTo(0, 0)
    const focusId = activeSection ? `settings-${activeSection}` : `settings-link-${previous}`
    document.getElementById(focusId)?.focus({ preventScroll: Boolean(activeSection) })
  }, [mobile, activeSection])

  return (
    <div className="page settings">
      <h1 className="page-title">{t("settings.title")}</h1>
      {mobile && activeSection && (
        <button
          className="btn btn-ghost settings-back"
          onClick={() => {
            goBack("/settings", "/settings")
            window.scrollTo(0, 0)
          }}
        >
          <span aria-hidden="true">←</span> {t("settings.sections")}
        </button>
      )}
      <div className="settings-layout">
        {(!mobile || !activeSection) && (
          <SettingsNavigation
            groups={groups}
            activeSection={activeSection}
            onSelect={(id) => {
              navigate("/settings?section=" + id, !mobile && validSection !== null)
              window.scrollTo(0, 0)
            }}
          />
        )}
        <div className="settings-panels" hidden={!activeSection}>
          <AccountSection
            active={activeSection === "account"}
            sessionKey={s.sessionKey}
            accountId={s.accountId}
            loginStatus={loginStatus}
          />
          <DisplaySection
            active={activeSection === "display"}
            theme={theme}
            layoutMode={layoutMode}
            onTheme={applyTheme}
            onLayoutMode={applyLayoutMode}
          />
          <LanguageSection
            active={activeSection === "language"}
            locale={locale}
            localeList={localeList}
            folderLabel={folderLabel}
            filePickerBusy={filePickerBusy}
            result={localeFolderResult}
            onLocale={(value) => void applyLocale(value)}
            onSyncFolder={() => void syncLocaleFolder()}
          />
          <PostSection
            active={activeSection === "post"}
            postViewMode={postViewMode}
            postFileListMode={postFileListMode}
            excludeAiPosts={excludeAiPosts}
            excludeFanboxCover={excludeFanboxCover}
            onPostViewMode={applyPostViewMode}
            onPostFileListMode={togglePostFileListMode}
            onExcludeAiPosts={toggleExcludeAiPosts}
            onExcludeFanboxCover={toggleExcludeFanboxCover}
          />
          <ConnectionSection
            active={activeSection === "connection"}
            noImageMode={noImageMode}
            proxyImages={proxyImages}
            userAgentMode={userAgentMode}
            timeoutSecs={timeoutSecs}
            onNoImageMode={toggleNoImageMode}
            onProxyImages={toggleProxyImages}
            onUserAgentMode={applyUserAgentMode}
            onTimeoutSecs={applyTimeoutSecs}
          />
          <DataSection
            active={activeSection === "data"}
            appDirectory={appDirectory}
            mobileFolderLabel={mobileFolderLabel}
            hasUserFiles={Boolean(services.userFiles)}
            filePickerBusy={filePickerBusy}
            backupResult={backupResult}
            backupPaste={backupPaste}
            showBackupPaste={showBackupPaste}
            onExportBackup={(chooseLocation) => void doExportBackup(chooseLocation)}
            onImportBackupFile={(file, fromAppFolder) => void doImportBackupFile(file, fromAppFolder)}
            onImportFromClipboard={() => void doImportFromClipboard()}
            onTogglePaste={() => setShowBackupPaste((v) => !v)}
            onChangePaste={setBackupPaste}
            onImportPaste={doImportPaste}
          />
          <CacheSection
            active={activeSection === "cache"}
            thumbnailCacheLimit={thumbnailCacheLimit}
            locale={locale}
            cache={cache}
            iconCache={iconCache}
            onThumbnailCacheLimit={applyThumbnailCacheLimit}
            onClearCache={() => void doClearCache()}
            onClearIconCache={() => void doClearIconCache()}
          />
          <InfoSection
            active={activeSection === "info"}
            version={version}
            appVersion={appVersion}
            developerToolsEnabled={developerToolsEnabled}
            onShowVersion={() => void showVersion()}
            onDeveloperToolsChange={applyDeveloperTools}
            onResetAge={() => updateSettings({ ageVerified: false })}
          />
          {showDiagnostics && (
            <DiagnosticsSection
              active={activeSection === "diagnostics"}
              logText={logText}
              logResult={logResult}
              logCount={logCount}
              appDirectory={appDirectory}
              mobileFolderLabel={mobileFolderLabel}
              filePickerBusy={filePickerBusy}
              locale={locale}
              localeList={localeList}
              onShowLog={showLog}
              onExportLog={(chooseLocation) => void exportLog(chooseLocation)}
              onClearLog={clearLogView}
              reloadLocales={reloadLocales}
              setFilePickerBusy={setFilePickerBusy}
            />
          )}
        </div>
      </div>
    </div>
  )
}
