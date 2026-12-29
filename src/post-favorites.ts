// ---------------------------------------------------------------------------
// お気に入り投稿の共有キャッシュ (web の Favorite と同じアカウント基準)
//
// アカウントのお気に入り投稿 ID をキャッシュし、一覧カードの
// 「お気に入りマーク (★)」表示に使う。フォロー (クリエイター) は
// follows.ts が別に扱う。セッションが変わったら前のアカウントの
// キャッシュを表示しない。
// ---------------------------------------------------------------------------

import { api, getSettings } from "./api"

export const FAVORITE_POSTS_CHANGED_EVENT = "pawkemo-favposts-changed"
const TTL_MS = 60_000

let favoritePostKeys: Set<string> | null = null
let fetchedAt = 0
let inFlight: Promise<void> | null = null
let cachedSessionKey = ""
let requestSeq = 0

function key(service: string, id: string): string {
  return `${service}:${id}`
}

/** 現在のアカウントのお気に入りか (未取得なら false) */
export function isFavoritePost(service: string, id: string): boolean {
  const sessionKey = getSettings().sessionKey
  if (!sessionKey || cachedSessionKey !== sessionKey) return false
  return favoritePostKeys?.has(key(service, id)) ?? false
}

/** ★ ボタン操作直後に画面へ反映する (お気に入り一覧にも通知) */
export function setFavoritePost(service: string, id: string, on: boolean): void {
  const sessionKey = getSettings().sessionKey
  if (!sessionKey) return
  if (cachedSessionKey !== sessionKey) {
    cachedSessionKey = sessionKey
    favoritePostKeys = new Set()
  }
  if (!favoritePostKeys) favoritePostKeys = new Set()
  if (on) favoritePostKeys.add(key(service, id))
  else favoritePostKeys.delete(key(service, id))
  notify()
}

export function clearFavoritePostsCache(): void {
  requestSeq += 1
  favoritePostKeys = null
  fetchedAt = 0
  inFlight = null
  cachedSessionKey = ""
  notify()
}

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FAVORITE_POSTS_CHANGED_EVENT))
}

/** アカウントのお気に入り投稿 ID を取得してキャッシュする (TTL 60 秒・実行中は無視)。
 *  セッションが空 or 変わった場合は前のアカウントの結果を表示しない。 */
export function loadFavoritePosts(force = false): void {
  const sessionKey = getSettings().sessionKey
  if (!sessionKey) {
    if (favoritePostKeys || cachedSessionKey) clearFavoritePostsCache()
    return
  }
  if (cachedSessionKey !== sessionKey) {
    requestSeq += 1
    favoritePostKeys = null
    fetchedAt = 0
    inFlight = null
    cachedSessionKey = sessionKey
  }
  if (inFlight) return
  if (!force && favoritePostKeys && Date.now() - fetchedAt < TTL_MS) return
  const seq = ++requestSeq
  inFlight = (async () => {
    try {
      const list = await api.accountFavorites("post")
      if (seq !== requestSeq || getSettings().sessionKey !== sessionKey) return
      favoritePostKeys = new Set(
        list.filter((p) => p.service && p.id).map((p) => key(p.service!, p.id!)),
      )
      cachedSessionKey = sessionKey
      fetchedAt = Date.now()
      notify()
    } catch {
      /* 401 などは無視 (マークが出ないだけ・UI は正常) */
    }
  })().finally(() => {
    if (seq === requestSeq) inFlight = null
  })
}
