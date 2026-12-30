import { activateAccount } from "../../account-action"
import { t } from "../../i18n"
import { SettingsSection } from "./SettingsSection"

export type LoginStatus = "checking" | "loggedIn" | "loggedOut" | "unknown"

interface AccountSectionProps {
  active: boolean
  sessionKey: string | null
  accountId: string
  loginStatus: LoginStatus
}

export function AccountSection({ active, sessionKey, accountId, loginStatus }: AccountSectionProps) {
  return (
    <SettingsSection id="account" active={active} title={t("settings.accountTitle")}>
      <div className="settings-account-summary">
        <div className="setting-text">
          <strong>
            {sessionKey ? accountId || t("nav.accountIdUnknown") : t("settings.loginStatus.loggedOut")}
          </strong>
          {!sessionKey && <small>{t("settings.loginHint")}</small>}
        </div>
        <button
          className={sessionKey ? "btn" : "btn btn-primary"}
          onClick={() => activateAccount("/settings?section=account")}
        >
          {t(sessionKey ? "settings.signOut" : "settings.loginButton")}
        </button>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.loginStatus")}</span>
          <small>{t("settings.loginStatusDesc")}</small>
        </div>
        <span className={loginStatus === "loggedIn" ? "ok" : "small"} role="status" aria-live="polite">
          {loginStatus === "checking"
            ? t("settings.loginStatus.checking")
            : loginStatus === "loggedIn"
              ? t("settings.loginStatus.loggedIn")
              : loginStatus === "loggedOut"
                ? t("settings.loginStatus.loggedOut")
                : t("settings.loginStatus.unknown")}
        </span>
      </div>
    </SettingsSection>
  )
}
