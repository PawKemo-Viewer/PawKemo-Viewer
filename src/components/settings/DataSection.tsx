import { t } from "../../i18n"
import type { UserFilePicker } from "../../platform/contracts"
import { SettingsSection } from "./SettingsSection"

interface DataSectionProps {
  active: boolean
  appDirectory: UserFilePicker["appDirectory"]
  mobileFolderLabel: string
  hasUserFiles: boolean
  filePickerBusy: boolean
  backupResult: string | null
  backupPaste: string
  showBackupPaste: boolean
  onExportBackup: (chooseLocation?: boolean) => void
  onImportBackupFile: (file?: File, fromAppFolder?: boolean) => void
  onImportFromClipboard: () => void
  onTogglePaste: () => void
  onChangePaste: (value: string) => void
  onImportPaste: () => void
}

export function DataSection({
  active,
  appDirectory,
  mobileFolderLabel,
  hasUserFiles,
  filePickerBusy,
  backupResult,
  backupPaste,
  showBackupPaste,
  onExportBackup,
  onImportBackupFile,
  onImportFromClipboard,
  onTogglePaste,
  onChangePaste,
  onImportPaste,
}: DataSectionProps) {
  return (
    <SettingsSection id="data" active={active} title={t("settings.backupSection")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.exportTitle")}</span>
          <small>
            {appDirectory
              ? t("settings.backupDefaultDesc", { path: mobileFolderLabel })
              : t("settings.exportDesc")}
          </small>
        </div>
        <div className="settings-actions">
          {appDirectory && (
            <button className="btn" disabled={filePickerBusy} onClick={() => onExportBackup()}>
              {t("settings.backupDefaultSave")}
            </button>
          )}
          <button className="btn" disabled={filePickerBusy} onClick={() => onExportBackup(true)}>
            {t(appDirectory ? "settings.chooseOtherDestination" : "settings.backupSave")}
          </button>
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.importTitle")}</span>
          <small>{t("settings.importDesc")}</small>
        </div>
        <div className="settings-actions">
          {appDirectory && (
            <button
              className="btn"
              disabled={filePickerBusy}
              onClick={() => onImportBackupFile(undefined, true)}
            >
              {t("settings.backupOpenDefault")}
            </button>
          )}
          {hasUserFiles ? (
            <button className="btn" disabled={filePickerBusy} onClick={() => onImportBackupFile()}>
              {t(appDirectory ? "settings.backupOpenOther" : "settings.backupOpen")}
            </button>
          ) : (
            <label className="field">
              <span>{t("settings.backupOpen")}</span>
              <input
                type="file"
                accept=".json,application/json"
                disabled={filePickerBusy}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ""
                  if (file) onImportBackupFile(file)
                }}
              />
            </label>
          )}
          <button className="btn" onClick={onImportFromClipboard}>
            {t("settings.importClipboard")}
          </button>
          <button className="btn" onClick={onTogglePaste}>
            {t("settings.importPaste")}
          </button>
        </div>
      </div>

      {showBackupPaste && (
        <label className="field">
          <span>{t("settings.backupJson")}</span>
          <textarea
            rows={5}
            value={backupPaste}
            onChange={(e) => onChangePaste(e.target.value)}
            placeholder={t("settings.pastePlaceholder")}
            className="mono"
          />
          <button className="btn" disabled={!backupPaste.trim()} onClick={onImportPaste}>
            {t("settings.importThis")}
          </button>
        </label>
      )}

      {backupResult && <span className="small">{backupResult}</span>}
    </SettingsSection>
  )
}
