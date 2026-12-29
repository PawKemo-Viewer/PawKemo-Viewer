import { t, type TranslationKey } from "./i18n"

/** 現在のルート種別に対応する画面ラベルの翻訳キー */
export function routeLabelKey(path: string): TranslationKey {
  if (path === "home" || path === "search") return "nav.posts"
  if (path === "creators" || path === "creator") return "nav.creators"
  if (path === "favorites") return "nav.library"
  if (path === "settings") return "nav.settings"
  if (path === "post" || path === "invalid-post") return "nav.postDetail"
  if (path === "login") return "nav.login"
  return "nav.posts"
}

/** 画面ラベル (ヘッダーやコンテキスト表示に使う) */
export function routePageLabel(path: string): string {
  return t(routeLabelKey(path))
}

/** ルート遷移時に設定する document.title */
export function routeDocumentTitle(path: string): string {
  return `${routePageLabel(path)} - PawKemoViewer`
}
