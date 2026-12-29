//! 保存先の解決、ファイル名の衝突回避、原子的な書き込み。

use std::path::{Path, PathBuf};
use tauri::Manager;

/// クリエイター名・ファイル名の最大文字数
const MAX_SEGMENT_CHARS: usize = 80;

/// ファイル名として使えない文字を置換し、前後の空白とドットを除去する。
pub(crate) fn sanitize_segment(value: &str, fallback: &str) -> String {
    let mut replaced = String::with_capacity(value.len());
    for ch in value.trim().chars() {
        let safe =
            !ch.is_control() && !matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|');
        replaced.push(if safe { ch } else { '_' });
    }
    let cleaned = replaced.trim().trim_matches('.').trim();
    let limited: String = cleaned.chars().take(MAX_SEGMENT_CHARS).collect();
    let result = limited.trim().trim_matches('.').trim();
    if result.is_empty() {
        fallback.to_string()
    } else {
        result.to_string()
    }
}

/// 保存の基準ディレクトリ。存在しなければ作成する。
///
/// - モバイル: Documents/Downloads
/// - デスクトップ: Downloads/PawKemoView (作成できなければ Documents/Pawchive/Downloads)
/// - どちらも使えなければアプリデータの Downloads
pub(crate) fn download_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        if let Ok(documents) = app.path().document_dir() {
            let base = documents.join("Downloads");
            if std::fs::create_dir_all(&base).is_ok() {
                return Ok(base);
            }
        }
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if let Ok(downloads) = app.path().download_dir() {
            let base = downloads.join("PawKemoView");
            if std::fs::create_dir_all(&base).is_ok() {
                return Ok(base);
            }
        }
        if let Ok(documents) = app.path().document_dir() {
            let base = documents.join("Pawchive").join("Downloads");
            if std::fs::create_dir_all(&base).is_ok() {
                return Ok(base);
            }
        }
    }
    let fallback = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("Downloads");
    std::fs::create_dir_all(&fallback).map_err(|error| error.to_string())?;
    Ok(fallback)
}

/// 1 回の保存先。Android の共有 Downloads では表示用パスと実際の書き込み先が異なる。
pub(crate) struct DownloadTarget {
    /// 結果表示に出す保存先
    pub display: PathBuf,
    /// 実際にファイルを書くディレクトリ (Android はアプリのキャッシュ)
    pub staging: PathBuf,
    /// Android の MediaStore 相対ディレクトリ (`Download/` 配下)。直接書き込む場合は None
    pub shared: Option<String>,
}

/// クリエイター名のディレクトリ。名前が空になる場合は `service_creatorId` を使う。
/// ディレクトリは作成しない (最初の 1 枚を保存するときに作る)。
pub(crate) fn creator_target(
    app: &tauri::AppHandle,
    creator_name: &str,
    service: &str,
    creator_id: &str,
) -> Result<DownloadTarget, String> {
    let fallback = format!("{}_{}", service, creator_id);
    let name = sanitize_segment(creator_name, &fallback);

    #[cfg(target_os = "android")]
    {
        if android_shared_downloads(app) {
            let relative = format!("PawKemoViewer/{name}");
            let staging = app
                .path()
                .app_cache_dir()
                .map_err(|error| error.to_string())?
                .join("downloads")
                .join(&name);
            return Ok(DownloadTarget {
                display: PathBuf::from(format!("Download/{relative}")),
                staging,
                shared: Some(relative),
            });
        }
    }

    let directory = download_root(app)?.join(name);
    Ok(DownloadTarget {
        display: directory.clone(),
        staging: directory,
        shared: None,
    })
}

/// Android 10 以降で MediaStore 経由の共有 Downloads 保存が使えるか。
#[cfg(target_os = "android")]
fn android_shared_downloads(app: &tauri::AppHandle) -> bool {
    tauri::async_runtime::block_on(tauri_plugin_downloads_store::is_supported(app)).unwrap_or(false)
}

/// 共有 Downloads へ 1 枚移す。成功したらキャッシュ上のファイルは消える。
#[cfg(target_os = "android")]
pub(super) fn store_shared(
    app: &tauri::AppHandle,
    path: &Path,
    file_name: &str,
    relative: &str,
) -> Result<(), String> {
    let result = tauri::async_runtime::block_on(tauri_plugin_downloads_store::save_to_downloads(
        app,
        path.to_string_lossy().to_string(),
        file_name.to_string(),
        relative.to_string(),
        mime_for(file_name).to_string(),
    ));
    let _ = std::fs::remove_file(path);
    result.map(|_| ())
}

/// 拡張子から MIME を決める。不明は octet-stream。
#[cfg(target_os = "android")]
fn mime_for(file_name: &str) -> &'static str {
    match file_name
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        _ => "application/octet-stream",
    }
}

/// 衝突しないファイル名を組み立てる。`stem` と `extension` はサニタイズ済みの想定。
pub(crate) fn collision_name(stem: &str, extension: Option<&str>, index: u32) -> String {
    let base = if index <= 1 {
        stem.to_string()
    } else {
        format!("{stem}-{index}")
    };
    match extension {
        Some(ext) if !ext.is_empty() => format!("{base}.{ext}"),
        _ => base,
    }
}

/// ディレクトリ内で衝突しない保存先を返す。
pub(crate) fn unique_file_path(directory: &Path, filename: &str) -> PathBuf {
    let sanitized = sanitize_segment(filename, "image");
    let parsed = Path::new(&sanitized);
    let stem = parsed
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("image");
    let extension = parsed.extension().and_then(|value| value.to_str());

    for index in 1..=9999 {
        let candidate = directory.join(collision_name(stem, extension, index));
        if !candidate.exists() {
            return candidate;
        }
    }
    directory.join(collision_name(stem, extension, 9999))
}

/// 一時ファイルへ書いてから置き換える。
pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let file_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("image");
    let temporary = path.with_file_name(format!(".{file_name}.part"));
    std::fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    match std::fs::rename(&temporary, path) {
        Ok(()) => Ok(()),
        Err(error) => {
            let _ = std::fs::remove_file(&temporary);
            Err(error.to_string())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_replaces_forbidden_characters_and_trims() {
        assert_eq!(
            sanitize_segment("  my:creator/name?  ", "fallback"),
            "my_creator_name_"
        );
        assert_eq!(sanitize_segment("...creator...", "fallback"), "creator");
        assert_eq!(sanitize_segment("a\\b*c|d", "fallback"), "a_b_c_d");
        assert_eq!(sanitize_segment("   ", "fallback"), "fallback");
        assert_eq!(sanitize_segment("...", "fallback"), "fallback");
    }

    #[test]
    fn sanitize_limits_length_and_keeps_fallback() {
        let long = "a".repeat(200);
        assert_eq!(
            sanitize_segment(&long, "fallback").chars().count(),
            MAX_SEGMENT_CHARS
        );
        assert_eq!(sanitize_segment("", "fanbox_123"), "fanbox_123");
    }

    #[test]
    fn collision_names_add_a_suffix() {
        assert_eq!(collision_name("image", Some("png"), 1), "image.png");
        assert_eq!(collision_name("image", Some("png"), 2), "image-2.png");
        assert_eq!(collision_name("image", None, 3), "image-3");
        assert_eq!(collision_name("image", Some(""), 2), "image-2");
    }
}
