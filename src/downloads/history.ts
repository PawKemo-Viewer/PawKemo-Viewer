import { getPlatformRuntime } from "../platform/runtime"
import {
  decodeDownloadHistory,
  DOWNLOAD_HISTORY_LIMIT,
  type DownloadRecord,
} from "../domain/download-history"

const KEY = "pawkemo-download-history"
let records: readonly DownloadRecord[] | undefined
const listeners = new Set<() => void>()

export function getDownloadHistory(): readonly DownloadRecord[] {
  if (records) return records
  try {
    records = decodeDownloadHistory(getPlatformRuntime().services.storage?.get(KEY) ?? "[]")
  } catch {
    records = []
  }
  return records
}

export function subscribeDownloadHistory(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function recordDownload(record: DownloadRecord) {
  records = [record, ...getDownloadHistory()].slice(0, DOWNLOAD_HISTORY_LIMIT)
  try {
    getPlatformRuntime().services.storage?.set(KEY, JSON.stringify(records))
  } catch {
    // 保存領域が使えなくても、現在のタスクの結果と表示中の履歴を保持する。
  }
  for (const listener of listeners) listener()
}

export function clearDownloadHistory() {
  records = []
  try {
    getPlatformRuntime().services.storage?.remove(KEY)
  } catch {
    // 保存領域が使えない場合も、現在の画面の履歴は消去する。
  }
  for (const listener of listeners) listener()
}
