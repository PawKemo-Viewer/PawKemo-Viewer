/** 投稿の tags を正規化する。
 *  詳細 API は tags を **PostgreSQL 配列リテラル文字列**で返すことがある
 *  (実測 2026-11-18: "tags":"{\"one piece\"}" = text[] の文字列化)。
 *  配列 / JSON 文字列 / PG 配列リテラルの両方に対応 */
export function normalizeTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string")
  if (typeof value === "string") {
    const text = value.trim()
    try {
      const parsed = JSON.parse(text) as unknown
      if (Array.isArray(parsed)) return normalizeTags(parsed)
    } catch {
      /* JSON でなければ下で PG 配列リテラルとして試す */
    }
    // PostgreSQL 配列リテラル (例: {"one piece"} / {"a","b c"})
    if (text.startsWith("{") && text.endsWith("}")) {
      const inner = text.slice(1, -1).trim()
      if (!inner) return []
      const result: string[] = []
      const pattern = /"((?:[^"\\]|\\.)*)"|([^,]+)/g
      let match: RegExpExecArray | null
      while ((match = pattern.exec(inner))) {
        if (match[1] !== undefined) {
          result.push(match[1].replace(/\\(.)/g, "$1"))
        } else if (match[2] !== undefined) {
          const item = match[2].trim()
          if (item) result.push(item)
        }
      }
      return result
    }
  }
  return []
}
