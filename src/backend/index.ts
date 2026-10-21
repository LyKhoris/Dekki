import { Store } from './store'
import { Pixiv } from './pixiv'
import { Crawler } from './crawler'
import { Images } from './images'
import { validate, type Command } from '../shared/contract'

const port = process.parentPort!
const vaultRequests = new Map<number, { resolve: (value: string | null) => void; reject: (e: Error) => void }>()
let nextVault = 0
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
    if (!closing) { store.revision++; port.postMessage({ event: { revision: store.revision } }) }
  }, 100)
}
async function initialize(data: string, cache: string) {
  store = new Store(data)
  images = new Images(store, cache, changed)
  api = new Pixiv((op, value) => new Promise((resolve, reject) => {
    const id = ++nextVault
    vaultRequests.set(id, { resolve, reject })
    port.postMessage({ vault: id, op, value })
  }), changed)
  crawler = new Crawler(store, api, changed, ids => images.thumbnails(ids))
  void images.init().catch(() => port.postMessage({ event: { error: 'Image storage unavailable. Check free space and cache-folder permissions. Metadata is preserved.' } }))
  void api.restore().catch((e: Error) => { api.session = e.message; changed() }).finally(() => {
    if (closing) return
    for (const deck of store.decks()) if (deck.state === 'idle') crawler.refresh(deck.id, true)
    crawler.wake(); changed()
  })
}
async function command(c: Command) {
  switch (c.op) {
    case 'snapshot': return { revision: store.revision, decks: store.decks(), preferences: store.preferences(), recents: store.recents(), session: api.session }
    case 'preferences': store.setPreferences(c.value); await images.evict(); break
    case 'search': return { deck: await crawler.first(c.tags) }
    case 'suggest': return api.suggest(c.text)
    case 'works':
      if (c.revision !== undefined && c.revision !== store.revision) throw Error('STALE_REVISION')
      return store.works(c.deck, c.offset, c.limit, c.anchor)
    case 'view': store.view(c.deck); if (store.deck(c.deck).state === 'idle') crawler.refresh(c.deck, true); break
    case 'filters': store.filters(c.deck, c.sort, c.adult, c.kept); break
    case 'keep': store.keep(c.work, c.value); break
    case 'reorder': store.reorder(c.deck, c.work, c.before); break
    case 'job': crawler.action(c.deck, c.action); break
    case 'download': await images.download(c.deck, c.action === 'start'); break
  }
  changed()
  return null
}
let ready: Promise<void> | undefined
port.on('message', async ({ data: m }: { data: any }) => {
  if (m.vaultResult) {
    const p = vaultRequests.get(m.vaultResult)
    vaultRequests.delete(m.vaultResult)
    if (m.error) p?.reject(Error(m.error)); else p?.resolve(m.value)
    return
  }
  try {
    if (m.init) {
      ready = initialize(m.data, m.cache)
      await ready
      port.postMessage({ ready: true }); return
    }
    await ready
    let result: unknown = null
    if (m.shutdown) {
      closing = true; clearTimeout(revisionTimer)
      crawler?.stop(); images?.stop()
      while ((crawler && !crawler.idle) || (images && !images.idle)) await new Promise(r => setTimeout(r, 50))
      store?.close()
      port.postMessage({ stopped: true }); process.exit(0)
    } else if (closing) throw Error('Application is closing')
    else if (m.auth) {
      await api.authorize(m.code, m.verifier)
      store.db.prepare("UPDATE decks SET state='queued',reason=NULL WHERE state='needs-login'").run()
      crawler.wake(); changed()
    } else if (m.logout) {
      await api.logout()
      store.db.prepare("UPDATE decks SET state='needs-login' WHERE state IN ('running','queued','backoff')").run()
      changed()
    } else if (m.image) result = await images.get(m.work, m.page, m.kind)
    else { validate(m.command); result = await command(m.command as Command) }
    port.postMessage({ id: m.id, result })
  } catch (error) {
    // Never serialize upstream payloads, token responses or private parameters.
    const message = error instanceof Error ? error.message : 'Operation failed'
    port.postMessage({ id: m.id, error: message, fatal: !!m.init })
  }
})
