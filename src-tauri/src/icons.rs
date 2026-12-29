use reqwest::header::{HeaderMap, HeaderValue, ORIGIN, REFERER, USER_AGENT};
use std::sync::LazyLock;
use tauri::Manager;

use crate::api::current_user_agent;
#[cfg(feature = "debug-diag")]
use crate::http_log::{full_http_log, log_http_headers, safe_log_url};

/// アイコン取得はクリエイターごとに走るため、Client を作り直さない。
static ICON_HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .brotli(true)
        .gzip(true)
        .build()
        .expect("failed to initialize icon HTTP client")
});

/// アイコンの応答上限 (data URL にして UI へ返すため)
const MAX_ICON_BYTES: usize = 2 * 1024 * 1024;

// ---------------------------------------------------------------------------
// クリエイターアイコン (取得 + ディスクキャッシュ)
//
// pawchive.pw/icons/{service}/{userId} は webp (存在しない場合は 204)。
// app_data/icons/{service}_{id}.webp にキャッシュし、2 回目以降は
// ネットワークなしで data URL を返す。JS 側 (src/icons.ts) が
// メモリ/IndexedDB キャッシュをさらに重ねる。
// ---------------------------------------------------------------------------

/// クリエイターアイコンを data URL で返す。アイコンが存在しない場合は None。
/// 取得済みアイコンは app_data/icons/ から返す (通信しない)。
#[tauri::command]
pub(crate) async fn fetch_creator_icon(
    app: tauri::AppHandle,
    service: String,
    id: String,
) -> Result<Option<String>, String> {
    use base64::Engine as _;

    // 識別子の検証 (パスインジェクション防止)
    if service.is_empty()
        || id.is_empty()
        || !service.chars().all(|c| c.is_ascii_alphanumeric())
        || !id.chars().all(|c| c.is_ascii_alphanumeric())
    {
        return Err("invalid creator id".into());
    }

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("icons");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let cache_path = dir.join(format!("{}_{}.webp", service, id));

    let to_data_url = |bytes: Vec<u8>| -> String {
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        format!("data:image/webp;base64,{}", b64)
    };

    // ディスクキャッシュヒット → そのまま返す (壊れた巨大ファイルは捨てる)
    if let Ok(bytes) = std::fs::read(&cache_path) {
        if bytes.len() <= MAX_ICON_BYTES {
            return Ok(Some(to_data_url(bytes)));
        }
        let _ = std::fs::remove_file(&cache_path);
    }

    let url = format!("https://pawchive.pw/icons/{}/{}", service, id);
    #[cfg(feature = "debug-diag")]
    println!("ICON REQUEST => {}", url);

    let client = &*ICON_HTTP_CLIENT;
    let mut headers = HeaderMap::new();
    headers.insert(
        USER_AGENT,
        HeaderValue::from_str(&current_user_agent())
            .map_err(|_| "invalid user agent".to_string())?,
    );
    headers.insert(REFERER, HeaderValue::from_static("https://pawchive.pw/"));
    headers.insert(ORIGIN, HeaderValue::from_static("https://pawchive.pw"));

    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::Icon",
            &format!(
                "REQUEST method=GET url={}",
                safe_log_url(&reqwest::Url::parse(&url).unwrap())
            ),
        );
        log_http_headers(&app, "Pawchive::Icon", "REQUEST", &headers);
    }
    let resp = client
        .get(&url)
        .headers(headers)
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| {
            #[cfg(feature = "debug-diag")]
            full_http_log(
                &app,
                "Pawchive::Icon",
                &format!(
                    "TRANSPORT_ERROR url={} error={}",
                    safe_log_url(&reqwest::Url::parse(&url).unwrap()),
                    e
                ),
            );
            e.to_string()
        })?;

    let status = resp.status();
    // アイコンが存在しないクリエイターは 204 (実測)。
    if status.as_u16() == 204 || !status.is_success() {
        return Ok(None);
    }
    let ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    if !ct.starts_with("image/") {
        return Ok(None);
    }
    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::Icon",
            &format!(
                "RESPONSE url={} status={}",
                safe_log_url(&reqwest::Url::parse(&url).unwrap()),
                status
            ),
        );
        log_http_headers(&app, "Pawchive::Icon", "RESPONSE", resp.headers());
    }
    if resp
        .content_length()
        .is_some_and(|len| len as usize > MAX_ICON_BYTES)
    {
        return Ok(None);
    }
    let mut resp = resp;
    let mut bytes: Vec<u8> = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > MAX_ICON_BYTES {
            return Ok(None);
        }
        bytes.extend_from_slice(&chunk);
    }
    #[cfg(feature = "debug-diag")]
    full_http_log(
        &app,
        "Pawchive::Icon",
        &format!("RESPONSE_BODY <binary omitted; {} bytes>", bytes.len()),
    );
    if bytes.is_empty() {
        return Ok(None);
    }

    // ディスクへ保存して data URL を返す
    let _ = std::fs::write(&cache_path, &bytes);
    Ok(Some(to_data_url(bytes)))
}

/// クリエイターアイコンのディスクキャッシュ件数・合計バイト数
#[derive(serde::Serialize)]
pub struct IconCacheInfo {
    count: u64,
    bytes: u64,
}

fn icon_cache_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("icons"))
}

#[tauri::command]
pub(crate) fn creator_icon_cache_info(app: tauri::AppHandle) -> Result<IconCacheInfo, String> {
    let dir = icon_cache_dir(&app)?;
    let mut info = IconCacheInfo { count: 0, bytes: 0 };
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            if let Ok(m) = e.metadata() {
                if m.is_file() {
                    info.count += 1;
                    info.bytes += m.len();
                }
            }
        }
    }
    Ok(info)
}

/// アイコンのディスクキャッシュを消去し、消した件数を返す
#[tauri::command]
pub(crate) fn clear_creator_icon_cache(app: tauri::AppHandle) -> Result<u64, String> {
    let dir = icon_cache_dir(&app)?;
    let mut n = 0u64;
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_file() && std::fs::remove_file(&p).is_ok() {
                n += 1;
            }
        }
    }
    Ok(n)
}
