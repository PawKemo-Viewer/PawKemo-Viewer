import { lazy, Suspense, type Dispatch, type SetStateAction } from "react"
import { t, type Locale, type LocaleInfo } from "../../i18n"
import { DEBUG_DIAG } from "../../build-flags"
import type { UserFilePicker } from "../../platform/contracts"
import { SettingsSection } from "./SettingsSection"

const DeveloperLocaleDiagnostics = DEBUG_DIAG
  ? lazy(() =>
      import("../DeveloperLocaleDiagnostics").then((module) => ({
        default: module.DeveloperLocaleDiagnostics,
      })),
    )
  : null
const DeveloperFullDiagnostics = DEBUG_DIAG
  ? lazy(() =>
      import("../DeveloperFullDiagnostics").then((module) => ({ default: module.DeveloperFullDiagnostics })),
    )
  : null
const DeveloperSessionTools = lazy(() =>
  import("../DeveloperDiagnostics").then((module) => ({ default: module.DeveloperDiagnostics })),
)

interface DiagnosticsSectionProps {
  active: boolean
  logText: string | null
  logResult: string | null
  logCount: number
  appDirectory: UserFilePicker["appDirectory"]
  mobileFolderLabel: string
  filePickerBusy: boolean
  locale: Locale
  localeList: LocaleInfo[]
  onShowLog: () => void
  onExportLog: (chooseLocation?: boolean) => void
  onClearLog: () => void
  reloadLocales: () => Promise<void>
  setFilePickerBusy: Dispatch<SetStateAction<boolean>>
}

export function DiagnosticsSection({
  active,
  logText,
  logResult,
  logCount,
  appDirectory,
  mobileFolderLabel,
  filePickerBusy,
  locale,
  localeList,
  onShowLog,
  onExportLog,
  onClearLog,
  reloadLocales,
  setFilePickerBusy,
}: DiagnosticsSectionProps) {
  return (
    <SettingsSection id="diagnostics" active={active} title={t("settings.diagnostics")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.logTitle")}</span>
          <small>{t("settings.logDesc", { count: logCount })}</small>
          <small>
            {appDirectory
              ? t("settings.logDefaultDesc", { path: mobileFolderLabel })
              : t("settings.logSaveDesc")}
          </small>
        </div>
        <div className="settings-actions">
          <button className="btn" onClick={onShowLog}>
            {t("settings.show")}
          </button>
          {appDirectory && (
            <button className="btn" disabled={filePickerBusy} onClick={() => onExportLog()}>
              {t("settings.logDefaultSave")}
            </button>
          )}
          <button className="btn" disabled={filePickerBusy} onClick={() => onExportLog(true)}>
            {t(appDirectory ? "settings.chooseOtherDestination" : "settings.logSave")}
          </button>
          <button className="btn" onClick={onClearLog}>
            {t("settings.clear")}
          </button>
        </div>
      </div>

      {logResult && <span className="small">{logResult}</span>}

      {logText !== null && <pre className="log-view mono">{logText}</pre>}

      <Suspense fallback={<span className="small">{t("common.loading")}</span>}>
        <DeveloperSessionTools />
      </Suspense>

      {DEBUG_DIAG && DeveloperFullDiagnostics && (
        <Suspense fallback={<span className="small">{t("common.loading")}</span>}>
          <DeveloperFullDiagnostics />
        </Suspense>
      )}
      {DEBUG_DIAG && DeveloperLocaleDiagnostics && active && (
        <Suspense fallback={null}>
          <DeveloperLocaleDiagnostics
            {...{ locale, localeList, reloadLocales, filePickerBusy, setFilePickerBusy }}
          />
        </Suspense>
      )}
    </SettingsSection>
  )
}
