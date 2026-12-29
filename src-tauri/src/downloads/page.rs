//! 外部ページの HTML から保存対象の画像 URL を抽出する。

use std::collections::HashSet;
use std::sync::LazyLock;

/// 1 つの外部ページから拾う最大画像数
const MAX_PAGE_IMAGES: usize = 100;
/// これ未満の画像はトラッキングピクセル等とみなして保存しない
const MIN_IMAGE_BYTES: usize = 512;

/// HTML から保存対象の画像 URL を抽出し、相対 URL を解決する。
///
/// `src` だけでなく、遅延読み込みの `data-src` / `srcset` と
/// `<meta property="og:image">` も見る (静的ギャラリーの取りこぼしを減らす)。
pub(crate) fn extract_page_images(html: &str, base: &reqwest::Url) -> Vec<String> {
    static IMG_TAG: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"(?is)<img\b([^>]*)>").expect("valid img tag regex"));
    static META_TAG: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"(?is)<meta\b([^>]*)>").expect("valid meta tag regex"));
    static ATTR: LazyLock<regex::Regex> = LazyLock::new(|| {
        regex::Regex::new(r#"(?is)([a-z_:][-a-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')"#)
            .expect("valid attribute regex")
    });

    // ヘッダー・ナビ・フッターのロゴやバナーを対象から外す
    let body = strip_chrome(html);

    let mut seen = HashSet::new();
    let mut images = Vec::new();
    let push = |raw: &str, images: &mut Vec<String>, seen: &mut HashSet<String>| {
        if images.len() >= MAX_PAGE_IMAGES {
            return;
        }
        if let Some(absolute) = image_candidate(raw, base) {
            if seen.insert(absolute.clone()) {
                images.push(absolute);
            }
        }
    };

    for caps in IMG_TAG.captures_iter(&body) {
        if images.len() >= MAX_PAGE_IMAGES {
            break;
        }
        let tag = caps.get(1).map(|value| value.as_str()).unwrap_or("");
        let mut srcset: Vec<String> = Vec::new();
        for attr in ATTR.captures_iter(tag) {
            let name = attr
                .get(1)
                .map(|value| value.as_str().to_ascii_lowercase())
                .unwrap_or_default();
            let value = attr
                .get(2)
                .or_else(|| attr.get(3))
                .map(|value| value.as_str())
                .unwrap_or("");
            match name.as_str() {
                "src" | "data-src" | "data-original" | "data-lazy-src" => {
                    push(value, &mut images, &mut seen)
                }
                "srcset" | "data-srcset" => srcset.push(value.to_string()),
                _ => {}
            }
        }
        // srcset は最後 (最大サイズ) の候補を優先する
        for set in srcset {
            if let Some(last) = set.rsplit(',').next() {
                if let Some(url) = last.split_whitespace().next() {
                    push(url, &mut images, &mut seen);
                }
            }
        }
    }

    for caps in META_TAG.captures_iter(&body) {
        if images.len() >= MAX_PAGE_IMAGES {
            break;
        }
        let tag = caps.get(1).map(|value| value.as_str()).unwrap_or("");
        let mut is_image = false;
        let mut content = "";
        for attr in ATTR.captures_iter(tag) {
            let name = attr
                .get(1)
                .map(|value| value.as_str().to_ascii_lowercase())
                .unwrap_or_default();
            let value = attr
                .get(2)
                .or_else(|| attr.get(3))
                .map(|value| value.as_str())
                .unwrap_or("");
            match name.as_str() {
                "property" | "name" => {
                    let key = value.trim().to_ascii_lowercase();
                    if matches!(key.as_str(), "og:image" | "og:image:url" | "twitter:image") {
                        is_image = true;
                    }
                }
                "content" => content = value,
                _ => {}
            }
        }
        if is_image && !content.is_empty() {
            push(content, &mut images, &mut seen);
        }
    }

    images
}

/// 1 つの属性値を保存対象の絶対 URL に変換する。対象外なら None。
fn image_candidate(raw: &str, base: &reqwest::Url) -> Option<String> {
    let decoded = decode_entities(raw.trim());
    if decoded.is_empty() {
        return None;
    }
    let url = base.join(decoded.trim()).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    if url.host_str() == Some("img.pawchive.pw") && url.path().starts_with("/thumbnail/") {
        return None;
    }
    if is_avatar_or_ui(&url) {
        return None;
    }
    if let Some(extension) = url.path().rsplit('.').next() {
        if matches!(
            extension.to_ascii_lowercase().as_str(),
            "mp4" | "webm" | "mov" | "m4v" | "m3u8" | "gifv"
        ) {
            return None;
        }
    }
    Some(url.to_string())
}

/// 1x1 のトラッキングピクセルなど、極端に小さい画像か。
pub(super) fn is_tracking_pixel(bytes: &[u8]) -> bool {
    bytes.len() < MIN_IMAGE_BYTES
}

/// SNS のアバター・バナー・UI 素材は「投稿の画像」ではないので対象外にする。
fn is_avatar_or_ui(url: &reqwest::Url) -> bool {
    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    let path = url.path();
    match host.as_str() {
        "pbs.twimg.com" => {
            path.starts_with("/profile_images/") || path.starts_with("/profile_banners/")
        }
        "abs.twimg.com" | "graph.facebook.com" | "platform-lookaside.fbsbx.com" => true,
        "yt3.ggpht.com" => true,
        _ => host.ends_with("gravatar.com") && path.starts_with("/avatar/"),
    }
}

/// `<header>` / `<nav>` / `<footer>` の中身を落として、本文だけにする。
fn strip_chrome(html: &str) -> std::borrow::Cow<'_, str> {
    static TAGS: [&str; 3] = ["header", "nav", "footer"];
    let mut current = std::borrow::Cow::Borrowed(html);
    for tag in TAGS {
        let pattern = format!(r"(?is)<{tag}\b[^>]*>.*?</{tag}\s*>");
        let Ok(re) = regex::Regex::new(&pattern) else {
            continue;
        };
        if re.is_match(&current) {
            current = std::borrow::Cow::Owned(re.replace_all(&current, " ").into_owned());
        }
    }
    current
}

/// HTML 属性でよく使われる実体参照だけを戻す。
fn decode_entities(value: &str) -> String {
    value
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_images_are_extracted_and_resolved() {
        let base = reqwest::Url::parse("https://example.com/gallery/page.html").unwrap();
        let html = r#"
            <img src="a.png">
            <IMG SRC='https://cdn.example.com/b.jpg?x=1&amp;y=2'>
            <img data-src="lazy.png">
            <img src="https://img.pawchive.pw/thumbnail/t.jpg">
            <img src="https://example.com/movie.mp4">
            <img src="b.jpg">
            <img src="data:image/png;base64,AAAA">
        "#;
        let images = extract_page_images(html, &base);
        assert_eq!(
            images,
            vec![
                "https://example.com/gallery/a.png".to_string(),
                "https://cdn.example.com/b.jpg?x=1&y=2".to_string(),
                "https://example.com/gallery/lazy.png".to_string(),
                "https://example.com/gallery/b.jpg".to_string(),
            ]
        );
    }

    #[test]
    fn page_images_include_lazy_attributes_and_og_image() {
        let base = reqwest::Url::parse("https://gallery.example.com/show").unwrap();
        let html = r#"
            <img data-src="/lazy.jpg" src="data:image/gif;base64,R0lGOD">
            <img data-original="orig.png">
            <picture>
              <source srcset="/s1.webp 480w, /s2.webp 960w">
              <img srcset="/s1.webp 480w, /s2.webp 960w" alt="">
            </picture>
            <meta property="og:image" content="/og.jpg">
            <meta name="twitter:image" content="https://cdn.example.com/tw.jpg">
            <meta name="description" content="/not-an-image.jpg">
        "#;
        let images = extract_page_images(html, &base);
        assert_eq!(
            images,
            vec![
                "https://gallery.example.com/lazy.jpg".to_string(),
                "https://gallery.example.com/orig.png".to_string(),
                "https://gallery.example.com/s2.webp".to_string(),
                "https://gallery.example.com/og.jpg".to_string(),
                "https://cdn.example.com/tw.jpg".to_string(),
            ]
        );
    }

    #[test]
    fn header_nav_footer_and_avatars_are_excluded() {
        let base = reqwest::Url::parse("https://example.com/post/1").unwrap();
        let html = r#"
            <header><a href="/"><img src="/logo.png"></a></header>
            <nav><img src="/nav.png"></nav>
            <main>
              <img src="/content-1.jpg">
              <img src="https://pbs.twimg.com/media/abc.jpg">
              <img src="https://pbs.twimg.com/profile_images/1/avatar.jpg">
              <img src="https://abs.twimg.com/emoji/v2/x.png">
            </main>
            <footer><img src="/footer-logo.png"></footer>
        "#;
        let images = extract_page_images(html, &base);
        assert_eq!(
            images,
            vec![
                "https://example.com/content-1.jpg".to_string(),
                "https://pbs.twimg.com/media/abc.jpg".to_string(),
            ]
        );
    }

    #[test]
    fn tracking_pixels_are_detected_by_size() {
        assert!(is_tracking_pixel(&[0u8; 43]));
        assert!(is_tracking_pixel(&[0u8; MIN_IMAGE_BYTES - 1]));
        assert!(!is_tracking_pixel(&[0u8; MIN_IMAGE_BYTES]));
        assert!(!is_tracking_pixel(&[0u8; 4096]));
    }

    #[test]
    fn page_image_extraction_is_capped() {
        let base = reqwest::Url::parse("https://example.com/").unwrap();
        let html = (0..(MAX_PAGE_IMAGES + 20))
            .map(|index| format!("<img src=\"{index}.png\">"))
            .collect::<String>();
        assert_eq!(extract_page_images(&html, &base).len(), MAX_PAGE_IMAGES);
    }
}
