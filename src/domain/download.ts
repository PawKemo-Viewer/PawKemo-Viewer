export interface DownloadImage {
  url: string
  name?: string
}

export interface DownloadSummary {
  directory: string
  saved: number
  skipped: number
  cancelled: boolean
  failed: { url: string; reason: string }[]
}

export interface DownloadProgress {
  done: number
  total: number
}

export type DownloadOutcome =
  { kind: "finished"; summary: DownloadSummary } | { kind: "error"; reason: string }
