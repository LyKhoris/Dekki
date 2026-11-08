// Controlled actual application renderer; no production preload, storage or network.
// npm run build
// node_modules/.bin/electron scripts/check-new-deck.cjs [blank|draft|zero|ime|layout|all]
const { app, BrowserWindow, ipcMain, session } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const profile = mkdtempSync('/tmp/opencode/dekki-82-84-')
app.setPath('userData', profile)
app.commandLine.appendSwitch('ozone-platform', 'wayland')
app.disableHardwareAcceleration()
const mode = process.argv[2] || 'all'
const preload = join(profile, 'bridge.cjs')
writeFileSync(preload, `const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dekki', {
  command: command => ipcRenderer.invoke('journey-command', command),
  subscribe: listener => { const handle = (_, event) => listener(event); ipcRenderer.on('journey-change', handle); return () => ipcRenderer.removeListener('journey-change', handle) }
});`)
let window, failed = false
let commands = []
let snapshot = { revision: 1, decks: [], recents: ['Stored-history'], session: 'Signed in', preferences: { cacheGiB: 2, effects: 'full', reducedMotion: false, defaultSort: 'popular' } }
let count = 17, pendingSearch
let suggestions = [{ tag: '初音ミク', translation: 'Hatsune Miku', count: 1200 }]
ipcMain.handle('journey-command', async (_, command) => {
  commands.push(command)
  if (command.op === 'snapshot') return snapshot
  if (command.op === 'works') return { revision:snapshot.revision,total:0,offset:command.offset,works:[] }
  if (command.op === 'count-tags') return { count: await count }
  if (command.op === 'suggest') {
    if (command.text) window.webContents.send('journey-change', { suggestions: { request: command.request, phase: 'idle', results: suggestions } })
    return null
  }
  if (command.op === 'search') return new Promise((resolve, reject) => { pendingSearch = { resolve, reject } })
  return null
})
app.whenReady().then(async () => {
  console.log('Artifacts: ' + profile)
  // Even unexpected image/API requests cannot reach the network.
  session.defaultSession.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith('file:') && !details.url.startsWith('data:') }))
  window = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, backgroundThrottling: false } })
  await window.loadFile(join(__dirname, '../out/renderer/index.html'))
  window.webContents.debugger.attach('1.3')
  const send = (method, params) => window.webContents.debugger.sendCommand(method, params)
  const read = expression => window.webContents.executeJavaScript(expression)
  const wait = async (expression, description) => {
    for (let i = 0; i < 100; i++) { if (await read(expression)) return; await delay(30) }
    throw Error('Timed out: ' + description)
  }
  const click = async selector => {
    const point = await read(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    assert(point, 'Missing control ' + selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    await delay(40)
  }
  const key = async (name, modifiers = 0) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name === 'a' ? 'KeyA' : name, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowDown: 40, a: 65 }[name], modifiers })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, modifiers })
    await delay(40)
  }
  const type = text => send('Input.insertText', { text })
  await wait('!!document.querySelector(".add-tile")', 'Home add tile')
  await click('.add-tile')
  await wait('document.activeElement?.getAttribute("role") === "combobox"', 'immediate tag input focus')
  // Focus is available during travel; settled geometry is a separate observation.
  await wait('Math.abs(document.querySelector("[role=dialog]").getBoundingClientRect().width - 360) < .1', 'portrait travel settles')
  const blank = await read(`(()=>{const panel=document.querySelector('[role=dialog]'),r=panel.getBoundingClientRect();return {name:panel.getAttribute('aria-label'),text:panel.innerText,placeholder:panel.querySelector('input').placeholder,width:r.width,height:r.height,x:r.x,y:r.y,source:document.querySelector('.add-tile').offsetWidth/document.querySelector('.add-tile').offsetHeight}})()`)
  assert.equal(blank.name, 'New Deck')
  assert.equal(blank.text.trim(), '', 'Blank editor contains no heading, help, history or action')
  assert.equal(blank.placeholder, 'Search tags…')
  assert.ok(Math.abs(blank.width - 360) < 1, 'Editor targets 360px')
  assert.ok(Math.abs(blank.width / blank.height - blank.source) < .005, 'Editor preserves source proportions')
  assert.ok(Math.abs(blank.x + blank.width / 2 - 500) < 1 && Math.abs(blank.y + blank.height / 2 - 400) < 1, 'Editor is centered')
  assert.equal(await read('getComputedStyle(document.querySelector("[role=dialog]")).backdropFilter'), 'none', 'Portrait editor adds no backdrop blur, even with full effects')
  console.log('PASS blank: focused, uncluttered, centered source-proportion portrait editor')
  await wait('getComputedStyle(document.querySelector(".overlay")).opacity === "1" && getComputedStyle(document.querySelector("[role=dialog]")).opacity === "1"','settled visible editor capture')
  writeFileSync(join(profile, 'blank.png'), (await window.webContents.capturePage()).toPNG())
  if (mode === 'blank') return
  await type('hatsune miku')
  await wait('!!document.querySelector("[role=option]")', 'canonical multiword suggestion')
  assert.match(await read('document.querySelector("[role=option]").innerText'), /初音ミク.*\nHatsune Miku.*\n1,200/s)
  assert.match(await read('document.querySelector("[role=dialog]").innerText'), /Public illustrations & manga/, 'Suggestion totals retain a visible public qualifier')
  await key('ArrowDown'); await key('Enter')
  await wait(`!!document.querySelector('button[aria-label="Remove tag 初音ミク"]')`, 'canonical chip')
  assert.equal(await read('document.activeElement.value'), '')
  assert.equal(commands.filter(c => c.op === 'search').length, 0, 'Selection never submits')
  await wait('document.querySelector(".selection-count").innerText.includes("17 artworks")', 'confirmed count')
  const confirmed = commands.filter(c => c.op === 'count-tags' && c.tags).length
  await type('unfinished')
  assert.equal(await read('document.querySelector(".search-submit button").disabled'), true, 'Draft text disables Create Deck')
  await click('.search-submit button')
  await click('[role=combobox]')
  await key('Enter', 2)
  assert.equal(commands.filter(c => c.op === 'search').length, 0, 'Button and Ctrl+Enter cannot discard draft')
  assert.equal(commands.filter(c => c.op === 'count-tags' && c.tags).length, confirmed, 'Draft does not change confirmed preview')
  await key('Enter')
  await wait(`!!document.querySelector('button[aria-label="Remove tag unfinished"]')`, 'Enter confirms draft instead of creating')
  assert.equal(commands.filter(c => c.op === 'search').length, 0)
  console.log('PASS draft: canonical selection, confirmed-only count, button/Ctrl+Enter guards, Enter adds draft')
  if (mode === 'draft') return
  count = 0
  await key('Backspace')
  await wait('document.querySelector(".selection-count").getAttribute("aria-busy") === "false"', 'known zero count settles')
  assert.match(await read('document.querySelector(".selection-count").innerText'), /No artworks found/, 'Known zero is explained plainly')
  assert.equal(await read('document.querySelector(".search-submit button").disabled'), true)
  await key('Enter'); await key('Enter', 2); await click('.search-submit button')
  assert.equal(commands.filter(c => c.op === 'search').length, 0, 'Known zero blocks every creation route')
  count = null
  await click('[role=combobox]')
  await type('unknown'); await key('Enter')
  await wait('document.querySelector(".selection-count").innerText.includes("Count unavailable")', 'unavailable preview')
  assert.equal(await read('document.querySelector(".search-submit button").disabled'), false, 'Unknown is not zero')
  console.log('PASS zero: known zero explains and blocks every route; unavailable permits creation')
  if (mode === 'zero') return
  // Controlled composition events cover the renderer guard, not an OS IME.
  await read(`document.querySelector('[role=combobox]').dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }))`)
  await key('Enter', 2)
  assert.equal(commands.filter(c => c.op === 'search').length, 0, 'Composition session must not create before input commits')
  await type('日本語')
  await key('Enter')
  assert.equal(await read('document.querySelector("[role=combobox]").value'), '日本語', 'Composition Enter does not add a premature chip')
  await read(`document.querySelector('[role=combobox]').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語' }))`)
  await key('Enter')
  await wait(`!!document.querySelector('button[aria-label="Remove tag 日本語"]')`, 'committed non-Latin tag')
  assert.equal(commands.filter(c => c.op === 'search').length, 0)
  console.log('PASS ime: composition session preserves Enter/Ctrl+Enter and committed non-Latin input')
  if (mode === 'ime') return
  let finishCount
  for (let i = 0; i < 18; i++) {
    if (i === 17) count = new Promise(resolve => { finishCount = resolve })
    await type('tag-' + i); await key('Enter')
  }
  assert.match(await read('document.querySelector(".selection-count").innerText'), /Counting…/)
  assert.equal(await read('document.querySelector(".search-submit button").disabled'), false, 'Loading alone is not known zero')
  finishCount(null); count = null
  const layout = () => read(`(()=>{
    const panel=document.querySelector('[role=dialog]'), chips=document.querySelector('.selected-tags'), input=document.querySelector('[role=combobox]'), action=document.querySelector('.search-submit'), close=document.querySelector('button[aria-label="Close New Deck"]');
    const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
    return {panel:rect(panel),chips:rect(chips),input:rect(input),action:rect(action),close:rect(close),chipOverflow:chips.scrollHeight>chips.clientHeight,outerOverflow:panel.scrollHeight>panel.clientHeight,source:document.querySelector('.add-tile').offsetWidth/document.querySelector('.add-tile').offsetHeight,viewport:{width:innerWidth,height:innerHeight}};
  })()`)
  for (const [width,height] of [[1000,800],[500,700],[800,400],[320,500]]) {
    window.setContentSize(width,height); await delay(120)
    const box = await layout()
    assert.ok(Math.abs(box.panel.width/box.panel.height-box.source)<.005, 'Source aspect survives viewport ' + width+'x'+height)
    assert.equal(box.chipOverflow,true, 'Many selected tags scroll internally')
    assert.equal(box.outerOverflow,false, 'Editor never scrolls as an outer panel')
    for (const name of ['input','action','close']) {
      assert.ok(box[name].y>=box.panel.y && box[name].bottom<=box.panel.bottom+1, name+' remains reachable at '+width+'x'+height)
      assert.ok(box[name].x>=box.panel.x && box[name].right<=box.panel.right+1, name+' stays within narrow card')
    }
    assert.ok(box.chips.bottom<=box.input.y+1, 'Chips stay above input')
    assert.ok(box.panel.x>=0 && box.panel.y>=0 && box.panel.bottom<=height && box.panel.right<=width, 'Whole editor fits viewport')
    writeFileSync(join(profile, width+'x'+height+'.png'), (await window.webContents.capturePage()).toPNG())
  }
  window.setContentSize(800,400); await delay(100)
  suggestions = [900,500,1,0,null,null].map((count,index)=>({tag:'candidate-'+index,translation:'Candidate translation '+index,count}))
  await type('candidates')
  await wait('document.querySelectorAll("[role=option]").length === 7','six canonical candidates plus typed option')
  assert.equal(await read('(()=>{const e=document.querySelector(".search-results");return e.scrollHeight>e.clientHeight})()'),true,'Suggestions scroll internally in short card')
  assert.match(await read('document.querySelector("#search-options").innerText'),/0 works.*Count unavailable/s,'Zero and unavailable suggestion totals remain distinct')
  for(let i=0;i<7;i++) await key('ArrowDown')
  const scrolled=await layout()
  assert.ok(scrolled.input.bottom<scrolled.action.y,'Scrolling suggestions never hides input or footer')
  assert.equal(scrolled.outerOverflow,false)
  writeFileSync(join(profile,'suggestions-short.png'),(await window.webContents.capturePage()).toPNG())
  await key('a',2); await key('Backspace')
  console.log('PASS layout: many chips scroll while input/close/footer stay in fixed proportional card at ordinary/narrow/short sizes')
  if (mode === 'layout') return
  window.setContentSize(1000,800); await delay(100)
  await key('Enter')
  await wait('document.querySelector(".search-submit button").innerText === "Creating…"', 'submission pending')
  assert.equal(await read('document.querySelector("[role=combobox]").disabled'), true)
  assert.equal(await read('Array.from(document.querySelectorAll(".chip-remove")).every(e=>e.disabled)'), true)
  assert.equal(await read(`document.querySelector('button[aria-label="Close New Deck"]').disabled`), false)
  assert.ok(Math.abs((await layout()).panel.height-blank.height)<1, 'Submission retains card dimensions')
  await key('Enter',2); await click('.search-submit button')
  assert.equal(commands.filter(c=>c.op==='search').length,1, 'Pending submission cannot repeat')
  pendingSearch.reject(Error('Network unavailable. Check your connection and try again.'))
  await wait('!!document.querySelector(".search-error[role=alert]")', 'in-place useful failure')
  assert.match(await read('document.querySelector(".search-error").innerText'), /Check your connection and try again/)
  assert.equal(await read('document.querySelector("[role=combobox]").disabled'), false)
  assert.equal(await read('document.querySelectorAll(".chip-remove").length'),21,'Failure retains selection')
  await click('.search-submit button')
  await wait('document.querySelector(".search-submit button").innerText === "Creating…"','button retry')
  assert.deepEqual(commands.filter(c=>c.op==='search')[1].tags,commands.filter(c=>c.op==='search')[0].tags,'Retry sends the retained AND selection')
  pendingSearch.reject(Error('Network unavailable. Check your connection and try again.'))
  await wait('!document.querySelector("[role=combobox]").disabled','retry returns editing')
  await click('[role=combobox]'); await key('Enter',2)
  await wait('document.querySelector(".search-submit button").innerText === "Creating…"','Ctrl+Enter retry')
  assert.equal(commands.filter(c=>c.op==='search').length,3,'All valid activation routes submit')
  console.log('PASS submit: stable pending card, disabled edits/repeat, useful failure, retained selection and button/Enter/Ctrl+Enter retry')
  const saved = { id:'11111111-1111-4111-8111-111111111111', name:'Controlled AND Deck', tags:commands.filter(c=>c.op==='search')[2].tags, count:0, cover:null, palette:null, pinned:false,coverOverride:null,freshness:'current',lastChecked:null,failure:null,retryAt:null,completeness:'Complete',state:'idle',reason:null,sort:'popular',adult:false,kept:false,lastViewed:0,newCount:0,downloadState:'idle',downloadError:null,downloaded:0,downloadTotal:0 }
  snapshot = { ...snapshot,revision:2,decks:[saved] }
  pendingSearch.resolve({deck:saved.id})
  await wait('document.title === "Controlled AND Deck — Dekki" && !document.querySelector("[role=dialog]")','success opens returned Deck directly')
  await key('Escape')
  await wait('!!document.querySelector(".add-tile")','Home after controlled success')
  assert.deepEqual(snapshot.recents,['Stored-history'],'Creation UI does not delete stored history')
  for (const [width,height] of [[1000,800],[700,650]]) {
    window.setContentSize(width,height); await delay(200)
    await click('.add-tile')
    await wait('document.activeElement?.getAttribute("role") === "combobox"','fresh creation from populated Home')
    const shape = await read(`(()=>{const e=document.querySelector('[role=dialog]'),s=document.querySelector('.add-tile'),r=e.getBoundingClientRect();return {ratio:r.width/r.height,source:s.offsetWidth/s.offsetHeight,text:e.innerText}})()`)
    assert.ok(Math.abs(shape.ratio-shape.source)<.005,'Populated source aspect preserved, including responsive variant')
    assert.equal(shape.text.trim(),'','Reopened editor has no stale chips, history, or error')
    await key('Tab'); assert.equal(await read('document.activeElement.closest("[role=dialog]")?.getAttribute("aria-label")'),'New Deck')
    await key('Tab',8); assert.equal(await read('document.activeElement.closest("[role=dialog]")?.getAttribute("aria-label")'),'New Deck')
    await key('Escape')
    await wait('!document.querySelector("[role=dialog]")','editor dismissal')
    await wait('document.activeElement?.classList.contains("add-tile")','focus returns to source tile')
  }
  for(let i=0;i<12 && !await read('document.activeElement?.getAttribute("aria-label") === "Settings"');i++) await key('Tab')
  await click('button[aria-label="Settings"]')
  await wait('document.activeElement?.matches("[role=dialog][aria-label=Settings]")','generic Settings initial focus')
  assert.equal(await read('document.querySelector("[role=dialog] h1").innerText'),'Settings','Generic dialog keeps visible heading')
  await key('Escape'); await wait('!document.querySelector("[role=dialog]")','generic Settings dismissal')
  console.log('PASS integration: direct controlled success, unchanged history, populated/responsive source proportions, blank reopening, contained/restored focus and generic Settings')
  console.log('Artifacts: ' + profile)
}).catch(error => { console.error('FAIL: ' + error.stack); failed = true }).finally(() => {
  writeFileSync(join(profile, 'commands.json'), JSON.stringify(commands, null, 2))
  window?.destroy()
  app.exit(failed ? 1 : 0)
})
