import { getSettings, updateSettings } from "./api"
import { confirmAction } from "./confirm"
import { t } from "./i18n"
import { navigate } from "./router"

export function openAccount() {
  if (getSettings().sessionKey) navigate("/settings?section=account")
  else activateAccount()
}

export function activateAccount(next?: string) {
  if (!getSettings().sessionKey) {
    navigate(next ? `/login?next=${encodeURIComponent(next)}` : "/login")
    return
  }
  void confirmAction({ message: t("nav.logoutConfirm"), danger: true }).then((confirmed) => {
    if (confirmed) updateSettings({ sessionKey: "" })
  })
}
