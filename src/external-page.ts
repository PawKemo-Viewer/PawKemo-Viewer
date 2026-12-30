import { DEBUG_DIAG } from "./build-flags"
import { isAllowedExternalPageUrl } from "./external-page-url"
import { traceExternalPage, traceExternalPageError } from "./external-page-diagnostics"
import { getPlatformRuntime } from "./platform/runtime"
import type { ExternalPageContext, ExternalPageDownload } from "./platform/contracts"

/** 外部ページとして開いてよい URL か。判定は external-page-url に置く。 */
export { isAllowedExternalPageUrl }

/**
 * 実オリジンのまま外部ページを開けるプラットフォームか。
 * Android / iOS はネイティブビュー、デスクトップは専用ウィンドウで
 * 最初のナビゲーションに Referer を付ける (Windows / macOS / Linux)。
 */
export function canOpenExternalPage(): boolean {
  const { descriptor, services } = getPlatformRuntime()
  return Boolean(services.externalPages && descriptor.os !== "unknown")
}

/** 元記事 URL を Referer にして、外部ページをネイティブビューで開く */
export async function openExternalPage(
  url: string,
  referer: string,
  context?: ExternalPageContext,
): Promise<void> {
  if (!isAllowedExternalPageUrl(url)) {
    if (DEBUG_DIAG) traceExternalPage("external_page_url_rejected")
    return
  }
  const externalPages = getPlatformRuntime().services.externalPages
  if (!externalPages) return
  const args = {
    url,
    referer,
    creatorName: context?.creatorName ?? "",
    service: context?.service ?? "",
    creatorId: context?.creatorId ?? "",
    postId: context?.postId ?? "",
  }
  if (DEBUG_DIAG) {
    traceExternalPage("invoke_started")
    const timer = setTimeout(() => traceExternalPage("invoke_pending"), 5000)
    try {
      await externalPages.open(args)
      traceExternalPage("invoke_resolved")
    } catch (error) {
      traceExternalPageError(error)
      throw error
    } finally {
      clearTimeout(timer)
    }
    return
  }
  await externalPages.open(args)
}

/**
 * 外部ページの「画像を保存」で書き出された一覧を取り出す。
 * 何も無ければ null。取り出したファイルは Rust 側で削除される。
 */
export async function takeExternalPageImages(): Promise<ExternalPageDownload | null> {
  if (!canOpenExternalPage()) return null
  try {
    const payload = await getPlatformRuntime().services.externalPages?.takeImages()
    if (!payload || !Array.isArray(payload.images) || payload.images.length === 0) return null
    return payload
  } catch {
    return null
  }
}
