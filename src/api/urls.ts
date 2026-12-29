import { originalPostReferer } from "../domain/post-referer"
import { getPlatformRuntime } from "../platform/runtime"
import type { PawFile } from "../types"
import { getSettings } from "./settings-store"

/** 元ファイルの URL (プロキシ変換なし)。一括保存など Rust 側で取得する用途に使う。 */
export function directFileUrl(file: PawFile | undefined): string {
  if (!file) return ""
  // deferred ファイル (動画等) は署名付き一時 URL を使う
  if (file.temp_download_url) return file.temp_download_url
  if (!file.path && file.temp_url) return file.temp_url
  if (!file.path) return ""
  const server = file.server?.replace(/\/$/, "") || "https://n1.pawchive.pw"
  const name = file.name ? `?f=${encodeURIComponent(file.name)}` : ""
  return `${server}/data${file.path}${name}`
}

/** 本体ファイル URL (元ファイル名を付けてダウンロード時の名前にする)。
 *  FANBOX / Patreon の配信ホストは設定有効時に pkv:// 経由で取得する。 */
export function fileUrl(
  file: PawFile | undefined,
  service?: string,
  postId?: string,
  refererUrl?: string,
): string {
  return proxyFileUrl(directFileUrl(file), service, postId, refererUrl)
}

/** サムネイル URL (縮小画像が無い場合は画像側でフォールバック) */
export function thumbUrl(file: PawFile | undefined): string {
  if (!file?.path) return ""
  return `https://img.pawchive.pw/thumbnail/data${file.path}`
}

/** 動画ファイルかどうか */
export function isVideoFile(file: PawFile | undefined): boolean {
  if (!file) return false
  if (file.deferred) return /\.(mp4|webm|mov|m4v|m3u8)$/i.test(file.name || file.temp_url || "")
  return /\.(mp4|webm|mov|m4v|gifv)$/i.test(file.name || file.path || "")
}

export function postUrl(service: string, userId: string, postId: string): string {
  return `https://pawchive.pw/${service}/user/${userId}/post/${postId}`
}

/** ホットリンク対策 (Referer チェック) をしている可能性のあるホスト */
const HOTLINK_HOSTS = ["fanbox.cc", "patreon.com", "patreonusercontent.com", "pximg.net"]

function isHotlinkHost(hostname: string): boolean {
  return HOTLINK_HOSTS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
}

/** pawchive 本体・API・画像サーバーは常に直接通信する */
export function isPawchiveHost(hostname: string): boolean {
  return hostname === "pawchive.pw" || hostname.endsWith(".pawchive.pw")
}

/** WebView 自身・ローカルの URL は中継しない */
export function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1"
}

/** pkv カスタムプロトコルの URL 形式。
 *  Tauri は Windows / Android だけ `http://<scheme>.localhost` で配信し、
 *  それ以外の OS は `<scheme>://localhost` になる。 */
function pkvBaseUrl(): string {
  const os = getPlatformRuntime().descriptor.os
  return os === "windows" || os === "android"
    ? "http://pkv.localhost/file"
    : "pkv://localhost/file"
}

/** 外部 URL に付ける Referer。投稿コンテキストが無い場合はホスト別のトップを使う */
function proxyReferer(
  service: string | undefined,
  postId: string | undefined,
  refererUrl: string | undefined,
  hostname: string,
): string {
  if (refererUrl) return refererUrl
  if (service && postId) {
    const derived = originalPostReferer(service, postId)
    if (derived) return derived
  }
  const patreon = hostname === "patreon.com" || hostname.endsWith(".patreon.com")
    || hostname === "patreonusercontent.com" || hostname.endsWith(".patreonusercontent.com")
  return patreon ? "https://www.patreon.com/" : "https://www.fanbox.cc/"
}

/** pkv プロトコル経由 URL (Rust 側でリファラーを偽装して中継) */
function pkvProxyUrl(url: string, referer: string): string {
  return `${pkvBaseUrl()}?u=${encodeURIComponent(url)}&r=${encodeURIComponent(referer)}`
}

/** リファラーチェックでブロックされる可能性のあるファイル URL を pkv 経由に変換する。
 *  - ホットリンク対策ホスト (FANBOX / Patreon 等) は常に対象
 *  - それ以外の外部ホストも、投稿コンテキストの元記事 Referer がある場合に対象
 *  - pawchive 自身のミラー (n1 / img) は常に直接 */
export function proxyFileUrl(
  url: string,
  service?: string,
  postId?: string,
  refererUrl?: string,
): string {
  if (!url) return url
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return url
  if (isPawchiveHost(parsed.hostname) || isLocalHost(parsed.hostname)) return url
  if (!getSettings().proxyImages) return url
  if (!refererUrl && !isHotlinkHost(parsed.hostname)) return url
  return pkvProxyUrl(parsed.toString(), proxyReferer(service, postId, refererUrl, parsed.hostname))
}

export function creatorUrl(service: string, userId: string): string {
  return `https://pawchive.pw/${service}/user/${userId}`
}

/** クリエイターバナー (webp。存在しない場合は 204 が返る) */
export function creatorBannerUrl(service: string, userId: string): string {
  return `https://pawchive.pw/banners/${service}/${userId}`
}
