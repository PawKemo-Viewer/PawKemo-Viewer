"""Check the app's portable contracts using only the Python standard library."""

import json
import math
import re
import unittest
from pathlib import Path
from urllib.parse import quote


FIXTURES = json.loads(
    (Path(__file__).parent / "fixtures" / "portable-contracts.json").read_text(encoding="utf-8")
)
HISTORY_LIMIT = 100
MAX_SAFE_INTEGER = 2**53 - 1
JS_WHITESPACE = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005"
    "\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)


def original_post_referer(service, post_id, slug=None):
    encoded_id = quote(post_id, safe="~!*'()")
    if service == "patreon":
        return f"https://www.patreon.com/posts/{encoded_id}"
    if service != "fanbox":
        return None
    slug = (slug or "").strip(JS_WHITESPACE).lower().removeprefix("@")
    creator_path = f"/@{slug}" if slug != "www" and re.fullmatch(r"[a-z0-9_-]+", slug) else ""
    return f"https://www.fanbox.cc{creator_path}/posts/{encoded_id}"


def classify_download(failed, cancelled=False):
    if cancelled:
        return "cancelled"
    return "error" if failed > 0 else "done"


def is_finite_number(value):
    return type(value) in (int, float) and math.isfinite(value)


def is_safe_integer(value):
    return is_finite_number(value) and abs(value) <= MAX_SAFE_INTEGER and value == int(value)


def is_history_record(row):
    return (
        isinstance(row, dict)
        and is_finite_number(row.get("finishedAt"))
        and isinstance(row.get("creator"), str)
        and row.get("source") in ("post", "external")
        and row.get("result") in ("done", "error", "cancelled")
        and is_safe_integer(row.get("saved"))
        and is_safe_integer(row.get("failed"))
    )


def reject_non_json_number(value):
    raise ValueError(value)


def decode_download_history(text):
    try:
        # JSON.parse uses IEEE 754 numbers, including for integer literals.
        rows = json.loads(text, parse_int=float, parse_constant=reject_non_json_number)
    except ValueError:
        return []
    if not isinstance(rows, list):
        return []
    return [row for row in rows if is_history_record(row)][:HISTORY_LIMIT]


class PortableContractsTest(unittest.TestCase):
    def test_referers(self):
        for case in FIXTURES["referers"]:
            with self.subTest(case=case):
                self.assertEqual(
                    original_post_referer(case["service"], case["postId"], case.get("slug")),
                    case["expected"],
                )

    def test_download_result(self):
        for case in FIXTURES["downloadResults"]:
            with self.subTest(case=case):
                self.assertEqual(classify_download(case["failed"], case["cancelled"]), case["expected"])

    def test_download_history(self):
        for case in FIXTURES["downloadHistory"]:
            with self.subTest(case=case):
                self.assertEqual(decode_download_history(case["json"]), case["expected"])

    def test_download_history_limit(self):
        first_record = next(case["expected"][0] for case in FIXTURES["downloadHistory"] if case["expected"])
        limit = FIXTURES["historyLimit"]
        rows = [dict(first_record, finishedAt=index) for index in range(limit + 1)]
        self.assertEqual(decode_download_history(json.dumps(rows)), rows[:limit])


if __name__ == "__main__":
    unittest.main()
