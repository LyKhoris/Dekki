// Controlled application/bridge journey; no production preload/backend, account,
// library or network. Build first, then run on a sandbox-capable Wayland desktop:
// node_modules/.bin/electron scripts/check-new-deck-lifetime.cjs
const { app, BrowserWindow, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const artifacts = mkdtempSync('/tmp/opencode/dekki-82-83-lifetime-')
app.setPath('userData', join(artifacts, 'profile'))
app.commandLine.appendSwitch('ozone-platform', 'wayland')
app.disableHardwareAcceleration()
const preload = join(artifacts, 'bridge.cjs')
writeFileSync(preload, `const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('dekki', {
  command: request => ipcRenderer.invoke('journey-command', request),
  subscribe: listener => {
    const receive = (_, event) => listener(event)
    ipcRenderer.on('journey-change', receive)
    return () => ipcRenderer.removeListener('journey-change', receive)
  }
})`)

let window
let failed = false
app.whenReady().then(async () => {
  const snapshot = { revision: 1, decks: [], preferences: { cacheGiB: 2, effects: 'low', reducedMotion: false, defaultSort: 'popular' }, recents: [], session: 'Signed in' }
  const requests = []
  const commands = []
  const errors = []
  ipcMain.handle('journey-command', (_, request) => {
    commands.push(request)
    switch (request.op) {
      case 'snapshot': return structuredClone(snapshot)
      case 'suggest': return null
      case 'count-tags': return { count: 12 }
      case 'search': return new Promise((resolve, reject) => requests.push({ tags: request.tags, resolve, reject }))
      case 'view': return null
      case 'works': return { revision: snapshot.revision, total: 0, offset: 0, works: [] }
      default: throw Error('Unexpected journey command: ' + request.op)
    }
  })
  window = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, backgroundThrottling: false } })
  window.webContents.session.webRequest.onBeforeRequest((details, callback) => {
    const allowed = /^(file|data|devtools):/.test(details.url)
    if (!allowed) errors.push('Unexpected network: ' + details.url)
    callback({ cancel: !allowed })
  })
  window.webContents.on('console-message', details => { if (details.level === 'error') errors.push(details.message) })
  window.webContents.debugger.attach('1.3')
  const send = (method, params) => window.webContents.debugger.sendCommand(method, params)
  const read = expression => window.webContents.executeJavaScript(expression)
  const exists = selector => read(`!!document.querySelector(${JSON.stringify(selector)})`)
  const wait = async (predicate, description) => {
    const deadline = Date.now() + 5000
    do { if (await predicate()) return; await delay(20) } while (Date.now() < deadline)
    throw Error('Timed out: ' + description)
  }
  const key = async (name, modifiers = 0) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Tab: 9, k: 75 }[name], modifiers })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, modifiers })
  }
  const click = async (selector, position) => {
    const point = position ?? await read(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) return null; const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`)
    assert(point, 'Missing control: ' + selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
  }
  const open = async () => {
    await click('button[aria-label="Build a new Deck"]')
    await wait(() => read('document.activeElement?.getAttribute("role") === "combobox"'), 'new card input focus')
  }
  const select = async tag => {
    await send('Input.insertText', { text: tag })
    await key('Enter')
    await wait(() => read(`!!document.querySelector('button[aria-label=${JSON.stringify('Remove tag ' + tag)}]')`), 'confirmed chip')
  }
  const submit = async () => {
    const count = requests.length
    await click('.search-submit button.primary')
    await wait(async () => requests.length === count + 1, 'submitted search at public bridge')
    return requests.at(-1)
  }
  const succeed = (request, id = '1') => {
    if (!snapshot.decks.some(deck => deck.id === id)) snapshot.decks.push({ id, name: request.tags.join(' + '), tags: request.tags, count: 0, cover: null, palette: null, pinned: false, coverOverride: null, freshness: 'current', lastChecked: 1, failure: null, retryAt: null, completeness: 'Complete', state: 'idle', reason: null, sort: 'popular', adult: false, kept: false, lastViewed: 0, newCount: 0, downloadState: 'idle', downloadError: null, downloaded: 0, downloadTotal: 0 })
    snapshot.revision++
    request.resolve({ deck: id })
  }
  try {
    await window.loadFile(resolve(__dirname, '../out/renderer/index.html'))
    await wait(() => exists('button[aria-label="Build a new Deck"]'), 'isolated Home')
    await open()
    await select('older')
    const request = await submit()
    await key('Escape')
    // Complete during exit, not only after Search has unmounted.
    assert(await read('!!document.querySelector("[role=dialog]")'), 'race must settle while the dismissed presentation is still exiting')
    succeed(request)
    await wait(async () => await exists('[data-deck="1"]') || await read('document.title !== "Dekki"'), 'completion is reflected')
    assert.equal(await read('document.title'), 'Dekki', 'dismissal immediately revokes late success navigation')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'dismissed card stays closed')
    assert.equal(await read('document.activeElement?.getAttribute("aria-label")'), 'Build a new Deck', 'background success does not steal restored focus')
    assert(await exists('[data-deck="1"]'), 'background success synchronizes Home library')
    assert(!commands.some(command => command.op === 'view'), 'background creation does not visit the resulting Deck')
    console.log('PASS: dismissal during exit revokes navigation; background success syncs Home without focus theft')

    await open()
    assert.equal(await read('document.querySelectorAll(".chip").length'), 0, 'fresh opening discards dismissed tags')
    await select('retryable')
    const failure = await submit()
    assert.equal(await read('document.querySelector(".search-submit button.primary").textContent.trim()'), 'Creating…', 'pending creation is named clearly')
    assert(await read('document.querySelector("[role=combobox]").disabled && [...document.querySelectorAll(".chip-remove")].every(button => button.disabled)'), 'pending request retains tags with disabled editing')
    assert.equal(await read(`document.querySelector('button[aria-label="Close New Deck"]').disabled`), false, 'close remains available during creation')
    const sent = requests.length
    await key('Enter', 2)
    assert.equal(requests.length, sent, 'repeat submission is ignored while pending')
    failure.reject(Error('Network unavailable'))
    await wait(() => read('!document.querySelector("[role=combobox]").disabled && !!document.querySelector(".search-error[role=alert]")'), 'failure restores editing in place')
    assert(await exists('button[aria-label="Remove tag retryable"]'), 'failed selection remains available for adjustment/retry')
    assert(await read('document.querySelector(".search-error").textContent.includes("Network unavailable")'), 'in-card failure explains the request failure')
    console.log('PASS: pending creation retains/locks selection and repeat submission; open failure restores editing with selection/error')

    const olderSuccess = await submit()
    await click('button[aria-label="Close New Deck"]')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'close during submission')
    await open()
    await select('newer')
    await send('Input.insertText', { text: 'unfinished' })
    await wait(() => read('document.querySelector(".selection-count").textContent.includes("12")'), 'new selection total')
    const current = () => read(`(() => ({ text: document.querySelector('[role=combobox]')?.value, chips: [...document.querySelectorAll('.chip-text')].map(e => e.textContent), total: document.querySelector('.selection-count')?.textContent, failure: document.querySelector('.search-error[role=alert]')?.textContent ?? '', focus: document.activeElement?.getAttribute('aria-label'), title: document.title }))()`)
    const before = await current()
    succeed(olderSuccess, '2')
    await wait(async () => commands.filter(command => command.op === 'snapshot').length >= 3 && await read('document.querySelectorAll("[data-deck]").length >= 2'), 'older success synchronizes library behind new card')
    assert.deepEqual(await current(), before, 'older success cannot change new draft, chips, total, error, focus or navigation')
    assert(await exists('[role=dialog]'), 'older success cannot close the newer card')
    assert(!commands.some(command => command.op === 'view'), 'older success cannot visit behind a newer opening')
    console.log('PASS: older success syncs library without changing a reopened editor or focus')

    // Discard this unsubmitted draft, then settle a submitted failure after a
    // fresh opening to exercise the separate, non-blocking background notice.
    await key('Escape')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'discard unsubmitted draft')
    await open()
    assert.equal(await read('document.querySelector("[role=combobox]").value'), '', 'unsubmitted text is discarded')
    assert.equal(await read('document.querySelectorAll(".chip").length'), 0, 'unsubmitted chips are discarded')
    await select('background-failure')
    const olderFailure = await submit()
    await click('.overlay', { x: 8, y: 100 })
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'outside dismissal during submission')
    await open()
    await select('independent')
    await send('Input.insertText', { text: 'current-draft' })
    const failureBefore = await current()
    olderFailure.reject(Error('Network unavailable'))
    await wait(() => exists('.toast[role=status]'), 'background creation failure notice')
    assert.deepEqual(await current(), failureBefore, 'older failure cannot alter new editor, navigation or focus')
    const notice = await read('document.querySelector(".toast").textContent')
    assert.match(notice, /could not create Deck/i, 'background failure reports creation failure')
    assert(!/tags.*still here|tags.*visible/i.test(notice), 'background notice does not claim dismissed tags remain visible')
    assert.equal(await read('document.querySelectorAll("[role=dialog]").length'), 1, 'background failure does not reopen another form')
    console.log('PASS: outside-dismissed failure gives a non-blocking notice without touching a newer draft')

    await key('Escape')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'fresh card closes')
    // Preserve generic dialog replacement's existing focus policy.
    for (let step = 0; step < 16 && !await read('document.activeElement?.getAttribute("aria-label") === "Settings"'); step++) await key('Tab')
    await wait(() => read('document.activeElement?.getAttribute("aria-label") === "Settings"'), 'Settings trigger focus')
    await click('button[aria-label="Settings"]')
    await wait(() => exists('[role=dialog][aria-label=Settings]'), 'Settings opens')
    await key('k', 2)
    await wait(() => read('document.activeElement?.getAttribute("aria-label") === "Search commands and Decks"'), 'palette replaces Settings')
    await key('Escape')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'replacement palette closes')
    assert.equal(await read('document.activeElement?.getAttribute("aria-label")'), 'Settings', 'generic overlay replacement retains its original trigger')
    console.log('PASS: generic Settings/palette replacement still restores its original trigger')

    await open()
    await select('older')
    const replaced = await submit()
    await key('k', 2)
    await wait(() => read('document.activeElement?.getAttribute("aria-label") === "Search commands and Decks"'), 'palette replaces pending creation')
    succeed(replaced, '1')
    await delay(100)
    assert.equal(await read('document.activeElement?.getAttribute("aria-label")'), 'Search commands and Decks', 'replaced creation cannot take palette focus')
    assert(await exists('[role=dialog][aria-label="Jump to…"]'), 'replaced creation cannot close the palette')
    assert.equal(await read('document.title'), 'Dekki', 'replaced creation cannot navigate')
    await key('Escape')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'palette closes after background success')
    assert.equal(await read('document.activeElement?.classList.contains("add-tile")'), true, 'palette replacement returns to the source, not the retired editor input')
    console.log('PASS: replacement revokes submission ownership without closing the palette or navigating')

    await open()
    await select('retryable')
    const rapid = await submit()
    await key('Escape')
    assert(await exists('[role=dialog]'), 'rapid reopening starts before the old exit unmounts')
    // The shelf intentionally stays inert until return completes. Reopen with
    // the global shortcut rather than clicking through the returning card.
    await key('/')
    await wait(() => read('document.activeElement?.getAttribute("role") === "combobox"'), 'rapid shortcut input focus')
    assert.equal(await read('document.querySelectorAll(".chip").length'), 0, 'rapid reopening resets the editor even during exit')
    assert.equal(await read('document.querySelector("[role=combobox]").value'), '', 'rapid reopening starts with a fresh draft')
    await select('rapid-new')
    await wait(() => read('document.querySelector(".selection-count").textContent.includes("12")'), 'rapid new selection total settles independently')
    const rapidBefore = await current()
    succeed(rapid, '2')
    await delay(100)
    assert.deepEqual(await current(), rapidBefore, 'rapidly reopened presentation is independent of the older completion')
    const foreground = await submit()
    assert.deepEqual(foreground.tags, ['rapid-new'], 'foreground command uses only the current confirmed selection')
    succeed(foreground, '3')
    await wait(() => read('document.title === "rapid-new — Dekki"'), 'current creation enters its resulting Deck directly')
    await wait(() => read('!document.querySelector("[role=dialog]")'), 'successful open creation retires its editor')
    assert.equal(commands.filter(command => command.op === 'view').length, 1, 'only the still-open creation visits a Deck')
    assert.equal(commands.find(command => command.op === 'view').deck, '3', 'the active result owns navigation')
    assert.equal(await read('document.querySelectorAll("[inert]").length'), 0, 'completed editor releases background isolation')
    console.log('PASS: rapid close/reopen discards the old draft; only current open success enters the returned Deck')
    assert.deepEqual(errors, [], 'no renderer errors or network requests')
  } finally {
    writeFileSync(join(artifacts, 'commands.json'), JSON.stringify(commands, null, 2))
    writeFileSync(join(artifacts, 'final.png'), (await window.webContents.capturePage()).toPNG())
    console.log('Artifacts: ' + artifacts)
    window.destroy()
  }
}).catch(error => { console.error(error); failed = true }).finally(() => app.exit(failed ? 1 : 0))
