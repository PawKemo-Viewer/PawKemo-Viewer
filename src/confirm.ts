export interface ConfirmOptions {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

export interface ConfirmRequest extends ConfirmOptions {
  resolve: (value: boolean) => void
}

let pending: ConfirmRequest | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of [...listeners]) listener()
}

/** アプリ内の確認ダイアログを表示し、確定なら true、取消なら false を返す。 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (pending) {
      const previous = pending
      pending = null
      previous.resolve(false)
    }
    pending = { ...options, resolve }
    notify()
  })
}

export function getConfirmRequest(): ConfirmRequest | null {
  return pending
}

export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function settleConfirm(value: boolean) {
  if (!pending) return
  const request = pending
  pending = null
  request.resolve(value)
  notify()
}
