use std::io::Read;
use std::net::{IpAddr, ToSocketAddrs};
use std::sync::{Arc, LazyLock, Mutex, mpsc};

use crate::api::current_user_agent;
use crate::http_log::{append_app_log, percent_decode, safe_log_url};
#[cfg(feature = "debug-diag")]
use crate::http_log::{
    full_http_log, log_http_headers, log_http_request_body, log_http_response_body,
};

// pkv プロキシの資源制御。応答は最終的に全量メモリへ載るため上限を設ける。
const PROXY_MAX_BODY_BYTES: u64 = 64 * 1024 * 1024;
const PROXY_CONNECT_TIMEOUT_SECS: u64 = 10;
const PROXY_TIMEOUT_SECS: u64 = 180;
const PROXY_MAX_REDIRECTS: usize = 5;
const PROXY_WORKERS: usize = 4;

static PROXY_HTTP_CLIENT: LazyLock<reqwest::blocking::Client> = LazyLock::new(|| {
    reqwest::blocking::Client::builder()
        .user_agent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
        )
        // 自動解凍すると Content-Encoding を落としたまま圧縮 body を返してしまうため、
        // 圧縮はそのまま中継する (CONTENT_ENCODING を転送する)
        .connect_timeout(std::time::Duration::from_secs(PROXY_CONNECT_TIMEOUT_SECS))
        // 全量バッファ前提のため、停止した接続でワーカーを占有し続けないよう上限を置く
        .timeout(std::time::Duration::from_secs(PROXY_TIMEOUT_SECS))
        // リダイレクト先も初回と同じ検査を通す (SSRF 迂回の防止)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= PROXY_MAX_REDIRECTS {
                return attempt.stop();
            }
            if is_proxyable(attempt.url()) && host_is_public(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("blocked redirect")
            }
        }))
        .build()
        .expect("failed to initialize proxy HTTP client")
});

// ---------------------------------------------------------------------------
// pkv:// プロトコル (リファラー偽装プロキシ)
//
// WebView (tauri://localhost) からは Referer を自由に設定できないため、
// リファラーチェックでブロックされる fanbox / patreon / 外部サイトの
// ファイル・ページを Rust 側で Referer/Origin を偽装して中継する。
//
// WebView 側の URL: Windows / Android は http://pkv.localhost/file?u=<対象URL>&r=<リファラー>、
// それ以外の OS は pkv://localhost/file?u=<対象URL>&r=<リファラー>
//  - GET  : ファイル/ページ取得
//  - POST : 外部ページ内のフォーム送信を中継 (reCAPTCHA 付きフォーム等)
// ---------------------------------------------------------------------------

/// pkv カスタムプロトコルの基底 URL。
/// SSRF 対策: 内部アドレス・IP 直指定・ローカル名を拒否する
pub(crate) fn forbidden_host(hostname: &str) -> bool {
    let h = hostname.to_ascii_lowercase();
    h == "localhost"
        || h.ends_with(".localhost")
        || h.ends_with(".local")
        || h.ends_with(".internal")
        || h.split(':').count() > 1 // IPv6 リテラル
        || !h.contains('.') // 単一ラベル (paw 自身など)
        || h.split('.').all(|p| p.parse::<u16>().is_ok()) // IPv4 リテラル
}

/// グローバル到達可能なアドレスか (loopback / private / link-local / CGNAT 等を拒否)
pub(crate) fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let octets = v4.octets();
            !(v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
                || octets[0] == 0
                || (octets[0] == 100 && (64..128).contains(&octets[1])) // 100.64.0.0/10
                || (octets[0] == 192 && octets[1] == 0 && octets[2] == 0) // 192.0.0.0/24
                || (octets[0] == 198 && (octets[1] & 0xfe) == 18)) // 198.18.0.0/15
        }
        IpAddr::V6(v6) => {
            !(v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_unique_local()
                || v6.is_unicast_link_local()
                || v6.is_multicast()
                || v6
                    .to_ipv4_mapped()
                    .map(|mapped| !is_public_ip(IpAddr::V4(mapped)))
                    .unwrap_or(false))
        }
    }
}

/// ホストが内部アドレスへ解決しないことを確認する。
/// 名前解決自体に失敗した場合は reqwest の接続失敗に任せる。
/// グローバル到達可能なホストか。名前解決に失敗した場合は拒否する (fail-closed)。
/// 注意: 名前解決はこの時点の結果で、接続時の解決先とは別になり得る (DNS rebinding)。
pub(crate) fn host_is_public(u: &reqwest::Url) -> bool {
    let host = match u.host_str() {
        Some(h) if !h.is_empty() => h,
        _ => return false,
    };
    let port = u.port_or_known_default().unwrap_or(443);
    match (host, port).to_socket_addrs() {
        Ok(addrs) => addrs.into_iter().all(|addr| is_public_ip(addr.ip())),
        Err(_) => false,
    }
}

enum BodyReadError {
    TooLarge,
    Read(String),
}

/// 応答本文を上限付きで読み切る。Content-Length を信用せず実バイト数で判定する。
fn read_body_limited(
    mut resp: reqwest::blocking::Response,
    limit: u64,
) -> Result<Vec<u8>, BodyReadError> {
    if let Some(length) = resp.content_length() {
        if length > limit {
            return Err(BodyReadError::TooLarge);
        }
    }
    let mut bytes = Vec::new();
    resp.by_ref()
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| BodyReadError::Read(e.to_string()))?;
    if bytes.len() as u64 > limit {
        return Err(BodyReadError::TooLarge);
    }
    Ok(bytes)
}

/// ホストに応じた既定のリファラー
fn derive_referer(hostname: &str) -> &'static str {
    let h = hostname.to_ascii_lowercase();
    if h.ends_with("pawchive.pw") {
        "https://pawchive.pw/"
    } else if h.ends_with("fanbox.cc") || h.ends_with("pximg.net") {
        "https://www.fanbox.cc/"
    } else if h.ends_with("patreon.com") || h.ends_with("patreonusercontent.com") {
        "https://www.patreon.com/"
    } else {
        // 投稿本文からの外部リンク等は fanbox 由来として扱う
        "https://www.fanbox.cc/"
    }
}

/// Referer に指定できるのは元サービス (FANBOX / Patreon) のページか、
/// 中継先と同じホストのページ (プロキシした HTML 内のサブリソース) だけ。
/// 任意サイトへの Referer 偽装を防ぐ。
pub(crate) fn is_allowed_referer(u: &reqwest::Url, target_host: &str) -> bool {
    if !matches!(u.scheme(), "http" | "https") {
        return false;
    }
    let h = u.host_str().unwrap_or("").to_ascii_lowercase();
    h == target_host.to_ascii_lowercase()
        || h == "fanbox.cc"
        || h.ends_with(".fanbox.cc")
        || h == "patreon.com"
        || h.ends_with(".patreon.com")
}

/// Pawchive 本体・API・画像配信サーバーは常に直接アクセスする。
pub(crate) fn is_pawchive_host(hostname: &str) -> bool {
    let h = hostname.to_ascii_lowercase();
    h == "pawchive.pw" || h.ends_with(".pawchive.pw")
}

/// プロキシ対象にできる URL か (http(s)・外部・SSRF でない)。
/// FANBOX / Patreon の画像ホストは Referer が必要なため、ここでは除外しない。
pub(crate) fn is_proxyable(u: &reqwest::Url) -> bool {
    matches!(u.scheme(), "http" | "https")
        && !forbidden_host(u.host_str().unwrap_or(""))
        && !is_pawchive_host(u.host_str().unwrap_or(""))
}

/// pkv:// ハンドラ本体 (GET / POST を中継)
fn pkv_proxy_fetch(
    app: &tauri::AppHandle,
    method: &str,
    uri: &str,
    body: Option<Vec<u8>>,
    range: Option<String>,
) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{Response, header};

    let bad = |status: u16, msg: &str| {
        Response::builder()
            .status(status)
            .body(msg.as_bytes().to_vec())
            .unwrap()
    };

    // クエリの解析 (u / r / f)
    let q = uri.split_once('?').map(|(_, q)| q).unwrap_or("");
    let mut u: Option<String> = None;
    let mut r: Option<String> = None;
    for pair in q.split('&') {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        match percent_decode(k).as_str() {
            "u" => u = Some(percent_decode(v)),
            "r" => r = Some(percent_decode(v)),
            _ => {}
        }
    }
    let u = match u {
        Some(u) => u,
        None => return bad(400, "missing u"),
    };
    let target = match reqwest::Url::parse(&u) {
        Ok(t) => t,
        Err(_) => return bad(400, "bad url"),
    };
    // Pawchive 本体/API/画像サーバーは pkv 経由にしない。
    if !is_proxyable(&target) {
        log::warn!(
            target: "Pawchive::Proxy",
            "PROXY_BLOCKED destination={} reason=host",
            safe_log_url(&target)
        );
        return bad(403, "forbidden host");
    }
    // 名前解決後に内部アドレスへ向かうホストも拒否する (DNS リバインディング対策)
    if !host_is_public(&target) {
        log::warn!(
            target: "Pawchive::Proxy",
            "PROXY_BLOCKED destination={} reason=address",
            safe_log_url(&target)
        );
        return bad(403, "forbidden address");
    }

    let host = target.host_str().unwrap_or("").to_string();

    // リファラー: クエリ指定 (fanbox / patreon の記事 URL) を優先、無ければホスト別の既定値
    let mut referer = derive_referer(&host).to_string();
    if let Some(r) = &r {
        if let Ok(ru) = reqwest::Url::parse(r) {
            if is_allowed_referer(&ru, &host) {
                referer = ru.to_string();
            }
        }
    }
    let origin = reqwest::Url::parse(&referer)
        .map(|ru| match ru.port() {
            Some(p) => format!("{}://{}:{}", ru.scheme(), ru.host_str().unwrap_or(""), p),
            None => format!("{}://{}", ru.scheme(), ru.host_str().unwrap_or("")),
        })
        .unwrap_or_default();

    let client = &*PROXY_HTTP_CLIENT;

    let mut rb = match method {
        "POST" => client.post(target.clone()),
        _ => client.get(target.clone()),
    };
    rb = rb
        .header(header::USER_AGENT, current_user_agent())
        .header(header::REFERER, referer.as_str())
        .header(header::ORIGIN, origin.as_str());
    if let Some(rg) = &range {
        rb = rb.header(header::RANGE, rg.as_str());
    }
    if let Some(b) = body {
        rb = rb
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(b);
    }

    // Build once so Full diagnostics can inspect the exact outgoing request headers.
    let request = match rb.build() {
        Ok(r) => r,
        Err(e) => return bad(502, &format!("request build: {}", e)),
    };
    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            app,
            "Pawchive::Proxy",
            &format!(
                "REQUEST method={} url={}",
                request.method(),
                safe_log_url(request.url())
            ),
        );
        log_http_headers(app, "Pawchive::Proxy", "REQUEST", request.headers());
        if let Some(request_body) = request.body().and_then(|b| b.as_bytes()) {
            log_http_request_body(
                app,
                "Pawchive::Proxy",
                request
                    .headers()
                    .get(header::CONTENT_TYPE)
                    .and_then(|v| v.to_str().ok()),
                request_body,
            );
        } else {
            full_http_log(app, "Pawchive::Proxy", "REQUEST_BODY <empty>");
        }
    }

    let resp = match client.execute(request) {
        Ok(r) => r,
        // reqwest のエラー表示は URL (クエリ含む) を含むため、ログ・応答から除去する
        Err(e) => {
            let e = e.without_url();
            let message = format!(
                "PROXY_ERROR destination={} error={}",
                safe_log_url(&target),
                e
            );
            log::error!(target: "Pawchive::Proxy", "{}", message);
            append_app_log(app, &message);
            #[cfg(feature = "debug-diag")]
            full_http_log(
                app,
                "Pawchive::Proxy",
                &format!("TRANSPORT_ERROR url={} error={}", safe_log_url(&target), e),
            );
            return bad(502, &format!("upstream: {}", e));
        }
    };

    let status = resp.status();
    if !status.is_success() {
        let message = format!(
            "PROXY_ERROR destination={} status={}",
            safe_log_url(&target),
            status
        );
        log::error!(target: "Pawchive::Proxy", "{}", message);
        append_app_log(app, &message);
    }
    #[cfg(feature = "debug-diag")]
    {
        full_http_log(
            app,
            "Pawchive::Proxy",
            &format!("RESPONSE url={} status={}", safe_log_url(&target), status),
        );
        log_http_headers(app, "Pawchive::Proxy", "RESPONSE", resp.headers());
    }
    let ct = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    // HTML は中継しない。pkv オリジンはローカル扱いになり、中継した HTML の JS が
    // アプリの Tauri コマンドへ到達し得るため (外部ページは実オリジンの専用ウィンドウで開く)。
    if ct.contains("text/html") {
        let message = format!(
            "PROXY_BLOCKED destination={} reason=html",
            safe_log_url(&target)
        );
        log::error!(target: "Pawchive::Proxy", "{}", message);
        append_app_log(app, &message);
        return bad(415, "html responses are not proxied");
    }

    // そのまま中継 (バイナリ / direct ホストの HTML)。
    // ヘッダーは本文を読む前に控え、Content-Length は実バイト数で付け直す。
    let forwarded: Vec<(tauri::http::HeaderName, String)> = [
        header::CONTENT_TYPE,
        header::CONTENT_ENCODING,
        header::CONTENT_RANGE,
        header::ACCEPT_RANGES,
        header::CACHE_CONTROL,
        header::CONTENT_DISPOSITION,
        header::ETAG,
        header::LAST_MODIFIED,
    ]
    .iter()
    .filter_map(|name| {
        resp.headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .map(|value| (name.clone(), value.to_string()))
    })
    .collect();

    let bytes = match read_body_limited(resp, PROXY_MAX_BODY_BYTES) {
        Ok(bytes) => bytes,
        Err(BodyReadError::TooLarge) => {
            let message = format!(
                "PROXY_ERROR destination={} body=too_large",
                safe_log_url(&target)
            );
            log::error!(target: "Pawchive::Proxy", "{}", message);
            append_app_log(app, &message);
            return bad(413, "response too large");
        }
        Err(BodyReadError::Read(error)) => {
            let message = format!(
                "PROXY_ERROR destination={} body_read_error={}",
                safe_log_url(&target),
                error
            );
            log::error!(target: "Pawchive::Proxy", "{}", message);
            append_app_log(app, &message);
            return bad(502, "upstream body");
        }
    };

    #[cfg(feature = "debug-diag")]
    if ct.starts_with("text/")
        || ct.contains("json")
        || ct.contains("xml")
        || ct.contains("javascript")
    {
        if let Ok(text) = std::str::from_utf8(&bytes) {
            log_http_response_body(app, "Pawchive::Proxy", text);
        } else {
            full_http_log(
                app,
                "Pawchive::Proxy",
                &format!(
                    "RESPONSE_BODY <non-utf8 text payload; {} bytes>",
                    bytes.len()
                ),
            );
        }
    } else {
        full_http_log(
            app,
            "Pawchive::Proxy",
            &format!("RESPONSE_BODY <binary omitted; {} bytes>", bytes.len()),
        );
    }

    let mut builder = Response::builder().status(status);
    for (name, value) in forwarded {
        builder = builder.header(name, value);
    }
    builder
        .header(header::CONTENT_LENGTH, bytes.len().to_string())
        .body(bytes)
        .unwrap()
}

type ProxyJob = (
    tauri::AppHandle,
    String,
    String,
    Option<Vec<u8>>,
    Option<String>,
    tauri::UriSchemeResponder,
);

/// pkv の要求を固定数のワーカーで処理する。
/// 1 要求 1 スレッドだと画像が多い画面でスレッドが増えすぎるため。
pub(crate) fn proxy_queue() -> &'static mpsc::SyncSender<ProxyJob> {
    static QUEUE: LazyLock<mpsc::SyncSender<ProxyJob>> = LazyLock::new(|| {
        // キュー長を固定し、溢れたら 503 を返す (無制限に積むとメモリと遅延が増える)
        let (sender, receiver) = mpsc::sync_channel::<ProxyJob>(128);
        let receiver = Arc::new(Mutex::new(receiver));
        for index in 0..PROXY_WORKERS {
            let receiver = Arc::clone(&receiver);
            let _ = std::thread::Builder::new()
                .name(format!("pkv-proxy-{index}"))
                .spawn(move || {
                    loop {
                        let job = {
                            let receiver = match receiver.lock() {
                                Ok(receiver) => receiver,
                                Err(_) => return,
                            };
                            receiver.recv()
                        };
                        match job {
                            Ok((app, method, uri, body, range, responder)) => {
                                // 1 件の panic でワーカーを恒久停止させない
                                let response = match std::panic::catch_unwind(
                                    std::panic::AssertUnwindSafe(|| {
                                        pkv_proxy_fetch(&app, &method, &uri, body, range)
                                    }),
                                ) {
                                    Ok(response) => response,
                                    Err(_) => tauri::http::Response::builder()
                                        .status(500)
                                        .body(b"proxy failed".to_vec())
                                        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new())),
                                };
                                responder.respond(response);
                            }
                            Err(_) => return,
                        }
                    }
                });
        }
        sender
    });
    &QUEUE
}

/// Referer にできるのは FANBOX / Patreon のページだけ (外部ページ用)
pub(crate) fn is_service_page(u: &reqwest::Url) -> bool {
    if !matches!(u.scheme(), "http" | "https") {
        return false;
    }
    let h = u.host_str().unwrap_or("").to_ascii_lowercase();
    h == "fanbox.cc"
        || h.ends_with(".fanbox.cc")
        || h == "patreon.com"
        || h.ends_with(".patreon.com")
}
