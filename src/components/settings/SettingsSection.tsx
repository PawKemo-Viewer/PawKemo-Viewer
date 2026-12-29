import type { ReactNode } from "react"

interface SettingsSectionProps {
  id: string
  active: boolean
  title: string
  children: ReactNode
}

export function SettingsSection({ id, active, title, children }: SettingsSectionProps) {
  return (
    <div id={`settings-${id}`} className="settings-section" tabIndex={-1} hidden={!active}>
      <h2 className="section-label">{title}</h2>
      {children}
    </div>
  )
}
