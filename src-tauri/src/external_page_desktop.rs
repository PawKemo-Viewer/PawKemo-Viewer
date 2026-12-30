//! デスクトップ向けの外部ページビュー。
//!
//! WebView からは `Referer` を自由に設定できないため、実オリジンのまま新しい
//! ウィンドウを開き、**最初のナビゲーションだけ** Referer を付けて送る。
//! 以降のサブリソースはページ自身の URL が Referer になるため、追加の細工は要らない。
//!
//! いったんローカルの空ページ (`external-blank.html`) を読み、その読み込み完了後に
//! Referer 付きで目的の URL へ遷移する。ウィンドウ生成直後に遷移すると、ビルダーが
//! 発行する初期ナビゲーションに上書きされることがあるため。
//!
//! ページには `assets/external-page-overlay.js` を差し込み、Android / iOS の
//! ネイティブ外部ビューと同じ操作 (URL 表示・戻る・画像を保存・閉じる) を提供する。
//! 「画像を保存」は `document.title` を `pawkemo-save#<JSON>` に変えてアプリへ渡し、
//! モバイルと同じイベントでメイン画面の保存処理へ渡す。
//!
//! プラットフォーム別の Referer 付与:
//! - Windows: WebView2 の `WebResourceRequested` でヘッダーを差し替える
//!   (`NavigateWithWebResourceRequest` の追加ヘッダーは Referer だけ落とされる)
//! - macOS: WKWebView に `Referer` 付きの `NSMutableURLRequest` を読み込ませる
//! - Linux: WebKitGTK にナビゲーションのヘッダーを差し込む公開 API が無いため、
//!   Rust 側で Referer 付きに取得した HTML を実 URL を base にして読み込む
//!
//! Android / iOS は `plugins/external-view` のネイティブビューを使う。

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};

use tauri::webview::PageLoadEvent;
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

static NEXT_LABEL: AtomicU64 = AtomicU64::new(1);

/// ページ側ツールバーからの操作。
#[derive(Debug, PartialEq)]
enum PageControl {
    Save(String),
    Close,
}

/// `document.title` から操作を取り出す。トークンが一致しないものは無視する。
fn parse_control(title: &str, token: &str) -> Option<PageControl> {
    if token.is_empty() {
        return None;
    }
    if title == format!("pawkemo-close#{token}") {
        return Some(PageControl::Close);
    }
    let prefix = format!("pawkemo-save#{token}#");
    title
        .strip_prefix(&prefix)
        .map(|payload| PageControl::Save(payload.to_string()))
}

/// Linux の初回取得で受け入れる HTML の上限
#[cfg(not(any(windows, target_os = "macos")))]
const MAX_PAGE_BYTES: u64 = 16 * 1024 * 1024;

/// 外部ページから画像を保存するときに引き回す投稿の文脈
#[derive(Clone)]
pub struct PageContext {
    pub creator_name: String,
    pub service: String,
    pub creator_id: String,
    pub post_id: String,
}

/// ウィンドウごとの状態 (遷移前の情報と投稿の文脈)
struct PageState {
    url: String,
    referer: String,
    context: PageContext,
    navigated: bool,
}

static PAGES: LazyLock<Mutex<HashMap<String, Arc<Mutex<PageState>>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// 実オリジンの外部ページを Referer 付きで新しいウィンドウに開く。
pub fn open(app: &AppHandle, url: &str, referer: &str, context: PageContext) -> Result<(), String> {
    let target = tauri::Url::parse(url).map_err(|_| "invalid url".to_string())?;
    if !matches!(target.scheme(), "http" | "https") || target.host_str().is_none() {
        return Err("unsupported scheme".to_string());
    }

    let label = format!(
        "external-page-{}",
        NEXT_LABEL.fetch_add(1, Ordering::Relaxed)
    );
    let title = match target.host_str() {
        Some(host) => format!("外部ページ — {host}"),
        None => "外部ページ".to_string(),
    };
    let token = new_token();
    let state = Arc::new(Mutex::new(PageState {
        url: url.to_string(),
        referer: referer.to_string(),
        context,
        navigated: false,
    }));
    if let Ok(mut pages) = PAGES.lock() {
        pages.insert(label.clone(), state.clone());
    }

    let page_state = state.clone();
    let page_label = label.clone();
    let script =
        include_str!("../assets/external-page-overlay.js").replace("__PAWKEMO_TOKEN__", &token);

    let window = WebviewWindowBuilder::new(
        app,
        &label,
        WebviewUrl::App(PathBuf::from("external-blank.html")),
    )
    .title(title)
    .inner_size(900.0, 820.0)
    .min_inner_size(360.0, 480.0)
    .resizable(true)
    // 外部ページ内の遷移は http(s) だけ許可する (file: を防ぐ)。
    // 起動直後の空ページは各 OS のアプリ用スキーム (http / tauri / about) なので許可する。
    .on_navigation(|next| {
        matches!(
            next.scheme(),
            "http" | "https" | "tauri" | "about" | "asset" | "ipc"
        )
    })
    .on_document_title_changed(move |window, title| {
        match parse_control(&title, &token) {
            Some(PageControl::Save(payload)) => {
                save_selection(&window, &page_label, &payload);
                return;
            }
            Some(PageControl::Close) => {
                forget(&page_label);
                let _ = window.close();
                return;
            }
            None => {}
        }
        if !title.trim().is_empty() {
            let _ = window.set_title(&title);
        }
    })
    .on_page_load(move |window, payload| {
        if payload.event() != PageLoadEvent::Finished {
            return;
        }
        let request = {
            let mut state = match page_state.lock() {
                Ok(state) => state,
                Err(_) => return,
            };
            if state.navigated {
                return;
            }
            state.navigated = true;
            (state.url.clone(), state.referer.clone())
        };
        start_navigation(&window, request.0, request.1);
    })
    .initialization_script(script)
    .build()
    .map_err(|error| error.to_string())?;

    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            forget(&label);
        }
    });
    Ok(())
}

fn forget(label: &str) {
    if let Ok(mut pages) = PAGES.lock() {
        pages.remove(label);
    }
}

/// 選択された画像をメイン画面の保存処理へ渡す。
fn save_selection(window: &WebviewWindow, label: &str, payload: &str) {
    let images: Vec<String> = match serde_json::from_str(payload) {
        Ok(images) => images,
        Err(error) => {
            log::warn!("external page selection is not a list: {error}");
            return;
        }
    };
    let images: Vec<String> = images
        .into_iter()
        .filter(|url| {
            matches!(
                tauri::Url::parse(url).map(|parsed| parsed.scheme().to_string()),
                Ok(scheme) if scheme == "http" || scheme == "https"
            )
        })
        .collect();
    if images.is_empty() {
        return;
    }

    let Some((context, referer)) = ({
        let state = PAGES
            .lock()
            .ok()
            .and_then(|pages| pages.get(label).cloned());
        state.and_then(|state| {
            state
                .lock()
                .ok()
                .map(|state| (state.context.clone(), state.referer.clone()))
        })
    }) else {
        return;
    };

    let page_url = window.url().map(|url| url.to_string()).unwrap_or_default();
    let value = serde_json::json!({
        "creatorName": context.creator_name,
        "service": context.service,
        "creatorId": context.creator_id,
        "postId": context.post_id,
        "referer": referer,
        "pageUrl": page_url,
        "images": images,
    });

    if let Err(error) = window.emit_to("main", "external-page-images-selected", value) {
        log::warn!("external page selection could not be sent: {error}");
    }
}

/// 最初のナビゲーションをプラットフォームごとの方法で実行する。
fn start_navigation(window: &WebviewWindow, url: String, referer: String) {
    #[cfg(any(windows, target_os = "macos"))]
    {
        // WebView2 / WKWebView の操作は UI スレッドで行う。
        // on_page_load のコールバックスレッドはプラットフォーム依存のため、
        // 明示的にメインスレッドへ渡す。
        let window = window.clone();
        let handle = window.app_handle().clone();
        let _ = handle.run_on_main_thread(move || {
            if let Err(error) = window.with_webview(move |webview| {
                if let Err(error) = navigate(&webview, &url, &referer) {
                    log::warn!("external page navigation failed: {error}");
                }
            }) {
                log::warn!("external page webview unavailable: {error}");
            }
        });
    }

    // WebKitGTK はナビゲーションへヘッダーを差し込む公開 API が無い。
    // Referer 付きで取得した HTML を、実 URL を base にして読み込む。
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let window = window.clone();
        std::thread::spawn(move || {
            let (html, final_url) = match fetch_page(&url, &referer) {
                Ok(page) => page,
                Err(error) => {
                    log::warn!("external page fetch failed: {error}");
                    return;
                }
            };
            let window_inner = window.clone();
            let handle = window.app_handle().clone();
            let _ = handle.run_on_main_thread(move || {
                let _ = window_inner.with_webview(move |webview| {
                    let view = webview.inner();
                    #[cfg(any(
                        target_os = "linux",
                        target_os = "dragonfly",
                        target_os = "freebsd",
                        target_os = "netbsd",
                        target_os = "openbsd"
                    ))]
                    {
                        use webkit2gtk::WebViewExt;
                        view.load_html(&html, Some(&final_url));
                    }
                    #[cfg(not(any(
                        target_os = "linux",
                        target_os = "dragonfly",
                        target_os = "freebsd",
                        target_os = "netbsd",
                        target_os = "openbsd"
                    )))]
                    {
                        let _ = (view, html, final_url);
                    }
                });
            });
        });
    }
}

/// Linux 用: Referer 付きで最初の HTML を取得する。
/// 初回 URL と各リダイレクト先を公開ホストに限定し、本文サイズにも上限を設ける。
#[cfg(not(any(windows, target_os = "macos")))]
fn fetch_page(url: &str, referer: &str) -> Result<(String, String), String> {
    use std::io::Read;

    let target = reqwest::Url::parse(url).map_err(|_| "invalid url".to_string())?;
    if !matches!(target.scheme(), "http" | "https") || !crate::proxy::host_is_public(&target) {
        return Err("destination is not allowed".to_string());
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.stop();
            }
            if crate::proxy::host_is_public(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("blocked redirect")
            }
        }))
        .build()
        .map_err(|error| error.to_string())?;
    let mut response = client
        .get(target)
        .header(reqwest::header::REFERER, referer)
        .header(
            reqwest::header::USER_AGENT,
            crate::api::current_user_agent(),
        )
        .send()
        .map_err(|error| error.to_string())?;
    if !crate::proxy::host_is_public(response.url()) {
        return Err("destination is not allowed".to_string());
    }
    if !response.status().is_success() {
        return Err(format!("status {}", response.status()));
    }
    let final_url = response.url().to_string();
    let mut bytes = Vec::new();
    response
        .by_ref()
        .take(MAX_PAGE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_PAGE_BYTES {
        return Err("response too large".to_string());
    }
    let html = String::from_utf8_lossy(&bytes).into_owned();
    Ok((html, final_url))
}

/// `document.title` 経由の操作を受け付けるトークン (128 bit)。
fn new_token() -> String {
    let mut bytes = [0u8; 16];
    if getrandom::fill(&mut bytes).is_err() {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        bytes.copy_from_slice(&now.to_le_bytes());
    }
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// WebView2 で、Referer 付きのナビゲーションを発行する。
///
/// `NavigateWithWebResourceRequest` の追加ヘッダーは Chromium が Referer だけ
/// 落とすため、対象 URL のリクエストを `WebResourceRequested` で受けて
/// ヘッダーを差し替える。
#[cfg(windows)]
fn navigate(
    webview: &tauri::webview::PlatformWebview,
    url: &str,
    referer: &str,
) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT, ICoreWebView2,
        ICoreWebView2WebResourceRequestedEventArgs,
    };
    use webview2_com::WebResourceRequestedEventHandler;
    use windows::core::HSTRING;

    let controller = webview.controller();
    let core = unsafe { controller.CoreWebView2() }.map_err(|error| error.to_string())?;
    let target = HSTRING::from(url);

    unsafe {
        // 完全一致の URL フィルターは正規化やリダイレクトで外れることがあるため、
        // このウィンドウのドキュメント要求だけを対象にする。
        core.AddWebResourceRequestedFilter(
            &HSTRING::from("*"),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT,
        )
        .map_err(|error| error.to_string())?;
    }

    let referer = referer.to_string();
    let handler = WebResourceRequestedEventHandler::create(Box::new(
        move |_sender: Option<ICoreWebView2>,
              args: Option<ICoreWebView2WebResourceRequestedEventArgs>| {
            if let Some(args) = args {
                if let Ok(request) = unsafe { args.Request() } {
                    if let Ok(headers) = unsafe { request.Headers() } {
                        // ブラウザが付けた Referer (ページ内の再 POST や同一サイト遷移) は
                        // そのまま残し、Referer の無い最初の遷移にだけ元記事 URL を付ける。
                        // 全ドキュメント要求を上書きすると、ページ自身の POST まで元記事の
                        // Referer になり、サイト側の同一オリジン検証で弾かれる。
                        let mut value = windows::core::PWSTR::default();
                        let existing =
                            if unsafe { headers.GetHeader(&HSTRING::from("Referer"), &mut value) }
                                .is_ok()
                            {
                                unsafe { value.to_string().unwrap_or_default() }
                            } else {
                                String::new()
                            };
                        if existing.is_empty() {
                            let _ = unsafe {
                                headers.SetHeader(
                                    &HSTRING::from("Referer"),
                                    &HSTRING::from(referer.as_str()),
                                )
                            };
                        }
                    }
                }
            }
            Ok(())
        },
    ));
    let mut token = 0;
    unsafe { core.add_WebResourceRequested(&handler, &mut token) }
        .map_err(|error| error.to_string())?;

    unsafe { core.Navigate(&target) }.map_err(|error| error.to_string())
}

/// WKWebView に Referer 付きのリクエストを読み込ませる。
#[cfg(target_os = "macos")]
fn navigate(
    webview: &tauri::webview::PlatformWebview,
    url: &str,
    referer: &str,
) -> Result<(), String> {
    use objc2_foundation::{NSMutableURLRequest, NSString, NSURL};
    use objc2_web_kit::WKWebView;

    let view = webview.inner() as *const WKWebView;
    if view.is_null() {
        return Err("webview unavailable".to_string());
    }
    let view = unsafe { &*view };
    unsafe {
        let target = NSURL::URLWithString(&NSString::from_str(url))
            .ok_or_else(|| "invalid url".to_string())?;
        let request = NSMutableURLRequest::requestWithURL(&target);
        request.addValue_forHTTPHeaderField(
            &NSString::from_str(referer),
            &NSString::from_str("Referer"),
        );
        view.loadRequest(&request);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn control_titles_require_the_window_token() {
        assert_eq!(
            parse_control("pawkemo-save#abc#[]", "abc"),
            Some(PageControl::Save("[]".to_string()))
        );
        assert_eq!(
            parse_control("pawkemo-close#abc", "abc"),
            Some(PageControl::Close)
        );
        // トークンが違う・空・別のタイトルは操作として扱わない
        assert_eq!(parse_control("pawkemo-save#abc#[]", "zzz"), None);
        assert_eq!(parse_control("pawkemo-save#[](no token)", "abc"), None);
        assert_eq!(parse_control("pawkemo-close#zzz", "abc"), None);
        assert_eq!(parse_control("pawkemo-save##[]", ""), None);
        assert_eq!(parse_control("Example Domain", "abc"), None);
    }
}

#[cfg(test)]
mod overlay_tests {
    #[test]
    fn overlay_script_uses_the_window_token() {
        let script = include_str!("../assets/external-page-overlay.js")
            .replace("__PAWKEMO_TOKEN__", "tok123");
        assert!(!script.contains("__PAWKEMO_TOKEN__"));
        for expected in [
            r#"var TOKEN = "tok123""#,
            r##"var SAVE_PREFIX = "pawkemo-save#" + TOKEN + "#""##,
            r##"var CLOSE_TITLE = "pawkemo-close#" + TOKEN"##,
        ] {
            assert!(
                script
                    .lines()
                    .any(|line| line.trim().trim_end_matches(';') == expected),
                "{expected}"
            );
        }
    }
}
