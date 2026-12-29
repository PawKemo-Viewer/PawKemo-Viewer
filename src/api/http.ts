import { logApiFailure } from "../log"
import { getPlatformRuntime } from "../platform/runtime"
import { cacheDelete, cacheGet, cachePut, getCacheGeneration, type CacheEntry } from "./cache"
import { getSettings } from "./settings-store"

const MAX_CONCURRENT = 3 // 同時に飛ばす API リクエストの上限
const MIN_GAP_MS = 250 // リクエスト開始の最小間隔
const CACHE_TTL_MS = 60_000 // GET レスポンスのキャッシュ生存時間

let activeCount = 0
let lastStartAt = 0
let pumpTimer: ReturnType<typeof setTimeout> | null = null
const waiting: (() => void)[] = []

function pump(): void {
  if (activeCount >= MAX_CONCURRENT || waiting.length === 0) return

  const wait = Math.max(0, lastStartAt + MIN_GAP_MS - Date.now())
  if (wait > 0) {
    // enqueue が短時間に続いてもタイマーを重複登録しない。
    if (pumpTimer === null) {
      pumpTimer = setTimeout(() => {
        pumpTimer = null
        pump()
      }, wait)
    }
    return
  }

  while (activeCount < MAX_CONCURRENT && waiting.length > 0) {
    // 1 リクエスト開始ごとに最小間隔を守る。次回の pump は完了時に呼ぶ。
    if (Date.now() < lastStartAt + MIN_GAP_MS) break
    const run = waiting.shift()!
    lastStartAt = Date.now()
    activeCount++
    run()
  }

  if (waiting.length > 0 && activeCount < MAX_CONCURRENT) {
    const nextWait = Math.max(0, lastStartAt + MIN_GAP_MS - Date.now())
    if (nextWait > 0 && pumpTimer === null) {
      pumpTimer = setTimeout(() => {
        pumpTimer = null
        pump()
      }, nextWait)
    }
  }
}

/** リクエストをスケジューラ経由で実行する */
function scheduled<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeCount--
          pump()
        })
    }
    waiting.push(run)
    pump()
  })
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * エラーメッセージから実 HTTP ステータスを復元する。
 * Rust 側は失敗時に "STATUS=401 BODY=..." 形式の文字列を返すため
 * ApiError.status は常に 500 になる。ここで実値を取り出す。
 */
export function apiStatus(err: unknown): number | null {
  const message = err instanceof Error ? err.message : String(err)
  const match = message.match(/STATUS=(\d+)/)
  return match ? Number(match[1]) : null
}

export async function request<T>(
  path: string,
  init?: RequestInit,
  sessionKey?: string,
  useCache = true,
): Promise<T> {
  const method = (init?.method || "GET").toUpperCase()
  const url = `${path}`
  // 呼び出し時点のセッションを固定し、キュー待機中にアカウントが
  // 切り替わっても別アカウントの資格情報で送らない。
  const requestSessionKey = sessionKey === undefined ? getSettings().sessionKey : sessionKey
  const requestGeneration = getCacheGeneration()
  const cacheKey = `${requestGeneration}:${url}`

  // GET はキャッシュ / 実行中リクエストの統合を行う
  if (method === "GET" && useCache) {
    const cached = cacheGet(cacheKey)
    if (cached) {
      if (cached.promise) return cached.promise as Promise<T>
      if (cached.data !== undefined) return cached.data as T
    }
  }

  const exec = scheduled(async () => {
    try {
      const transport = getPlatformRuntime().services.network
      if (!transport) throw new Error("Pawchive API requires a native runtime")
      const result = await transport.request({
        path,
        method,
        sessionKey: requestSessionKey || null,
        timeoutSecs: getSettings().timeoutSecs || null,
      })

      try {
        return JSON.parse(result) as T
      } catch {
        return result as T
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      // 診断ログに残す (エラー source chain: パス/メソッド/ステータス/本文抜粋)
      logApiFailure(url, method, message)
      throw new ApiError(500, message)
    }
  })

  if (method === "GET" && useCache) {
    const entry: CacheEntry = { expires: Date.now() + CACHE_TTL_MS, promise: exec }
    cachePut(cacheKey, entry)
    try {
      const data = await exec
      entry.data = data
      entry.promise = undefined
      return data
    } catch (error) {
      // 失敗はキャッシュしない (再試行可能に)
      cacheDelete(cacheKey)
      throw error
    }
  }

  return exec
}
