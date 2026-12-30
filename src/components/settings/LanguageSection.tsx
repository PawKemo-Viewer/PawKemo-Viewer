import { t, invalidLocaleFiles, type Locale, type LocaleInfo } from "../../i18n"
import { SettingsSection } from "./SettingsSection"

interface LanguageSectionProps {
  active: boolean
  locale: Locale
  localeList: LocaleInfo[]
  folderLabel: string
  filePickerBusy: boolean
  result: string | null
  onLocale: (value: Locale) => void
  onSyncFolder: () => void
}

export function LanguageSection({
  active,
  locale,
  localeList,
  folderLabel,
  filePickerBusy,
  result,
  onLocale,
  onSyncFolder,
}: LanguageSectionProps) {
  const invalidFiles = invalidLocaleFiles()
  return (
    <SettingsSection id="language" active={active} title={t("settings.languageTitle")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.language")}</span>
          <small>{t("settings.languageDesc")}</small>
        </div>
        <select
          aria-label={t("settings.language")}
          className="locale-select"
          value={locale}
          onChange={(e) => onLocale(e.target.value as Locale)}
        >
          {localeList.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.localeFolder")}</span>
          <small>{folderLabel || t("settings.localeFolderUnavailable")}</small>
          {folderLabel && <small>{t("settings.localeFolderSyncDesc")}</small>}
          {invalidFiles.length > 0 && (
            <small>{t("settings.localeInvalid", { files: invalidFiles.join(", ") })}</small>
          )}
        </div>
        {folderLabel && (
          <button className="btn" disabled={filePickerBusy} onClick={onSyncFolder}>
            {t("settings.localeFolderSync")}
          </button>
        )}
      </div>
      {result && (
        <span className="small" role="status">
          {result}
        </span>
      )}
    </SettingsSection>
  )
}
