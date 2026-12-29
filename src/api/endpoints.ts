import { getCreatorRow } from "../db"
import { InvalidPostContextError, isValidPostContext } from "../domain/post-identity"
import type { CreatorIndexDto } from "../infrastructure/creator-index-dto"
import type {
  AccountFavorite,
  PawAnnouncement,
  PawComment,
  PawCreator,
  PawPost,
  PawRevision,
  PawTag,
  HashLookupResult,
} from "../types"
import { request } from "./http"
import { getSettings } from "./settings-store"

export const api = {
  /** 最近の投稿 (サイト全体)。q= 検索, o= オフセット (50刻み) */
  posts: (opts: { q?: string; o?: number } = {}) => {
    const params = new URLSearchParams()
    if (opts.q) params.set("q", opts.q)
    if (opts.o) params.set("o", String(opts.o))
    if (getSettings().excludeAiPosts) params.set("hide", "(ai)")
    const query = params.toString()
    return request<PawPost[]>(`/posts${query ? `?${query}` : ""}`)
  },

  /** 全クリエイター (約10万件) */
  creators: () => request<CreatorIndexDto[]>("/creators"),

  /** クリエイター投稿一覧 */
  creatorPosts: (
    service: string,
    creatorId: string,
    opts: { q?: string; tag?: string[]; o?: number } = {},
  ) => {
    const params = new URLSearchParams()
    if (opts.q) params.set("q", opts.q)
    for (const tag of opts.tag || []) params.append("tag", tag)
    if (opts.o) params.set("o", String(opts.o))
    const query = params.toString()
    return request<PawPost[]>(`/${service}/user/${creatorId}${query ? `?${query}` : ""}`)
  },

  creatorProfile: (service: string, creatorId: string) =>
    request<PawCreator>(`/${service}/user/${creatorId}/profile`),

  creatorTags: (service: string, creatorId: string) =>
    request<PawTag[]>(`/${service}/user/${creatorId}/tags`),

  creatorAnnouncements: (service: string, creatorId: string) =>
    request<PawAnnouncement[]>(`/${service}/user/${creatorId}/announcements`),

  post: (service: string, creatorId: string, postId: string) =>
    request<PawPost>(`/${service}/user/${creatorId}/post/${postId}`),

  postRevisions: (service: string, creatorId: string, postId: string) => {
    // 投稿詳細と同じ識別子を使い、URL segment ごとに encode して要求する。
    // 不正な識別子は /undefined/... のような API URL に変換しない。
    if (!isValidPostContext({ service, creatorId, postId })) {
      return Promise.reject(new InvalidPostContextError(
        `Invalid post revision context: service=${String(service)} creatorId=${String(creatorId)} postId=${String(postId)}`,
      ))
    }
    return request<PawRevision[]>(
      `/${encodeURIComponent(service)}/user/${encodeURIComponent(creatorId)}/post/${encodeURIComponent(postId)}/revisions`,
    )
  },

  postComments: (service: string, creatorId: string, postId: string) =>
    request<PawComment[]>(`/${service}/user/${creatorId}/post/${postId}/comments`),

  /** ハッシュ (SHA-256) でファイルを検索 */
  searchHash: (hash: string) => request<HashLookupResult>(`/search_hash/${hash}`),

  // ----- 認証必要 (session cookie を Cookie ヘッダーで転送) -----

  /** アカウントのお気に入り一覧 type: "post" | "artist"
   *  sessionKey を指定すると、未保存の入力値を使った疎通確認もできる。 */
  accountFavorites: (
    type: "post" | "artist",
    sessionKey = getSettings().sessionKey,
    useCache = sessionKey === getSettings().sessionKey,
  ) =>
    request<AccountFavorite[]>(
      `/account/favorites?type=${type}`,
      undefined,
      sessionKey,
      useCache,
    ),

  favPostAdd: (service: string, creatorId: string, postId: string) =>
    request<void>(`/favorites/post/${service}/${creatorId}/${postId}`, { method: "POST" }),

  favPostRemove: (service: string, creatorId: string, postId: string) =>
    request<void>(`/favorites/post/${service}/${creatorId}/${postId}`, { method: "DELETE" }),

  favCreatorAdd: (service: string, creatorId: string) =>
    request<void>(`/favorites/creator/${service}/${creatorId}`, { method: "POST" }),

  favCreatorRemove: (service: string, creatorId: string) =>
    request<void>(`/favorites/creator/${service}/${creatorId}`, { method: "DELETE" }),

  /** 投稿を re-import 申請する */
  flagPost: (service: string, creatorId: string, postId: string) =>
    request<void>(`/${service}/user/${creatorId}/post/${postId}/flag`, { method: "POST" }),

  version: () => request<string>("/app_version"),

  /** 元サービス (fanbox / patreon) の投稿 URL。fanbox は slug サブドメイン (クリエイター
   *  索引から取得・実測: https://{slug}.fanbox.cc/posts/{id} = 200)。patreon は bare ID で
   *  実ブラウザが canonical URL へリダイレクト (実測 2026-11-18)。構成不可なら null */
  originalPostUrl: async (
    service: string,
    creatorId: string,
    postId: string,
  ): Promise<string | null> => {
    if (service === "fanbox") {
      const slug = await fanboxSlug(creatorId)
      if (!slug) return null
      return `https://${slug}.fanbox.cc/posts/${encodeURIComponent(postId)}`
    }
    if (service === "patreon") return `https://www.patreon.com/posts/${encodeURIComponent(postId)}`
    return null
  },

  /** 元サービスのクリエイターページ URL。
   *  patreon は user?u={id} が creator name へリダイレクト (実測 307)。 */
  originalCreatorUrl: async (service: string, creatorId: string): Promise<string | null> => {
    if (service === "fanbox") {
      const slug = await fanboxSlug(creatorId)
      if (!slug) return null
      return `https://${slug}.fanbox.cc`
    }
    if (service === "patreon") return `https://www.patreon.com/user?u=${encodeURIComponent(creatorId)}`
    return null
  },
}

/** fanbox の creator slug (public_id) をクリエイター索引から取得 */
async function fanboxSlug(creatorId: string): Promise<string | null> {
  try {
    const row = await getCreatorRow(`fanbox:${creatorId}`)
    return row?.publicId || null
  } catch {
    return null
  }
}
