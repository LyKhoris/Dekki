import type { Store } from './store'
import type { Pixiv } from './pixiv'
import type { Crawler } from './crawler'
import type { Images } from './images'
import type { Command, Suggestion } from '../shared/contract'

interface CommandServices { store: Store; api: Pixiv; crawler: Crawler; images: Images; changed: () => void }

type SuggestCommand = Extract<Command, { op: 'suggest' }>
export function command(c: SuggestCommand, services: Pick<CommandServices, 'api'>): Promise<Suggestion[]>
export function command(c: Command, services: CommandServices): Promise<unknown>
export async function command(c: Command, services: CommandServices | Pick<CommandServices, 'api'>): Promise<unknown> {
  if (c.op === 'suggest') return services.api.suggest(c.text, c.counts)
  if (!('store' in services)) throw Error('Backend services unavailable')
  const { store, api, crawler, images, changed } = services
  switch (c.op) {
    case 'snapshot': return { revision: store.revision, decks: store.decks(), preferences: store.preferences(), recents: store.recents(), session: api.session }
    case 'preferences': store.setPreferences(c.value); await images.evict().finally(changed); return null
    case 'search': return { deck: await crawler.first(c.tags) }
    case 'works':
      if (c.revision !== undefined && c.revision !== store.revision) throw Error('STALE_REVISION')
      return store.works(c.deck, c.offset, c.limit, c.anchor)
    case 'view': crawler.lifecycle.open(c.deck); crawler.wake(); break
    case 'filters': store.filters(c.deck, c.sort, c.adult, c.kept); break
    case 'keep':
      store.keep(c.work, c.value)
      if (!c.value) { await images.evict().finally(changed); return null }
      break
    case 'reorder': store.reorder(c.deck, c.work, c.before); break
    case 'job': crawler.lifecycle.act(c.deck, c.action); crawler.wake(); break
    case 'download': await images.download(c.deck, c.action === 'start'); break
  }
  changed()
  return null
}

// Existing privileged utility image request; not a renderer/user-facing command.
export function imageRequest(c: { work: string; page: number; kind: 'thumb' | 'full' | 'original' }, services: Pick<CommandServices, 'images'>): Promise<string> {
  if (!/^\d+$/.test(c.work) || !Number.isInteger(c.page) || c.page < 0 || c.page > 10000 || !['thumb', 'full', 'original'].includes(c.kind)) throw Error('Invalid artwork request')
  return services.images.get(c.work, c.page, c.kind)
}
