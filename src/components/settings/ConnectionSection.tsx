import { t } from "../../i18n"
import type { UserAgentMode } from "../../http-user-agent"
import { Toggle } from "../Toggle"
import { SettingsSection } from "./SettingsSection"

interface ConnectionSectionProps {
  active: boolean
  noImageMode: boolean
  proxyImages: boolean
  userAgentMode: UserAgentMode
  timeoutSecs: number
  onNoImageMode: (value: boolean) => void
  onProxyImages: (value: boolean) => void
  onUserAgentMode: (value: UserAgentMode) => void
  onTimeoutSecs: (value: number) => void
}

export function ConnectionSection({
  active,
  noImageMode,
  proxyImages,
  userAgentMode,
  timeoutSecs,
  onNoImageMode,
  onProxyImages,
  onUserAgentMode,
  onTimeoutSecs,
}: ConnectionSectionProps) {
  return (
    <SettingsSection id="connection" active={active} title={t("settings.navConnection")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.noImage")}</span>
          <small>{t("settings.noImageDesc")}</small>
        </div>
        <Toggle
          checked={noImageMode}
          onChange={onNoImageMode}
          label={t("settings.noImage")}
          onLabel={t("settings.noImageOn")}
          offLabel={t("settings.noImageOff")}
        />
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.proxy")}</span>
          <small>{t("settings.proxyDesc")}</small>
        </div>
        <Toggle
          checked={proxyImages}
          onChange={onProxyImages}
          label={t("settings.proxy")}
          onLabel={t("settings.proxyOn")}
          offLabel={t("settings.proxyOff")}
        />
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.userAgent")}</span>
          <small>{t("settings.userAgentDesc")}</small>
        </div>
        <div className="segmented">
          {(["device", "app", "desktop"] as const).map((mode) => (
            <button
              key={mode}
              className={`seg ${userAgentMode === mode ? "seg-active" : ""}`}
              onClick={() => onUserAgentMode(mode)}
            >
              {t(`settings.userAgent_${mode}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.timeout")}</span>
          <small>{t("settings.timeoutDesc")}</small>
        </div>
        <div className="segmented">
          {[10, 30, 60, 120].map((v) => (
            <button
              key={v}
              className={`seg ${timeoutSecs === v ? "seg-active" : ""}`}
              onClick={() => onTimeoutSecs(v)}
            >
              {t("settings.seconds", { n: v })}
            </button>
          ))}
        </div>
      </div>
    </SettingsSection>
  )
}
