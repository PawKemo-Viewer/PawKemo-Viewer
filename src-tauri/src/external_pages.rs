use tauri::Manager;

use crate::proxy::{host_is_public, is_service_page};

/// 外部ページを実オリジンのまま Referer 付きで開く。
/// pkv プロキシでは reCAPTCHA 付きページを表示できないため、ネイティブビューへ委譲する。
/// デスクトップは新しいウィンドウの WebView へ Referer 付きで遷移する。
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn open_external_page(
    app: tauri::AppHandle,
    url: String,
    referer: String,
    creator_name: String,
    service: String,
    creator_id: String,
    post_id: String,
) -> Result<(), String> {
    let target = reqwest::Url::parse(&url).map_err(|_| "invalid url".to_string())?;
    if !matches!(target.scheme(), "http" | "https") {
        return Err("unsupported scheme".to_string());
    }
    // 内部アドレス・ローカル名への遷移を拒否する (全プラットフォーム共通)
    if !host_is_public(&target) {
        return Err("destination is not allowed".to_string());
    }
    let referer_url = reqwest::Url::parse(&referer).map_err(|_| "invalid referer".to_string())?;
    if !is_service_page(&referer_url) {
        return Err("referer must be a FANBOX or Patreon page".to_string());
    }
    // 保存先の文脈として使う値だけを受け付ける
    if service != "fanbox" && service != "patreon" {
        return Err("invalid service".to_string());
    }
    let valid_id = |value: &str| {
        !value.is_empty()
            && value.len() <= 128
            && value
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
    };
    if !creator_id.is_empty() && !valid_id(&creator_id) {
        return Err("invalid creator id".to_string());
    }
    if !post_id.is_empty() && !valid_id(&post_id) {
        return Err("invalid post id".to_string());
    }
    if creator_name.chars().count() > 200 {
        return Err("invalid creator name".to_string());
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        tauri_plugin_external_view::open(
            &app,
            url,
            referer,
            creator_name,
            service,
            creator_id,
            post_id,
        )
        .await
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        crate::external_page_desktop::open(
            &app,
            &url,
            &referer,
            crate::external_page_desktop::PageContext {
                creator_name,
                service,
                creator_id,
                post_id,
            },
        )
    }
}

/// 外部ページの「画像を保存」で書き出された一覧を取り出す (取り出したら消す)。
/// 返り値は { creatorName, service, creatorId, postId, referer, pageUrl, images }。
#[tauri::command]
pub(crate) async fn take_external_page_images(
    app: tauri::AppHandle,
) -> Result<Option<serde_json::Value>, String> {
    let directory = match app.path().document_dir() {
        Ok(path) => path,
        Err(_) => return Ok(None),
    };
    let path = directory.join(".external-download.json");
    if !path.exists() {
        return Ok(None);
    }
    // 第三者アプリが置いた巨大なファイルを読み込まない
    const MAX_PAYLOAD_BYTES: u64 = 1024 * 1024;
    if std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0) > MAX_PAYLOAD_BYTES {
        let _ = std::fs::remove_file(&path);
        return Ok(None);
    }
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(_) => {
            let _ = std::fs::remove_file(&path);
            return Ok(None);
        }
    };
    // 検証できるまで消さない (壊れた JSON はその場で捨てる)
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(_) => {
            let _ = std::fs::remove_file(&path);
            return Ok(None);
        }
    };
    let _ = std::fs::remove_file(&path);
    Ok(Some(value))
}

#[cfg(all(target_os = "ios", feature = "debug-diag"))]
#[tauri::command]
pub(crate) async fn external_page_diagnostic_events(
    app: tauri::AppHandle,
) -> Result<serde_json::Value, String> {
    tauri_plugin_external_view::diagnostic_events(&app).await
}

#[tauri::command]
pub(crate) async fn open_in_browser(_app: tauri::AppHandle, url: String) -> Result<(), String> {
    let url = reqwest::Url::parse(&url).map_err(|_| "Invalid browser URL")?;
    if !matches!(url.scheme(), "https" | "http") || url.host_str().is_none() {
        return Err("Unsupported browser URL".into());
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    return tauri_plugin_external_view::open_browser(&_app, url.to_string()).await;

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        #[cfg(target_os = "windows")]
        let program = "explorer.exe";
        #[cfg(target_os = "macos")]
        let program = "open";
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        let program = "xdg-open";
        std::process::Command::new(program)
            .arg(url.as_str())
            .spawn()
            .map(|_| ())
            .map_err(|_| "Could not open the browser".into())
    }
}
