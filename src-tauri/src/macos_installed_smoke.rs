//! 固定シナリオでインストール済みの WKWebView と保存処理を確認する CI 専用コード。

use serde_json::{Value, json};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, WebviewWindow};

const POST: &str = "#/post/fanbox/219917/12926610";
const GALLERY: &str = "https://www.w3.org/People/mimasa/test/imgformat/";
const ECHO: &str = "https://httpbin.org/headers";
// W3C の画像は Cloudflare Polish がリクエストごとに最適化版 / 原本のどちらかを返すため、
// 両方のハッシュを受け入れる。
const SAMPLES: [(&str, &[&str]); 2] = [
    (
        "w3c_home.png",
        &[
            "2b77bd4345f8db03932c3d002e0f52fa9e7989deb4e85a7c12f7f5f8c81cfe89",
            "3bd43feee0643fb7d007d2c7882a08fff2013a8ef217e6cbdcca343a6f09550a",
        ],
    ),
    (
        "w3c_home.jpg",
        &[
            "12be6cf1c26b883fa0395fc9dac0138bcb111ebb8e7b92add4cef096e1540ed2",
            "2381ec342efa47e6136def5e857ef1fef536ebb8aa024d481dbba68fa15c1b36",
        ],
    ),
];

type Check<T> = Result<T, String>;

pub fn start(app: AppHandle) {
    thread::spawn(move || match check(&app) {
        Ok(()) => app.exit(0),
        Err(error) => {
            eprintln!("FAIL: macOS external view: {error}");
            app.exit(1);
        }
    });
}

fn wait_for<T>(label: &str, mut predicate: impl FnMut() -> Check<Option<T>>) -> Check<T> {
    let deadline = Instant::now() + Duration::from_secs(90);
    while Instant::now() < deadline {
        if let Some(result) = predicate().map_err(|error| format!("{label}: {error}"))? {
            return Ok(result);
        }
        thread::sleep(Duration::from_millis(200));
    }
    Err(format!("{label}: timed out"))
}

fn evaluate(window: &WebviewWindow, script: impl Into<String>) -> Check<Value> {
    let (sender, receiver) = mpsc::channel();
    window
        .eval_with_callback(script, move |result| {
            let _ = sender.send(result);
        })
        .map_err(|error| error.to_string())?;
    let result = match receiver.recv_timeout(Duration::from_secs(15)) {
        Ok(result) => result,
        // Wry queues the script without its callback before the initial navigation completes.
        Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(Value::Null),
        Err(error) => return Err(error.to_string()),
    };
    if result.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&result).map_err(|error| error.to_string())
}

fn open_external(app: &AppHandle, main: &WebviewWindow, url: &str) -> Check<WebviewWindow> {
    let script = format!(
        r#"(() => {{
            const link = document.createElement('a');
            link.href = {};
            link.dataset.externalUrl = link.href;
            link.textContent = 'External save fixture';
            document.querySelector('.post-content').prepend(link);
            link.click();
            return true;
        }})()"#,
        json!(url)
    );
    if evaluate(main, script)? != true {
        return Err("Could not activate the external link on the source post".into());
    }
    wait_for("Ready external WebView", || {
        for (label, window) in app.webview_windows() {
            if label.starts_with("external-page-")
                && evaluate(
                    &window,
                    "document.readyState === 'complete' && Boolean(document.querySelector('#__pawkemo_bar'))",
                )? == true
                && evaluate(&window, "location.href")?.as_str() == Some(url)
            {
                return Ok(Some(window));
            }
        }
        Ok(None)
    })
}

fn close_external(app: &AppHandle, window: &WebviewWindow) -> Check<()> {
    window.eval("setTimeout(() => document.querySelector('#__pawkemo_bar button:last-child').click(), 100)")
        .map_err(|error| error.to_string())?;
    wait_for("Explicit close of the external WebView", || {
        Ok(app
            .get_webview_window(window.label())
            .is_none()
            .then_some(()))
    })
}

fn saved_files(root: &Path) -> Check<HashSet<PathBuf>> {
    let mut files = HashSet::new();
    let creators = fs::read_dir(root).map_err(|error| error.to_string())?;
    for creator in creators
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
    {
        let directory = fs::read_dir(creator.path()).map_err(|error| error.to_string())?;
        files.extend(directory.filter_map(Result::ok).map(|file| file.path()));
    }
    Ok(files)
}

fn check(app: &AppHandle) -> Check<()> {
    let main = wait_for("Main WebView", || Ok(app.get_webview_window("main")))?;
    wait_for("Home after age confirmation", || {
        let home = evaluate(
            &main,
            r#"(() => {
            document.querySelector('.age-gate .btn-primary')?.click();
            return Boolean(document.querySelector('input[type="search"]'));
        })()"#,
        )?;
        Ok((home == true).then_some(()))
    })?;
    main.eval(format!("location.hash = {}", json!(POST)))
        .map_err(|error| error.to_string())?;
    let title = wait_for("Source post title", || {
        let value = evaluate(
            &main,
            "document.querySelector('.post-content') && document.querySelector('.post-title')?.textContent",
        )?;
        Ok(value
            .as_str()
            .filter(|text| !text.is_empty())
            .map(str::to_owned))
    })?;
    let gallery = open_external(app, &main, GALLERY)?;
    let sample_urls = SAMPLES.map(|(name, _)| format!("{GALLERY}img/{name}"));
    evaluate(
        &gallery,
        format!(
            r#"(() => {{
            for (const src of {}) {{
                const image = document.createElement('img');
                image.src = src;
                document.body.append(image);
            }}
            return true;
        }})()"#,
            json!(sample_urls)
        ),
    )?;
    let download_root = crate::downloads::storage::download_root(app)?;
    let baseline = saved_files(&download_root)?;
    let history_count = "JSON.parse(localStorage.getItem('pawkemo-download-history') || '[]').filter(row => row.source === 'external' && row.result === 'done' && row.saved === 1).length";
    let previous_count = evaluate(&main, history_count)?
        .as_u64()
        .ok_or("Could not read save history")?;
    for (index, (name, expected)) in SAMPLES.into_iter().enumerate() {
        let selected = evaluate(
            &gallery,
            format!(
                r#"(() => {{
                const button = (label) => [...document.querySelectorAll('button')].find(b => b.textContent === label);
                button('画像を保存')?.click();
                button('すべて解除')?.click();
                const tile = [...document.querySelectorAll('button')].find(b => b.querySelector('img')?.src === {});
                if (!tile) return false;
                tile.click();
                const save = button('保存 (1)');
                if (!save) return false;
                save.click();
                return true;
            }})()"#,
                json!(sample_urls[index])
            ),
        )?;
        if selected != true {
            return Err(format!("Cannot select {name} in the external WebView"));
        }
        wait_for("Successful external history entry", || {
            let count = evaluate(&main, history_count)?.as_u64();
            Ok((count == Some(previous_count + index as u64 + 1)).then_some(()))
        })?;
        let new_files: Vec<PathBuf> = saved_files(&download_root)?
            .into_iter()
            .filter(|path| !baseline.contains(path))
            .collect();
        println!("DEBUG {name}: new files = {:?}", new_files);
        let file = new_files
            .iter()
            .find(|path| {
                path.file_name()
                    .is_some_and(|value| value.to_string_lossy().ends_with(name))
            })
            .cloned()
            .ok_or_else(|| format!("Native saved file not found: {name}"))?;
        let hash = Command::new("/usr/bin/shasum")
            .args(["-a", "256"])
            .arg(&file)
            .output()
            .map_err(|error| error.to_string())?;
        let hash_text = String::from_utf8_lossy(&hash.stdout).trim().to_string();
        println!("DEBUG {name}: path={file:?} sha={hash_text} expected={expected}");
        if let Ok(bytes) = fs::read(&file) {
            println!(
                "DEBUG {name}: len={} head={:02x?}",
                bytes.len(),
                &bytes[..bytes.len().min(24)]
            );
        }
        println!(
            "DEBUG {name}: selected={:?}",
            evaluate(&gallery, "window.__pawkemoSelected")?
        );
        let actual = hash_text.split_whitespace().next().unwrap_or("");
        if !hash.status.success() || !expected.contains(&actual) {
            return Err(format!("Saved file checksum mismatch: {name}"));
        }
        if app.get_webview_window(gallery.label()).is_none()
            || evaluate(&gallery, "location.href")? != GALLERY
        {
            return Err("Saving dismissed or navigated the external WebView".into());
        }
        println!("PASS: macOS saved {name} with the external WebView open");
    }
    close_external(app, &gallery)?;
    if evaluate(&main, "location.hash")? != POST
        || evaluate(&main, "document.querySelector('.post-title')?.textContent")? != title
    {
        return Err("Closing the external WebView did not restore the original post".into());
    }
    println!(
        "PASS: macOS returned to the original post after explicitly closing the external WebView"
    );

    let echo = open_external(app, &main, ECHO)?;
    let referer = wait_for("Initial Referer from echo server", || {
        let value = evaluate(
            &echo,
            r#"(() => {
            try {
                    const page = document.body?.cloneNode(true);
                    page?.querySelector('#__pawkemo_bar')?.remove();
                    const headers = JSON.parse(page?.querySelector('pre')?.textContent ?? page?.textContent).headers;
                return Object.entries(headers).find(([name]) => name.toLowerCase() === 'referer')?.[1] ?? null;
            } catch { return null; }
        })()"#,
        )?;
        Ok(value.as_str().map(str::to_owned))
    })?;
    if !referer.starts_with("https://www.fanbox.cc/") || !referer.ends_with("/posts/12926610") {
        return Err("Receiver did not see the original FANBOX post URL as Referer".into());
    }
    println!("PASS: macOS sent the original FANBOX post URL as the initial Referer");
    close_external(app, &echo)
}
