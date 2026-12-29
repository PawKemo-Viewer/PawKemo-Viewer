mod api;
mod debug_diag;
mod downloads;
mod external_pages;
mod http_log;
mod icons;
mod json_files;
mod locale_storage;
mod proxy;

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod external_page_desktop;

#[cfg(all(target_os = "macos", feature = "macos-installed-smoke"))]
mod macos_installed_smoke;

use std::sync::mpsc;

#[cfg(target_os = "android")]
#[tauri::command]
async fn set_android_launcher_icon(app: tauri::AppHandle, light: bool) -> Result<(), String> {
    tauri_plugin_locale_picker::run(
        &app,
        "setLauncherIcon",
        serde_json::json!({ "light": light }),
    )
    .await
    .map(|_| ())
}

/// 一括画像ダウンロードの保存先 (クリエイター名ディレクトリ) を返す。
/// ディレクトリが無ければ作成する。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_dialog::init());
    #[cfg(any(target_os = "android", target_os = "ios"))]
    let builder = builder
        .plugin(tauri_plugin_locale_picker::init())
        .plugin(tauri_plugin_external_view::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_downloads_store::init());
    #[cfg(all(target_os = "macos", feature = "macos-installed-smoke"))]
    let builder = builder.setup(|app| {
        if std::env::args().any(|arg| arg == "--native-external-smoke") {
            macos_installed_smoke::start(app.handle().clone());
        }
        Ok(())
    });
    #[cfg(target_os = "ios")]
    let builder = builder.setup(|app| {
        if let Err(error) = locale_storage::prepare_ios_files_directory(app.handle()) {
            log::warn!("Could not prepare the Files directories: {error}");
        }
        Ok(())
    });
    builder
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_app_icon::init())
        .register_asynchronous_uri_scheme_protocol("pkv", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let method = request.method().as_str().to_string();
            let uri = request.uri().to_string();
            let range = request
                .headers()
                .get("range")
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());
            let body = if method == "POST" {
                Some(request.body().clone())
            } else {
                None
            };
            // UI を止めないよう固定ワーカーへ投入する。満杯なら即 503。
            let job = (app, method, uri, body, range, responder);
            if let Err(mpsc::TrySendError::Full((_, _, _, _, _, responder))) =
                proxy::proxy_queue().try_send(job)
            {
                let unavailable = tauri::http::Response::builder()
                    .status(503)
                    .body(b"proxy busy".to_vec())
                    .unwrap();
                responder.respond(unavailable);
            }
        })
        .invoke_handler(tauri::generate_handler![
            api::api_request,
            api::fetch_post_thumbnail,
            api::login_request,
            icons::fetch_creator_icon,
            icons::creator_icon_cache_info,
            icons::clear_creator_icon_cache,
            locale_storage::list_locale_files,
            locale_storage::list_secondary_locale_files,
            locale_storage::export_locale_to_folder,
            #[cfg(feature = "debug-diag")]
            locale_storage::write_secondary_locale_file,
            #[cfg(feature = "debug-diag")]
            locale_storage::write_locale_file,
            #[cfg(feature = "debug-diag")]
            locale_storage::delete_locale_file,
            locale_storage::resolve_storage_location,
            json_files::pick_json_file,
            json_files::save_user_file,
            downloads::runner::download_post_images,
            downloads::runner::cancel_download,
            external_pages::open_in_browser,
            #[cfg(all(feature = "debug-diag", any(target_os = "android", target_os = "ios")))]
            locale_storage::save_locale_file_to_app_directory,
            #[cfg(target_os = "android")]
            set_android_launcher_icon,
            external_pages::open_external_page,
            external_pages::take_external_page_images,
            api::set_http_user_agent,
            #[cfg(all(target_os = "ios", feature = "debug-diag"))]
            external_pages::external_page_diagnostic_events,
            // デバッグ診断コマンドは debug-diag feature のビルドにのみ含まれる
            // (リリースビルドでは分離)。tauri v2 の generate_handler は
            // 属性付き項目に対応している
            #[cfg(feature = "debug-diag")]
            debug_diag::debug_append_log,
            #[cfg(feature = "debug-diag")]
            debug_diag::debug_open_log_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proxy::{
        forbidden_host, is_allowed_referer, is_pawchive_host, is_proxyable, is_public_ip,
    };
    use std::net::IpAddr;

    #[test]
    fn pkv_scheme_base_parses() {
        // macOS / iOS / Linux で使う pkv:// 形式を、Windows でもパーサが受け付けることを確認する
        let parsed = reqwest::Url::parse("pkv://localhost/file").unwrap();
        assert_eq!(parsed.scheme(), "pkv");
        assert_eq!(parsed.host_str(), Some("localhost"));
    }

    #[test]
    fn referer_allowlist_accepts_services_and_same_host_only() {
        let ok = |value: &str, host: &str| {
            is_allowed_referer(&reqwest::Url::parse(value).unwrap(), host)
        };
        assert!(ok("https://www.fanbox.cc/@tateha/posts/1", "example.com"));
        assert!(ok("https://tateha.fanbox.cc/posts/1", "example.com"));
        assert!(ok("https://www.patreon.com/posts/1", "example.com"));
        assert!(ok("https://cdn.example.com/page", "cdn.example.com"));
        assert!(!ok("https://evil.example/redirect", "example.com"));
        assert!(!ok("javascript:alert(1)", "example.com"));
        assert!(!ok("file:///etc/passwd", "example.com"));
    }

    #[test]
    fn proxy_host_guards_block_internal_and_pawchive_hosts() {
        assert!(forbidden_host("127.0.0.1"));
        assert!(forbidden_host("localhost"));
        assert!(forbidden_host("printer.local"));
        assert!(!forbidden_host("example.com"));
        assert!(is_pawchive_host("img.pawchive.pw"));
        assert!(!is_proxyable(
            &reqwest::Url::parse("https://pawchive.pw/x").unwrap()
        ));
        assert!(is_proxyable(
            &reqwest::Url::parse("https://example.sakura.ne.jp/x").unwrap()
        ));
    }

    #[test]
    fn resolved_private_and_special_addresses_are_rejected() {
        for value in [
            "127.0.0.1",
            "10.1.2.3",
            "172.16.0.1",
            "192.168.0.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "198.18.0.1",
            "::1",
            "fc00::1",
            "fe80::1",
            "::ffff:192.168.0.1",
        ] {
            let ip: IpAddr = value.parse().unwrap();
            assert!(!is_public_ip(ip), "{value} must be rejected");
        }
        for value in ["1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"] {
            let ip: IpAddr = value.parse().unwrap();
            assert!(is_public_ip(ip), "{value} must be accepted");
        }
    }
}
