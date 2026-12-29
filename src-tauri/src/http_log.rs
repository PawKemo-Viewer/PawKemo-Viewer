use tauri::Manager;

pub(crate) fn safe_log_url(url: &reqwest::Url) -> String {
    let mut safe = url.clone();
    // URL user-info is also credential material; never include it in diagnostics.
    let _ = safe.set_username("");
    let _ = safe.set_password(None);
    let pairs: Vec<(String, String)> = safe
        .query_pairs()
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    if !pairs.is_empty() {
        safe.set_query(None);
        {
            let mut query = safe.query_pairs_mut();
            for (key, value) in pairs {
                let lower = key.to_ascii_lowercase();
                let sensitive = [
                    "token",
                    "secret",
                    "session",
                    "auth",
                    "api_key",
                    "apikey",
                    "signature",
                    "sig",
                    "credential",
                    "password",
                    "passwd",
                    "jwt",
                ]
                .iter()
                .any(|needle| lower.contains(needle));
                query.append_pair(&key, if sensitive { "<redacted>" } else { &value });
            }
        }
    }
    safe.to_string()
}

// Append diagnostics to app_data/logs/pawchive.log in Lite and Full builds.
pub(crate) fn append_app_log(app: &tauri::AppHandle, line: &str) {
    use std::io::Write;
    let result = (|| -> Result<(), String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("logs");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("pawchive.log"))
            .map_err(|e| e.to_string())?;
        writeln!(file, "{}", line).map_err(|e| e.to_string())
    })();
    if let Err(error) = result {
        log::error!(target: "Pawchive::Logging", "LOG_FILE_WRITE_ERROR {}", error);
    }
}

#[cfg(feature = "debug-diag")]
pub(crate) fn full_http_log(app: &tauri::AppHandle, target: &str, message: &str) {
    log::info!(target: target, "{}", message);
    append_app_log(app, &format!("[{}] {}", target, message));
}

// Full diagnostics: dump HTTP headers while masking credentials and session material.
#[cfg(feature = "debug-diag")]
pub(crate) fn log_http_headers(
    app: &tauri::AppHandle,
    target: &str,
    direction: &str,
    headers: &reqwest::header::HeaderMap,
) {
    for (name, value) in headers.iter() {
        let key = name.as_str();
        let lower = key.to_ascii_lowercase();
        let sensitive = matches!(
            lower.as_str(),
            "authorization"
                | "proxy-authorization"
                | "cookie"
                | "set-cookie"
                | "x-api-key"
                | "x-auth-token"
                | "authentication-info"
        ) || [
            "token", "secret", "session", "cookie", "auth", "api-key", "password", "passwd", "jwt",
        ]
        .iter()
        .any(|needle| lower.contains(needle));
        let rendered = if sensitive {
            "<redacted>".to_string()
        } else {
            value.to_str().unwrap_or("<non-utf8>").to_string()
        };
        full_http_log(
            app,
            target,
            &format!("{}_HEADER {}: {}", direction, key, rendered),
        );
    }
}

// Full: request body is logged to both logcat and the persistent diagnostics file.
#[cfg(feature = "debug-diag")]
pub(crate) fn log_http_request_body(
    app: &tauri::AppHandle,
    target: &str,
    content_type: Option<&str>,
    body: &[u8],
) {
    use base64::Engine as _;
    if body.is_empty() {
        full_http_log(app, target, "REQUEST_BODY <empty>");
        return;
    }
    let Some(text) = std::str::from_utf8(body).ok() else {
        let encoded = base64::engine::general_purpose::STANDARD.encode(body);
        full_http_log(app, target, &format!("REQUEST_BODY_BASE64 {}", encoded));
        return;
    };
    let mut safe = text.to_string();
    let ct = content_type.unwrap_or("").to_ascii_lowercase();
    if ct.contains("application/x-www-form-urlencoded") {
        safe = safe
            .split('&')
            .map(|part| {
                let (key, value) = part.split_once('=').unwrap_or((part, ""));
                let decoded_key = percent_decode(key).to_ascii_lowercase();
                let secret = [
                    "password",
                    "passwd",
                    "token",
                    "secret",
                    "session",
                    "auth",
                    "credential",
                    "api_key",
                    "apikey",
                    "jwt",
                ]
                .iter()
                .any(|needle| decoded_key.contains(needle));
                format!("{}={}", key, if secret { "<redacted>" } else { value })
            })
            .collect::<Vec<_>>()
            .join("&");
    } else if ct.contains("json")
        || safe.trim_start().starts_with('{')
        || safe.trim_start().starts_with('[')
    {
        let re = regex::Regex::new(r#"(?i)("(?:[^"]*(?:password|passwd|token|secret|session|auth|credential|api[_-]?key|jwt)[^"]*)"[ ]*:[ ]*)("(?:\\\\.|[^"])*"|[^,}\\]]+)"#).unwrap();
        safe = re.replace_all(&safe, "$1\"<redacted>\"").into_owned();
    }
    const MAX_CHUNK_BYTES: usize = 3000;
    let mut chunk = String::new();
    let mut index = 0usize;
    for ch in safe.chars() {
        chunk.push(ch);
        if chunk.len() >= MAX_CHUNK_BYTES {
            full_http_log(
                app,
                target,
                &format!("REQUEST_BODY chunk={} {}", index, chunk),
            );
            chunk.clear();
            index += 1;
        }
    }
    if !chunk.is_empty() {
        full_http_log(
            app,
            target,
            &format!("REQUEST_BODY chunk={} {}", index, chunk),
        );
    }
}

// Full: レスポンス本文を logcat の1行サイズに収まるよう分割して出力する。
// UTF-8文字境界を維持し、空レスポンスも明示する。
#[cfg(feature = "debug-diag")]
pub(crate) fn log_http_response_body(app: &tauri::AppHandle, target: &str, body: &str) {
    const MAX_CHUNK_BYTES: usize = 3000;
    if body.is_empty() {
        full_http_log(app, target, "RESPONSE_BODY <empty>");
        return;
    }
    let mut chunk = String::new();
    let mut chunk_index = 0usize;
    for ch in body.chars() {
        chunk.push(ch);
        if chunk.len() >= MAX_CHUNK_BYTES {
            full_http_log(
                app,
                target,
                &format!("RESPONSE_BODY chunk={} {}", chunk_index, chunk),
            );
            chunk.clear();
            chunk_index += 1;
        }
    }
    if !chunk.is_empty() {
        full_http_log(
            app,
            target,
            &format!("RESPONSE_BODY chunk={} {}", chunk_index, chunk),
        );
    }
}

pub(crate) fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
                out.push(b'%');
                i += 1;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}
