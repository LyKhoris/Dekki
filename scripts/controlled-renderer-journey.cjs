// Shared driver for controlled application/bridge journeys, not the production host.
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

// Call before app readiness. Scenarios retain command handlers, assertions and
// artifacts; this driver never loads the production preload/backend or an existing profile.
function controlledRendererJourney({
  artifactPrefix,
  profileDirectory = 'profile',
  allowedSchemes = ['file', 'data', 'devtools'],
  onBlockedRequest = () => {},
  poll = { interval: 20, attempts: 150 },
  inputDelay = 0
}) {
  const artifacts = mkdtempSync(artifactPrefix)
  app.setPath('userData', join(artifacts, profileDirectory))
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
  // After readiness and scenario command registration, before loading the renderer.
  const createWindow = () => {
    window = new BrowserWindow({ show: false, width: 1000, height: 800, webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, backgroundThrottling: false } })
    window.webContents.session.webRequest.onBeforeRequest((details, done) => {
      const allowed = allowedSchemes.some(scheme => details.url.startsWith(scheme + ':'))
      if (!allowed) onBlockedRequest(details.url)
      done({ cancel: !allowed })
    })
    window.webContents.debugger.attach('1.3')
    return window
  }
  const send = (method, params) => window.webContents.debugger.sendCommand(method, params)
  const read = expression => window.webContents.executeJavaScript(expression)
  const wait = async (condition, description) => {
    const deadline = Date.now() + (poll.timeout ?? Infinity)
    for (let i = 0; i < (poll.attempts ?? Infinity); i++) {
      if (await (typeof condition === 'string' ? read(condition) : condition())) return
      await delay(poll.interval)
      if (Date.now() >= deadline) break
    }
    throw Error('Timed out: ' + description)
  }
  const key = async (name, modifiers = 0) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name === 'a' ? 'KeyA' : name, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Backspace: 8, Tab: 9, ArrowDown: 40, a: 65, k: 75, '/': 191 }[name], modifiers })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, modifiers })
    if (inputDelay) await delay(inputDelay)
  }
  const click = async (selector, position) => {
    const point = position ?? await read(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) return null; const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`)
    assert(point, 'Missing control: ' + selector)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    if (inputDelay) await delay(inputDelay)
  }
  const destroy = () => window?.destroy()
  return { artifacts, createWindow, send, read, wait, key, click, destroy }
}

module.exports = { controlledRendererJourney }
