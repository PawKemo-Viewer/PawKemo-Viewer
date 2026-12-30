import { setTimeout as sleep } from "node:timers/promises"

const endpoint = new URL("/json/list", `http://127.0.0.1:${process.argv[2]}`)
const deadline = Date.now() + 35_000
let app
let endpointStatus = "接続前"
while (!app && Date.now() < deadline) {
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(1000) })
    const targets = await response.json()
    endpointStatus = `HTTP ${response.status}, targets=${targets.length}`
    app = targets.find(({ type, url }) => type === "page" && new URL(url).hostname === "tauri.localhost")
  } catch (error) {
    // Startup opens the WebView and the DevTools endpoint asynchronously.
    endpointStatus = error.cause?.code ?? error.name
  }
  if (!app) await sleep(250)
}
if (!app) throw new Error(`App WebView was not found (${endpointStatus})`)

const socket = new WebSocket(app.webSocketDebuggerUrl)
try {
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true })
    socket.addEventListener("error", reject, { once: true })
  })
  let id = 0
  while (Date.now() < deadline) {
    const result = await new Promise((resolve, reject) => {
      const request = ++id
      socket.addEventListener("error", reject, { once: true })
      socket.addEventListener("message", function onMessage(event) {
        const reply = JSON.parse(event.data)
        if (reply.id !== request) return
        socket.removeEventListener("message", onMessage)
        socket.removeEventListener("error", reject)
        if (reply.error || reply.result?.exceptionDetails) {
          reject(new Error("Could not operate the installed WebView"))
        } else {
          resolve(reply.result.result.value)
        }
      })
      socket.send(
        JSON.stringify({
          id: request,
          method: "Runtime.evaluate",
          params: {
            expression: `(() => {
            const approval = document.querySelector(".age-gate button.btn-primary");
            if (approval) approval.click();
            return Boolean(document.querySelector('input[type="search"]'));
          })()`,
          },
        }),
      )
    })
    if (result) {
      console.log("Installed Windows WebView shows Home")
      process.exitCode = 0
      break
    }
    await sleep(250)
  }
  if (process.exitCode !== 0) throw new Error("Home was not shown after the age confirmation")
} finally {
  socket.close()
}
