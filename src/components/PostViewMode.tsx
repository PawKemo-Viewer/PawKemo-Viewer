import { t } from "../i18n"

type ViewMode = "grid" | "list"

export function PostViewMode({ value, onChange }: { value: ViewMode; onChange: (value: ViewMode) => void }) {
  return (
    <div className="view-mode-toggles" role="group" aria-label={t("home.viewMode")}>
      {(["grid", "list"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className={`btn-icon ${value === mode ? "active" : ""}`}
          onClick={() => onChange(mode)}
          aria-pressed={value === mode}
          aria-label={t(`common.${mode}`)}
          title={t(`common.${mode}`)}
        >
          <svg aria-hidden="true" viewBox="0 0 20 20">
            <path
              d={
                mode === "grid"
                  ? "M2 2h6v6H2zM12 2h6v6h-6zM2 12h6v6H2zM12 12h6v6h-6z"
                  : "M3 4h14M3 10h14M3 16h14"
              }
            />
          </svg>
        </button>
      ))}
    </div>
  )
}
