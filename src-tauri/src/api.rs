use reqwest::header::{
    ACCEPT, ACCEPT_LANGUAGE, COOKIE, HeaderMap, HeaderValue, ORIGIN, REFERER, SET_COOKIE,
    USER_AGENT,
};
use std::sync::{LazyLock, Mutex};

use crate::http_log::{append_app_log, safe_log_url};
#[cfg(feature = "debug-diag")]
use crate::http_log::{
    full_http_log, log_http_headers, log_http_request_body, log_http_response_body,
};

// reqwest Client は Clone が安価で内部の接続プールを共有できる。
// コマンドごとに Client を生成せず、接続/TLS セッションをアプリ全体で再利用する。
static API_HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .brotli(true)
        .gzip(true)
        // 3xx を成功として扱わない (未認証の POST が login へ 302 した場合に検出する)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("failed to initialize API HTTP client")
});

/// 設定で選ばれた User-Agent。未設定ならデスクトップ Chrome の既定値。
/// フロントエンドが起動時に端末の UA (`navigator.userAgent`) を設定する。
static HTTP_USER_AGENT: LazyLock<Mutex<Option<String>>> = LazyLock::new(|| Mutex::new(None));

const DEFAULT_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

pub(crate) fn current_user_agent() -> String {
    HTTP_USER_AGENT
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
        .unwrap_or_else(|| DEFAULT_USER_AGENT.to_string())
}

/// 設定画面で選ばれた UA を反映する (空・制御文字・長すぎる値は拒否)。
#[tauri::command]
pub(crate) fn set_http_user_agent(user_agent: String) -> Result<(), String> {
    let ua = user_agent.trim();
    if ua.is_empty() || ua.len() > 512 || ua.chars().any(|c| c.is_control()) {
        return Err("invalid user agent".to_string());
    }
    let mut guard = HTTP_USER_AGENT
        .lock()
        .map_err(|_| "user agent lock poisoned".to_string())?;
    *guard = Some(ua.to_string());
    Ok(())
}

static LOGIN_HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .brotli(true)
        .gzip(true)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("failed to initialize login HTTP client")
});

#[tauri::command]
pub(crate) async fn fetch_post_thumbnail(path: String) -> Result<tauri::ipc::Response, String> {
    if !path.starts_with('/')
        || path.len() > 512
        || path.contains("..")
        || !path
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/._-".contains(&b))
    {
        return Err("Invalid thumbnail path".into());
    }
    const MAX_BYTES: usize = 4 * 1024 * 1024;
    let mut response = API_HTTP_CLIENT
        .get(format!("https://img.pawchive.pw/thumbnail/data{path}"))
        .header(reqwest::header::USER_AGENT, current_user_agent())
        .timeout(std::time::Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?
        .error_for_status()
        .map_err(|e| e.without_url().to_string())?;
    if !response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| {
            matches!(
                value.split(';').next(),
                Some("image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif")
            )
        })
    {
        return Err("Unsupported thumbnail type".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| e.without_url().to_string())?
    {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err("Thumbnail is too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub(crate) async fn api_request(
    app: tauri::AppHandle,
    path: String,
    method: String,
    session_key: Option<String>,
    timeout_secs: Option<u64>,
) -> Result<String, String> {
    let path = path.trim_start_matches('/');
    // API v1 配下のパスだけを許可する (絶対 URL・遡り・フラグメントを拒否)
    if path.is_empty()
        || path.len() > 512
        || path.contains("://")
        || path.contains("..")
        || path.contains('#')
        || path.chars().any(|ch| ch.is_control())
    {
        return Err("invalid api path".to_string());
    }

    let url = format!("https://pawchive.pw/api/v1/{}", path);

    // Full: API通信の開始をlogcatへ出力。認証Cookie/ヘッダーは記録しない。
    #[cfg(feature = "debug-diag")]
    full_http_log(
        &app,
        "Pawchive::API",
        &format!(
            "REQUEST method={} url={}",
            method,
            reqwest::Url::parse(&url)
                .map(|u| safe_log_url(&u))
                .unwrap_or_else(|_| "<invalid-url>".into())
        ),
    );

    // タイムアウトはユーザー設定 (Settings → 接続)。1〜300 秒にクランプ
    let timeout = std::time::Duration::from_secs(timeout_secs.unwrap_or(30).clamp(1, 300));

    let client = &*API_HTTP_CLIENT;

    let mut headers = HeaderMap::new();

    headers.insert(
        USER_AGENT,
        HeaderValue::from_str(&current_user_agent())
            .map_err(|_| "invalid user agent".to_string())?,
    );

    headers.insert(
        ACCEPT,
        HeaderValue::from_static("application/json,text/plain,*/*"),
    );

    headers.insert(
        ACCEPT_LANGUAGE,
        HeaderValue::from_static("ja,en-US;q=0.9,en;q=0.8"),
    );

    headers.insert(REFERER, HeaderValue::from_static("https://pawchive.pw/"));

    headers.insert(ORIGIN, HeaderValue::from_static("https://pawchive.pw"));

    if let Some(session) = session_key {
        if !session.is_empty() {
            let cookie = format!("session={}", session);
            headers.insert(
                COOKIE,
                HeaderValue::from_str(&cookie).map_err(|e| e.to_string())?,
            );
        }
    }

    #[cfg(feature = "debug-diag")]
    log_http_headers(&app, "Pawchive::API", "REQUEST", &headers);

    // 想定外の method は GET に読み替えず拒否する
    if !matches!(method.as_str(), "GET" | "POST" | "DELETE") {
        return Err("unsupported method".to_string());
    }
    let response = match method.as_str() {
        "POST" => {
            client
                .post(&url)
                .headers(headers)
                .timeout(timeout)
                .send()
                .await
        }

        "DELETE" => {
            client
                .delete(&url)
                .headers(headers)
                .timeout(timeout)
                .send()
                .await
        }

        _ => {
            client
                .get(&url)
                .headers(headers)
                .timeout(timeout)
                .send()
                .await
        }
    }
    .map_err(|e| {
        log::error!(target: "Pawchive::API", "API_ERROR destination={}", reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into()));
        append_app_log(&app, &format!("API_ERROR destination={}", reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into())));
        #[cfg(feature = "debug-diag")]
        full_http_log(&app, "Pawchive::API", &format!("TRANSPORT_ERROR method={} url={} error={}", method, reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into()), e));
        e.to_string()
    })?;

    let status = response.status();

    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::API",
            &format!(
                "RESPONSE method={} url={} status={}",
                method,
                reqwest::Url::parse(&url)
                    .map(|u| safe_log_url(&u))
                    .unwrap_or_else(|_| "<invalid-url>".into()),
                status
            ),
        );
        log_http_headers(&app, "Pawchive::API", "RESPONSE", response.headers());
    }

    let text = response
        .text()
        .await
        .map_err(|e| {
            log::error!(target: "Pawchive::API", "API_BODY_READ_ERROR destination={}", reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into()));
            append_app_log(&app, &format!("API_BODY_READ_ERROR destination={}", reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into())));
            #[cfg(feature = "debug-diag")]
            full_http_log(&app, "Pawchive::API", &format!("BODY_READ_ERROR method={} url={} error={}", method, reqwest::Url::parse(&url).map(|u| safe_log_url(&u)).unwrap_or_else(|_| "<invalid-url>".into()), e));
            e.to_string()
        })?;

    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::API",
            &format!(
                "RESPONSE method={} url={} status={} bytes={}",
                method,
                reqwest::Url::parse(&url)
                    .map(|u| safe_log_url(&u))
                    .unwrap_or_else(|_| "<invalid-url>".into()),
                status,
                text.len()
            ),
        );
        log_http_response_body(&app, "Pawchive::API", &text);
    }

    if !status.is_success() {
        let destination = reqwest::Url::parse(&url)
            .map(|u| safe_log_url(&u))
            .unwrap_or_else(|_| "<invalid-url>".into());
        // 製品版の永続ログには応答本文を残さない (利用者の投稿内容や個人情報を含み得る)
        #[cfg(feature = "debug-diag")]
        let detail = format!("body={}", text);
        #[cfg(not(feature = "debug-diag"))]
        let detail = format!("bodyBytes={}", text.len());
        log::error!(target: "Pawchive::API", "API_ERROR destination={} {}", destination, detail);
        append_app_log(
            &app,
            &format!("API_ERROR destination={} {}", destination, detail),
        );
        return Err(format!("STATUS={} BODY={}", status, text));
    }

    Ok(text)
}

// ---------------------------------------------------------------------------
// ログイン (pawchive.pw /account/login の中継 + session cookie 抽出)
// ---------------------------------------------------------------------------

#[derive(serde::Serialize)]
pub struct LoginResult {
    ok: bool,
    session: Option<String>,
    error: Option<String>,
}

#[tauri::command]
#[allow(unused_variables)] // 診断ビルドでのみ使う値
pub(crate) async fn login_request(
    app: tauri::AppHandle,
    username: String,
    password: String,
    timeout_secs: Option<u64>,
) -> Result<LoginResult, String> {
    if username.is_empty() || password.is_empty() {
        return Ok(LoginResult {
            ok: false,
            session: None,
            error: Some("ユーザー名とパスワードを入力してください".into()),
        });
    }

    // タイムアウトはユーザー設定 (api_request と同じクランプ)
    let timeout = std::time::Duration::from_secs(timeout_secs.unwrap_or(30).clamp(1, 300));

    // リダイレクトを追従しない (pawchive は 302 応答に Set-Cookie を付けるため。
    // 追従すると最終応答のヘッダーしか見えず session を取り逃す)
    let client = &*LOGIN_HTTP_CLIENT;

    let ua = HeaderValue::from_str(&current_user_agent())
        .map_err(|_| "invalid user agent".to_string())?;

    // POST /account/login (フォーム送信) — pawchive は失敗時でも flash 入りの
    // session cookie を発行するため、取得後に有効性を検証する
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, ua.clone());
    headers.insert(
        REFERER,
        HeaderValue::from_static("https://pawchive.pw/account/login"),
    );
    headers.insert(ORIGIN, HeaderValue::from_static("https://pawchive.pw"));

    let form = [
        ("username", username.as_str()),
        ("password", password.as_str()),
        ("location", "/login"),
    ];

    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::Login",
            "REQUEST method=POST url=https://pawchive.pw/account/login",
        );
        log_http_headers(&app, "Pawchive::Login", "REQUEST", &headers);
        log_http_request_body(
            &app,
            "Pawchive::Login",
            Some("application/x-www-form-urlencoded"),
            b"username=<redacted>&password=<redacted>&location=%2Flogin",
        );
    }

    let resp = client
        .post("https://pawchive.pw/account/login")
        .headers(headers)
        .form(&form)
        .timeout(timeout)
        .send()
        .await
        .map_err(|e| {
            #[cfg(feature = "debug-diag")]
            full_http_log(
                &app,
                "Pawchive::Login",
                &format!(
                    "TRANSPORT_ERROR url=https://pawchive.pw/account/login error={}",
                    e
                ),
            );
            e.to_string()
        })?;

    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::Login",
            &format!("RESPONSE status={}", resp.status()),
        );
        log_http_headers(&app, "Pawchive::Login", "RESPONSE", resp.headers());
    }

    let login_status = resp.status();
    let login_headers = resp.headers().clone();
    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            &app,
            "Pawchive::Login",
            &format!("RESPONSE status={}", login_status),
        );
        log_http_headers(&app, "Pawchive::Login", "RESPONSE", &login_headers);
    }
    let login_body = resp.text().await.unwrap_or_default();
    #[cfg(feature = "debug-diag")]
    log_http_response_body(&app, "Pawchive::Login", &login_body);

    let mut session: Option<String> = None;
    for sc in login_headers.get_all(SET_COOKIE) {
        if let Ok(v) = sc.to_str() {
            for part in v.split(';') {
                if let Some(rest) = part.trim().strip_prefix("session=") {
                    session = Some(rest.to_string());
                }
            }
        }
    }

    // セッションの有効性を検証 (favorites が取得できなければ認証失敗扱い)
    let mut ok = false;
    if let Some(s) = &session {
        let mut vh = HeaderMap::new();
        vh.insert(USER_AGENT, ua.clone());
        if let Ok(c) = HeaderValue::from_str(&format!("session={}", s)) {
            vh.insert(COOKIE, c);
            #[cfg(feature = "debug-diag")]
            {
                full_http_log(
                    &app,
                    "Pawchive::LoginValidation",
                    "REQUEST method=GET url=https://pawchive.pw/api/v1/account/favorites?type=artist",
                );
                log_http_headers(&app, "Pawchive::LoginValidation", "REQUEST", &vh);
            }
            if let Ok(v) = client
                .get("https://pawchive.pw/api/v1/account/favorites?type=artist")
                .headers(vh)
                .timeout(timeout)
                .send()
                .await
            {
                let validation_status = v.status();
                let validation_headers = v.headers().clone();
                #[cfg(feature = "debug-diag")]
                {
                    full_http_log(
                        &app,
                        "Pawchive::LoginValidation",
                        &format!("RESPONSE status={}", validation_status),
                    );
                    log_http_headers(
                        &app,
                        "Pawchive::LoginValidation",
                        "RESPONSE",
                        &validation_headers,
                    );
                }
                let validation_body = v.text().await.unwrap_or_default();
                #[cfg(feature = "debug-diag")]
                log_http_response_body(&app, "Pawchive::LoginValidation", &validation_body);
                ok = validation_status.is_success();
            }
        }
    }

    if ok && session.is_some() {
        Ok(LoginResult {
            ok: true,
            session,
            error: None,
        })
    } else {
        Ok(LoginResult {
            ok: false,
            session: None,
            error: Some("ユーザー名またはパスワードが正しくありません".into()),
        })
    }
}
