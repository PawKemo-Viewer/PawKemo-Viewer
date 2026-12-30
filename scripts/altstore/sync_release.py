"""Reconcile the current repository's stable IPA with its own AltStore feed."""

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from update_source import read_ipa_info

NAME = "PawKemoViewer.ipa"
SOURCE = Path("site/repo/apps.json")
TAG = re.compile(r"pawkemoviewer-v(\d+\.\d+\.\d+)")


def version(value):
    return tuple(map(int, value.split(".")))


def select_ipa(releases, requested, current):
    candidates = []
    for release in releases:
        tag = release["tag_name"]
        match = TAG.fullmatch(tag)
        if not match or release["draft"] or release["prerelease"] or not release["published_at"]:
            continue
        if requested and requested != tag:
            continue
        for asset in release["assets"]:
            if asset["name"] == NAME and asset["state"] == "uploaded" and asset["size"] > 0:
                candidates.append((match[1], asset))
    if not candidates:
        if requested:
            raise ValueError(f"No published {NAME} for {requested}")
        return None
    latest, asset = max(candidates, key=lambda pair: version(pair[0]))
    if version(latest) < version(current):
        if requested:
            raise ValueError(f"Refusing downgrade from {current} to {latest}")
        return None
    return latest, asset


def verify_ipa(path, asset, expected, app):
    if path.stat().st_size != asset["size"]:
        raise ValueError("IPA size mismatch")
    digest = asset.get("digest")
    if digest and "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("IPA digest mismatch")
    info = read_ipa_info(path)
    if (
        info["CFBundleShortVersionString"] != expected
        or info["CFBundleIdentifier"] != app["bundleIdentifier"]
    ):
        raise ValueError("IPA does not match release tag or bundle identifier")


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    requested = os.environ.get("RELEASE_TAG", "").strip()
    if requested and not TAG.fullmatch(requested):
        raise ValueError("Expected pawkemoviewer-vX.Y.Z")
    app = json.loads(SOURCE.read_text(encoding="utf-8"))["apps"][0]
    pages = json.loads(
        subprocess.check_output(["gh", "api", "--paginate", "--slurp", f"repos/{repo}/releases?per_page=100"])
    )
    selected = select_ipa((r for page in pages for r in page), requested, app.get("version", "0.0.0"))
    if not selected:
        print("No eligible IPA yet; the next reconciliation will retry")
        return
    latest, asset = selected
    tag = f"pawkemoviewer-v{latest}"
    url = f"https://github.com/{repo}/releases/download/{tag}/{NAME}"
    if asset["browser_download_url"] != url:
        raise ValueError("Unexpected IPA download URL")
    date = asset["created_at"][:10]
    fields = dict(version=latest, downloadURL=url, size=asset["size"])
    if os.environ.get("GITHUB_EVENT_NAME") == "schedule" and app.get("versions"):
        first = app["versions"][0]
        if (
            all(app.get(k) == first.get(k) == v for k, v in fields.items())
            and app.get("versionDate") == first.get("date") == date
        ):
            print(f"{tag} already current")
            return
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / NAME
        subprocess.run(
            ["gh", "release", "download", tag, "-R", repo, "-p", NAME, "-D", directory], check=True
        )
        verify_ipa(path, asset, latest, app)
        subprocess.run(
            [
                sys.executable,
                str(Path(__file__).with_name("update_source.py")),
                "--ipa",
                str(path),
                "--source",
                str(SOURCE),
                "--url",
                url,
                "--repository",
                repo,
                "--distribution-url",
                os.environ.get("PAGES_BASE_URL", ""),
                "--date",
                date,
                "--notes",
                f"Release {tag}",
            ],
            check=True,
        )


if __name__ == "__main__":
    main()
