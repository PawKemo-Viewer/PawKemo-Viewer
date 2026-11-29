import { getSettings } from "./api"

/** 法務文書は配布リポジトリの main ブランチ docs/legal を正本とする。 */
const REPOSITORY_URL = "https://github.com/PawKemo-Viewer/PawKemo-Viewer"
const LEGAL_BASE = `${REPOSITORY_URL}/blob/main/docs/legal`
const ISSUES_URL = `${REPOSITORY_URL}/issues`
const RIGHTS_CONTACT_URL = `${REPOSITORY_URL}/issues`

function localeSuffix(): "ja" | "en" {
  return getSettings().locale === "ja" ? "ja" : "en"
}

export function termsUrl(): string {
  return `${LEGAL_BASE}/terms.${localeSuffix()}.md`
}

export function privacyUrl(): string {
  return `${LEGAL_BASE}/privacy.${localeSuffix()}.md`
}

/** 一般の連絡先 (不具合・要望) */
export function contactUrl(): string {
  return ISSUES_URL
}

/** 権利侵害・削除依頼・プライバシー用の連絡先 */
export function rightsContactUrl(): string {
  return RIGHTS_CONTACT_URL
}
