import { t } from "../../i18n"
import type { LayoutMode } from "../../platform/environment"
import { SettingsSection } from "./SettingsSection"

interface DisplaySectionProps {
  active: boolean
  theme: "dark" | "light"
  layoutMode: LayoutMode
  onTheme: (value: "dark" | "light") => void
  onLayoutMode: (value: LayoutMode) => void
}

export function DisplaySection({ active, theme, layoutMode, onTheme, onLayoutMode }: DisplaySectionProps) {
  return (
    <SettingsSection id="display" active={active} title={t("settings.displayTitle")}>
      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.theme")}</span>
          <small>{t("settings.themeDesc")}</small>
        </div>
        <div className="segmented">
          <button
            className={`seg ${theme === "dark" ? "seg-active" : ""}`}
            aria-pressed={theme === "dark"}
            onClick={() => onTheme("dark")}
          >
            {t("settings.themeDark")}
          </button>
          <button
            className={`seg ${theme === "light" ? "seg-active" : ""}`}
            aria-pressed={theme === "light"}
            onClick={() => onTheme("light")}
          >
            {t("settings.themeLight")}
          </button>
        </div>
      </div>

      <div className="setting-item">
        <div className="setting-text">
          <span>{t("settings.layout")}</span>
          <small>{t("settings.layoutDesc")}</small>
        </div>
        <div className="segmented">
          <button
            className={`seg ${layoutMode === "auto" ? "seg-active" : ""}`}
            aria-pressed={layoutMode === "auto"}
            onClick={() => onLayoutMode("auto")}
          >
            {t("settings.layoutAuto")}
          </button>
          <button
            className={`seg ${layoutMode === "desktop" ? "seg-active" : ""}`}
            aria-pressed={layoutMode === "desktop"}
            onClick={() => onLayoutMode("desktop")}
          >
            {t("settings.layoutDesktop")}
          </button>
          <button
            className={`seg ${layoutMode === "mobile" ? "seg-active" : ""}`}
            aria-pressed={layoutMode === "mobile"}
            onClick={() => onLayoutMode("mobile")}
          >
            {t("settings.layoutMobile")}
          </button>
        </div>
      </div>
    </SettingsSection>
  )
}
