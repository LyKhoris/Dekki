export type Sort = 'popular' | 'newest' | 'oldest' | 'views' | 'custom'
export type DeckState = 'queued' | 'running' | 'backoff' | 'paused' | 'needs-login' | 'error' | 'idle'
export type Completeness = 'Indexing' | 'Complete' | 'Partial'
export type Freshness = 'unchecked' | 'checking' | 'current' | 'stale'
export interface Preferences {
  cacheGiB: number
  effects: 'auto' | 'low' | 'full'
  reducedMotion: boolean
  defaultSort: Sort
}
export const defaults: Preferences = { cacheGiB: 2, effects: 'auto', reducedMotion: false, defaultSort: 'popular' }
export interface Deck {
  id: string; name: string; tags: string[]; count: number; cover: string | null; palette: string | null
  freshness: Freshness; lastChecked: number | null
  completeness: Completeness
  state: DeckState; reason: string | null; sort: Sort; adult: boolean; kept: boolean
  lastViewed: number; newCount: number; downloadState: string; downloadError: string | null; downloaded: number; downloadTotal: number
}
export interface Work {
  id: string; title: string; artist: string; tags: string[]; width: number; height: number
  bookmarks: number; views: number; date: string; pages: number; adult: boolean
  kept: boolean; isNew: boolean; palette: string | null
}
export interface Snapshot {
  revision: number; decks: Deck[]; preferences: Preferences; recents: string[]; session: string
}
export interface WorkPage { revision: number; total: number; offset: number; works: Work[] }
export interface Suggestion { tag: string; count: number | null }
export type Command =
  | { op: 'snapshot' }
  | { op: 'preferences'; value: Preferences }
  | { op: 'search'; tags: string[] }
  | { op: 'suggest'; text: string; counts?: boolean }
  | { op: 'works'; deck: string; offset: number; limit: number; revision?: number; anchor?: string }
  | { op: 'view'; deck: string }
  | { op: 'filters'; deck: string; sort: Sort; adult: boolean; kept: boolean }
  | { op: 'keep'; work: string; value: boolean }
  | { op: 'reorder'; deck: string; work: string; before: string | null }
  | { op: 'job'; deck: string; action: 'pause' | 'resume' | 'refresh' }
  | { op: 'download'; deck: string; action: 'start' | 'cancel' }
export type HostCommand =
  | { op: 'login'; browser: boolean }
  | { op: 'login-code'; code: string }
  | { op: 'logout' }
  | { op: 'external' | 'copy'; work: string }
  | { op: 'save'; work: string; page: number }
  | { op: 'window'; action: 'minimize' | 'maximize' | 'close' }
export type Result = Snapshot | WorkPage | Suggestion[] | { deck: string } | null
export type Change = { revision: number } | { error: string } | { loginError: string }
export interface Bridge {
  command(command: Command | HostCommand): Promise<Result>
  subscribe(listener: (event: Change) => void): () => void
}
export const sorts: Sort[] = ['popular', 'newest', 'oldest', 'views', 'custom']
const id = (x: unknown): x is string => typeof x === 'string' && /^(?:[0-9]+|[a-f0-9-]{36})$/.test(x)
export function validate(value: unknown): asserts value is Command | HostCommand {
  if (!value || typeof value !== 'object') throw Error('Invalid request')
  const c = value as Record<string, unknown>
  if (typeof c.op !== 'string') throw Error('Invalid operation')
  if ('deck' in c && !id(c.deck)) throw Error('Invalid Deck')
  if ('work' in c && !id(c.work)) throw Error('Invalid artwork')
  switch (c.op) {
    case 'snapshot': case 'logout': return
    case 'preferences': {
      const p = c.value as Preferences
      if (!p || !Number.isFinite(p.cacheGiB) || p.cacheGiB < 0.1 || p.cacheGiB > 1024 ||
        !['auto', 'low', 'full'].includes(p.effects) || typeof p.reducedMotion !== 'boolean' || !sorts.includes(p.defaultSort)) throw Error('Invalid preferences')
      return
    }
    case 'search':
      if (!Array.isArray(c.tags) || c.tags.length < 1 || c.tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 200 || /\s/.test(t))) throw Error('Enter individual tags without spaces')
      return
    case 'suggest':
      if (typeof c.text !== 'string' || c.text.length > 200 || (c.counts !== undefined && typeof c.counts !== 'boolean')) throw Error('Invalid search')
      return
    case 'works':
      if (c.anchor !== undefined && !id(c.anchor)) throw Error('Invalid anchor')
      if (!id(c.deck) || !Number.isInteger(c.offset) || Number(c.offset) < 0 || !Number.isInteger(c.limit) || Number(c.limit) < 1 || Number(c.limit) > 200 ||
        (c.revision !== undefined && !Number.isInteger(c.revision))) throw Error('Invalid page')
      return
    case 'view': if (!id(c.deck)) throw Error('Invalid Deck'); return
    case 'filters':
      if (!id(c.deck) || !sorts.includes(c.sort as Sort) || typeof c.adult !== 'boolean' || typeof c.kept !== 'boolean') throw Error('Invalid filters')
      return
    case 'keep': if (!id(c.work) || typeof c.value !== 'boolean') throw Error('Invalid Keep'); return
    case 'reorder':
      if (!id(c.deck) || !id(c.work) || (c.before !== null && !id(c.before))) throw Error('Invalid order')
      return
    case 'job':
      if (!id(c.deck) || !['pause', 'resume', 'refresh'].includes(String(c.action))) throw Error('Invalid job')
      return
    case 'download':
      if (!id(c.deck) || !['start', 'cancel'].includes(String(c.action))) throw Error('Invalid download')
      return
    case 'login': if (typeof c.browser !== 'boolean') throw Error('Invalid login'); return
    case 'login-code': if (typeof c.code !== 'string' || c.code.length > 4096) throw Error('Invalid callback'); return
    case 'external': case 'copy': if (!id(c.work) || !/^\d+$/.test(c.work)) throw Error('Invalid artwork'); return
    case 'save': if (!id(c.work) || !Number.isInteger(c.page) || Number(c.page) < 0 || Number(c.page) > 10000) throw Error('Invalid page'); return
    case 'window': if (!['minimize', 'maximize', 'close'].includes(String(c.action))) throw Error('Invalid window action'); return
    default: throw Error('Unknown operation')
  }
}
