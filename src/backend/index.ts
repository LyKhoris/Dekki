import { Store } from './store'
import { Pixiv } from './pixiv'
import { Crawler } from './crawler'
import { Images } from './images'
import { CacheLedger } from './cache-ledger'
import { DeckLifecycle } from './lifecycle'
import { command, imageRequest } from './commands'
import { restoreSession, authorizeSession } from './session'
import { VaultChannel } from './vault-channel'
import { validateHostMessage, type HostMessage } from '../shared/contract'

const port = process.parentPort!
const vault = new VaultChannel(message => port.postMessage(message))
let store: Store
let api: Pixiv
let crawler: Crawler
let images: Images
let closing = false
let revisionTimer: ReturnType<typeof setTimeout> | undefined
function changed() {
  if (closing || revisionTimer) return
  revisionTimer = setTimeout(() => {
    revisionTimer = undefined
    if (!closing) { store.revision++; port.postMessage({ type: 'event', event: { revision: store.revision } }) }
  }, 100)
}
async function initialize(data: string, cache: string) {
  store = new Store(data)
  const report = (message: string) => port.postMessage({ type: 'event', event: { error: message } })
  const ledger = new CacheLedger(store, cache, { report })
  images = new Images(store, cache, changed, undefined, report, ledger)
  api = new Pixiv((op, value) => vault.request(op, value), changed, undefined, { read: () => store.backoff(), write: until => store.setBackoff(until) })
  crawler = new Crawler(store, api, changed, new DeckLifecycle(store, changed, ledger))
  void images.init().catch(() => port.postMessage({ type: 'event', event: { error: 'Image storage unavailable. Check free space and cache-folder permissions. Metadata is preserved.' } }))
  void restoreSession({ store, api, crawler, changed }, () => closing)
}

let ready: Promise<void> | undefined
port.on('message', async (event: { data: unknown }) => {
  const raw = event?.data
  try {
    validateHostMessage(raw)
    const m: HostMessage = raw
    if (m.type === 'vault-result') {
      vault.settle(m.id, m.value, m.error)
      return
    }
    if (m.type === 'init') {
      ready = initialize(m.data, m.cache)
      await ready
      port.postMessage({ type: 'ready' }); return
    }
    await ready
    let result: unknown = null
    if (m.type === 'shutdown') {
      closing = true; clearTimeout(revisionTimer)
      crawler?.stop(); images?.stop()
      while ((crawler && !crawler.idle) || (images && !images.idle)) await new Promise(r => setTimeout(r, 50))
      store?.close()
      port.postMessage({ type: 'stopped' }); process.exit(0)
    } else if (closing) throw Error('Application is closing')
    else if (m.type === 'auth') {
      await authorizeSession(m.code, m.verifier, { store, api, crawler, changed })
    } else if (m.type === 'logout') {
      await api.logout()
      crawler.lifecycle.logout()
      changed()
    } else if (m.type === 'image') result = await imageRequest({ work: m.work, page: m.page, kind: m.kind }, { images })
    else result = await command(m.command, { store, api, crawler, images, changed, emit: event => { if (!closing) port.postMessage({ type: 'event', event }) } })
    port.postMessage({ type: 'reply', id: m.id, result })
  } catch (error) {
    // Never serialize upstream payloads, token responses or private parameters.
    const message = error instanceof Error ? error.message : 'Operation failed'
    const id = raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'number' ? (raw as { id: number }).id : undefined
    const fatal = !!raw && typeof raw === 'object' && (raw as { type?: unknown }).type === 'init'
    port.postMessage({ type: 'failure', id, error: message, fatal })
  }
})
