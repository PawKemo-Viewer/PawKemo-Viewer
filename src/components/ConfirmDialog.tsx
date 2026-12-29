import { useEffect, useRef, useSyncExternalStore, type KeyboardEvent } from "react"
import { createPortal } from "react-dom"
import { getConfirmRequest, settleConfirm, subscribeConfirm } from "../confirm"
import { t } from "../i18n"

/** アプリ内の確認ダイアログ。window.confirm の代わりに使う。 */
export function ConfirmDialogHost() {
  const request = useSyncExternalStore(subscribeConfirm, getConfirmRequest)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!request) return
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(timer)
      previousFocus.current?.focus()
    }
  }, [request])

  if (!request) return null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      settleConfirm(false)
      return
    }
    if (event.key !== "Tab") return
    const first = cancelRef.current
    const last = confirmRef.current
    if (!first || !last) return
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
      className="confirm-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) settleConfirm(false)
      }}
    >
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        onKeyDown={onKeyDown}
      >
        <h2 id="confirm-dialog-title">{request.title || t("common.confirmTitle")}</h2>
        <p id="confirm-dialog-message">{request.message}</p>
        <div className="confirm-actions">
          <button ref={cancelRef} type="button" className="btn" onClick={() => settleConfirm(false)}>
            {request.cancelLabel || t("common.cancel")}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn ${request.danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => settleConfirm(true)}
          >
            {request.confirmLabel || t("common.confirm")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
