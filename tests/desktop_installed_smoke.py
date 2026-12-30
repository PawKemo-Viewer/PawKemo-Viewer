"""インストール済み診断版から公開投稿 API に到達することを確認する。"""

import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import time


def confirm_age_macos(pid):
    script = """
on run argv
    set appPID to (item 1 of argv) as integer
    tell application "System Events"
        tell (first application process whose unix id is appPID)
            if not (exists window 1) then return "waiting"
            set candidateElements to get entire contents of window 1
            repeat with elementRef in candidateElements
                set candidateElement to contents of elementRef
                if (role of candidateElement is "AXButton") and (name of candidateElement is "18歳以上です") then
                    perform action "AXPress" of candidateElement
                    return "confirmed"
                end if
            end repeat
        end tell
    end tell
    return "waiting"
end run
"""
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        result = subprocess.run(
            ["osascript", "-e", script, str(pid)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=8,
            check=False,
        )
        if result.returncode:
            raise SystemExit(f"macOS の年齢確認画面を操作できません: {result.stderr.strip()}")
        if result.stdout.strip() == "confirmed":
            return
        time.sleep(1)
    raise SystemExit("macOS の年齢確認ボタンが見つかりません")


def main():
    executable = Path(sys.argv[1]).resolve()
    env = dict(os.environ)
    port = None
    if sys.platform == "win32":
        app_data = Path(os.environ["APPDATA"])
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        env["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = f"--remote-debugging-port={port}"
        env.setdefault("WEBVIEW2_USER_DATA_FOLDER", str(executable.parent / "smoke-webview"))
        env["NO_PROXY"] = ",".join(filter(None, [env.get("NO_PROXY"), "localhost", "127.0.0.1"]))
    else:
        app_data = Path.home() / "Library" / "Application Support"
    log_path = app_data / "com.nsmr0604.pawkemoviewer" / "logs" / "pawchive.log"
    offset = log_path.stat().st_size if log_path.exists() else 0
    response = re.compile(
        rb"RESPONSE method=GET url=https://pawchive\.pw/api/v1/posts[^ ]* "
        rb"status=(\d{3})[^\n]*bytes=([1-9]\d*)"
    )
    with subprocess.Popen(
        [executable],
        cwd=executable.parent,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ) as app:
        try:
            deadline = time.monotonic() + 100
            if port is not None:
                subprocess.run(
                    ["node", str(Path(__file__).with_name("windows-installed-smoke.mjs")), str(port)],
                    check=True,
                    timeout=45,
                    env=env,
                )
            elif sys.platform == "darwin":
                confirm_age_macos(app.pid)
            status = None
            while time.monotonic() < deadline and app.poll() is None:
                if log_path.exists():
                    with log_path.open("rb") as log:
                        log.seek(offset)
                        matches = response.findall(log.read())
                    if matches:
                        status = int(matches[-1][0])
                        if status == 200:
                            print("起動と公開投稿 API の応答を確認 (HTTP 200)")
                            return
                time.sleep(1)
            raise SystemExit(f"公開投稿 API の確認に失敗 (HTTP={status}, 終了コード={app.poll()})")
        finally:
            if app.poll() is None:
                app.terminate()
                try:
                    app.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    app.kill()
                    app.wait()


if __name__ == "__main__":
    main()
