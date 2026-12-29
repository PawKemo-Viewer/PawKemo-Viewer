import { DEBUG_DIAG } from "../../build-flags"
import { t } from "../../i18n"
import { contactUrl, privacyUrl, rightsContactUrl, termsUrl } from "../../legal"
import { getPlatformName } from "../../platform/environment"
import { displayAppVersion } from "../../version"
import { BrowserLink } from "../BrowserLink"
import { Toggle } from "../Toggle"
import { SettingsSection } from "./SettingsSection"

interface InfoSectionProps {
  active: boolean
  version: string
  appVersion: string
  developerToolsEnabled: boolean
  onShowVersion: () => void
  onDeveloperToolsChange: (next: boolean) => void
  onResetAge: () => void
}

export function InfoSection({
  active,
  version,
  appVersion,
  developerToolsEnabled,
  onShowVersion,
  onDeveloperToolsChange,
  onResetAge,
}: InfoSectionProps) {
  return (
    <SettingsSection id="info" active={active} title={t("settings.info")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.serverVersion")}</span>
        </div>
        <div className="settings-actions">
          <button className="btn" onClick={onShowVersion}>
            {t("settings.check")}
          </button>
          {version && <code className="small">{version}</code>}
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.platform")}</span>
        </div>
        <code className="small">{getPlatformName()}</code>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.appVersion")}</span>
        </div>
        <code className="small">{appVersion ? displayAppVersion(appVersion) : "…"}</code>
      </div>

      {!DEBUG_DIAG && (
        <div className="setting-item">
          <div className="setting-text">
            <span>{t("settings.developerTools")}</span>
            <small>{t("settings.developerToolsDesc")}</small>
          </div>
          <Toggle
            checked={developerToolsEnabled}
            onChange={onDeveloperToolsChange}
            label={t("settings.developerTools")}
            onLabel={t("settings.developerToolsOn")}
            offLabel={t("settings.developerToolsOff")}
          />
        </div>
      )}

      <p className="small">
        {t("settings.aboutNote")}
      </p>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("legal.section")}</span>
          <small>{t("legal.unofficial")}</small>
        </div>
        <div className="settings-actions">
          <BrowserLink className="btn" href={termsUrl()}>
            {t("legal.terms")}
          </BrowserLink>
          <BrowserLink className="btn" href={privacyUrl()}>
            {t("legal.privacy")}
          </BrowserLink>
          <BrowserLink className="btn" href={contactUrl()}>
            {t("legal.contact")}
          </BrowserLink>
          <BrowserLink className="btn" href={rightsContactUrl()}>
            {t("legal.report")}
          </BrowserLink>
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("legal.age")}</span>
          <small>{t("legal.ageVerified")}</small>
        </div>
        <button
          className="btn"
          type="button"
          onClick={onResetAge}
        >
          {t("legal.resetAge")}
        </button>
      </div>
    </SettingsSection>
  )
}
