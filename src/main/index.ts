import { app, BrowserWindow, ipcMain, utilityProcess, safeStorage, shell, clipboard, dialog, protocol, net, Menu } from 'electron'
import type { UtilityProcess } from 'electron'
import { dirname, join } from 'node:path'
import { constants } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile, writeFile, rename, unlink, copyFile } from 'node:fs/promises'
import { randomBytes, createHash } from 'node:crypto'
import { callback, validateWorkerMessage, type HostHandlers, type LibraryOperation, type Request, type Result, type VaultOperation, type WorkerRequest } from '../shared/contract'
import { createCommandRouter } from './router'
import { storageUnavailable, vaultResponse } from './vault'

// Linux is native Wayland, including launches from shells without session hints.
if (process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') !== 'wayland') {
  app.relaunch({ args: [...process.argv.slice(1).filter(arg => !arg.startsWith('--ozone-platform=')), '--ozone-platform=wayland'] })
  app.exit(0)
}

app.setName('Dekki')
// Optional profile suffix keeps parallel worktrees on separate libraries and
// single-instance locks. Unset in normal runs and packaged builds.
const profile = (process.env.DEKKI_PROFILE || '').trim().replace(/[^A-Za-z0-9_-]/g, '')
const profileSuffix = profile ? '-' + profile : ''
app.setPath('userData', join(app.getPath('appData'), 'Dekki-Rebuild-v1' + profileSuffix))
protocol.registerSchemesAsPrivileged([{ scheme: 'artwork', privileges: { secure: true, standard: true, supportFetchAPI: true, stream: true } }])
let window: BrowserWindow | null = null
let worker: UtilityProcess | undefined
let login: BrowserWindow | null = null
let attempt: { verifier: string; url: string; expires: number } | null = null
let exchanging = false
let next = 0
let stopping = false
let stopped = false
let readyResolve: () => void
let readyReject: (error: Error) => void
const ready = new Promise<void>((resolve, reject) => { readyResolve = resolve; readyReject = reject })
void ready.catch(() => {})
const pending = new Map<number, { resolve: (x: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>()
const dataPath = app.getPath('userData')
const cacheRoot = process.platform === 'linux' ? (process.env.XDG_CACHE_HOME || join(app.getPath('home'), '.cache'))
  : process.platform === 'darwin' ? join(app.getPath('home'), 'Library', 'Caches') : (process.env.LOCALAPPDATA || app.getPath('appData'))
const cachePath = join(cacheRoot, 'Dekki-Rebuild-v1' + profileSuffix, 'artwork')
const vaultPath = join(dataPath, 'session.vault')
const productionURL = pathToFileURL(join(__dirname, '../renderer/index.html')).href
const devURL = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
function send(message: WorkerRequest): Promise<any> {
  if (!worker || stopping) return Promise.reject(Error('Backend is unavailable. Reopen Dekki to recover saved work.'))
  const id = ++next
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Operation timed out. Check the library before retrying a write.')) }, 180_000)
    pending.set(id, { resolve, reject, timer })
    worker!.postMessage({ ...message, id })
  })
}
function requireProtectedFormat(bytes: Buffer) {
  if (process.platform === 'linux' && !['v11', 'v12'].includes(bytes.subarray(0, 3).toString('ascii'))) throw Error(storageUnavailable)
}
async function encryptProtected(value: string) {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) throw Error(storageUnavailable)
  const encrypted = await safeStorage.encryptStringAsync(value)
  // Async Linux providers use v11 (Secret Service) or v12 (portal).
  // The legacy backend name does not describe the async provider. Reject v10,
  // which can use Chromium's hardcoded fallback key, and unknown formats.
  requireProtectedFormat(encrypted)
  return encrypted
}
async function checkProtectedStorage() {
  const probe = 'Dekki protected-storage capability check'
  const encrypted = await encryptProtected(probe)
  if ((await safeStorage.decryptStringAsync(encrypted)).result !== probe) throw Error(storageUnavailable)
}
async function vault(op: VaultOperation, value?: string) {
  if (op === 'delete') { await unlink(vaultPath).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e }); return null }
  if (op === 'read') {
    const bytes = await readFile(vaultPath).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e })
    if (!bytes) return null
    requireProtectedFormat(bytes)
    await checkProtectedStorage()
    return (await safeStorage.decryptStringAsync(bytes)).result
  }
  if (op === 'write' && typeof value === 'string') {
    const encrypted = await encryptProtected(value)
    await writeFile(vaultPath + '.tmp', encrypted, { mode: 0o600 })
    await rename(vaultPath + '.tmp', vaultPath)
    return null
  }
  throw Error('Invalid vault operation')
}
function notify(error: string) { window?.webContents.send('dekki:change', { error }) }
function accepted(url: string) {
  try {
    const u = new URL(url), expected = new URL(callback)
    return u.origin === expected.origin && u.pathname === expected.pathname && !u.username && !u.password && !u.hash
  } catch { return false }
}
async function exchange(input: string) {
  const current = attempt
  if (!current || Date.now() > current.expires) throw Error('Start a new sign-in attempt before pasting a callback')
  if (exchanging) throw Error('Sign-in exchange is already in progress')
  let code = input.trim()
  if (code.startsWith('https://')) {
    if (!accepted(code)) throw Error('This is not the Pixiv callback URL')
    code = new URL(code).searchParams.get('code') || ''
  }
  if (!/^[A-Za-z0-9_\-]{8,1024}$/.test(code)) throw Error('Invalid callback code')
  exchanging = true
  try {
    await send({ type: 'auth', code, verifier: current.verifier })
    if (attempt !== current) throw Error('This sign-in attempt is no longer active. Continue with your current attempt.')
    attempt = null
    login?.destroy(); login = null
  } finally { exchanging = false }
}
function loginUnavailable(message: string) { window?.webContents.send('dekki:change', { loginError: message }) }
async function beginLogin(browser: boolean) {
  try { await checkProtectedStorage() }
  catch { loginUnavailable(storageUnavailable); return }
  if (!attempt || Date.now() > attempt.expires) {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const url = new URL('https://app-api.pixiv.net/web/v1/login')
    url.search = new URLSearchParams({ code_challenge: challenge, code_challenge_method: 'S256', client: 'pixiv-android' }).toString()
    attempt = { verifier, url: url.href, expires: Date.now() + 10 * 60_000 }
  }
  if (browser) { login?.destroy(); login = null; await shell.openExternal(attempt.url); return }
  if (login) { login.focus(); return }
  login = new BrowserWindow({
    width: 520, height: 760, parent: window || undefined, title: 'Sign in to Pixiv', show: false, backgroundColor: '#1b1b1b',
    autoHideMenuBar: true,
    webPreferences: { partition: 'dekki-login-' + randomBytes(8).toString('hex'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  const loginWindow = login
  const contents = loginWindow.webContents
  let failed = false
  let canceled = false
  const unavailable = 'We couldn’t load Pixiv’s sign-in page. Try again in a moment, or check that Pixiv opens in your browser.'
  const fail = () => {
    if (failed || canceled) return
    failed = true
    loginUnavailable(unavailable)
    if (!loginWindow.isDestroyed()) loginWindow.destroy()
  }
  const timeout = setTimeout(fail, 20_000)
  contents.session.webRequest.onHeadersReceived((details, done) => {
    if (details.resourceType === 'mainFrame' && details.statusCode >= 400) {
      done({ cancel: true }); fail()
    } else done({})
  })
  contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
    if (mainFrame && code !== -3) fail()
  })
  contents.once('did-finish-load', () => {
    clearTimeout(timeout)
    if (!failed && !canceled) { loginWindow.show(); loginWindow.focus() }
  })
  contents.session.setPermissionRequestHandler((_wc, _permission, done) => done(false))
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const navigate = (event: Electron.Event, url: string) => {
    if (accepted(url)) {
      event.preventDefault()
      void exchange(url).catch((e: Error) => notify(e.message))
      return
    }
    try { if (new URL(url).protocol !== 'https:') event.preventDefault() } catch { event.preventDefault() }
  }
  contents.on('will-navigate', navigate)
  contents.on('will-redirect', navigate)
  loginWindow.on('closed', () => {
    canceled = true; clearTimeout(timeout)
    if (login === loginWindow) login = null
  })
  try { await loginWindow.loadURL(attempt.url) }
  catch (error) { if ((error as { code?: string }).code !== 'ERR_ABORTED') fail() }
}
async function sendCommand<K extends LibraryOperation>(request: Request<K>): Promise<Result<K>> {
  return send({ type: 'command', command: request })
}
const host: HostHandlers = {
  login: async c => { await beginLogin(c.browser); return null },
  'login-code': async c => { await exchange(c.code); return null },
  logout: async () => {
    attempt = null; login?.destroy(); login = null
    await send({ type: 'logout' }); return null
  },
  window: async c => {
    if (c.action === 'close') window?.close()
    else if (c.action === 'minimize') window?.minimize()
    else if (window?.isMaximized()) window.unmaximize(); else window?.maximize()
    return null
  },
  copy: async c => { clipboard.writeText('https://www.pixiv.net/artworks/' + c.work); return null },
  external: async c => { await shell.openExternal('https://www.pixiv.net/artworks/' + c.work); return null },
  save: async c => {
    try {
      // Resolve a known original; no renderer-controlled URL or filesystem path.
      const source: string = await send({ type: 'image', work: c.work, page: c.page, kind: 'original' })
      const extension = source.slice(source.lastIndexOf('.'))
      const result = await dialog.showSaveDialog(window!, { defaultPath: c.work + '_p' + c.page + extension, properties: ['showOverwriteConfirmation', 'createDirectory'] })
      if (!result.canceled && result.filePath) {
        // Stage beside the destination: failed copies never truncate an accepted overwrite.
        const temporary = join(dirname(result.filePath), '.dekki-save-' + randomBytes(16).toString('hex') + '.tmp')
        try {
          await copyFile(source, temporary, constants.COPYFILE_EXCL)
          await rename(temporary, result.filePath)
        } finally { await unlink(temporary).catch(() => {}) }
      }
    } catch {
      throw Error('Could not save the original. Check your connection, free space and destination-folder permissions, then try again.')
    }
    return null
  }
}
function createWindow() {
  window = new BrowserWindow({
    width: 1280, height: 820, minWidth: 640, minHeight: 480, frame: false,
    backgroundColor: '#101010', show: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
  })
  const contents = window.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', event => event.preventDefault())
  contents.session.setPermissionRequestHandler((_wc, _permission, done) => done(false))
  window.once('ready-to-show', () => window?.show())
  window.on('closed', () => { window = null })
  void (devURL ? window.loadURL(devURL) : window.loadFile(join(__dirname, '../renderer/index.html')))
}
// A named profile owns its own library, so it does not compete for the lock.
if (!profile && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { window?.restore(); window?.focus() })
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    await mkdir(dataPath, { recursive: true })
    worker = utilityProcess.fork(join(__dirname, 'backend.js'), [], { serviceName: 'Dekki library', stdio: 'ignore' })
    worker.on('message', async raw => {
      try { validateWorkerMessage(raw) } catch { return }
      const m = raw
      if (m.type === 'vault') {
        worker?.postMessage(await vaultResponse(m.id, m.op, m.value, vault))
        return
      }
      if (m.type === 'ready') { readyResolve(); return }
      if (m.type === 'failure' && m.fatal) { readyReject(Error(m.error)); notify(m.error); return }
      if (m.type === 'stopped') { stopped = true; app.quit(); return }
      if (m.type === 'event') { window?.webContents.send('dekki:change', m.event); return }
      if (m.type === 'failure' && m.id !== undefined) {
        const p = pending.get(m.id)
        if (p) { clearTimeout(p.timer); pending.delete(m.id); p.reject(Error(m.error)) }
        return
      }
      if (m.type === 'reply') {
        const p = pending.get(m.id)
        if (p) { clearTimeout(p.timer); pending.delete(m.id); p.resolve(m.result) }
      }
    })
    worker.on('exit', () => {
      if (stopping) { stopped = true; app.quit(); return }
      const e = Error('The library process stopped. Reopen Dekki to resume from saved checkpoints.')
      readyReject(e)
      for (const p of pending.values()) { clearTimeout(p.timer); p.reject(e) }
      pending.clear(); worker = undefined; notify(e.message)
    })
    worker.postMessage({ type: 'init', data: dataPath, cache: cachePath })
    ipcMain.handle('dekki:command', createCommandRouter({
      authorized: event => {
        const sender = event as Electron.IpcMainInvokeEvent
        return !!window && sender.sender === window.webContents && sender.senderFrame === window.webContents.mainFrame &&
          sender.senderFrame.url === (devURL ? new URL(devURL).href : productionURL)
      },
      ready,
      host,
      send: sendCommand
    }))
    protocol.handle('artwork', async request => {
      try {
        const u = new URL(request.url)
        const match = /^\/(\d+)\/(thumb|full|original)\/(\d+)$/.exec(u.pathname)
        if (u.hostname !== 'image' || !match || u.search || u.hash || Number(match[3]) > 10000) return new Response(null, { status: 400 })
        await ready
        const path = await send({ type: 'image', work: match[1], kind: match[2] as 'thumb' | 'full' | 'original', page: Number(match[3]) })
        const response = await net.fetch(pathToFileURL(path).href)
        return new Response(response.body, { headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store' } })
      } catch { return new Response(null, { status: 404 }) }
    })
    createWindow()
  }).catch(() => {
    dialog.showErrorBox('Dekki could not start', 'The library could not be opened. Check available disk space and application-folder permissions. Existing data has been preserved.')
    app.quit()
  })
}
app.on('activate', () => { if (!window && !stopping) createWindow() })
app.on('window-all-closed', () => app.quit())
app.on('before-quit', event => {
  if (stopped || !worker) return
  event.preventDefault()
  if (stopping) return
  stopping = true
  login?.destroy()
  worker.postMessage({ type: 'shutdown' })
  // A hung remote request is bounded; last committed pages remain durable.
  setTimeout(() => { worker?.kill(); stopped = true; app.quit() }, 70_000).unref()
})
