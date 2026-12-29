/** GET キャッシュと世代番号。セッション変更や手動更新で古い結果を破棄する。 */
export interface CacheEntry {
  expires: number
  promise?: Promise<unknown>
  data?: unknown
}

const CACHE_MAX = 150
const getCache = new Map<string, CacheEntry>()
let cacheGeneration = 0

export function getCacheGeneration(): number {
  return cacheGeneration
}

export function cacheGet(key: string): CacheEntry | undefined {
  const entry = getCache.get(key)
  if (!entry) return undefined
  if (entry.expires < Date.now()) {
    getCache.delete(key)
    return undefined
  }
  return entry
}

export function cachePut(key: string, entry: CacheEntry): void {
  getCache.set(key, entry)
  // 上限超過時はもっとも古い (先頭の) エントリを削除
  while (getCache.size > CACHE_MAX) {
    const first = getCache.keys().next().value
    if (first === undefined) break
    getCache.delete(first)
  }
}

export function cacheDelete(key: string): void {
  getCache.delete(key)
}

/** GET レスポンスキャッシュを全消去 (手動更新時などに使用) */
export function clearApiCache(): void {
  cacheGeneration++
  getCache.clear()
}
