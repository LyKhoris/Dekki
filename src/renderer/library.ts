import { defaults, operations, type Bridge, type CommandFor, type Operation, type Request, type Result, type Snapshot } from '../shared/contract'
import type { createBrowseSession } from './browse'
import type { VisitAnnouncement } from './types'

interface LibraryState {
  snapshot: Snapshot
  loaded: boolean
  status: 'loading' | 'ready' | 'error'
  error: string
  visitAnnouncement: VisitAnnouncement | null
}
type ReadComplete = (snapshot: Snapshot | undefined) => void
function isKeep(request: { op: Operation }): request is Request<'keep'> { return request.op === 'keep' }
interface Connection {
  pending: ReadComplete[]
  current: ReadComplete[]
  reading: boolean
  dirty: boolean
  timer?: ReturnType<typeof setTimeout>
  unsubscribe: () => void
}

// Owns acceptance, command refresh policy, event invalidation and Deck visits.
// Browse remains the sole owner of paging/selection; callers express opening
// intent without publishing snapshots or coordinating completed visit counts.
export function createLibrarySynchronization(bridge: Bridge, browse: ReturnType<typeof createBrowseSession>) {
  let state: LibraryState = {
    snapshot: { revision: 0, decks: [], preferences: defaults, recents: [], session: 'Starting library…' },
    loaded: false, status: 'loading', error: '', visitAnnouncement: null
  }
  const listeners = new Set<() => void>()
  let connection: Connection | null = null
  let opening: object | null = null
  const notify = () => { for (const listener of listeners) listener() }
  const update = (patch: Partial<LibraryState>) => { state = { ...state, ...patch }; notify() }

  async function read(active: Connection) {
    active.reading = true
    while (connection === active && active.dirty) {
      active.dirty = false
      active.current = active.pending
      active.pending = []
      let accepted: Snapshot | undefined
      try {
        const snapshot = await bridge.command({ op: 'snapshot' })
        if (connection !== active) return
        // Install presentation state before reconcile notifies browse subscribers.
        // Either subscriber then observes this same accepted library snapshot.
        state = { ...state, snapshot, loaded: true, status: 'ready', error: '' }
        browse.reconcile(snapshot)
        notify()
        accepted = snapshot
      } catch (error) {
        if (connection !== active) return
        update({ status: 'error', error: error instanceof Error ? error.message : String(error) })
      }
      for (const complete of active.current) complete(accepted)
      active.current = []
    }
    active.reading = false
  }

  const invalidate = (active: Connection) => {
    active.dirty = true
    if (!active.reading) void read(active)
  }

  const refresh = (): Promise<Snapshot | undefined> => {
    const active = connection
    if (!active) return Promise.resolve(undefined)
    if (!state.loaded) update({ status: 'loading' })
    // A new demand always belongs to a read begun after that demand. Joining the
    // current read could miss a command/change that completed after it started.
    return new Promise(resolve => {
      active.pending.push(resolve)
      invalidate(active)
    })
  }

  const execute = async <K extends Operation>(request: CommandFor<K>) => {
    const active = connection
    const result = await bridge.command(request)
    let snapshot: Snapshot | undefined
    if (active && connection === active) {
      if (isKeep(request)) browse.confirmKeep(request.work, request.value)
      if (operations[request.op].refresh) snapshot = await refresh()
    }
    return { result, snapshot }
  }

  const command = async <K extends Operation>(request: CommandFor<K>): Promise<Result<K>> => (await execute(request)).result

  const open = async (id: string) => {
    const active = connection
    const intent = {}
    opening = intent
    update({ visitAnnouncement: null })
    // Browsing starts immediately. Only the snapshot read after the completed
    // view command owns this visit's count; the Home tile describes the last one.
    browse.open(id)
    try {
      const { snapshot } = await execute({ op: 'view', deck: id })
      if (connection !== active || opening !== intent || browse.getState().deck?.id !== id) return
      const visited = snapshot?.decks.find(deck => deck.id === id)
      if (visited) update({ visitAnnouncement: { deck: id, count: visited.newCount } })
    } catch (error) {
      if (connection === active && opening === intent && browse.getState().deck?.id === id) throw error
    }
  }

  const home = () => {
    opening = null
    update({ visitAnnouncement: null })
    browse.home()
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    refresh,
    command,
    open,
    home,
    dismissError: () => update({ error: '' }),
    connect(report: { error: (message: string) => void; loginError: (message: string) => void }) {
      const active: Connection = { pending: [], current: [], reading: false, dirty: false, unsubscribe: () => {} }
      connection = active
      active.unsubscribe = bridge.subscribe(event => {
        if (connection !== active) return
        if ('loginError' in event) { report.loginError(event.loginError); return }
        if ('error' in event) { report.error(event.error); return }
        // Other event families (e.g. suggestions) do not invalidate the library.
        if (!('revision' in event) || active.timer) return
        active.timer = setTimeout(() => { active.timer = undefined; invalidate(active) }, 750)
      })
      void refresh()
      return () => {
        active.unsubscribe()
        clearTimeout(active.timer)
        if (connection === active) { connection = null; opening = null; state = { ...state, visitAnnouncement: null } }
        for (const complete of [...active.current, ...active.pending]) complete(undefined)
        active.current = []; active.pending = []
      }
    }
  }
}
