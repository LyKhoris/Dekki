export type Sort = 'popular' | 'newest' | 'oldest' | 'views' | 'custom'
export type DeckState = 'queued' | 'running' | 'backoff' | 'paused' | 'needs-login' | 'error' | 'idle'
export type Completeness = 'Indexing' | 'Complete' | 'Partial'
export type DeckFailure = 'throttle' | 'offline' | 'auth' | 'protocol'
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
  pinned: boolean; coverOverride: string | null
  freshness: Freshness; lastChecked: number | null
  failure: DeckFailure | null; retryAt: number | null
  completeness: Completeness
  state: DeckState; reason: string | null; sort: Sort; adult: boolean; kept: boolean
  waitingForSearch?: boolean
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
export interface Suggestion { tag: string; count: number | null; translation?: string }
export interface SuggestionState { request: string; phase: 'tags' | 'counts' | 'idle'; results: Suggestion[]; error?: string }
export type Change = { revision: number } | { error: string } | { loginError: string } | { suggestions: SuggestionState }

// Public mobile protocol identifier, not user credentials. Shared because the
// host accepts the same callback the library sends to Pixiv.
export const callback = 'https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback'

// One declaration of every renderer-visible operation. Request and result
// types live together so adding an operation is one edit.
export interface LibraryOperations {
  snapshot: { request: { op: 'snapshot' }; result: Snapshot }
  preferences: { request: { op: 'preferences'; value: Preferences }; result: null }
  search: { request: { op: 'search'; tags: string[] }; result: { deck: string } }
  suggest: { request: { op: 'suggest'; request: string; text: string | null }; result: null }
  'count-tags': { request: { op: 'count-tags'; request: string; tags: string[] | null }; result: { count: number | null } }
  works: { request: { op: 'works'; deck: string; offset: number; limit: number; revision?: number; anchor?: string }; result: WorkPage }
  'delete-deck': { request: { op: 'delete-deck'; deck: string; purge: boolean }; result: { deleted: true; cacheError: string | null } }
  'cover-works': { request: { op: 'cover-works'; deck: string; offset: number; limit: number; revision?: number }; result: WorkPage }
  'cover-deck': { request: { op: 'cover-deck'; deck: string; work: string | null }; result: null }
  'pin-deck': { request: { op: 'pin-deck'; deck: string; value: boolean }; result: null }
  'rename-deck': { request: { op: 'rename-deck'; deck: string; name: string }; result: null }
  view: { request: { op: 'view'; deck: string }; result: null }
  filters: { request: { op: 'filters'; deck: string; sort: Sort; adult: boolean; kept: boolean }; result: null }
  keep: { request: { op: 'keep'; work: string; value: boolean }; result: null }
  reorder: { request: { op: 'reorder'; deck: string; work: string; before: string | null }; result: null }
  job: { request: { op: 'job'; deck: string; action: 'pause' | 'resume' | 'refresh' }; result: null }
  download: { request: { op: 'download'; deck: string; action: 'start' | 'cancel' }; result: null }
}
export interface HostOperations {
  login: { request: { op: 'login'; browser: boolean }; result: null }
  'login-code': { request: { op: 'login-code'; code: string }; result: null }
  logout: { request: { op: 'logout' }; result: null }
  external: { request: { op: 'external'; work: string }; result: null }
  copy: { request: { op: 'copy'; work: string }; result: null }
  save: { request: { op: 'save'; work: string; page: number }; result: null }
  window: { request: { op: 'window'; action: 'minimize' | 'maximize' | 'close' }; result: null }
}
export type LibraryOperation = keyof LibraryOperations
export type HostOperation = keyof HostOperations
export interface Operations extends LibraryOperations, HostOperations {}
export type Operation = keyof Operations
export type Request<K extends Operation> = Operations[K]['request']
export type Result<K extends Operation> = Operations[K]['result']
export type CommandFor<K extends Operation> = Omit<Request<K>, 'op'> & { op: K }
// Compatibility alias for the public command/query test seam. It is derived
// from the declaration above rather than kept as a second hand-written union.
export type Command = Request<LibraryOperation>

export type Owner = 'library' | 'host'
export interface OperationDefinition {
  owner: Owner
  // Window controls are usable before the library finishes starting; every
  // other operation observes the existing ready gate.
  requiresReady: boolean
  // Whether a successful command can change library state, so the renderer
  // re-reads the snapshot. Declared here instead of a second operation list.
  refresh: boolean
  validate: (request: Record<string, unknown>) => void
}

const id = (x: unknown): x is string => typeof x === 'string' && /^(?:[0-9]+|[a-f0-9-]{36})$/.test(x)
const valid = (check: boolean, message: string) => { if (!check) throw Error(message) }
const none = () => {}

export const operations: { [K in Operation]: OperationDefinition } = {
  snapshot: { owner: 'library', requiresReady: true, refresh: true, validate: none },
  preferences: {
    owner: 'library', requiresReady: true, refresh: true,
    validate: c => {
      const p = c.value as Preferences
      if (!p || !Number.isFinite(p.cacheGiB) || p.cacheGiB < 0.1 || p.cacheGiB > 1024 ||
        !['auto', 'low', 'full'].includes(p.effects) || typeof p.reducedMotion !== 'boolean' || !sorts.includes(p.defaultSort)) throw Error('Invalid preferences')
    }
  },
  search: {
    owner: 'library', requiresReady: true, refresh: true,
    validate: c => valid(Array.isArray(c.tags) && c.tags.length >= 1 && c.tags.every(t => typeof t === 'string' && !!t.trim() && t.length <= 200 && !/\s/.test(t.trim())), 'Enter individual tags without spaces')
  },
  suggest: {
    owner: 'library', requiresReady: true, refresh: false,
    validate: c => valid(typeof c.request === 'string' && !!c.request.trim() && c.request.length <= 100 && (c.text === null || (typeof c.text === 'string' && c.text.length <= 200)), 'Invalid search')
  },
  'count-tags': {
    owner: 'library', requiresReady: true, refresh: false,
    validate: c => {
      valid(typeof c.request === 'string' && !!c.request.trim() && c.request.length <= 100, 'Invalid artwork count request')
      if (c.tags !== null) operations.search.validate(c)
    }
  },
  works: {
    owner: 'library', requiresReady: true, refresh: false,
    validate: c => {
      if (c.anchor !== undefined && !id(c.anchor)) throw Error('Invalid anchor')
      valid(id(c.deck) && Number.isInteger(c.offset) && Number(c.offset) >= 0 && Number.isInteger(c.limit) && Number(c.limit) >= 1 && Number(c.limit) <= 200 &&
        (c.revision === undefined || Number.isInteger(c.revision)), 'Invalid page')
    }
  },
  'delete-deck': { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && typeof c.purge === 'boolean', 'Invalid Deck deletion') },
  'cover-works': { owner: 'library', requiresReady: true, refresh: false, validate: c => operations.works.validate(c) },
  'cover-deck': { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && (c.work === null || id(c.work)), 'Invalid cover') },
  'pin-deck': { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && typeof c.value === 'boolean', 'Invalid pin') },
  'rename-deck': { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && typeof c.name === 'string' && !!c.name.trim() && c.name.trim().length <= 200 && !/[\u0000-\u001f\u007f]/.test(c.name), 'Enter a Deck name of 1–200 characters without control characters') },
  view: { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck), 'Invalid Deck') },
  filters: {
    owner: 'library', requiresReady: true, refresh: true,
    validate: c => valid(id(c.deck) && sorts.includes(c.sort as Sort) && typeof c.adult === 'boolean' && typeof c.kept === 'boolean', 'Invalid filters')
  },
  keep: { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.work) && typeof c.value === 'boolean', 'Invalid Keep') },
  reorder: {
    owner: 'library', requiresReady: true, refresh: true,
    validate: c => valid(id(c.deck) && id(c.work) && (c.before === null || id(c.before)), 'Invalid order')
  },
  job: { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && ['pause', 'resume', 'refresh'].includes(String(c.action)), 'Invalid job') },
  download: { owner: 'library', requiresReady: true, refresh: true, validate: c => valid(id(c.deck) && ['start', 'cancel'].includes(String(c.action)), 'Invalid download') },
  login: { owner: 'host', requiresReady: true, refresh: true, validate: c => valid(typeof c.browser === 'boolean', 'Invalid login') },
  'login-code': { owner: 'host', requiresReady: true, refresh: true, validate: c => valid(typeof c.code === 'string' && c.code.length <= 4096, 'Invalid callback') },
  logout: { owner: 'host', requiresReady: true, refresh: true, validate: none },
  external: { owner: 'host', requiresReady: true, refresh: true, validate: c => valid(id(c.work) && /^\d+$/.test(c.work as string), 'Invalid artwork') },
  copy: { owner: 'host', requiresReady: true, refresh: true, validate: c => valid(id(c.work) && /^\d+$/.test(c.work as string), 'Invalid artwork') },
  save: { owner: 'host', requiresReady: true, refresh: true, validate: c => valid(id(c.work) && Number.isInteger(c.page) && Number(c.page) >= 0 && Number(c.page) <= 10000, 'Invalid page') },
  window: { owner: 'host', requiresReady: false, refresh: false, validate: c => valid(['minimize', 'maximize', 'close'].includes(String(c.action)), 'Invalid window action') }
}

export const sorts: Sort[] = ['popular', 'newest', 'oldest', 'views', 'custom']

export function validate(value: unknown): asserts value is Request<Operation> {
  if (!value || typeof value !== 'object') throw Error('Invalid request')
  const c = value as Record<string, unknown>
  if (typeof c.op !== 'string') throw Error('Invalid operation')
  if ('deck' in c && !id(c.deck)) throw Error('Invalid Deck')
  if ('work' in c && !(c.op === 'cover-deck' && c.work === null) && !id(c.work)) throw Error('Invalid artwork')
  const definition = (operations as Record<string, OperationDefinition | undefined>)[c.op]
  if (!definition) throw Error('Unknown operation')
  definition.validate(c)
}

export type OperationHandler<C, K extends Operation> = (request: Request<K>, context: C) => Promise<Result<K>>
export type OperationHandlers<C, T extends Operation> = { [K in T]: OperationHandler<C, K> }
export type HostHandlers = { [K in HostOperation]: (request: Request<K>) => Promise<Result<K>> }

// The single runtime routing path. Both the production adapters and the
// in-memory test adapter call this dispatcher.
export function createDispatcher<C, T extends Operation>(handlers: OperationHandlers<C, T>) {
  return async function dispatch<K extends T>(request: Request<K>, context: C): Promise<Result<K>> {
    validate(request)
    if (!Object.prototype.hasOwnProperty.call(handlers, request.op)) throw Error('Unknown operation')
    const handler = handlers[request.op as T] as unknown as OperationHandler<C, K>
    return handler(request, context)
  }
}

// Internal host -> library utility-process protocol. Declared separately from
// the public command table and validated at both receiving seams.
export type ImageKind = 'thumb' | 'full' | 'original'
export type VaultOperation = 'read' | 'write' | 'delete'
export type WorkerRequest =
  | { type: 'auth'; code: string; verifier: string }
  | { type: 'logout' }
  | { type: 'image'; work: string; page: number; kind: ImageKind }
  | { type: 'command'; command: Command }
export type HostMessage =
  | { type: 'init'; data: string; cache: string }
  | { type: 'shutdown' }
  | (WorkerRequest & { id: number })
  | { type: 'vault-result'; id: number; value?: string | null; error?: string }
export type WorkerMessage =
  | { type: 'ready' }
  | { type: 'stopped' }
  | { type: 'event'; event: Change }
  | { type: 'vault'; id: number; op: VaultOperation; value?: string }
  | { type: 'reply'; id: number; result: unknown }
  | { type: 'failure'; id?: number; error: string; fatal?: boolean }

const internal = (check: boolean): void => { if (!check) throw Error('Invalid internal message') }
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0
const kinds: ImageKind[] = ['thumb', 'full', 'original']
const vaultOps: VaultOperation[] = ['read', 'write', 'delete']
function validateChange(value: unknown) {
  internal(!!value && typeof value === 'object')
  const change = value as Record<string, unknown>
  if ('suggestions' in change) {
    const state = change.suggestions as SuggestionState
    internal(!!state && typeof state === 'object' && typeof state.request === 'string' && !!state.request.trim() && state.request.length <= 100 &&
      ['tags', 'counts', 'idle'].includes(state.phase) && (state.error === undefined || typeof state.error === 'string') &&
      Array.isArray(state.results) && state.results.length <= 6 && state.results.every(s => !!s && typeof s.tag === 'string' && !!s.tag.trim() &&
        (s.count === null || (Number.isSafeInteger(s.count) && s.count >= 0)) && (s.translation === undefined || typeof s.translation === 'string')))
    return
  }
  internal(('revision' in change && Number.isInteger(change.revision)) ||
    ('error' in change && typeof change.error === 'string') ||
    ('loginError' in change && typeof change.loginError === 'string'))
}
export function validateHostMessage(value: unknown): asserts value is HostMessage {
  internal(!!value && typeof value === 'object')
  const m = value as Record<string, unknown>
  internal(typeof m.type === 'string')
  switch (m.type) {
    case 'init': internal(typeof m.data === 'string' && typeof m.cache === 'string'); return
    case 'shutdown': return
    case 'auth': internal(integer(m.id) && typeof m.code === 'string' && typeof m.verifier === 'string'); return
    case 'logout': internal(integer(m.id)); return
    case 'image': internal(integer(m.id) && id(m.work) && Number.isInteger(m.page) && Number(m.page) >= 0 && Number(m.page) <= 10000 && kinds.includes(m.kind as ImageKind)); return
    case 'command': internal(integer(m.id)); validate(m.command); return
    case 'vault-result':
      internal(integer(m.id) && (m.error === undefined || typeof m.error === 'string') &&
        (m.value === undefined || m.value === null || typeof m.value === 'string'))
      return
    default: throw Error('Invalid internal message')
  }
}
export function validateWorkerMessage(value: unknown): asserts value is WorkerMessage {
  internal(!!value && typeof value === 'object')
  const m = value as Record<string, unknown>
  internal(typeof m.type === 'string')
  switch (m.type) {
    case 'ready': case 'stopped': return
    case 'event': validateChange(m.event); return
    case 'vault': internal(integer(m.id) && vaultOps.includes(m.op as VaultOperation) && (m.value === undefined || typeof m.value === 'string')); return
    case 'reply': internal(integer(m.id)); return
    case 'failure': internal((m.id === undefined || integer(m.id)) && typeof m.error === 'string' && (m.fatal === undefined || typeof m.fatal === 'boolean')); return
    default: throw Error('Invalid internal message')
  }
}

export interface Bridge {
  command<K extends Operation>(command: CommandFor<K>): Promise<Result<K>>
  subscribe(listener: (event: Change) => void): () => void
}
