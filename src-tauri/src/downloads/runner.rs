//! 一括画像ダウンロードの実行制御、進捗イベント、結果集計。

use super::fetch::{FetchKind, fetch, fetch_image, file_name_for, is_allowed_referer};
use super::page::{extract_page_images, is_tracking_pixel};
#[cfg(target_os = "android")]
use super::storage::store_shared;
use super::storage::{
    DownloadTarget, atomic_write, creator_target, sanitize_segment, unique_file_path,
};
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::Emitter;

/// 1 回の実行で保存する合計バイト数
const MAX_TOTAL_BYTES: u64 = 512 * 1024 * 1024;
/// 1 回の実行で保存する最大ファイル数
const MAX_FILES: usize = 300;
/// 1 回の実行で開く外部ページ数
const MAX_PAGES: usize = 3;
/// ファイル取得の間隔
const FETCH_INTERVAL: Duration = Duration::from_millis(200);

static DOWNLOAD_RUNNING: AtomicBool = AtomicBool::new(false);
static DOWNLOAD_CANCELLED: AtomicBool = AtomicBool::new(false);

#[derive(serde::Deserialize)]
pub(crate) struct DownloadImage {
    pub(crate) url: String,
    #[serde(default)]
    pub(crate) name: Option<String>,
}

#[derive(serde::Serialize)]
pub(crate) struct DownloadFailure {
    pub(crate) url: String,
    pub(crate) reason: String,
}

#[derive(serde::Serialize)]
pub(crate) struct DownloadSummary {
    pub(crate) directory: String,
    pub(crate) saved: usize,
    pub(crate) skipped: usize,
    pub(crate) cancelled: bool,
    pub(crate) failed: Vec<DownloadFailure>,
}

#[tauri::command]
pub(crate) fn cancel_download() {
    DOWNLOAD_CANCELLED.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub(crate) async fn download_post_images(
    app: tauri::AppHandle,
    creator_name: String,
    service: String,
    creator_id: String,
    referer: String,
    images: Vec<DownloadImage>,
    pages: Vec<String>,
    session_key: Option<String>,
    image_referer: Option<String>,
) -> Result<DownloadSummary, String> {
    if !is_allowed_referer(&referer) {
        return Err("referer must be a FANBOX or Patreon page".to_string());
    }
    // 実行ロックは Drop で必ず解除する (Future の drop でも残らない)
    let _running = DownloadGuard::acquire()?;
    DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
    // 外部ページから集めた画像は、そのページ自身を Referer にしないと 403 になることがある
    let image_referer = match image_referer.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => match reqwest::Url::parse(value) {
            Ok(url) if matches!(url.scheme(), "http" | "https") && url.host_str().is_some() => {
                Some(value.to_string())
            }
            _ => return Err("invalid image referer".to_string()),
        },
        _ => None,
    };

    let app_for_worker = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        // 保存先の決定は Android でプラグイン呼び出し (block_on) を伴うため、
        // async ランタイムのスレッドではなくブロッキングスレッドで行う。
        let target = creator_target(&app_for_worker, &creator_name, &service, &creator_id)?;
        run_download(
            &app_for_worker,
            &target,
            &referer,
            images,
            pages,
            session_key,
            image_referer,
        )
    })
    .await;

    match result {
        Ok(summary) => summary,
        Err(error) => Err(error.to_string()),
    }
}

/// 一括保存の実行ロック。Drop で必ず解除する。
struct DownloadGuard;

impl DownloadGuard {
    fn acquire() -> Result<Self, String> {
        if DOWNLOAD_RUNNING.swap(true, Ordering::SeqCst) {
            return Err("download already running".to_string());
        }
        Ok(Self)
    }
}

impl Drop for DownloadGuard {
    fn drop(&mut self) {
        DOWNLOAD_RUNNING.store(false, Ordering::SeqCst);
    }
}

struct Downloader<'a> {
    app: &'a tauri::AppHandle,
    target: &'a DownloadTarget,
    session: Option<String>,
    seen: HashSet<String>,
    width: usize,
    saved: usize,
    skipped: usize,
    processed: usize,
    total: usize,
    total_bytes: u64,
    failed: Vec<DownloadFailure>,
    cancelled: bool,
}

impl<'a> Downloader<'a> {
    fn new(
        app: &'a tauri::AppHandle,
        target: &'a DownloadTarget,
        total: usize,
        session: Option<String>,
    ) -> Self {
        let width = total.max(1).to_string().len().max(3);
        Self {
            app,
            target,
            session,
            seen: HashSet::new(),
            width,
            saved: 0,
            skipped: 0,
            processed: 0,
            total,
            total_bytes: 0,
            failed: Vec::new(),
            cancelled: false,
        }
    }

    /// 中止要求を確認する。中止済みなら true を返す。
    fn stop_requested(&mut self) -> bool {
        if DOWNLOAD_CANCELLED.load(Ordering::SeqCst) {
            self.cancelled = true;
        }
        self.cancelled
    }

    fn pause(&self) {
        if self.processed > 0 {
            std::thread::sleep(FETCH_INTERVAL);
        }
    }

    fn emit(&self) {
        let _ = self.app.emit(
            "download-progress",
            serde_json::json!({ "done": self.processed, "total": self.total }),
        );
    }

    /// 1 件取得して保存する。重複と失敗はその場で記録する。
    fn fetch_and_store(&mut self, url: &str, name: Option<&str>, referer: &str) {
        if !self.seen.insert(url.to_string()) {
            self.skipped += 1;
            self.processed += 1;
            self.emit();
            return;
        }
        self.pause();
        match fetch_image(url, referer, self.session.as_deref()) {
            Ok((bytes, derived_name)) => {
                let chosen = name
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(|value| value.to_string())
                    .unwrap_or(derived_name);
                self.store(url, &chosen, &bytes);
            }
            Err(reason) => self.failed.push(DownloadFailure {
                url: url.to_string(),
                reason,
            }),
        }
        self.processed += 1;
        self.emit();
    }

    /// 取得済みのバイト列を連番付きで保存する。
    fn store(&mut self, url: &str, name: &str, bytes: &[u8]) {
        // 1x1 のトラッキングピクセルなどは保存しない
        if is_tracking_pixel(bytes) {
            self.skipped += 1;
            return;
        }
        if self.total_bytes + bytes.len() as u64 > MAX_TOTAL_BYTES {
            self.failed.push(DownloadFailure {
                url: url.to_string(),
                reason: "total size limit".to_string(),
            });
            return;
        }
        // 保存する 1 枚目でディレクトリを作る (0 件のときに空フォルダーを残さない)
        if self.saved == 0 {
            if let Err(reason) = std::fs::create_dir_all(&self.target.staging) {
                self.failed.push(DownloadFailure {
                    url: url.to_string(),
                    reason: reason.to_string(),
                });
                return;
            }
        }
        let prefixed = format!(
            "{:0width$}_{}",
            self.saved + 1,
            sanitize_segment(name, "image"),
            width = self.width
        );
        let path = unique_file_path(&self.target.staging, &prefixed);
        if let Err(reason) = atomic_write(&path, bytes) {
            self.failed.push(DownloadFailure {
                url: url.to_string(),
                reason,
            });
            return;
        }
        // Android の共有 Downloads は MediaStore 経由で移す
        if let Some(relative) = self.target.shared.as_deref() {
            #[cfg(target_os = "android")]
            if let Err(reason) = store_shared(self.app, &path, &prefixed, relative) {
                self.failed.push(DownloadFailure {
                    url: url.to_string(),
                    reason,
                });
                return;
            }
            #[cfg(not(target_os = "android"))]
            let _ = relative;
        }
        self.saved += 1;
        self.total_bytes += bytes.len() as u64;
    }

    fn into_summary(self) -> DownloadSummary {
        DownloadSummary {
            directory: self.target.display.to_string_lossy().to_string(),
            saved: self.saved,
            skipped: self.skipped,
            cancelled: self.cancelled,
            failed: self.failed,
        }
    }
}

fn run_download(
    app: &tauri::AppHandle,
    target: &DownloadTarget,
    referer: &str,
    images: Vec<DownloadImage>,
    pages: Vec<String>,
    session: Option<String>,
    image_referer: Option<String>,
) -> Result<DownloadSummary, String> {
    let mut downloader = Downloader::new(app, target, images.len().min(MAX_FILES), session);
    let image_ref = image_referer.as_deref().unwrap_or(referer);

    for image in images.into_iter().take(MAX_FILES) {
        if downloader.stop_requested() {
            return Ok(downloader.into_summary());
        }
        downloader.fetch_and_store(&image.url, image.name.as_deref(), image_ref);
    }

    for page in pages.iter().take(MAX_PAGES) {
        if downloader.stop_requested() || downloader.saved >= MAX_FILES {
            break;
        }
        downloader.pause();
        match fetch(
            page,
            referer,
            downloader.session.as_deref(),
            FetchKind::Page,
        ) {
            Ok(fetched) if fetched.content_type.starts_with("image/") => {
                // 画像への直リンクは、そのまま 1 枚保存する
                downloader.total += 1;
                if downloader.stop_requested() {
                    break;
                }
                let name = file_name_for(&fetched.final_url, &fetched.content_type);
                if downloader.seen.insert(page.clone()) {
                    downloader.store(page, &name, &fetched.body);
                } else {
                    downloader.skipped += 1;
                }
                downloader.processed += 1;
                downloader.emit();
            }
            Ok(fetched) if fetched.content_type.contains("html") => {
                let html = String::from_utf8_lossy(&fetched.body);
                let candidates = extract_page_images(&html, &fetched.final_url);
                downloader.total += candidates.len();
                // 外部ページ内の画像は、そのページを Referer にする
                let page_referer = fetched.final_url.to_string();
                for candidate in candidates {
                    if downloader.stop_requested() || downloader.saved >= MAX_FILES {
                        break;
                    }
                    downloader.fetch_and_store(&candidate, None, &page_referer);
                }
            }
            Ok(fetched) => {
                downloader.failed.push(DownloadFailure {
                    url: page.clone(),
                    reason: format!("unsupported content type: {}", fetched.content_type),
                });
            }
            Err(reason) => downloader.failed.push(DownloadFailure {
                url: page.clone(),
                reason,
            }),
        }
    }

    Ok(downloader.into_summary())
}
