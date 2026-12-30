import pcIcon from "../../src-tauri/app-icons/pc.png"
import { navigate } from "../router"
import { t } from "../i18n"
import { navigationItems } from "./navigation-items"
import { openAccount } from "../account-action"

import { NavIcon } from "./NavIcon"

export interface NavigationRailProps {
  currentPath: string
  followCount: number
  hasSession: boolean
  accountLabel: string
  onSearch: () => void
  onShowShortcuts: () => void
}

export function NavigationRail({
  currentPath,
  followCount,
  hasSession,
  accountLabel,
  onSearch,
  onShowShortcuts,
}: NavigationRailProps) {
  const items = navigationItems(currentPath, followCount)

  return (
    <aside className="nav-rail">
      <div className="nav-rail-top">
        <button className="nav-rail-brand" onClick={() => navigate("/")} title="PawKemoViewer">
          <img className="nav-rail-brand-icon" src={pcIcon} alt="" />
          <span className="nav-rail-brand-copy">
            <strong>PawKemoViewer</strong>
          </span>
        </button>
      </div>

      <nav className="nav-rail-items" aria-label={t("nav.primary")}>
        <button
          type="button"
          className="nav-rail-btn nav-rail-search"
          onClick={onSearch}
          title={t("nav.searchShortcut")}
        >
          <span className="nav-rail-icon">
            <NavIcon name="search" />
          </span>
          <span className="nav-rail-label">{t("common.search")}</span>
        </button>
        {items.map((item) => (
          <button
            key={item.path}
            type="button"
            className={`nav-rail-btn ${item.active ? "active" : ""}`}
            onClick={() => navigate(item.path)}
            aria-current={item.active ? "page" : undefined}
          >
            <span className="nav-rail-icon">
              <NavIcon name={item.icon} />
            </span>
            <span className="nav-rail-label">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="nav-rail-badge">{item.badge > 99 ? "99+" : item.badge}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="nav-rail-bottom">
        <button
          type="button"
          className="nav-rail-btn nav-rail-help"
          onClick={onShowShortcuts}
          title={t("shortcuts.open")}
          aria-label={t("shortcuts.open")}
        >
          <span className="nav-rail-icon">
            <NavIcon name="help" />
          </span>
          <span className="nav-rail-label">{t("shortcuts.railLabel")}</span>
          <span className="kbd nav-rail-help-key" aria-hidden="true">
            ?
          </span>
        </button>
        <button
          type="button"
          className="nav-rail-account"
          onClick={openAccount}
          aria-label={hasSession ? t("settings.accountTitle") : accountLabel}
          title={accountLabel}
        >
          <span className="nav-rail-account-icon">
            <NavIcon name="account" />
          </span>
          <span className="nav-rail-account-copy">
            <strong>{accountLabel}</strong>
            <small>{hasSession ? t("nav.accountConnected") : t("nav.accountGuest")}</small>
          </span>
          <span className={`nav-rail-status ${hasSession ? "is-connected" : ""}`} />
        </button>
      </div>
    </aside>
  )
}
