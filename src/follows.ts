// クリエイターフォローは pawchive アカウントを同期元とし、ローカルはそのミラーとして扱う。
import { api, getSettings } from "./api"
import { getPlatformRuntime } from "./platform/runtime"

const KEY = "pawkemo-follows"
const CHANGED_EVENT = "pawkemo-follows-changed"
const MIGRATED_KEY = "pawkemo-follows-migrated-to-account"
let syncInFlight: Promise<number> | null = null

function storage() {
  const service = getPlatformRuntime().services.storage
  if (!service) throw new Error("Follow storage unavailable")
  return service
}

export interface FollowEntry {
  service: string
  id: string
  name: string
}

function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED_EVENT))
}

let cached: FollowEntry[] | null = null

export function loadFollows(): FollowEntry[] {
  // 一覧カードが 1 枚ごとに呼ぶため、JSON のパースは変更時だけにする
  if (cached) return cached
  cached = readFollows()
  return cached
}

function readFollows(): FollowEntry[] {
  try {
    const raw = storage().get(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // 壊れた要素が混ざっていても描画を落とさない
    return parsed.filter(
      (item): item is FollowEntry =>
        !!item &&
        typeof item === "object" &&
        typeof (item as FollowEntry).service === "string" &&
        typeof (item as FollowEntry).id === "string" &&
        !!(item as FollowEntry).service &&
        !!(item as FollowEntry).id,
    )
  } catch {
    /* ignore */
  }
  return []
}

function save(list: FollowEntry[]) {
  storage().set(KEY, JSON.stringify(list))
  cached = list.slice()
  notifyChanged()
}

export function isFollowed(service: string, id: string): boolean {
  return loadFollows().some((f) => f.service === service && f.id === id)
}

function follow(f: FollowEntry) {
  const list = loadFollows()
  if (!list.some((x) => x.service === f.service && x.id === f.id)) {
    save([f, ...list])
  }
}

function unfollow(service: string, id: string) {
  save(loadFollows().filter((f) => !(f.service === service && f.id === id)))
}

/** 一括差し替え (バックアップからの復元用) */
export function replaceFollows(list: FollowEntry[]) {
  const seen = new Set<string>()
  const unique = list.filter((f) => {
    if (!f || typeof f.service !== "string" || typeof f.id !== "string" || !f.service || !f.id) return false
    const key = `${f.service}:${f.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  save(unique)
}

/** pawchive とローカルのフォローを同期する。
 * 初回は既存ローカル項目をアカウントへ移行し、その後サーバーの一覧をローカルへ反映する。 */
export function syncFollowsWithAccount(): Promise<number> {
  if (syncInFlight) return syncInFlight
  const { sessionKey } = getSettings()
  if (!sessionKey) return Promise.resolve(0)

  syncInFlight = (async () => {
    const startKey = sessionKey
    const remote = await api.accountFavorites("artist")
    if (getSettings().sessionKey !== startKey) return 0
    // 既存ローカルデータの移行は初回だけ。以降はアカウント側を正として反映し、
    // 別端末で解除されたフォローを古いローカルデータから復活させない。
    if (storage().get(MIGRATED_KEY) !== "1") {
      const remoteKeys = new Set(remote.filter((f) => f.service && f.id).map((f) => `${f.service}:${f.id}`))
      for (const f of loadFollows()) {
        if (!remoteKeys.has(`${f.service}:${f.id}`)) {
          await api.favCreatorAdd(f.service, f.id)
        }
      }
    }

    // 移行で追加した分を反映するため、GET キャッシュを使わずに取り直す
    const latest = await api.accountFavorites("artist", undefined, false)
    // 実行中にログアウト・アカウント切替が起きたら、古い一覧を書き戻さない
    if (getSettings().sessionKey !== startKey) return 0
    const synced = latest
      .filter((f) => !!f.service && !!f.id)
      .map((f) => ({ service: f.service!, id: f.id, name: f.name || f.id }))
    replaceFollows(synced)
    storage().set(MIGRATED_KEY, "1")
    return synced.length
  })()

  return syncInFlight.finally(() => {
    syncInFlight = null
  })
}

/** フォロー一覧に保存済みの表示名を更新する (一覧に無ければ何もしない) */
export function updateFollowName(service: string, id: string, name: string): void {
  if (!name) return
  const list = loadFollows()
  const entry = list.find((f) => f.service === service && f.id === id)
  if (!entry || entry.name === name) return
  save(list.map((f) => (f === entry ? { ...f, name } : f)))
}

/** ログイン中はサーバー更新成功後にローカルへ反映し、片側だけの更新を防ぐ。 */
export async function addFollow(f: FollowEntry): Promise<void> {
  if (getSettings().sessionKey && !isFollowed(f.service, f.id)) {
    await api.favCreatorAdd(f.service, f.id)
  }
  follow(f)
}

export async function removeFollow(service: string, id: string): Promise<void> {
  if (getSettings().sessionKey && isFollowed(service, id)) {
    await api.favCreatorRemove(service, id)
  }
  unfollow(service, id)
}
