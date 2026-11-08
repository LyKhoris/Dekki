import type { Store } from './store'
import type { Pixiv } from './pixiv'
import type { Crawler } from './crawler'
import type { Images } from './images'
import {
  createDispatcher, type LibraryOperation, type OperationHandlers,
  type Request, type Result, type Change
} from '../shared/contract'

export interface CommandServices { store: Store; api: Pixiv; crawler: Crawler; images: Images; changed: () => void; emit?: (event: Change) => void }

function handlers(services: CommandServices): OperationHandlers<CommandServices, LibraryOperation> {
  const { store, api, crawler, images, changed } = services
  return {
    snapshot: async () => ({ revision: store.revision, decks: store.decks().map(deck => ({ ...deck, waitingForSearch: deck.state === 'running' && api.foregroundBusy })), preferences: store.preferences(), recents: store.recents(), session: api.session }),
    preferences: async c => { store.setPreferences(c.value); await images.evict().finally(changed); return null },
    search: async c => ({ deck: await crawler.first(c.tags) }),
    suggest: async c => api.suggest(c.request, c.text, services.emit),
    'count-tags': async c => api.countTags(c.request, c.tags),
    works: async c => {
      if (c.revision !== undefined && c.revision !== store.revision) throw Error('STALE_REVISION')
      return store.works(c.deck, c.offset, c.limit, c.anchor)
    },
    'delete-deck': async c => {
      crawler.lifecycle.remove(c.deck, c.purge)
      const cacheError = await images.deletedDeck(c.deck)
      changed(); return { deleted: true, cacheError }
    },
    'cover-works': async c => {
      if (c.revision !== undefined && c.revision !== store.revision) throw Error('STALE_REVISION')
      return store.works(c.deck, c.offset, c.limit, undefined, true)
    },
    'cover-deck': async c => { store.cover(c.deck, c.work); changed(); return null },
    'pin-deck': async c => { store.pin(c.deck, c.value); changed(); return null },
    'rename-deck': async c => { store.rename(c.deck, c.name); changed(); return null },
    view: async c => { crawler.lifecycle.open(c.deck); crawler.wake(); changed(); return null },
    filters: async c => { store.filters(c.deck, c.sort, c.adult, c.kept); changed(); return null },
    keep: async c => {
      await images.ledger.retain(() => store.keep(c.work, c.value))
      if (!c.value) { await images.evict().finally(changed); return null }
      changed(); return null
    },
    reorder: async c => { store.reorder(c.deck, c.work, c.before); changed(); return null },
    job: async c => { crawler.lifecycle.act(c.deck, c.action); crawler.wake(); changed(); return null },
    download: async c => { await images.download(c.deck, c.action === 'start'); changed(); return null }
  }
}

// The in-memory adapter used by backend tests and the utility process. It is
// the only library routing path; `command()` delegates here.
export function createLibraryAdapter(services: CommandServices) {
  const dispatch = createDispatcher(handlers(services))
  return <K extends LibraryOperation>(request: Request<K>): Promise<Result<K>> => dispatch(request, services)
}

export function command<K extends 'suggest' | 'count-tags'>(c: Request<K>, services: Pick<CommandServices, 'api' | 'emit'>): Promise<Result<K>>
export function command(c: Request<LibraryOperation>, services: CommandServices): Promise<unknown>
export async function command(c: Request<LibraryOperation>, services: CommandServices | Pick<CommandServices, 'api' | 'emit'>): Promise<unknown> {
  if (!('store' in services) && c.op !== 'suggest' && c.op !== 'count-tags') throw Error('Backend services unavailable')
  return createLibraryAdapter(services as CommandServices)(c)
}

// Existing privileged utility image request; not a renderer/user-facing command.
export function imageRequest(c: { work: string; page: number; kind: 'thumb' | 'full' | 'original' }, services: Pick<CommandServices, 'images'>): Promise<string> {
  if (!/^\d+$/.test(c.work) || !Number.isInteger(c.page) || c.page < 0 || c.page > 10000 || !['thumb', 'full', 'original'].includes(c.kind)) throw Error('Invalid artwork request')
  return services.images.get(c.work, c.page, c.kind)
}
