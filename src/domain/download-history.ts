export type DownloadResult = "done" | "error" | "cancelled"
export interface DownloadRecord {
  finishedAt: number
  creator: string
  source: "post" | "external"
  result: DownloadResult
  saved: number
  failed: number
}

export const DOWNLOAD_HISTORY_LIMIT = 100

export function classifyDownload(failed: number, cancelled = false): DownloadResult {
  return cancelled ? "cancelled" : failed > 0 ? "error" : "done"
}

export function decodeDownloadHistory(json: string): DownloadRecord[] {
  try {
    const rows: unknown = JSON.parse(json)
    return Array.isArray(rows) ? rows.filter(isRecord).slice(0, DOWNLOAD_HISTORY_LIMIT) : []
  } catch {
    return []
  }
}

function isRecord(value: unknown): value is DownloadRecord {
  if (typeof value !== "object" || value === null) return false
  const row = value as Partial<DownloadRecord>
  return (
    typeof row.finishedAt === "number" &&
    Number.isFinite(row.finishedAt) &&
    typeof row.creator === "string" &&
    (row.source === "post" || row.source === "external") &&
    (row.result === "done" || row.result === "error" || row.result === "cancelled") &&
    Number.isSafeInteger(row.saved) &&
    Number.isSafeInteger(row.failed)
  )
}
