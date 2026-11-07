// Focused real-renderer journey. Start Dekki with a loopback development CDP port:
// npm run dev -- --remoteDebuggingPort 19347
// node scripts/check-modal-focus.cjs [port] [--viewer]
// --viewer requires an already-open, populated Deck and checks return focus.
// Keep the native Dekki window focused and visible while this runs.
// Uses the existing library; never signs in, seeds storage or invokes artwork actions.
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')

async function main() {
  const port = process.argv.find(value => /^\d+$/.test(value)) || '19347'
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const page = pages.find(value => value.type === 'page' && (value.url.startsWith('http://localhost:') || value.url.startsWith('file:')))
  assert(page, 'Start the local Dekki renderer with the documented CDP port')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const pending = new Map()
  let sequence = 0
  socket.onmessage = event => {
    const result = JSON.parse(event.data)
    if (result.id) { const job = pending.get(result.id); pending.delete(result.id); result.error ? job.reject(new Error(result.error.message)) : job.resolve(result.result) }
  }
  const send = (method, params) => new Promise((resolve, reject) => { pending.set(++sequence, { resolve, reject }); socket.send(JSON.stringify({ id: sequence, method, params })) })
  const read = async expression => {
    const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.text)
    return value.result.value
  }
  const wait = async (expression, description) => {
    const deadline = Date.now() + 5000
    do { if (await read(expression)) return; await delay(50) } while (Date.now() < deadline)
    throw new Error('Timed out: ' + description)
  }
  const click = async selector => {
    const point = await read(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    assert(point, 'Missing control: ' + selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const key = async (name, modifiers = 0) => {
    const windowsVirtualKeyCode = { Tab: 9, Escape: 27, ArrowRight: 39, ArrowDown: 40, k: 75 }[name]
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name === 'k' ? 'KeyK' : name, windowsVirtualKeyCode, modifiers })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, modifiers })
    await delay(50)
  }
  try {
    if (process.argv.includes('--viewer')) {
      assert(await read('!!document.querySelector(".grid-scroll .art-open") && !document.querySelector("[role=dialog]")'), 'Begin on a populated Deck with no open dialog')
      await click('.art-open')
      await wait('!!document.querySelector(".viewer .zoom-full")', 'The selected artwork opens in Viewer')
      const work = await read('new URL(document.querySelector(".zoom-full").src).pathname.split("/")[1]')
      await key('Escape')
      await wait('!document.querySelector(".viewer")', 'Viewer close finishes')
      await wait(`document.activeElement?.dataset.work === ${JSON.stringify(work)}`, 'Closing Viewer restores focus to its displayed artwork')
      assert.equal(await read('document.querySelectorAll("[inert]").length'), 0, 'Viewer releases background isolation')
      console.log('PASS: closing Viewer restores focus to the displayed artwork and releases isolation')
      return
    }
    assert.equal(await read('document.querySelectorAll("[role=dialog]").length'), 0, 'Begin on settled Home or Deck with no open dialog')
    // Home edge controls reveal on focus. Reach Settings through real Tab
    // navigation before resolving its live pointer position.
    for (let step = 0; step < 16 && !await read('document.activeElement?.getAttribute("aria-label") === "Settings"'); step++) await key('Tab')
    await wait('document.activeElement?.getAttribute("aria-label") === "Settings" && getComputedStyle(document.activeElement).pointerEvents !== "none"', 'Settings edge control reveals on keyboard focus')
    await delay(250)
    await click('button[aria-label="Settings"]')
    await wait('document.activeElement?.matches("[role=dialog][aria-label=Settings]")', 'Settings receives initial focus')
    await key('Tab')
    await wait('document.activeElement?.getAttribute("aria-label") === "Close Settings"', 'Tab enters Settings controls')
    await key('Tab', 8)
    assert(await read('document.activeElement.closest("[role=dialog]")?.getAttribute("aria-label") === "Settings"'), 'Reverse Tab remains in Settings')
    await key('Escape')
    await wait('!document.querySelector("[role=dialog]")', 'Settings exit finishes')
    assert.equal(await read('document.activeElement?.getAttribute("aria-label")'), 'Settings', 'Closing restores Settings trigger')
    await key('k', 2)
    await wait('document.activeElement?.getAttribute("aria-label") === "Search commands and Decks"', 'Global palette shortcut remains reachable')
    await key('Escape')
    await wait('!document.querySelector("[role=dialog]")', 'Palette exit finishes')
    await wait('document.activeElement?.getAttribute("aria-label") === "Settings"', 'Palette restores its trigger after its auto-focused input unmounts')
    await wait('getComputedStyle(document.activeElement).pointerEvents !== "none"', 'Restored Settings edge control reveals')
    await delay(250)
    await click('button[aria-label="Settings"]')
    await wait('document.activeElement?.matches("[role=dialog][aria-label=Settings]")', 'Settings initially focuses its panel before replacement')
    await key('k', 2)
    await wait('document.activeElement?.getAttribute("aria-label") === "Search commands and Decks"', 'Replacing Settings enters palette search')
    await key('Escape')
    await wait('!document.querySelector("[role=dialog]")', 'Replacement palette closes')
    console.log('PASS: real Settings entry, Tab/reverse Tab, Escape/restoration and global palette shortcut')
    console.log('Viewer return focus: run --viewer from an open populated Deck; nested artwork actions are not covered by this mode')
  } finally { socket.close() }
}
main().catch(reason => { console.error(reason.message); process.exitCode = 1 })
