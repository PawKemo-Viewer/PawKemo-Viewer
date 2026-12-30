import type { CreatorRow } from "../application/creator-index-repository"
import { openDb, tx } from "./core"
import { getMeta, setMeta } from "./meta"

/**
 * クリエイター索引のバージョン。
 * v1: per-row + name/id のみ / v2: pack (name + id + slug + favorited)
 * **pack v3: updated / indexed を追加** - 現行
 *
 * パック形式: 1 行 = service,id,name,nameLower,slug,favorited,updated,indexed、
 * 行区切り \u001e、nameLower 順ソート済み。99,231 行を 1 レコード (約 6MB) で保存し、
 * put x 99k / getAll x 99k オブジェクト復元を 1 put / 1 get + 文字列 split に置き換える。
 * 旧 per-row ストアは移行元としてのみ使用し、パック保存後に clear する。
 *
 * 注: 一時的に v3 (kanaLower 追加) を出したが、かな正規化は複雑すぎるため撤去。
 * かな入力はクエリ側のローマ字変換 (kanaToRomaji) のみで slug にマッチさせる。
 * decode は v3 レイアウト (7 フィールド) も自動判別して読める。
 */
export const SEARCH_INDEX_VERSION = 3

const PACK_META_KEY = "creatorsPack"
const ROW_SEP = "\u001e"
const FIELD_SEP = "\u001f"

/** カタカナ -> ひらがな (kanaToRomaji 内部用) */
function kataToHira(value: string): string {
  return value.replace(/[\u30A1-\u30F6]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0x60))
}

const ROMA_BASE: Record<string, string> = {
  あ: "a",
  い: "i",
  う: "u",
  え: "e",
  お: "o",
  か: "ka",
  き: "ki",
  く: "ku",
  け: "ke",
  こ: "ko",
  さ: "sa",
  し: "shi",
  す: "su",
  せ: "se",
  そ: "so",
  た: "ta",
  ち: "chi",
  つ: "tsu",
  て: "te",
  と: "to",
  な: "na",
  に: "ni",
  ぬ: "nu",
  ね: "ne",
  の: "no",
  は: "ha",
  ひ: "hi",
  ふ: "fu",
  へ: "he",
  ほ: "ho",
  ま: "ma",
  み: "mi",
  む: "mu",
  め: "me",
  も: "mo",
  や: "ya",
  ゆ: "yu",
  よ: "yo",
  ら: "ra",
  り: "ri",
  る: "ru",
  れ: "re",
  ろ: "ro",
  わ: "wa",
  ゐ: "wi",
  ゑ: "we",
  を: "wo",
  ん: "n",
  が: "ga",
  ぎ: "gi",
  ぐ: "gu",
  げ: "ge",
  ご: "go",
  ざ: "za",
  じ: "ji",
  ず: "zu",
  ぜ: "ze",
  ぞ: "zo",
  だ: "da",
  ぢ: "di",
  づ: "du",
  で: "de",
  ど: "do",
  ば: "ba",
  び: "bi",
  ぶ: "bu",
  べ: "be",
  ぼ: "bo",
  ぱ: "pa",
  ぴ: "pi",
  ぷ: "pu",
  ぺ: "pe",
  ぽ: "po",
  ゔ: "vu",
}

const ROMA_COMBO: Record<string, string> = {
  きゃ: "kya",
  きゅ: "kyu",
  きょ: "kyo",
  しゃ: "sha",
  しゅ: "shu",
  しょ: "sho",
  ちゃ: "cha",
  ちゅ: "chu",
  ちょ: "cho",
  にゃ: "nya",
  にゅ: "nyu",
  にょ: "nyo",
  ひゃ: "hya",
  ひゅ: "hyu",
  ひょ: "hyo",
  みゃ: "mya",
  みゅ: "myu",
  みょ: "myo",
  りゃ: "rya",
  りゅ: "ryu",
  りょ: "ryo",
  ぎゃ: "gya",
  ぎゅ: "gyu",
  ぎょ: "gyo",
  じゃ: "ja",
  じゅ: "ju",
  じょ: "jo",
  びゃ: "bya",
  びゅ: "byu",
  びょ: "byo",
  ぴゃ: "pya",
  ぴゅ: "pyu",
  ぴょ: "pyo",
  ふぁ: "fa",
  ふぃ: "fi",
  ふぇ: "fe",
  ふぉ: "fo",
  てぃ: "thi",
  でぃ: "dhi",
  とぅ: "tu",
  うぇ: "we",
  うぃ: "wi",
}

/** ひらがな/カタカナ混在文字列 -> ローマ字 (検索クエリ変換用)。
 *  かな入力「たては」「タテハ」-> "tateha" として slug (public_id) にマッチさせる */
function kanaToRomaji(value: string): string {
  const hira = kataToHira(value)
  let output = ""
  for (let i = 0; i < hira.length; i++) {
    const two = hira.slice(i, i + 2)
    const combo = ROMA_COMBO[two]
    if (combo) {
      output += combo
      i++
      continue
    }
    const character = hira[i]
    const next = hira[i + 1] || ""
    if (character === "っ") {
      // 促音: 直後の子音を重ねる (っか->kk)
      const romaji = ROMA_BASE[next] || (next && ROMA_COMBO[hira.slice(i + 1, i + 3)])
      if (romaji) output += romaji[0]
      else output += "xtu"
      continue
    }
    const romaji = ROMA_BASE[character]
    output += romaji !== undefined ? romaji : character // 漢字・英数・記号はそのまま
  }
  return output
}

let indexRows: CreatorRow[] | null = null
let indexPromise: Promise<CreatorRow[]> | null = null

/** 索引再構築 (saveCreators) 後に呼んでメモリ索引を作り直させる */
export function invalidateCreatorIndex(): void {
  indexRows = null
  indexPromise = null
}

function sanitizeField(value: string): string {
  return value.replace(/[\u001e\u001f]/g, " ")
}

/** パック文字列 -> 行配列 (nameLower 順 = パック保存順)。
 *  一時リリースした v3 レイアウト (kanaLower を挟んだ 7 フィールド) も
 *  自動判別で読み飛ばす (互換維持)。現行は 8 フィールド */
function decodePack(pack: string): CreatorRow[] {
  const output: CreatorRow[] = []
  for (const line of pack.split(ROW_SEP)) {
    if (!line) continue
    const fields = line.split(FIELD_SEP)
    const service = fields[0]
    const id = fields[1]
    if (!service || !id) continue
    const name = fields[2] || id
    const nameLower = fields[3] || name.toLowerCase()
    const row: CreatorRow = { key: `${service}:${id}`, id, service, name, nameLower }
    const current = fields.length >= 8
    const legacyV3 = fields.length === 7
    const slug = (current ? fields[4] : legacyV3 ? fields[5] : fields[4]) || ""
    const favorited = Number((current ? fields[5] : legacyV3 ? fields[6] : fields[5]) || "") || 0
    const updated = current ? Number(fields[6]) : 0
    const indexed = current ? Number(fields[7]) : 0
    if (updated > 0) row.updated = updated
    if (indexed > 0) row.indexed = indexed
    if (slug) {
      row.publicId = slug
      row.publicIdLower = slug
    }
    if (favorited > 0) row.favorited = favorited
    output.push(row)
  }
  return output
}

/** 行配列 -> パック文字列 (nameLower / id 順にソートして固定順を保証) */
function encodePack(rows: CreatorRow[]): string {
  const sorted = [...rows].sort((a, b) => {
    if (a.nameLower !== b.nameLower) return a.nameLower < b.nameLower ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return sorted
    .map((row) =>
      [
        sanitizeField(row.service),
        sanitizeField(row.id),
        sanitizeField(row.name),
        sanitizeField(row.nameLower),
        sanitizeField(row.publicIdLower || ""),
        String(row.favorited || 0),
        String(row.updated || 0),
        String(row.indexed || 0),
      ].join(FIELD_SEP),
    )
    .join(ROW_SEP)
}

/** 旧 per-row ストアの全行 (移行元) */
export async function getAllCreatorRows(): Promise<CreatorRow[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction("creators", "readonly").objectStore("creators").getAll()
    request.onsuccess = () => resolve((request.result as CreatorRow[]).filter(Boolean))
    request.onerror = () => reject(request.error)
  })
}

async function clearCreatorRows(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("creators", "readwrite")
    transaction.objectStore("creators").clear()
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })
}

function loadIndex(): Promise<CreatorRow[]> {
  if (indexRows) return Promise.resolve(indexRows)
  if (!indexPromise) {
    indexPromise = (async () => {
      // パック (単一レコード) を優先。無ければ旧 per-row ストア (移行元)
      const pack = await getMeta<string>(PACK_META_KEY)
      if (pack) return decodePack(pack)
      return getAllCreatorRows()
    })()
      .then((rows) => {
        indexRows = rows
        return rows
      })
      .catch((error) => {
        indexPromise = null
        throw error
      })
  }
  return indexPromise
}

/**
 * 検索クエリの正規化。URL 貼り付け (https://tateha.fanbox.cc 等) から
 * slug / ID とサービスを取り出す。
 */
export function normalizeCreatorQuery(raw: string): { q: string; service?: string; postId?: string } {
  const value = raw.trim()
  if (!value) return { q: "" }
  // 投稿 URL (slug サブドメイン / www + @slug の両パターン・実測どちらも同着地):
  //   https://{slug}.fanbox.cc/posts/{id} / https://www.fanbox.cc/@{slug}/posts/{id}
  let match = value.match(/^(?:https?:\/\/)?([a-z0-9_-]+)\.fanbox\.cc\/posts\/(\d+)/i)
  if (match) return { q: match[1].toLowerCase(), service: "fanbox", postId: match[2] }
  match = value.match(/^(?:https?:\/\/)?(?:www\.)?fanbox\.cc\/@([a-z0-9_-]+)\/posts\/(\d+)/i)
  if (match) return { q: match[1].toLowerCase(), service: "fanbox", postId: match[2] }
  match = value.match(/^(?:https?:\/\/)?([a-z0-9_-]+)\.fanbox\.cc/i)
  if (match) return { q: match[1].toLowerCase(), service: "fanbox" }
  match = value.match(/^(?:https?:\/\/)?(?:www\.)?fanbox\.cc\/@([a-z0-9_-]+)/i)
  if (match) return { q: match[1].toLowerCase(), service: "fanbox" }
  match = value.match(/^(?:https?:\/\/)?(?:www\.)?patreon\.com\/user\?u=(\d+)/i)
  if (match) return { q: match[1], service: "patreon" }
  match = value.match(/^(?:https?:\/\/)?(?:www\.)?patreon\.com\/@?([A-Za-z0-9_-]+)/i)
  if (match) return { q: match[1].toLowerCase(), service: "patreon" }
  return { q: value }
}

/**
 * マッチ度スコア: 0 = 完全一致, 1 = 前方一致, 2 = 部分一致, -1 = 対象外。
 * ID・slug は (入力値 / かな->ローマ字) の両表記で判定する
 * (「たては」-> tateha が slug 一致 -> 立羽 がヒットする等)。
 * 名前は nameLower のみ (かな正規化は索引側で行わない方針)。
 */
function rankRow(row: CreatorRow, query: string, queryRomaji: string, service?: string): number {
  if (service && row.service !== service) return -1
  const queries = queryRomaji !== query ? [query, queryRomaji] : [query]
  for (const tier of [0, 1, 2]) {
    for (const value of [row.id, row.publicIdLower].filter(Boolean) as string[]) {
      for (const candidate of queries) {
        if (
          (tier === 0 && value === candidate) ||
          (tier === 1 && value.startsWith(candidate)) ||
          (tier === 2 && value.includes(candidate))
        ) {
          return tier
        }
      }
    }
    const name = row.nameLower
    if (
      (tier === 0 && name === query) ||
      (tier === 1 && name.startsWith(query)) ||
      (tier === 2 && name.includes(query))
    ) {
      return tier
    }
  }
  return -1
}

/** 名前/ID/slug (表記ゆれ吸収込み) で検索。完全一致 > 前方一致 > 部分一致 の順で返す */
export async function searchCreators(qRaw: string, limit = 60): Promise<CreatorRow[]> {
  const { q: rawQuery, service } = normalizeCreatorQuery(qRaw)
  const query = rawQuery.toLowerCase() // nameLower / slug は小文字統一で比較
  const rows = await loadIndex()
  if (!query) return rows.slice(0, limit)
  const queryRomaji = kanaToRomaji(query)
  const scored: { row: CreatorRow; score: number; favorited: number }[] = []
  for (const row of rows) {
    const score = rankRow(row, query, queryRomaji, service)
    if (score >= 0) scored.push({ row, score, favorited: row.favorited || 0 })
  }
  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score
    if (a.favorited !== b.favorited) return b.favorited - a.favorited // 同スコアは人気度順
    return a.row.nameLower < b.row.nameLower ? -1 : 1
  })
  return scored.slice(0, limit).map((entry) => entry.row)
}

/**
 * 索引をパック (単一レコード) として保存。
 * 旧 per-row ストア (99k put) と比べ、1 put / 1 文字列で済み高速・小容量。
 */
export async function saveCreators(rows: CreatorRow[]): Promise<void> {
  const pack = encodePack(rows)
  await setMeta(PACK_META_KEY, pack)
  // パック文字列の実サイズ (設定 -> キャッシュ に表示)
  await setMeta("creatorsPackBytes", new Blob([pack]).size)
  await setMeta("creatorsCount", rows.length)
  await setMeta("creatorsIndexVersion", SEARCH_INDEX_VERSION)
  await setMeta("creatorsFetchedAt", Date.now())
  // 旧 per-row ストアは移行元としてのみ使用。パック保存済みなら空にして容量解放
  try {
    await clearCreatorRows()
  } catch {
    /* clear 失敗は無害 (次回再構築で上書き) */
  }
  invalidateCreatorIndex()
}

export async function creatorsCount(): Promise<number> {
  const packed = await getMeta<string>(PACK_META_KEY)
  if (packed !== undefined) {
    const count = await getMeta<number>("creatorsCount")
    if (typeof count === "number") return count
    return decodePack(packed).length // メタが無い場合の保険 (通常到達しない)
  }
  return tx("creators", "readonly", (store) => store.count())
}

export async function getCreatorRow(key: string): Promise<CreatorRow | undefined> {
  try {
    const rows = await loadIndex()
    const hit = rows.find((row) => row.key === key)
    if (hit) return hit
  } catch {
    /* fallthrough: 旧ストア直接参照 */
  }
  return tx("creators", "readonly", (store) => store.get(key))
}

/** キャッシュ情報 (設定 -> キャッシュ にサイズ表示) */
export interface CreatorCacheInfo {
  count: number
  bytes: number
  fetchedAt?: number
}

export async function creatorCacheInfo(): Promise<CreatorCacheInfo> {
  const count = await creatorsCount()
  let bytes = await getMeta<number>("creatorsPackBytes")
  if (typeof bytes !== "number") {
    // 旧データ (サイズメタが無い) はパック文字列から算出
    const packed = await getMeta<string>(PACK_META_KEY)
    bytes = packed ? new Blob([packed]).size : 0
  }
  const fetchedAt = await getMeta<number>("creatorsFetchedAt")
  return { count, bytes: bytes || 0, fetchedAt }
}

/** クリエイターキャッシュを全消去 (パック索引 + 旧 per-row ストア + メタ) */
export async function clearCreatorCache(): Promise<void> {
  await setMeta(PACK_META_KEY, undefined)
  await setMeta("creatorsPackBytes", undefined)
  await setMeta("creatorsCount", undefined)
  await setMeta("creatorsIndexVersion", undefined)
  await setMeta("creatorsFetchedAt", undefined)
  await clearCreatorRows()
  invalidateCreatorIndex()
}
