import { useEffect, useRef, type KeyboardEvent } from "react"
import { createPortal } from "react-dom"
import { t, type TranslationKey } from "../i18n"

interface ShortcutGroup {
  titleKey: TranslationKey
  items: { keys: string[]; labelKey: TranslationKey }[]
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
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

export type ShortcutDialogAction = "close" | "focus-first" | "focus-last" | "none"

/** ショートカット一覧ダイアログのキー操作。フォーカストラップの判定を DOM 非依存にする。 */
export function shortcutDialogAction(
  key: string,
  shiftKey: boolean,
  activeIsFirst: boolean,
  activeIsLast: boolean,
): ShortcutDialogAction {
  if (key === "Escape" || key === "?") return "close"
  if (key !== "Tab") return "none"
  if (shiftKey && activeIsFirst) return "focus-last"
  if (!shiftKey && activeIsLast) return "focus-first"
  return "none"
}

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
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
      "button, a[href], [tabindex]:not([tabindex='-1'])",
    )
    const first = focusables && focusables.length > 0 ? focusables[0] : null
    const last = focusables && focusables.length > 0 ? focusables[focusables.length - 1] : null
    const action = shortcutDialogAction(
      event.key,
      event.shiftKey,
      first !== null && document.activeElement === first,
      last !== null && document.activeElement === last,
    )
    if (action === "close") {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (action === "none" || !first || !last) return
    event.preventDefault()
    if (action === "focus-first") first.focus()
    else last.focus()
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
            <p id="shortcut-desc" className="small">
              {t("shortcuts.description")}
            </p>
          </div>
          <button ref={closeRef} type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
        <div className="shortcut-groups">
          {SHORTCUT_GROUPS.map((group, groupIndex) => {
            const headingId = `shortcut-group-${groupIndex}`
            return (
              <section key={group.titleKey} className="shortcut-group" aria-labelledby={headingId}>
                <h3 id={headingId}>{t(group.titleKey)}</h3>
                <dl className="shortcut-list">
                  {group.items.map((item) => (
                    <div key={item.labelKey} className="shortcut-row">
                      <dt>
                        <span className="shortcut-keys">
                          {item.keys.map((key) => (
                            <kbd key={key} className="kbd">
                              {key}
                            </kbd>
                          ))}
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
