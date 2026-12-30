"""Tests for delayed IPA attachment and AltStore release selection."""

import hashlib
from pathlib import Path
import plistlib
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "altstore"))
from sync_release import NAME, select_ipa, verify_ipa


def release(version="0.7.0", **overrides):
    return {
        "tag_name": "pawkemoviewer-v" + version,
        "published_at": "2026-12-30T07:45:45Z",
        "draft": False,
        "prerelease": False,
        "assets": [{"name": NAME, "size": 100, "state": "uploaded"}],
        **overrides,
    }


class AltStoreTest(unittest.TestCase):
    def test_late_attachment(self):
        current = release(assets=[])
        self.assertIsNone(select_ipa([current], "", "0.6.2"))
        current["assets"] = release()["assets"]
        self.assertEqual(select_ipa([current], "", "0.6.2")[0], "0.7.0")

    def test_skip_ineligible_assets(self):
        items = [release(draft=True), release(prerelease=True), release(tag_name="debug-latest")]
        for change in ({"size": 0}, {"state": "starter"}, {"name": "test.ipa"}):
            candidate = release()
            candidate["assets"][0].update(change)
            items.append(candidate)
        self.assertIsNone(select_ipa(items, "", "0.6.2"))
        with self.assertRaises(ValueError):
            select_ipa(items, "pawkemoviewer-v0.7.0", "0.6.2")

    def test_version_order_and_explicit_tag(self):
        items = [release("0.9.0"), release("0.10.0"), release("0.11.0", assets=[])]
        self.assertEqual(select_ipa(items, "", "0.7.0")[0], "0.10.0")
        self.assertEqual(select_ipa(items, "pawkemoviewer-v0.9.0", "0.9.0")[0], "0.9.0")
        self.assertIsNone(select_ipa(items, "", "1.0.0"))
        with self.assertRaises(ValueError):
            select_ipa(items, "pawkemoviewer-v0.9.0", "1.0.0")

    def test_ipa_contract(self):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work) / NAME
            with zipfile.ZipFile(path, "w") as z:
                z.writestr(
                    "Payload/Test.app/Info.plist",
                    plistlib.dumps(
                        {
                            "CFBundleIdentifier": "test",
                            "CFBundleShortVersionString": "0.7.0",
                        }
                    ),
                )
            app = {"bundleIdentifier": "test"}
            asset = {
                "size": path.stat().st_size,
                "digest": "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest(),
            }
            verify_ipa(path, asset, "0.7.0", app)
            for invalid in ({"size": 0}, {"digest": "incorrect"}):
                with self.assertRaises(ValueError):
                    verify_ipa(path, asset | invalid, "0.7.0", app)
            with self.assertRaises(ValueError):
                verify_ipa(path, asset, "0.7.1", app)
            with self.assertRaises(ValueError):
                verify_ipa(path, asset, "0.7.0", {"bundleIdentifier": "other"})


if __name__ == "__main__":
    unittest.main()
