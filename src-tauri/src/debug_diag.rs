// ---------------------------------------------------------------------------
// デバッグ診断 (PC 向け・debug-diag feature のみ有効)
//
// フロントエンドのログ行を常時ファイルへ追記し、ログフォルダを
// エクスプローラで開けるようにする (PC でのログ収集を容易にするため)。
// リリースビルド (feature 無し) では分離される (登録自体も行わない)
// ---------------------------------------------------------------------------

#[cfg(feature = "debug-diag")]
use tauri::Manager;

/// Full diagnostics: フロントエンドの詳細ログをファイルへ追記する。
#[cfg(feature = "debug-diag")]
#[tauri::command]
pub(crate) fn debug_append_log(app: tauri::AppHandle, text: String) -> Result<(), String> {
    use std::io::Write;

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("logs");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("debug-app.log");
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    writeln!(f, "{}", text).map_err(|e| e.to_string())?;
    Ok(())
}

/// Full diagnostics: ログフォルダを OS のファイラで開く。
#[cfg(feature = "debug-diag")]
#[tauri::command]
pub(crate) fn debug_open_log_folder(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("logs");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(all(unix, not(target_os = "macos")))]
    let opener = "xdg-open";

    std::process::Command::new(opener)
        .arg(&dir)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().to_string())
}
