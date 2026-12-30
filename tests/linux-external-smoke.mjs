import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const gallery = "https://www.w3.org/People/mimasa/test/imgformat/"
const post = "#/post/fanbox/219917/12926610"
// W3C の画像は Cloudflare Polish がリクエストごとに最適化版 / 原本のどちらかを返すため、
// 固定ハッシュではなく形式・寸法・終端マーカーで正しい画像かを確認する。
const samples = [
  ["w3c_home.png", "png", 72, 48],
  ["w3c_home.jpg", "jpeg", 72, 48],
]

function imageInfo(bytes) {
  const PNG_IEND = Buffer.from("49454e44ae426082", "hex")
  if (
    bytes.length > 100 &&
    bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    bytes.subarray(-8).equals(PNG_IEND)
  ) {
    return { format: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  if (
    bytes.length > 100 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes.at(-2) === 0xff &&
    bytes.at(-1) === 0xd9
  ) {
    let offset = 2
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1
        continue
      }
      const marker = bytes[offset + 1]
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2
        continue
      }
      const length = bytes.readUInt16BE(offset + 2)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return {
          format: "jpeg",
          height: bytes.readUInt16BE(offset + 5),
          width: bytes.readUInt16BE(offset + 7),
        }
      }
      offset += 2 + length
    }
  }
  return null
}
const inspector = "127.0.0.1:9230"
assert.equal(process.platform, "linux", "This check requires an installed Linux DEB")

async function waitFor(description, check, timeout = 30_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await check()
    if (result) return result
    await sleep(250)
  }
  throw new Error(description)
}

async function targets() {
  try {
    const response = await fetch(`http://${inspector}/`, { signal: AbortSignal.timeout(2_000) })
    return [...(await response.text()).matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
      const path = row.match(/\/socket\/\d+\/\d+\/WebPage/i)?.[0]
      return path ? [{ path, row }] : []
    })
  } catch {
    return []
  }
}

async function connect(path) {
  const ws = new WebSocket(`ws://${inspector}${path}`)
  let target
  let id = 0
  const pending = new Map()
  ws.addEventListener("message", ({ data }) => {
    const envelope = JSON.parse(data)
    if (envelope.method === "Target.targetCreated") target = envelope.params.targetInfo.targetId
    if (envelope.method !== "Target.dispatchMessageFromTarget") return
    const reply = JSON.parse(envelope.params.message)
    pending.get(reply.id)?.(reply)
  })
  try {
    await waitFor("WebKit Inspector did not attach", () => target, 8_000)
  } catch (error) {
    ws.close()
    throw error
  }
  return {
    close: () => ws.close(),
    alive: () => ws.readyState === WebSocket.OPEN,
    evaluate(expression) {
      const request = ++id
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          pending.delete(request)
          reject(new Error("WebKit Inspector evaluation timed out"))
        }, 6_000)
        pending.set(request, (reply) => {
          clearTimeout(timeout)
          pending.delete(request)
          if (reply.error || reply.result?.wasThrown) {
            reject(new Error(reply.error?.message ?? reply.result.result.description))
          } else {
            resolve(reply.result.result.value)
          }
        })
        ws.send(
          JSON.stringify({
            id: ++id,
            method: "Target.sendMessageToTarget",
            params: {
              targetId: target,
              message: JSON.stringify({
                id: request,
                method: "Runtime.evaluate",
                params: { expression, returnByValue: true },
              }),
            },
          }),
        )
      })
    },
  }
}

async function files(directory) {
  return readdir(directory, { recursive: true }).catch((error) => {
    if (error.code === "ENOENT") return []
    throw error
  })
}

const profile = await mkdtemp(join(tmpdir(), "pkv-external-smoke-"))
const config = join(profile, "config")
const download = join(profile, "Downloads")
await mkdir(config)
await mkdir(download)
await writeFile(join(config, "user-dirs.dirs"), `XDG_DOWNLOAD_DIR="${download}"\n`)
const app = spawn("/usr/bin/pawkemoviewer", [], {
  env: {
    ...process.env,
    HOME: profile,
    XDG_CONFIG_HOME: config,
    XDG_DATA_HOME: join(profile, "data"),
    XDG_CACHE_HOME: join(profile, "cache"),
    WEBKIT_DISABLE_DMABUF_RENDERER: "1",
    WEBKIT_INSPECTOR_HTTP_SERVER: inspector,
  },
  stdio: "inherit",
})
const exited = new Promise((resolve) => app.once("exit", resolve))
const sessions = []
try {
  const mainTarget = await waitFor("Main WebView could not be inspected", async () => (await targets())[0])
  const main = await connect(mainTarget.path)
  sessions.push(main)
  await waitFor("Initial age confirmation did not load", () =>
    main.evaluate("Boolean(document.querySelector('.age-gate .btn-primary'))"),
  )
  await main.evaluate(`(() => {
    document.querySelector('.age-gate .btn-primary').click();
    location.hash = ${JSON.stringify(post)};
  })()`)
  const title = await waitFor("Source post did not load", () =>
    main.evaluate(
      "document.querySelector('.post-content') && document.querySelector('.post-title')?.textContent",
    ),
  )
  const openExternal = (url) =>
    main.evaluate(`(() => {
    const link = document.createElement('a');
    link.href = ${JSON.stringify(url)};
    link.dataset.externalUrl = link.href;
    link.textContent = 'External save fixture';
    document.querySelector('.post-content').prepend(link);
    link.click();
  })()`)
  await openExternal(gallery)
  const externalTarget = await waitFor("Gallery WebView could not be inspected", async () =>
    (await targets()).find(
      ({ path, row }) => path !== mainTarget.path && /imgformat|img format test/i.test(row),
    ),
  )
  const external = await connect(externalTarget.path)
  sessions.push(external)
  await waitFor("Gallery toolbar did not load", () =>
    external.evaluate(`
    document.readyState === 'complete' && Boolean(document.querySelector('#__pawkemo_bar'))`),
  )
  await external.evaluate(`(() => {
    for (const name of ${JSON.stringify(samples.map(([name]) => name))}) {
      const image = document.createElement('img');
      image.src = new URL('img/' + name, ${JSON.stringify(gallery)}).href;
      document.body.append(image);
    }
  })()`)
  const filesBefore = new Set(await files(download))
  for (const [index, [name, format, width, height]] of samples.entries()) {
    const url = new URL("img/" + name, gallery).href
    assert.equal(
      await external.evaluate(`(() => {
      const button = (label) => [...document.querySelectorAll('button')].find(b => b.textContent === label);
      button('画像を保存')?.click();
      button('すべて解除')?.click();
      const tile = [...document.querySelectorAll('button')].find(b => b.querySelector('img')?.src === ${JSON.stringify(url)});
      if (!tile) return false;
      tile.click();
      const save = button('保存 (1)');
      if (!save) return false;
      save.click();
      return true;
    })()`),
      true,
      `Image selection failed: ${name}`,
    )
    await waitFor(`Successful external history entry missing: ${name}`, () =>
      main.evaluate(`
      JSON.parse(localStorage.getItem('pawkemo-download-history') || '[]')
        .filter(row => row.source === 'external' && row.result === 'done' && row.saved === 1).length === ${index + 1}
    `),
    )
    const file = (await files(download)).find((item) => !filesBefore.has(item) && item.endsWith(name))
    assert.ok(file, `Expected file was not saved: ${name}`)
    const actual = Buffer.from(await readFile(join(download, file)))
    assert.deepEqual(imageInfo(actual), { format, width, height }, `Unexpected image content: ${name}`)
    assert.equal(
      await external.evaluate("document.querySelector('#__pawkemo_bar')?.firstChild.textContent"),
      gallery,
    )
    assert.ok(external.alive(), "The original external WebView was closed")
    console.log(`PASS: Linux saved ${name} with the external WebView open`)
  }
  await external.evaluate(
    `setTimeout(() => document.querySelector('#__pawkemo_bar button:last-child').click(), 100)`,
  )
  await waitFor("Explicit close did not dismiss the external WebView", () => !external.alive())
  assert.equal(await main.evaluate("location.hash"), post)
  assert.equal(await main.evaluate("document.querySelector('.post-title')?.textContent"), title)
  console.log("PASS: Linux returned to the original post after explicitly closing the external WebView")

  const echoUrl = "https://httpbin.org/headers?pawchive-smoke=" + Date.now()
  await openExternal(echoUrl)
  const echoTarget = await waitFor("Header echo WebView did not load", async () =>
    (await targets()).find(
      ({ path, row }) => path !== mainTarget.path && row.includes("httpbin.org/headers"),
    ),
  )
  const echo = await connect(echoTarget.path)
  sessions.push(echo)
  const referer = await waitFor("Header echo did not show the Referer", () =>
    echo.evaluate(`(() => {
    const copy = document.body?.cloneNode(true);
    if (!copy) return null;
    copy.querySelector('#__pawkemo_bar')?.remove();
    try {
      const headers = JSON.parse(copy.textContent).headers;
      return Object.entries(headers).find(([name]) => name.toLowerCase() === 'referer')?.[1];
    } catch {
      return null;
    }
  })()`),
  )
  assert.match(referer, /^https:\/\/www\.fanbox\.cc\/(?:@[^/]+\/)?posts\/12926610$/)
  console.log("PASS: Linux sent the original FANBOX post URL as the initial Referer")
  await echo.evaluate(
    `setTimeout(() => document.querySelector('#__pawkemo_bar button:last-child').click(), 100)`,
  )
  await waitFor("Explicit close did not dismiss the header echo WebView", () => !echo.alive())
} finally {
  for (const session of sessions) session.close()
  app.kill()
  await exited
  await rm(profile, { recursive: true, force: true })
}
