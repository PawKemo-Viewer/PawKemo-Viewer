"""Run the adaptive UI matrix against a local Vite server with fixture IPC."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


APP_URL = os.environ.get("PKV_UI_URL", "http://127.0.0.1:5181")
EXPECT_DIAGNOSTICS = os.environ.get("PKV_EXPECT_DEBUG_DIAG", "1") == "1"
FIXTURE = """
(() => {
  const post = {
    service: "patreon", user: "42", id: "123", title: "UI Fixture Post",
    content: '<p>UI Fixture Body</p><a href="https://www.patreon.com/posts/linked-post-124">Related Patreon post</a><a href="https://www.fanbox.cc/@fixture-creator/posts/125">Related FANBOX post</a><a href="https://www.patreon.com/posts/126">Unmirrored post</a><a href="https://example.org/gallery">External gallery</a>', published: "2025-01-01",
    file: {name: "fixture.jpg", path: "/fixture.jpg"}, embed: {}, attachments: []
  }
  window.fixtureCalls = []
  const callbacks = new Map()
  let callbackId = 0
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event, id) => callbacks.delete(id)
  }
  window.__TAURI_INTERNALS__ = {
    transformCallback: callback => {
      callbacks.set(++callbackId, callback)
      return callbackId
    },
    invoke: async (command, args) => {
      window.fixtureCalls.push(command)
      if (command === "plugin:event|listen" && args.event === "download-progress") {
        window.fixtureProgress = (done, total) => callbacks.get(args.handler)?.({ payload: { done, total } })
        return args.handler
      }
      if (command === "plugin:event|listen" && args.event === "external-page-images-selected") {
        window.fixtureSelectExternalImages = payload => callbacks.get(args.handler)?.({ payload })
        return args.handler
      }
      if (command === "plugin:app|register_listener") window.fixtureBack = args.handler
      if (command === "list_locale_files") return { dir: "", files: [], invalid: [] }
      if (command === "list_secondary_locale_files") return {
        dir: "/storage/emulated/0/Android/data/com.nsmr0604.pawkemoviewer/files/Documents/Languages",
        files: [], invalid: []
      }
      if (command === "plugin:app|version") return "0.5.0"
      if (command === "login_request") return { ok: true, session: "fixture-session" }
      if (command === "open_external_page") {
        window.fixtureExternal = args
        return null
      }
      if (command === "take_external_page_images") {
        const result = window.fixtureExternalImages
        window.fixtureExternalImages = undefined
        return result ?? null
      }
      if (command === "download_post_images") {
        window.fixtureDownload = args
        return new Promise(resolve => {
          window.completeFixtureDownload = (cancelled = false) => resolve({
            directory: "fixture-downloads", saved: cancelled ? 0 : 1, skipped: 0, cancelled, failed: []
          })
        })
      }
      if (command === "cancel_download") window.completeFixtureDownload?.(true)
      if (command === "plugin:app-icon|is_supported") return { value: /iPhone|iPad/.test(navigator.userAgent) }
      if (command === "plugin:app-icon|get_name") return { value: window.fixtureAlternateIcon || null }
      if (command === "plugin:app-icon|change") window.fixtureAlternateIcon = args.options.name
      if (command === "plugin:app-icon|reset") window.fixtureAlternateIcon = null
      if (command === "set_android_launcher_icon") window.fixtureLauncherLight = args.light
      if (command !== "api_request") return null
      if (args.path.endsWith("/revisions")) throw "STATUS=404 BODY=[]"
      if (args.path === "/patreon/user/42/post/123") return JSON.stringify(post)
      if (args.path === "/patreon/user/42/post/124") return JSON.stringify({ ...post, id: "124", title: "Patreon destination" })
      if (args.path === "/creators") return JSON.stringify([
        { service: "fanbox", id: "43", name: "Zeta Studio", public_id: "fixture-creator", updated: 2, favorited: 3 },
        { service: "patreon", id: "42", name: "Alpha Studio", updated: 1, favorited: 6 }
      ])
      if (args.path === "/fanbox/user/43/post/125") return JSON.stringify({ ...post, service: "fanbox", user: "43", id: "125", title: "FANBOX destination" })
      if (args.path.startsWith("/posts")) return JSON.stringify([post])
      return "[]"
    }
  }
})()
"""


def test_page(browser, *, width, mobile=False, init_script=None, seed_storage=None):
    mobile_options = (
        {
            "has_touch": True,
            "is_mobile": True,
            "user_agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        }
        if mobile
        else {}
    )
    page = browser.new_page(viewport={"width": width, "height": 800}, **mobile_options)
    page.set_default_timeout(5000)
    page.route(
        "**/*",
        lambda route: route.continue_() if route.request.url.startswith(f"{APP_URL}/") else route.abort(),
    )
    if seed_storage:
        seed_url = f"{APP_URL}/storage-fixture"
        page.route(seed_url, lambda route: route.fulfill(content_type="text/html", body="<!doctype html>"))
        page.goto(seed_url)
        page.evaluate(seed_storage)
    page.add_init_script(FIXTURE)
    if init_script:
        page.add_init_script(init_script)
    page.goto(APP_URL, wait_until="domcontentloaded")
    page.get_by_role("dialog").get_by_role("button", name="18歳以上", exact=False).click()
    expect(page.get_by_text("UI Fixture Post", exact=True)).to_be_visible()
    return page


def desktop_matrix(browser):
    page = test_page(browser, width=1280)
    try:
        expect(page.locator(".nav-rail")).to_be_visible()
        expect(page.locator(".bottom-nav, .top-bar")).to_have_count(0)
        expect(page.locator(".nav-rail-brand img")).to_have_attribute("src", "/src-tauri/app-icons/pc.png")
        search = page.locator("input[type=search]")
        page.keyboard.press("/")
        expect(search).to_be_focused()
        search.fill("unfinished query")
        page.evaluate("window.previousSearch = document.activeElement")
        page.set_viewport_size({"width": 767, "height": 800})
        expect(page.locator(".bottom-nav")).to_be_visible()
        expect(page.locator(".top-bar")).to_be_visible()
        expect(page.locator(".nav-rail")).to_have_count(0)
        assert page.evaluate("document.activeElement === window.previousSearch")
        expect(search).to_have_value("unfinished query")
        expect(page.get_by_text("UI Fixture Post", exact=True)).to_be_visible()
        page.set_viewport_size({"width": 768, "height": 800})
        expect(page.locator(".nav-rail")).to_be_visible()
        expect(search).to_be_focused()
        search.blur()
        page.keyboard.press("s")
        expect(page.locator(".nav-rail [aria-current=page]")).to_contain_text("設定")
        sections = page.locator(".settings-nav")
        expect(sections.get_by_role("button")).to_have_count(9 if EXPECT_DIAGNOSTICS else 8)
        expect(sections.locator("[aria-current=page]")).to_contain_text("表示")
        diagnostics = page.locator("#settings-diagnostics")
        diagnostics_link = sections.get_by_role("button", name="開発・診断")
        toggle = page.get_by_role("switch", name="開発・ログ項目を表示")
        if EXPECT_DIAGNOSTICS:
            expect(toggle).to_have_count(0)
            diagnostics_link.click()
            expect(diagnostics.get_by_text("詳細診断", exact=True)).to_be_visible()
        else:
            expect(diagnostics_link).to_have_count(0)
            expect(diagnostics).to_have_count(0)
            sections.get_by_role("button", name="情報", exact=True).click()
            expect(toggle).to_have_attribute("aria-checked", "false")
            toggle.click()
            diagnostics_link.click()
            expect(diagnostics.get_by_text("セッションキーの手動設定", exact=True)).to_be_visible()
            expect(diagnostics.get_by_text("ログ", exact=True)).to_be_visible()
            expect(diagnostics.get_by_text("詳細診断", exact=True)).to_have_count(0)
            page.reload(wait_until="domcontentloaded")
            expect(diagnostics_link).to_be_visible()
            sections.get_by_role("button", name="情報", exact=True).click()
            expect(toggle).to_have_attribute("aria-checked", "true")
            toggle.click()
            expect(diagnostics_link).to_have_count(0)
            expect(diagnostics).to_have_count(0)
        sections.get_by_role("button", name="表示", exact=True).click()
        expect(page.locator("#settings-display")).to_be_visible()
        page.get_by_role("button", name="📱 モバイル").click()
        expect(page.locator(".bottom-nav [aria-current=page]")).to_contain_text("設定")
        page.get_by_role("button", name="🖥️ デスクトップ").click()
        expect(page.locator(".nav-rail [aria-current=page]")).to_contain_text("設定")
        page.locator(".nav-rail-account").click()
        expect(page.locator(".detail-bar").get_by_role("button", name="戻る")).to_be_visible()
        expect(page.locator(".nav-rail, .bottom-nav")).to_have_count(0)
        page.keyboard.press("Escape")
        expect(page.locator(".nav-rail [aria-current=page]")).to_contain_text("設定")
        page.locator(".nav-rail-brand").click()
        page.get_by_text("UI Fixture Post", exact=True).click()
        expect(page.locator(".nav-rail")).to_be_visible()
        expect(page.locator(".bottom-nav")).to_have_count(0)
        page.locator(".detail-bar").get_by_role("button", name="戻る").click()
        expect(page.get_by_text("UI Fixture Post", exact=True)).to_be_visible()
        page.locator(".nav-rail").get_by_role("button", name="設定", exact=True).click()
        page.locator(".nav-rail-search").click()
        expect(search).to_be_focused()
        page.locator(".nav-rail").get_by_role("button", name="設定", exact=True).click()
        page.keyboard.press("Control+k")
        expect(search).to_be_focused()
    finally:
        page.context.close()


def mobile_matrix(browser):
    page = test_page(browser, width=320, mobile=True)
    try:
        bottom = page.locator(".bottom-nav")
        expect(bottom).to_be_visible()
        expect(bottom.locator("[aria-current=page]")).to_contain_text("投稿")
        list_toggle = page.get_by_title("リスト表示", exact=True)
        # レイアウト端数で 44 をわずかに下回る環境があるため許容誤差を持たせる
        assert list_toggle.bounding_box()["height"] >= 43.5
        list_toggle.tap()
        expect(list_toggle).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".post-row-item")).to_be_visible()
        page.get_by_role("button", name="fanbox", exact=True).tap()
        expect(page.get_by_text("UI Fixture Post", exact=True)).to_have_count(0)
        page.get_by_role("button", name="patreon", exact=True).tap()
        expect(page.get_by_text("UI Fixture Post", exact=True)).to_be_visible()

        search = page.locator("input[type=search]")
        search.fill("ab")
        page.locator(".search-bar button").tap()
        expect(search).to_have_attribute("aria-invalid", "true")
        expect(page.get_by_role("alert")).to_contain_text("3文字以上")
        search.fill("x" * 320)
        expect(page.get_by_role("alert")).to_have_count(0)
        page.locator(".search-bar button").tap()
        expect(page.locator(".view-mode-bar .hint-row")).to_contain_text("x" * 320)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_text("UI Fixture Post", exact=True).tap()
        expect(page.locator(".detail-bar")).to_be_visible()
        expect(bottom).to_have_count(0)
        expect(page.get_by_text("UI Fixture Body", exact=True)).to_be_visible()
        page.wait_for_function("window.fixtureBack !== undefined")
        page.evaluate("window.fixtureBack.onmessage({ canGoBack: true })")
        expect(search).to_have_value("x" * 320)
        page.evaluate("window.fixtureBack.onmessage({ canGoBack: false })")
        page.wait_for_function("window.fixtureCalls.includes('plugin:app|exit')")
        page.set_viewport_size({"width": 900, "height": 800})
        expect(bottom).to_be_visible()
        expect(page.locator(".nav-rail")).to_have_count(0)
        bottom.get_by_role("button", name="設定", exact=True).tap()
        sections = page.locator(".settings-nav")
        expect(sections).to_be_visible()
        expect(page.locator("#settings-display")).to_be_hidden()
        sections.get_by_role("button", name="言語・翻訳ファイル", exact=True).tap()
        expect(sections).to_have_count(0)
        expect(page.locator("#settings-language")).to_be_visible()
        page.set_viewport_size({"width": 320, "height": 800})
        assert page.locator("#settings-language .setting-item").first.evaluate(
            '(row) => getComputedStyle(row).flexDirection === "column"'
        )
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        path = page.locator("#settings-language small").filter(
            has_text="com.nsmr0604.pawkemoviewer/files/Documents/Languages"
        )
        expect(path).to_be_visible()
        assert path.evaluate("(label) => label.scrollWidth <= label.clientWidth")
        page.locator(".settings-back").tap()
        expect(sections).to_be_visible()
        expect(sections.get_by_role("button", name="言語・翻訳ファイル", exact=True)).to_be_focused()
        sections.locator("#settings-link-post").tap()
        expect(page.locator("#settings-post")).to_contain_text("投稿一覧の表示形式")
    finally:
        page.context.close()


def long_follow_list_matrix(browser):
    page = test_page(
        browser,
        width=390,
        mobile=True,
        init_script="""
        localStorage.setItem("pawkemo-follows", JSON.stringify(
            Array.from({length: 80}, (_, index) => ({
                id: String(index + 1), service: "patreon", name: "Follow " + (index + 1)
            }))
        ))
        const viewport = new EventTarget()
        Object.defineProperties(viewport, {
            height: { get: () => window.innerHeight - (window.testViewportInset || 0) },
            offsetTop: { value: 0 },
        })
        Object.defineProperty(window, "visualViewport", { value: viewport })
    """,
    )
    try:
        bottom = page.locator(".bottom-nav")
        bottom.get_by_role("button", name="ライブラリ", exact=False).tap()
        expect(page.locator(".creator-row")).to_have_count(80)
        library_tabs = page.locator(".library-tabs")
        library_tabs.get_by_role("button", name="投稿お気に入り", exact=False).tap()
        expect(page.locator(".library-toolbar").get_by_role("button", name="ログイン")).to_be_visible()
        page.go_back()
        expect(library_tabs.get_by_role("button", name="フォロー中")).to_have_attribute(
            "aria-pressed", "true"
        )
        expect(page.locator(".creator-row")).to_have_count(80)
        page.evaluate("window.scrollTo({top: document.body.scrollHeight, behavior: 'instant'})")
        assert page.evaluate("window.scrollY > innerHeight")
        pinned_to = """
            () => Math.abs(document.querySelector(".bottom-nav").getBoundingClientRect().bottom
                - innerHeight) < 1
        """
        page.wait_for_function(pinned_to)
        page.evaluate("window.testViewportInset = 180; visualViewport.dispatchEvent(new Event('resize'))")
        page.wait_for_function(pinned_to)
        page.evaluate("window.testViewportInset = 0; visualViewport.dispatchEvent(new Event('resize'))")
        page.wait_for_function(pinned_to)
        bottom.get_by_role("button", name="設定", exact=True).tap()
        expect(page.locator(".topbar-context")).to_have_text("設定")
        page.locator(".top-bar .btn-account").tap()
        expect(page.locator(".detail-bar")).to_be_visible()
        expect(bottom).to_have_count(0)
        page.locator(".detail-bar").get_by_role("button", name="戻る").tap()
        expect(bottom).to_be_visible()
    finally:
        page.context.close()


def account_matrix(browser, *, mobile):
    page = test_page(browser, width=390 if mobile else 1280, mobile=mobile)
    account = page.locator(".btn-account" if mobile else ".nav-rail-account")
    try:
        account.click()
        page.locator('input[autocomplete="username"]').fill("test-account")
        page.locator('input[type="password"]').fill("fixture-password")
        page.locator(".login-submit").click()
        expect(account).to_contain_text("test-account")
        page.reload(wait_until="domcontentloaded")
        expect(account).to_contain_text("test-account")
        account.click()
        sign_out = page.locator("#settings-account").get_by_role("button", name="ログアウト")
        expect(sign_out).to_be_visible()
        sign_out.click()
        confirm = page.get_by_role("alertdialog")
        expect(confirm).to_be_visible()
        confirm.get_by_role("button", name="キャンセル", exact=True).click()
        expect(account).to_contain_text("test-account")
        sign_out.click()
        expect(confirm).to_be_visible()
        confirm.get_by_role("button", name="続行", exact=True).click()
        expect(account).to_contain_text("ログイン")
        assert page.evaluate("""() => {
            const settings = JSON.parse(localStorage.getItem('pawkemo-settings'));
            return !settings.sessionKey && !settings.accountId;
        }""")
    finally:
        page.context.close()


def original_post_links_matrix(browser, *, mobile):
    page = test_page(browser, width=390 if mobile else 1280, mobile=mobile)
    try:
        page.get_by_text("UI Fixture Post", exact=True).click()
        page.get_by_role("link", name="Related Patreon post").click()
        expect(page.get_by_role("heading", name="Patreon destination")).to_be_visible()
        page.go_back()
        page.get_by_role("link", name="Related FANBOX post").click()
        expect(page.get_by_role("heading", name="FANBOX destination")).to_be_visible()
        page.get_by_role("link", name="Unmirrored post").click()
        expect(page.get_by_role("link", name="元の投稿を開く")).to_have_attribute(
            "href", "https://www.patreon.com/posts/126"
        )
    finally:
        page.context.close()


def launcher_icon_matrix(browser, *, ios):
    init_script = 'Object.defineProperty(navigator, "userAgent", { value: "iPad" })' if ios else None
    page = test_page(browser, width=390, mobile=True, init_script=init_script)
    try:
        page.locator(".bottom-nav").get_by_role("button", name="設定", exact=True).tap()
        page.locator(".settings-nav").get_by_role("button", name="表示", exact=True).tap()
        active_icon = "window.fixtureAlternateIcon" if ios else "window.fixtureLauncherLight"
        page.get_by_role("button", name="☀️ ライト", exact=True).tap()
        page.wait_for_function(f"expected => {active_icon} === expected", arg="AppIconLight" if ios else True)
        page.get_by_role("button", name="🌙 ダーク", exact=True).tap()
        page.wait_for_function(f"expected => {active_icon} === expected", arg=None if ios else False)
    finally:
        page.context.close()


def creators_matrix(browser):
    page = test_page(browser, width=1280)
    try:
        page.locator(".nav-rail").get_by_role("button", name="クリエイター", exact=True).click()
        creators = page.locator(".creator-list .creator-name")
        sort = page.locator("#creator-sort")
        expect(creators).to_have_text(["Zeta Studio", "Alpha Studio"])
        sort.select_option("popular")
        expect(creators).to_have_text(["Alpha Studio", "Zeta Studio"])
        sort.select_option("updated")
        sort.select_option("name")
        expect(creators).to_have_text(["Alpha Studio", "Zeta Studio"])
        page.locator(".creator-discovery").get_by_role("button", name="fanbox", exact=True).click()
        expect(creators).to_have_text(["Zeta Studio"])
        search = page.locator(".creator-discovery input[type=search]")
        search.fill("unknown")
        expect(creators).to_have_count(0)
        search.fill("Zeta")
        expect(creators).to_have_text(["Zeta Studio"])
        page.get_by_role("button", name="Zeta Studio", exact=True).click()
        expect(page).to_have_url(APP_URL + "/#/creator/fanbox/43")
    finally:
        page.context.close()


def download_matrix(browser):
    page = test_page(browser, width=390, mobile=True)
    try:
        page.get_by_text("UI Fixture Post", exact=True).click()
        page.get_by_role("button", name="元画像を一括読み込み").click()
        expect(page.get_by_role("button", name="サムネイルに戻す", exact=False)).to_be_visible()
        page.get_by_role("button", name="画像を一括保存", exact=True).click()
        page.get_by_role("button", name="保存する", exact=True).click()
        page.wait_for_function("window.fixtureDownload?.images?.length === 1")
        assert page.evaluate("window.fixtureDownload.referer === 'https://www.patreon.com/posts/123'")
        expect(page.get_by_role("button", name="画像を一括保存", exact=True)).to_be_disabled()
        page.get_by_role("button", name="戻る", exact=True).click()
        page.locator(".download-fab").click()
        expect(page.locator(".download-fab-heading")).to_contain_text("保存中")
        page.evaluate("window.fixtureProgress(1, 2)")
        expect(page.locator(".download-fab-heading")).to_contain_text("1 / 2")
        page.evaluate("window.completeFixtureDownload()")
        expect(page.locator(".download-history-list")).to_contain_text("1 件を保存")
        page.reload(wait_until="domcontentloaded")
        page.locator(".download-fab").click()
        expect(page.locator(".download-history-list")).to_contain_text("1 件を保存")
        page.locator(".download-fab-panel").get_by_role("button", name="閉じる").click()
        page.get_by_text("UI Fixture Post", exact=True).click()
        page.get_by_role("link", name="External gallery").click()
        page.wait_for_function("window.fixtureExternal?.referer === 'https://www.patreon.com/posts/123'")
        page.evaluate("""() => {
            const selection = {
                ...window.fixtureExternal,
                pageUrl: "https://example.org/gallery",
                images: ["https://example.org/image.jpg"],
            };
            window.fixtureSelectExternalImages(selection);
            window.fixtureSelectExternalImages({ ...selection, images: ["https://example.org/next.jpg"] });
        }""")
        page.wait_for_function("window.fixtureDownload?.imageReferer === 'https://example.org/gallery'")
        assert page.evaluate("window.fixtureDownload.images[0].url === 'https://example.org/image.jpg'")
        page.evaluate("window.completeFixtureDownload()")
        page.wait_for_function("window.fixtureDownload.images[0].url === 'https://example.org/next.jpg'")
        expect(page.get_by_role("heading", name="UI Fixture Post")).to_be_visible()
        page.locator(".download-fab").click()
        page.locator(".download-fab-panel").get_by_role("button", name="中止", exact=True).click()
        expect(page.locator(".download-history-list")).to_contain_text("中止")
        page.locator(".download-history").get_by_role("button", name="クリア").click()
        confirm = page.get_by_role("alertdialog")
        expect(confirm).to_be_visible()
        confirm.get_by_role("button", name="続行", exact=True).click()
        expect(page.locator(".download-history")).to_contain_text("ダウンロード履歴がありません")
    finally:
        page.context.close()


def legacy_storage_matrix(browser):
    page = test_page(
        browser,
        width=1280,
        seed_storage="""() => new Promise((resolve, reject) => {
        localStorage.setItem("pawkemo-settings", JSON.stringify({ theme: "dark", postViewMode: "list" }));
        const open = indexedDB.open("pawkemo-post-thumbnails", 1);
        open.onupgradeneeded = () => {
            const store = open.result.createObjectStore("thumbnails");
            store.createIndex("savedAt", "savedAt");
            store.put({ image: new Blob(["old"]), savedAt: 1 }, "512:/old.jpg");
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => { open.result.close(); resolve(); };
    })""",
    )
    try:
        assert page.evaluate("JSON.parse(localStorage.getItem('pawkemo-settings')).timeoutSecs") == 30
        page.locator(".nav-rail").get_by_role("button", name="設定", exact=True).click()
        page.locator("#settings-link-data").click()
        backup = page.locator("#settings-data")
        backup.get_by_role("button", name="貼り付ける", exact=True).click()
        fixture = Path(__file__).parent / "fixtures" / "legacy-backup.json"
        backup.locator("textarea").fill(fixture.read_text(encoding="utf-8"))
        backup.get_by_role("button", name="この内容を読み込む", exact=True).click()
        confirm = page.get_by_role("alertdialog")
        expect(confirm).to_be_visible()
        with page.expect_event("load"):
            confirm.get_by_role("button", name="続行", exact=True).click()
        expect(page.locator("html")).to_have_attribute("data-theme", "light")
        settings = page.evaluate("JSON.parse(localStorage.getItem('pawkemo-settings'))")
        assert settings["postViewMode"] == "list"
        assert settings["timeoutSecs"] == 30
        assert settings["ageVerified"] is True
        assert settings["userAgentMode"] == "desktop"
        assert settings["thumbnailCacheLimit"] == 250
        assert page.evaluate("JSON.parse(localStorage.getItem('pawkemo-follows'))") == [
            {"service": "fanbox", "id": "43", "name": "Restored Studio"}
        ]
        storage = page.evaluate("""async () => {
            async function read(databaseName, storeName) {
                const db = await new Promise((resolve, reject) => {
                    const open = indexedDB.open(databaseName);
                    open.onsuccess = () => resolve(open.result);
                    open.onerror = () => reject(open.error);
                });
                try {
                    const store = db.transaction(storeName).objectStore(storeName);
                    return await new Promise((resolve, reject) => {
                        const request = store.getAll();
                        request.onsuccess = () => resolve({
                            version: db.version, indexes: Array.from(store.indexNames), rows: request.result,
                        });
                        request.onerror = () => reject(request.error);
                    });
                } finally {
                    db.close();
                }
            }
            return {
                seen: (await read("pawkemoviewer", "seen")).rows,
                thumbnails: await read("pawkemo-post-thumbnails", "thumbnails"),
            };
        }""")
        assert storage["seen"] == [{"key": "fanbox:43", "lastSeenPostId": "125", "checkedAt": 1735689600000}]
        assert storage["thumbnails"] == {"version": 2, "indexes": ["path", "savedAt"], "rows": []}
    finally:
        page.context.close()


def keyboard_navigation_matrix(browser):
    page = test_page(browser, width=1280)
    try:
        expect(page).to_have_title("投稿 - PawKemoViewer")
        page.keyboard.press("c")
        expect(page).to_have_url(APP_URL + "/#/creators")
        expect(page).to_have_title("クリエイター - PawKemoViewer")
        expect(page.locator("#main-content")).to_be_focused()
        page.keyboard.press("s")
        expect(page).to_have_url(APP_URL + "/#/settings")
        expect(page).to_have_title("設定 - PawKemoViewer")
        expect(page.locator("#main-content")).to_be_focused()
        page.keyboard.press("h")
        expect(page).to_have_url(APP_URL + "/#/")
        expect(page).to_have_title("投稿 - PawKemoViewer")
        expect(page.locator("#main-content")).to_be_focused()

        page.keyboard.press("?")
        help_dialog = page.get_by_role("dialog", name="キーボードショートカット")
        expect(help_dialog).to_be_visible()
        expect(help_dialog.locator(".shortcut-group")).to_have_count(3)
        expect(help_dialog.locator(".shortcut-row")).to_have_count(12)
        close = help_dialog.get_by_role("button", name="閉じる", exact=True)
        expect(close).to_be_focused()
        page.keyboard.press("Tab")
        expect(close).to_be_focused()
        page.keyboard.press("Escape")
        expect(help_dialog).to_have_count(0)
        expect(page.locator("#main-content")).to_be_focused()
        page.keyboard.press("?")
        expect(help_dialog).to_be_visible()
        page.keyboard.press("?")
        expect(help_dialog).to_have_count(0)

        page.get_by_text("UI Fixture Post", exact=True).click()
        expect(page).to_have_url(APP_URL + "/#/post/patreon/42/123")
        expect(page).to_have_title("投稿詳細 - PawKemoViewer")
        expect(page.locator("#main-content")).to_be_focused()
        # 画像 URL はルート遮断で読み込まれないため、要素の click を直接発火する
        page.locator(".post-file img").first.evaluate("el => el.click()")
        lightbox = page.get_by_role("dialog", name="画像ビューア")
        expect(lightbox).to_be_visible()
        expect(lightbox.locator(".lightbox-pos")).to_have_count(0)
        expect(lightbox.get_by_role("button", name="← 前")).to_be_disabled()
        expect(lightbox.get_by_role("button", name="次 →")).to_be_disabled()
        page.keyboard.press("Escape")
        expect(lightbox).to_have_count(0)
    finally:
        page.context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_BIN", "/usr/bin/chromium"),
            args=["--disable-dev-shm-usage", "--no-proxy-server"],
        )
        try:
            desktop_matrix(browser)
            mobile_matrix(browser)
            long_follow_list_matrix(browser)
            account_matrix(browser, mobile=False)
            account_matrix(browser, mobile=True)
            original_post_links_matrix(browser, mobile=False)
            original_post_links_matrix(browser, mobile=True)
            launcher_icon_matrix(browser, ios=False)
            launcher_icon_matrix(browser, ios=True)
            creators_matrix(browser)
            download_matrix(browser)
            legacy_storage_matrix(browser)
            keyboard_navigation_matrix(browser)
        finally:
            browser.close()
    print(
        "PASS: adaptive UI, settings, account, mirrored links, external page, downloads, legacy storage and keyboard navigation"
    )
