import { openDb, tx } from "./core"

export interface SeenEntry {
  key: string // "service:id"
  lastSeenPostId: string
  checkedAt: number
  /** 最後に確認した最新投稿 (クールダウン中の再チェックでネットワークを避けるため) */
  newest?: { id: string; title?: string; published?: string }
}

export async function setSeen(
  key: string,
  lastSeenPostId: string,
  newest?: { id: string; title?: string; published?: string },
): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("seen", "readwrite")
    const store = transaction.objectStore("seen")
    const request = store.get(key)
    request.onsuccess = () => {
      const current = request.result as SeenEntry | undefined
      store.put({
        ...current,
        key,
        lastSeenPostId,
        checkedAt: Date.now(),
        ...(newest ? { newest } : {}),
      })
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error || new Error("既読状態の保存に失敗しました"))
  })
}

/** 新着チェック結果だけを更新し、チェック中に変更された既読IDを上書きしない。 */
export async function updateSeenCheck(
  key: string,
  newest?: { id: string; title?: string; published?: string },
): Promise<SeenEntry> {
  const db = await openDb()
  let saved: SeenEntry | undefined
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("seen", "readwrite")
    const store = transaction.objectStore("seen")
    const request = store.get(key)
    request.onsuccess = () => {
      const current = request.result as SeenEntry | undefined
      saved = {
        ...current,
        key,
        lastSeenPostId: current?.lastSeenPostId || "",
        checkedAt: Date.now(),
        ...(newest ? { newest } : {}),
      }
      store.put(saved)
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error || new Error("新着状態の保存に失敗しました"))
  })
  return saved!
}

export async function getSeen(key: string): Promise<SeenEntry | undefined> {
  return tx("seen", "readonly", (store) => store.get(key))
}

export async function getAllSeen(): Promise<SeenEntry[]> {
  return tx("seen", "readonly", (store) => store.getAll())
}

/** Replace the complete read-state set atomically (backup restore). */
export async function replaceSeen(entries: SeenEntry[]): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("seen", "readwrite")
    const store = transaction.objectStore("seen")
    store.clear()
    for (const entry of entries) store.put(entry)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error || new Error("既読状態の復元に失敗しました"))
  })
}
