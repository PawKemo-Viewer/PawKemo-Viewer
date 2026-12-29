import { useEffect, useRef, type ReactNode } from "react"
import { t } from "../i18n"
import type { ResolvedLayout } from "../platform/environment"
import { goBack, navigate } from "../router"
import { BottomNavigation } from "./BottomNavigation"
import { NavigationRail } from "./NavigationRail"
import { NavIcon } from "./NavIcon"
import { openAccount } from "../account-action"

interface AppShellProps {
  headerIcon: string
  layout: ResolvedLayout
  currentPath: string
  routeKey: string
  followCount: number
  hasSession: boolean
  accountId: string
  onSearch: () => void
  onShowShortcuts: () => void
  children: ReactNode
}

export function AppShell({ headerIcon, layout, currentPath, routeKey, followCount, hasSession, accountId, onSearch, onShowShortcuts, children }: AppShellProps) {
  const accountLabel = hasSession ? accountId || t("nav.accountIdUnknown") : t("nav.login")
  const isPost = currentPath === "post" || currentPath === "invalid-post"
  const isDetail = isPost || currentPath === "creator"
  const isLogin = currentPath === "login"
  const isDesktopLayout = layout === "desktop"
  const pageLabel = currentPath === "home" || currentPath === "search"
    ? t("nav.posts")
    : currentPath === "creators" || currentPath === "creator"
      ? t("nav.creators")
      : currentPath === "favorites"
        ? t("nav.library")
        : currentPath === "settings"
          ? t("nav.settings")
          : isPost
            ? t("nav.postDetail")
            : isLogin
              ? t("nav.login")
              : t("nav.posts")
  const mainRef = useRef<HTMLElement>(null)
  const firstRoute = useRef(true)

  useEffect(() => {
    document.title = `${pageLabel} - PawKemoViewer`
  }, [pageLabel])

  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [routeKey])

  const backButton = (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={() => goBack(currentPath === "creator" ? "/creators" : "/")}
      title={isDesktopLayout ? `${t("common.back")} (Esc)` : t("common.back")}
    >
      <NavIcon name="back" />
      <span>{t("common.back")}</span>
      {isDesktopLayout && <span className="kbd small">Esc</span>}
    </button>
  )
  // 投稿を前後にたどった後でも、すぐ一覧へ戻れる導線
  const homeButton = (
    <button
      type="button"
      className="btn btn-ghost detail-home"
      onClick={() => navigate("/")}
      title={t("nav.home")}
      aria-label={t("nav.home")}
    >
      <NavIcon name="home" />
      {isDesktopLayout && <span>{t("nav.home")}</span>}
    </button>
  )

  return (
    <div className={`app ${isDesktopLayout ? "app-desktop" : "app-mobile"}`}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
      >
        {t("nav.skipToContent")}
      </a>
      {/* デスクトップ環境では左側ナビゲーションレール (JHenTai 型) */}
      {isDesktopLayout && !isLogin && (
        <NavigationRail currentPath={currentPath} followCount={followCount} hasSession={hasSession} accountLabel={accountLabel} onSearch={onSearch} onShowShortcuts={onShowShortcuts} />
      )}

      <div className={`app-main-wrapper ${isDetail || isLogin ? "app-reading" : ""}`}>
        {!isDesktopLayout && !isDetail && !isLogin && (
          <header className="top-bar">
            <div className="top-bar-brand">
              <button type="button" className="logo" aria-label="PawKemoViewer" onClick={() => navigate("/")}>
                <img className="logo-icon" src={headerIcon} alt="" />
              </button>
              <span className="topbar-context">{pageLabel}</span>
            </div>
            <div className="top-bar-actions">
              <button
                type="button"
                className="btn-icon top-bar-help"
                onClick={onShowShortcuts}
                aria-label={t("shortcuts.open")}
                title={t("shortcuts.open")}
              >
                <NavIcon name="help" />
              </button>
              <button
                type="button"
                className="btn btn-account"
                onClick={openAccount}
                aria-label={hasSession ? t("settings.accountTitle") : accountLabel}
                title={accountLabel}
              >
                <NavIcon name="account" />
                <span>{accountLabel}</span>
              </button>
            </div>
          </header>
        )}
        {(isDetail || isLogin) && (
          <header className="top-bar detail-bar">
            {backButton}
            <span className="detail-context">{pageLabel}</span>
            {homeButton}
          </header>
        )}

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className={`content ${isDesktopLayout && isLogin ? "content-naked" : ""} ${isPost ? "content-post" : ""}`}
        >
          {children}
        </main>
      </div>
      {!isDesktopLayout && !isDetail && !isLogin && <BottomNavigation currentPath={currentPath} followCount={followCount} />}
    </div>
  )
}
