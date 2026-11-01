#!/usr/bin/env node
'use strict'
// Capture the running Electron renderer through its DevTools port.
//
//   npm run dev (in another terminal, with --remote-debugging-port)
//   DEKKI_PROFILE=session-0 npm run dev -- --remote-debugging-port=9333
//   node scripts/capture.cjs shot.png --size 1246x1339 [--move x,y] [--key Escape]
//
// The screenshot comes from the renderer surface (`fromSurface: false`), which
// includes artwork:// images that a browser-surface capture misses.

const { writeFile } = require('node:fs/promises')

function parse(argv) {
  const options = { port: 9333, wait: 0, out: 'shot.png' }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--port') options.port = Number(argv[++i])
    else if (arg === '--size') { const [w, h] = argv[++i].split('x').map(Number); options.size = { width: w, height: h } }
    else if (arg === '--move') options.move = argv[++i].split(',').map(Number)
    else if (arg === '--click') options.click = argv[++i].split(',').map(Number)
    else if (arg === '--key') options.key = argv[++i]
    else if (arg === '--eval') options.eval = argv[++i]
    else if (arg === '--wait') options.wait = Number(argv[++i])
    else rest.push(arg)
  }
  if (rest[0]) options.out = rest[0]
  return options
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function main() {
  const options = parse(process.argv.slice(2))
  let targets
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${options.port}/json/list`)).json()
      if (targets.some(t => t.type === 'page')) break
    } catch {}
    await sleep(250)
  }
  const page = targets?.find(t => t.type === 'page' && /localhost:\d+|index\.html/.test(t.url))
  if (!page) throw new Error(`No renderer target on port ${options.port}`)

  const socket = new WebSocket(page.webSocketDebuggerUrl)
  const pending = new Map()
  let sequence = 0
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    message.error ? entry.reject(new Error(JSON.stringify(message.error))) : entry.resolve(message.result)
  }
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  await send('Page.enable')

  if (options.size) {
    await send('Emulation.setDeviceMetricsOverride', { ...options.size, deviceScaleFactor: 1, mobile: false })
  }
  if (options.move) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: options.move[0], y: options.move[1] })
    await sleep(700)
  }
  if (options.click) {
    const [x, y] = options.click
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    await sleep(500)
  }
  if (options.key) {
    const virtual = { Escape: 27, Tab: 9, Enter: 13 }[options.key] || options.key.toUpperCase().charCodeAt(0)
    const code = options.key === 'Escape' ? 'Escape' : 'Key' + options.key.toUpperCase()
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: options.key, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: options.key, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual })
    await sleep(500)
  }
  if (options.eval) {
    const result = await send('Runtime.evaluate', { expression: options.eval, awaitPromise: true, returnByValue: true })
    if (result.result?.value !== undefined) console.log(typeof result.result.value === 'string' ? result.result.value : JSON.stringify(result.result.value))
  }
  if (options.wait) await sleep(options.wait)

  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: false })
  await writeFile(options.out, Buffer.from(shot.data, 'base64'))
  if (options.size) await send('Emulation.clearDeviceMetricsOverride')
  console.log(options.out)
  socket.close()
}

main().catch(error => { console.error(error.message); process.exit(1) })
