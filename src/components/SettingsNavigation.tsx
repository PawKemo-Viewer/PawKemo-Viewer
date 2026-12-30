import { t } from "../i18n"

export function getSettingsGroups(showDiagnostics: boolean) {
  return [
    {
      label: t("settings.groupPersonal"),
      items: [
        ["display", t("settings.displayTitle"), t("settings.summaryDisplay")],
        ["post", t("settings.postTitle"), t("settings.summaryPost")],
        ["language", t("settings.languageTitle"), t("settings.summaryLanguage")],
      ],
    },
    {
      label: t("settings.groupAccountData"),
      items: [
        ["account", t("settings.accountTitle"), t("settings.summaryAccount")],
        ["data", t("settings.navBackup"), t("settings.summaryBackup")],
      ],
    },
    {
      label: t("settings.groupDevice"),
      items: [
        ["connection", t("settings.navConnection"), t("settings.summaryConnection")],
        ["cache", t("settings.navStorage"), t("settings.summaryStorage")],
      ],
    },
    {
      label: t("settings.groupSupport"),
      items: [
        ["info", t("settings.info"), t("settings.summaryInfo")],
        ...(showDiagnostics
          ? [["diagnostics", t("settings.diagnostics"), t("settings.summaryDiagnostics")]]
          : []),
      ],
    },
  ]
}

interface SettingsNavigationProps {
  groups: ReturnType<typeof getSettingsGroups>
  activeSection: string | null
  onSelect: (id: string) => void
}

export function SettingsNavigation({ groups, activeSection, onSelect }: SettingsNavigationProps) {
  return (
    <nav className="settings-nav" aria-label={t("settings.sections")}>
      {groups.map(({ label, items }, groupIndex) => (
        <div
          className="settings-group"
          key={items[0][0]}
          role="group"
          aria-labelledby={`settings-group-${groupIndex}`}
        >
          <h2 className="settings-group-label" id={`settings-group-${groupIndex}`}>
            {label}
          </h2>
          <div className="settings-group-items">
            {items.map(([id, title, summary]) => (
              <button
                id={`settings-link-${id}`}
                key={id}
                type="button"
                aria-labelledby={`settings-label-${id}`}
                aria-describedby={`settings-summary-${id}`}
                aria-current={activeSection === id ? "page" : undefined}
                onClick={() => onSelect(id)}
              >
                <span className="settings-nav-copy">
                  <strong id={`settings-label-${id}`}>{title}</strong>
                  <small id={`settings-summary-${id}`}>{summary}</small>
                </span>
                <span className="settings-nav-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  )
}
