/** 一括保存の進捗を、どの画面からでも見られるようにする小さなストア */
import { classifyDownload, type DownloadRecord } from "../domain/download-history"
import type { DownloadOutcome } from "../domain/download"
import { recordDownload } from "./history"

type DownloadPhase = "idle" | "running" | "done" | "error"

export interface DownloadStatus {
  phase: DownloadPhase
  done: number
  total: number
  saved: number
  failed: number
  outcome: DownloadOutcome | null
  updatedAt: number
}

const initial: DownloadStatus = {
  phase: "idle",
  done: 0,
  total: 0,
  saved: 0,
  failed: 0,
  outcome: null,
  updatedAt: 0,
}

let status: DownloadStatus = initial
const listeners = new Set<() => void>()
let target: Pick<DownloadRecord, "creator" | "source"> | null = null

export function getDownloadStatus(): DownloadStatus {
  return status
}

export function subscribeDownloadStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function update(patch: Partial<DownloadStatus>) {
  status = { ...status, ...patch, updatedAt: Date.now() }
  for (const listener of [...listeners]) listener()
}

/** 保存を開始した */
export function startDownload(total: number, source: NonNullable<typeof target>) {
  if (status.phase === "running") return false
  target = source
  update({ phase: "running", done: 0, total, saved: 0, failed: 0, outcome: null })
  return true
}

/** 進捗 (Rust の download-progress イベント) */
export function reportDownloadProgress(done: number, total: number) {
  if (status.phase !== "running") return
  update({ done, total })
}

/** 保存が終わった (中止を含む) */
export function completeDownload(outcome: DownloadOutcome) {
  if (!target) return
  const source = target
  target = null
  const summary = outcome.kind === "finished" ? outcome.summary : null
  const saved = summary?.saved ?? 0
  const failed = summary?.failed.length ?? 0
  const result = summary ? classifyDownload(failed, summary.cancelled) : "error"
  update({
    phase: result === "error" ? "error" : "done",
    saved,
    failed,
    outcome,
    done: summary ? status.total : status.done,
  })
  recordDownload({ ...source, finishedAt: status.updatedAt, result, saved, failed })
}

/** 表示を初期状態に戻す */
export function resetDownloadStatus() {
  update({ ...initial, updatedAt: Date.now() })
}
