import { getPlatformRuntime } from "../platform/runtime"

// 注意: DB_NAME は v0.3.0 (PawKemoViewer 改名) で "pawkemoviewer" に変更。
// v0.2.x からの引継ぎは バックアップ書き出し→読み込み で行う
export const DB_NAME = "pawkemoviewer"
export const DB_VERSION = 1

export type StoreName = "creators" | "seen" | "meta"

let dbPromise: Promise<IDBDatabase> | null = null

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  const service = getPlatformRuntime().services.indexedDatabase
  if (!service) return Promise.reject(new Error("IndexedDB platform service unavailable"))
  const opening = service
    .open(DB_NAME, DB_VERSION, (db) => {
      if (!db.objectStoreNames.contains("creators")) {
        const store = db.createObjectStore("creators", { keyPath: "key" })
        store.createIndex("name", "nameLower")
      }
      if (!db.objectStoreNames.contains("seen")) db.createObjectStore("seen", { keyPath: "key" })
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" })
    })
    .then((db) => {
      db.onversionchange = () => db.close()
      return db
    })
    .catch((error) => {
      // Failed open must not poison the cache permanently; allow later retry.
      if (dbPromise === opening) dbPromise = null
      throw error
    })
  dbPromise = opening
  return opening
}

export function tx<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode)
        let result: T
        let requestFailed = false
        const request = fn(transaction.objectStore(store))
        request.onsuccess = () => {
          result = request.result
        }
        request.onerror = () => {
          requestFailed = true
          reject(request.error)
        }
        transaction.oncomplete = () => {
          if (!requestFailed) resolve(result)
        }
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"))
        transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"))
      }),
  )
}
