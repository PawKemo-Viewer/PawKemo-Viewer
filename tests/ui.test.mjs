import assert from "node:assert/strict"
import { after, test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createServer } from "vite"

process.env.VITE_DEBUG_DIAG = "1"
const server = await createServer({
  configFile: false,
  mode: "test",
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
})
after(() => server.close())

const { PostLightbox } = await server.ssrLoadModule("/src/components/PostLightbox.tsx")
const { ShortcutHelp, SHORTCUT_GROUPS, shortcutDialogAction } = await server.ssrLoadModule(
  "/src/components/ShortcutHelp.tsx",
)
const { routeDocumentTitle, routeLabelKey, routePageLabel } =
  await server.ssrLoadModule("/src/route-label.ts")
const { t } = await server.ssrLoadModule("/src/i18n.ts")

function renderLightbox(overrides = {}) {
  const props = {
    file: { name: "image.jpg", path: "/abc", server: "https://n1.pawchive.pw" },
    index: 0,
    total: 3,
    service: "fanbox",
    postId: "post",
    onNavigate: () => {},
    onClose: () => {},
    ...overrides,
  }
  return renderToStaticMarkup(createElement(PostLightbox, props))
}

test("lightbox renders an image with position, navigation states and download link", () => {
  const html = renderLightbox()
  assert.match(html, /role="dialog"/)
  assert.match(html, /aria-modal="true"/)
  assert.match(html, /aria-label="画像ビューア"/)
  assert.match(html, /<img src="https:\/\/n1\.pawchive\.pw\/data\/abc\?f=image\.jpg" alt="image\.jpg"\/>/)
  assert.ok(!html.includes("<video"))
  assert.match(html, /<span class="lightbox-pos">1 \/ 3<\/span>/)
  assert.match(html, /<button class="btn" disabled="" aria-label="← 前">←<\/button>/)
  assert.match(html, /<button class="btn" aria-label="次 →">→<\/button>/)
  assert.match(
    html,
    /<a href="https:\/\/n1\.pawchive\.pw\/data\/abc\?f=image\.jpg" target="_blank" rel="noreferrer" download="">image\.jpg<\/a>/,
  )
})

test("lightbox renders video for movie files and handles bounds", () => {
  const video = renderLightbox({
    file: { name: "clip.mp4", path: "/v", server: "https://n1.pawchive.pw" },
    index: 2,
    total: 3,
  })
  assert.match(
    video,
    /<video src="https:\/\/n1\.pawchive\.pw\/data\/v\?f=clip\.mp4" controls="" autoPlay="" playsInline=""><\/video>/i,
  )
  assert.ok(!video.includes("<img"))
  assert.match(video, /<span class="lightbox-pos">3 \/ 3<\/span>/)
  assert.match(video, /<button class="btn" aria-label="← 前">←<\/button>/)
  assert.match(video, /<button class="btn" disabled="" aria-label="次 →">→<\/button>/)

  const single = renderLightbox({ total: 1 })
  assert.ok(!single.includes("lightbox-pos"))
  assert.match(single, /<button class="btn" disabled="" aria-label="← 前">←<\/button>/)
  assert.match(single, /<button class="btn" disabled="" aria-label="次 →">→<\/button>/)
})

test("shortcut help renders nothing while closed and lists translated groups", () => {
  assert.equal(renderToStaticMarkup(createElement(ShortcutHelp, { open: false, onClose: () => {} })), "")
  assert.equal(SHORTCUT_GROUPS.length, 3)
  const items = SHORTCUT_GROUPS.flatMap((group) => group.items)
  assert.ok(items.some((item) => item.keys.includes("?") && item.labelKey === "shortcuts.help"))
  assert.ok(items.some((item) => item.keys.includes("Esc") && item.labelKey === "shortcuts.closeDialog"))
  for (const group of SHORTCUT_GROUPS) {
    const title = t(group.titleKey)
    assert.ok(title && title !== group.titleKey, group.titleKey)
    for (const item of group.items) {
      assert.ok(item.keys.length > 0)
      const label = t(item.labelKey)
      assert.ok(label && label !== item.labelKey, item.labelKey)
    }
  }
})

test("shortcut dialog key handling closes on Escape/? and wraps Tab focus", () => {
  assert.equal(shortcutDialogAction("Escape", false, false, false), "close")
  assert.equal(shortcutDialogAction("?", false, false, false), "close")
  assert.equal(shortcutDialogAction("Tab", false, false, false), "none")
  assert.equal(shortcutDialogAction("a", false, true, true), "none")
  assert.equal(shortcutDialogAction("Tab", true, true, false), "focus-last")
  assert.equal(shortcutDialogAction("Tab", false, false, true), "focus-first")
  assert.equal(shortcutDialogAction("Tab", true, false, true), "none")
  assert.equal(shortcutDialogAction("Tab", false, true, false), "none")
})

test("route labels and document titles map each route path", () => {
  const expected = new Map([
    ["home", "nav.posts"],
    ["search", "nav.posts"],
    ["creators", "nav.creators"],
    ["creator", "nav.creators"],
    ["favorites", "nav.library"],
    ["settings", "nav.settings"],
    ["post", "nav.postDetail"],
    ["invalid-post", "nav.postDetail"],
    ["login", "nav.login"],
    ["unknown", "nav.posts"],
  ])
  for (const [path, key] of expected) {
    assert.equal(routeLabelKey(path), key, path)
    assert.equal(routePageLabel(path), t(key), path)
    assert.equal(routeDocumentTitle(path), `${t(key)} - PawKemoViewer`, path)
  }
})
