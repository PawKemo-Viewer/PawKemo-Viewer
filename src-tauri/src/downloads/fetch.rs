//! 画像・外部ページの取得と、Referer / Origin / Cookie の判定。

use std::io::Read;
use std::path::Path;
use std::sync::LazyLock;
use std::time::Duration;

/// 1 ファイルの上限
const MAX_FILE_BYTES: u64 = 64 * 1024 * 1024;
/// 外部ページの最大サイズ (gzip 展開後の HTML は数 MiB になることがある)
const MAX_PAGE_BYTES: u64 = 16 * 1024 * 1024;

static DOWNLOAD_CLIENT: LazyLock<reqwest::blocking::Client> = LazyLock::new(|| {
    reqwest::blocking::Client::builder()
        .user_agent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
        )
        .gzip(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(120))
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
        .expect("failed to initialize download HTTP client")
});

/// Referer に指定できるのは FANBOX / Patreon のページだけ
pub(super) fn is_allowed_referer(referer: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(referer) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    host == "fanbox.cc"
        || host.ends_with(".fanbox.cc")
        || host == "patreon.com"
        || host.ends_with(".patreon.com")
}

/// 取得先と同一ホスト、または FANBOX / Patreon のページだけ Referer に使う。
fn referer_allowed(target: &reqwest::Url, referer: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(referer) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let referer_host = url.host_str().unwrap_or("").to_ascii_lowercase();
    let target_host = target.host_str().unwrap_or("").to_ascii_lowercase();
    !referer_host.is_empty() && (referer_host == target_host || crate::proxy::is_service_page(&url))
}

fn referer_origin(referer: &str) -> Option<String> {
    let url = reqwest::Url::parse(referer).ok()?;
    let host = url.host_str()?;
    match url.port() {
        Some(port) => Some(format!("{}://{}:{}", url.scheme(), host, port)),
        None => Some(format!("{}://{}", url.scheme(), host)),
    }
}

/// セッション Cookie を付けてよいのは pawchive のホストだけ。
/// 外部ホストへは絶対に送らない。
fn session_cookie(url: &reqwest::Url, session: Option<&str>) -> Option<String> {
    let session = session?.trim();
    if session.is_empty() {
        return None;
    }
    let host = url.host_str()?.to_ascii_lowercase();
    let pawchive = host == "pawchive.pw" || host.ends_with(".pawchive.pw");
    pawchive.then(|| format!("session={session}"))
}

fn extension_for(content_type: &str) -> Option<&'static str> {
    match content_type.split(';').next().unwrap_or("").trim() {
        "image/jpeg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        "image/avif" => Some("avif"),
        _ => None,
    }
}

/// `?f=` の名前、URL の末尾、Content-Type の順で保存名を決める。
pub(super) fn file_name_for(url: &reqwest::Url, content_type: &str) -> String {
    let query_name = url
        .query_pairs()
        .find(|(key, _)| key == "f")
        .map(|(_, value)| value.into_owned());
    let path_name = url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .filter(|segment| !segment.is_empty())
        .map(|segment| segment.to_string());
    let raw = query_name
        .or(path_name)
        .unwrap_or_else(|| "image".to_string());
    let decoded = crate::http_log::percent_decode(&raw);
    let mut name = if decoded.trim().is_empty() {
        "image".to_string()
    } else {
        decoded
    };
    if Path::new(&name).extension().is_none() {
        if let Some(extension) = extension_for(content_type) {
            name.push('.');
            name.push_str(extension);
        }
    }
    name
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum FetchKind {
    Image,
    Page,
}

pub(super) fn fetch_image(
    url: &str,
    referer: &str,
    session: Option<&str>,
) -> Result<(Vec<u8>, String), String> {
    let fetched = fetch(url, referer, session, FetchKind::Image)?;
    if !fetched.content_type.starts_with("image/") {
        return Err("not an image".to_string());
    }
    let name = file_name_for(&fetched.final_url, &fetched.content_type);
    Ok((fetched.body, name))
}

pub(super) struct Fetched {
    pub(super) content_type: String,
    pub(super) body: Vec<u8>,
    pub(super) final_url: reqwest::Url,
}

/// Referer と ORIGIN を付けて取得する。種別ごとにサイズ上限を変える。
/// pawchive のホストにだけセッション Cookie を付ける。
///
/// ヘッダーはブラウザの画像/文書取得に寄せる。ミラー (n1〜n4.pawchive.pw) は
/// Cloudflare が `Accept` / `Accept-Language` / `Sec-Fetch-*` を見て 403 を返す。
pub(super) fn fetch(
    url: &str,
    referer: &str,
    session: Option<&str>,
    kind: FetchKind,
) -> Result<Fetched, String> {
    let target = reqwest::Url::parse(url).map_err(|_| "invalid url".to_string())?;
    if !matches!(target.scheme(), "http" | "https") {
        return Err("unsupported scheme".to_string());
    }
    if !crate::proxy::host_is_public(&target) {
        return Err("forbidden address".to_string());
    }

    let mut request = DOWNLOAD_CLIENT
        .get(target.clone())
        .header(
            reqwest::header::USER_AGENT,
            crate::api::current_user_agent(),
        )
        .header(reqwest::header::ACCEPT_LANGUAGE, "ja,en-US;q=0.9,en;q=0.8");
    // Referer / Origin は、取得先と同一ホストか FANBOX / Patreon のページだけに付ける
    let allow_referer = referer_allowed(&target, referer);
    if allow_referer {
        request = request.header(reqwest::header::REFERER, referer);
    }
    match kind {
        FetchKind::Image => {
            request = request
                .header(
                    reqwest::header::ACCEPT,
                    "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
                )
                .header("sec-fetch-dest", "image")
                .header("sec-fetch-mode", "no-cors")
                .header("sec-fetch-site", "cross-site");
        }
        FetchKind::Page => {
            request = request
                .header(
                    reqwest::header::ACCEPT,
                    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
                )
                .header("sec-fetch-dest", "document")
                .header("sec-fetch-mode", "navigate")
                .header("sec-fetch-site", "cross-site")
                .header("upgrade-insecure-requests", "1");
        }
    }
    if allow_referer {
        if let Some(origin) = referer_origin(referer) {
            request = request.header(reqwest::header::ORIGIN, origin);
        }
    }
    if let Some(cookie) = session_cookie(&target, session) {
        request = request.header(reqwest::header::COOKIE, cookie);
    }
    let response = request
        .send()
        .map_err(|error| error.without_url().to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string();
    let limit = if content_type.starts_with("image/") {
        MAX_FILE_BYTES
    } else {
        MAX_PAGE_BYTES
    };
    if let Some(length) = response.content_length() {
        if length > limit {
            return Err("too large".to_string());
        }
    }

    let final_url = response.url().clone();
    let mut body = Vec::new();
    response
        .take(limit + 1)
        .read_to_end(&mut body)
        .map_err(|error| error.to_string())?;
    if body.len() as u64 > limit {
        return Err("too large".to_string());
    }

    Ok(Fetched {
        content_type,
        body,
        final_url,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn image_names_use_query_or_path_and_content_type() {
        let with_query = reqwest::Url::parse("https://example.com/data/abc?f=cover.png").unwrap();
        assert_eq!(file_name_for(&with_query, "image/png"), "cover.png");
        let no_extension = reqwest::Url::parse("https://example.com/data/abc").unwrap();
        assert_eq!(file_name_for(&no_extension, "image/jpeg"), "abc.jpg");
    }

    #[test]
    fn referer_is_limited_to_services() {
        assert!(is_allowed_referer("https://www.fanbox.cc/@a/posts/1"));
        assert!(is_allowed_referer("https://a.fanbox.cc/posts/1"));
        assert!(is_allowed_referer("https://www.patreon.com/posts/1"));
        assert!(!is_allowed_referer("https://example.com/"));
    }

    #[test]
    fn referer_is_only_sent_to_same_host_or_services() {
        let image = reqwest::Url::parse("https://yufukirima.sakura.ne.jp/img/1.png").unwrap();
        assert!(referer_allowed(
            &image,
            "https://yufukirima.sakura.ne.jp/events/show.php"
        ));
        assert!(!referer_allowed(&image, "https://evil.example/"));
        assert!(referer_allowed(&image, "https://www.fanbox.cc/@a/posts/1"));
        assert!(!referer_allowed(&image, "not a url"));
    }

    #[test]
    fn session_cookie_is_only_sent_to_pawchive_hosts() {
        let paw = reqwest::Url::parse("https://n1.pawchive.pw/data/a.jpg").unwrap();
        assert_eq!(
            session_cookie(&paw, Some("abc")).as_deref(),
            Some("session=abc")
        );
        let site = reqwest::Url::parse("https://pawchive.pw/api/v1/posts").unwrap();
        assert_eq!(
            session_cookie(&site, Some("abc")).as_deref(),
            Some("session=abc")
        );
        let external = reqwest::Url::parse("https://example.com/a.jpg").unwrap();
        assert_eq!(session_cookie(&external, Some("abc")), None);
        assert_eq!(session_cookie(&paw, None), None);
        assert_eq!(session_cookie(&paw, Some("  ")), None);
    }
}
