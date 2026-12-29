import { accountIdFromSession } from "../domain/session-account"
import { parseSettings, type Settings } from "../domain/settings"
import { getPlatformRuntime } from "../platform/runtime"
import { clearApiCache } from "./cache"

const SETTINGS_KEY = "pawkemo-settings"

/** 設定変更を上位コンポーネント (App) に通知するイベント名。 */
export const SETTINGS_CHANGED_EVENT = "pawkemo-settings-changed"

function settingsStorage() {
  return getPlatformRuntime().services.storage
}

function loadSettings(): Settings {
  try {
    return parseSettings(settingsStorage()?.get(SETTINGS_KEY) ?? null)
  } catch {
    return parseSettings(null)
  }
}

function saveSettings(value: Settings): void {
  try {
    settingsStorage()?.set(SETTINGS_KEY, JSON.stringify(value))
  } catch {
    /* unavailable storage */
  }
}

let settings: Settings = loadSettings()

/** Reload settings after runtime adapter initialization so the service boundary is used. */
export function initializeSettingsStorage(): void {
  settings = loadSettings()
  // 以前の版や診断画面から session だけが保存された場合、accountId が空のままになる。
  // session に埋め込まれた account_id から復元し、次回起動でも不明表示にならないようにする。
  if (!settings.accountId && settings.sessionKey) {
    const accountId = accountIdFromSession(settings.sessionKey)
    if (accountId) {
      settings = { ...settings, accountId }
      saveSettings(settings)
    }
  }
}

export function getSettings(): Settings {
  return settings
}

export function updateSettings(patch: Partial<Settings>): void {
  const sessionChanged = patch.sessionKey !== undefined && patch.sessionKey !== settings.sessionKey
  let next = settings
  if (sessionChanged) {
    // session が変わったら前のアカウント表示を引き継がない。
    // accountId の指定が無い場合は session の account_id から導出する。
    next = {
      ...settings,
      accountId: patch.accountId ?? accountIdFromSession(patch.sessionKey ?? "") ?? "",
    }
    clearApiCache()
  }
  settings = { ...next, ...patch }
  saveSettings(settings)
  // App 等の上位コンポーネントに変更を通知 (即時反映)
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SETTINGS_CHANGED_EVENT))
  }
}
