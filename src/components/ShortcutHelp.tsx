import { useEffect, useRef, type KeyboardEvent } from "react"
import { createPortal } from "react-dom"
import { t, type TranslationKey } from "../i18n"

interface ShortcutGroup {
  titleKey: TranslationKey
  items: { keys: string[]; labelKey: TranslationKey }[]
}

const GROUPS: ShortcutGroup[] = [
  {
    titleKey: "shortcuts.groupNavigation",
    items: [
      { keys: ["/", "Ctrl/Cmd + K"], labelKey: "shortcuts.search" },
      { keys: ["H"], labelKey: "shortcuts.home" },
      { keys: ["C"], labelKey: "shortcuts.creators" },
      { keys: ["F"], labelKey: "shortcuts.library" },
      { keys: ["S"], labelKey: "shortcuts.settings" },
      { keys: ["?"], labelKey: "shortcuts.help" },
      { keys: ["Esc"], labelKey: "shortcuts.back" },
      { keys: ["Esc"], labelKey: "shortcuts.closeDialog" },
    ],
  },
  {
    titleKey: "shortcuts.groupPosts",
    items: [
      { keys: ["Enter", "Space"], labelKey: "shortcuts.openCard" },
      { keys: ["←", "→"], labelKey: "shortcuts.prevNextPost" },
    ],
  },
  {
    titleKey: "shortcuts.groupViewer",
    items: [
      { keys: ["←", "→"], labelKey: "shortcuts.prevNextImage" },
      { keys: ["Esc"], labelKey: "shortcuts.closeLightbox" },
    ],
  },
]

/** キーボードショートカットの一覧を表示するモーダル。? キーまたはヘルプボタンから開く。 */
export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(timer)
      previousFocus.current?.focus()
    }
  }, [open])

  if (!open) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "?") {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== "Tab") return
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])")
    if (!focusables || focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="shortcut-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="shortcut-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
        aria-describedby="shortcut-desc"
        onKeyDown={onKeyDown}
      >
        <div className="shortcut-header">
          <div>
            <h2 id="shortcut-title">{t("shortcuts.title")}</h2>
            <p id="shortcut-desc" className="small">{t("shortcuts.description")}</p>
          </div>
          <button ref={closeRef} type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        <div className="shortcut-groups">
          {GROUPS.map((group, groupIndex) => {
            const headingId = `shortcut-group-${groupIndex}`
            return (
              <section key={group.titleKey} className="shortcut-group" aria-labelledby={headingId}>
                <h3 id={headingId}>{t(group.titleKey)}</h3>
                <dl className="shortcut-list">
                  {group.items.map((item) => (
                    <div key={item.labelKey} className="shortcut-row">
                      <dt>
                        <span className="shortcut-keys">
                          {item.keys.map((key) => <kbd key={key} className="kbd">{key}</kbd>)}
                        </span>
                      </dt>
                      <dd>{t(item.labelKey)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}
