/** Platform foundation contracts. OS implementations are injected by family adapters. */
import type { PlatformType } from "./environment"
import type { DownloadImage, DownloadProgress, DownloadSummary } from "../domain/download"

export type PlatformFamily = "desktop" | "mobile" | "web"

export interface PlatformDescriptor {
  family: PlatformFamily
  os: PlatformType
  isNative: boolean
}

export interface KeyValueStorage {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

/** Storage areas are resolved by native platform APIs, not hard-coded paths. */
export type StorageArea = "primary-private" | "secondary-accessible"
export interface StorageLocationService {
  resolve(
    area: StorageArea,
    purpose: "logs" | "locales" | "exports" | "backup" | "general",
  ): Promise<string | null>
}

export interface LocaleFileSet {
  dir: string
  files: { code: string; json: string }[]
  invalid: string[]
}
export interface LocaleService {
  listExternal(): Promise<LocaleFileSet | null>
  listSecondary?(): Promise<LocaleFileSet | null>
  writeSecondary?(code: string, json: string): Promise<void>
  exportToFolder?(code: string, json: string): Promise<boolean>
  write?(code: string, json: string, replaceExisting?: boolean): Promise<void>
  delete?(code: string): Promise<boolean>
}

export type JsonPurpose = "locale" | "backup"
export type JsonOpenResult = { kind: "cancelled" } | { kind: "selected"; name: string; json: string }
export type FileSaveResult = { kind: "cancelled" } | { kind: "saved"; path?: string }

export interface UserFilePicker {
  open(purpose: JsonPurpose): Promise<JsonOpenResult>
  save(purpose: JsonPurpose | "log", filename: string, text: string): Promise<FileSaveResult>
  appDirectory?: {
    openBackup(): Promise<JsonOpenResult | { kind: "missing" }>
    save(purpose: "backup" | "log", filename: string, text: string): Promise<FileSaveResult>
  }
}

export interface LocalePicker {
  open(): Promise<JsonOpenResult>
  save(code: string, json: string): Promise<FileSaveResult>
  saveToAppDirectory?(code: string, json: string): Promise<{ kind: "saved"; path: string }>
}

export interface FileExportService {
  exportText(filename: string, content: string): Promise<string>
}

export interface ClipboardService {
  readText(): Promise<string | null>
  writeText(text: string): Promise<boolean>
}

export interface LifecycleService {
  onBackRequested(handler: (canGoBack: boolean) => void): () => void
  exit(): Promise<void>
}

export interface LoggingService {
  append(line: string): void
}

export interface PermissionService {
  request(permission: string): Promise<boolean>
}

export interface IndexedDatabaseService {
  open(name: string, version: number, upgrade: (db: IDBDatabase) => void): Promise<IDBDatabase>
}

export interface PawchiveApiRequest {
  path: string
  method: string
  sessionKey: string | null
  timeoutSecs: number | null
}

export interface PawchiveApiTransport {
  request(request: PawchiveApiRequest): Promise<string>
}

export interface DownloadRequest {
  creatorName: string
  service: string
  creatorId: string
  referer: string
  images: DownloadImage[]
  pages: string[]
  sessionKey: string | null
  imageReferer: string | null
}
export interface DownloadService {
  save(request: DownloadRequest): Promise<DownloadSummary>
  cancel(): Promise<void>
  onProgress(handler: (progress: DownloadProgress) => void): () => void
}

export interface ExternalPageContext {
  creatorName: string
  service: string
  creatorId: string
  postId: string
}
export interface ExternalPageDownload extends Partial<ExternalPageContext> {
  referer?: string
  pageUrl?: string
  images: string[]
}
export interface ExternalPageService {
  open(request: ExternalPageContext & { url: string; referer: string }): Promise<void>
  takeImages(): Promise<ExternalPageDownload | null>
  onImages(handler: (selection: ExternalPageDownload) => void): () => void
}

export interface NativeAppService {
  version(): Promise<string>
  login(request: { username: string; password: string; timeoutSecs: number | null }): Promise<{
    ok: boolean
    session?: string
    error?: string
  }>
}

/** Service integration points; optional until each migration is completed. */
export interface SessionStorageService {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

export interface PlatformServices {
  indexedDatabase?: IndexedDatabaseService
  sessionStorage?: SessionStorageService
  storage?: KeyValueStorage
  storageLocations?: StorageLocationService
  network?: PawchiveApiTransport
  downloads?: DownloadService
  externalPages?: ExternalPageService
  nativeApp?: NativeAppService
  logging?: LoggingService
  files?: FileExportService
  locale?: LocaleService
  userFiles?: UserFilePicker
  localePicker?: LocalePicker
  clipboard?: ClipboardService
  lifecycle?: LifecycleService
  permissions?: PermissionService
}

export interface PlatformRuntime {
  descriptor: PlatformDescriptor
  services: PlatformServices
}
