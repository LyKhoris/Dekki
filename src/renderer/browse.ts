import type { Deck, Snapshot, Work, WorkPage } from '../shared/contract'

// The browse session is the single owner of browse view state. It has no React,
// Electron, DOM or layout dependency: projections measure and animate, and send
// their intents here.
export const PAGE = 60

export interface BrowsePageRequest {
  deck: string
  offset: number
  limit: number
  revision?: number
  anchor?: string
}

// The renderer passes the existing works command through this seam. Tests pass
// a fake page source.
export interface BrowsePageSource {
  page(request: BrowsePageRequest): Promise<WorkPage>
}

export interface BrowseFocus {
  index: number
  id: string | null
}

export interface BrowseFocusTarget {
  index: number
  id?: string
}

export interface BrowseAnchor {
  id: string
  top: number
}

export interface BrowseReload {
  token: number
  revision: boolean
}

export interface BrowseState {
  deck: Deck | null
  revision: number
  block: number
  pages: Record<number, WorkPage>
  total: number
  focused: BrowseFocus
  focusedWork: Work | null
  focusOwner: boolean
  pendingFocus: BrowseFocusTarget | null
  scrollAnchor: BrowseAnchor | null
  reload: BrowseReload | null
  queryError: string | null
}

const keyOf = (deck: Deck) => [deck.id, deck.sort, Number(deck.adult), Number(deck.kept)].join(':')

function emptyState(): BrowseState {
  return {
    deck: null, revision: 0, block: 0, pages: {}, total: 0,
    focused: { index: 0, id: null }, focusedWork: null, focusOwner: false,
    pendingFocus: null, scrollAnchor: null, reload: null, queryError: null
  }
}

export class BrowseSession {
  private state = emptyState()
  private listeners = new Set<() => void>()
  private pending = new Set<Promise<void>>()
  private decks: Deck[] = []
  private deckId: string | null = null
  private deckKey = ''
  private lastLoadedRevision = 0
  private loadGeneration = 0
  private reloadToken = 0

  constructor(private readonly source: BrowsePageSource) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getState = () => this.state

  private update(patch: Partial<BrowseState>) {
    let changed = false
    for (const key of Object.keys(patch) as (keyof BrowseState)[]) {
      if (this.state[key] !== patch[key]) { changed = true; break }
    }
    if (!changed) return
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  private track(promise: Promise<void>) {
    const tracked = promise.then(
      () => { this.pending.delete(tracked) },
      () => { this.pending.delete(tracked) }
    )
    this.pending.add(tracked)
  }

  // Test and lifecycle seam: resolves once every page read started so far has
  // settled. Production projections ignore it.
  async idle() {
    while (this.pending.size) await Promise.all([...this.pending])
  }

  // Applies one snapshot to browse state. A revision change requests a view
  // measurement before reloading; a Deck/filter change starts a fresh window.
  reconcile(snapshot: Snapshot) {
    this.decks = snapshot.decks
    const deck = this.deckId ? snapshot.decks.find(item => item.id === this.deckId) ?? null : null
    const revision = snapshot.revision
    const key = deck ? keyOf(deck) : ''
    const deckChanged = key !== this.deckKey
    const revisionChanged = revision !== this.state.revision
    if (!deck) {
      this.deckKey = ''
      this.update({
        deck: null, revision, block: 0, pages: {}, total: 0,
        focused: { index: 0, id: null }, focusedWork: null, pendingFocus: null,
        scrollAnchor: null, reload: null, queryError: null
      })
      return
    }
    if (deckChanged) {
      this.loadGeneration++
      this.deckKey = key
      this.lastLoadedRevision = revision
      this.update({
        deck, revision, block: 0, pages: {}, total: deck.count,
        focused: { index: 0, id: null }, focusedWork: null,
        pendingFocus: { index: 0 }, scrollAnchor: null, reload: null, queryError: null
      })
      this.loadWindow(null)
      return
    }
    if (revisionChanged) {
      this.reloadToken++
      this.deckKey = key
      this.update({ deck, revision, reload: { token: this.reloadToken, revision: true } })
      return
    }
    this.deckKey = key
    this.update({ deck, revision })
  }

  open(deckId: string) {
    this.deckId = deckId
    const deck = this.decks.find(item => item.id === deckId) ?? null
    this.loadGeneration++
    this.deckKey = deck ? keyOf(deck) : ''
    this.lastLoadedRevision = this.state.revision
    this.update({
      deck, block: 0, pages: {}, total: deck?.count ?? 0,
      focused: { index: 0, id: null }, focusedWork: null, focusOwner: false,
      pendingFocus: { index: 0 }, scrollAnchor: null, reload: null, queryError: null
    })
    if (deck) this.loadWindow(null)
  }

  home() {
    this.deckId = null
    this.deckKey = ''
    this.loadGeneration++
    this.reloadToken++
    this.update({
      deck: null, block: 0, pages: {}, total: 0,
      focused: { index: 0, id: null }, focusedWork: null, focusOwner: false,
      pendingFocus: null, scrollAnchor: null, reload: null, queryError: null
    })
  }

  setBlock(block: number) {
    if (block === this.state.block) return
    this.update({ block })
    if (this.state.deck) this.loadWindow(null)
  }

  // The Grid measured the top visible card for a revision refresh. Only this
  // session decides whether the measurement is used and when it is released.
  reload(anchor: BrowseAnchor | null) {
    if (!this.state.deck) return
    if (this.state.reload) this.update({ reload: null })
    this.loadWindow(anchor)
  }

  retry() {
    if (!this.state.deck) return
    this.update({ reload: null })
    this.loadWindow(null)
  }

  setFocusOwner(owner: boolean) {
    if (owner === this.state.focusOwner) return
    this.update({ focusOwner: owner, ...(owner ? {} : { pendingFocus: null }) })
  }

  focusWork(work: Work, index: number) {
    const pendingFocus = this.state.pendingFocus
    const applied = !!pendingFocus && (pendingFocus.id === work.id || pendingFocus.index === index)
    this.update({
      focused: { index, id: work.id }, focusedWork: work, focusOwner: true,
      ...(applied ? { pendingFocus: null } : {})
    })
  }

  moveFocus(index: number) {
    if (!this.state.total) return
    const next = Math.max(0, Math.min(this.state.total - 1, index))
    this.update({
      focused: { index: next, id: this.state.focused.id },
      pendingFocus: { index: next }, focusOwner: true
    })
  }

  focusApplied() {
    if (this.state.pendingFocus) this.update({ pendingFocus: null })
  }

  // Keep is echoed only after the command is confirmed; views must not keep a
  // second copy of the Work.
  confirmKeep(workId: string, value: boolean) {
    const focused = this.state.focusedWork
    if (focused?.id === workId) this.update({ focusedWork: { ...focused, kept: value } })
  }

  anchorApplied() {
    if (this.state.scrollAnchor) this.update({ scrollAnchor: null })
  }

  async neighbour(index: number, direction: number) {
    const deck = this.state.deck
    if (!deck) return null
    const page = await this.source.page({ deck: deck.id, offset: direction > 0 ? index + 2 : index - 1, limit: 1 })
    return page.works[0]?.id ?? null
  }

  private loadWindow(anchor: BrowseAnchor | null) {
    const deck = this.state.deck
    if (!deck) return
    const token = ++this.loadGeneration
    const changed = this.state.revision !== this.lastLoadedRevision
    this.lastLoadedRevision = this.state.revision
    const identity = changed && this.state.focusOwner && !this.state.pendingFocus ? this.state.focused.id : null
    const block = this.state.block
    const focusIndex = this.state.focused.index
    const current = () => token === this.loadGeneration
    this.track((async () => {
      // A revision race invalidates the whole window. Retry reads only, at most twice.
      for (let attempt = 0; attempt < 3 && current(); attempt++) {
        try {
          const first = await this.source.page({
            deck: deck.id, offset: block * PAGE, limit: PAGE,
            ...((identity || anchor) ? { anchor: identity || anchor!.id } : {})
          })
          if (!current()) return
          const base = Math.floor(first.offset / PAGE)
          const entries: [number, WorkPage][] = [[base, first]]
          for (const n of [base - 1, base + 1]) {
            if (n < 0 || n * PAGE >= first.total) continue
            const result = await this.source.page({ deck: deck.id, offset: n * PAGE, limit: PAGE, revision: first.revision })
            if (!current()) return
            entries.push([n, result])
          }
          if (!current()) return
          let focused = this.state.focused
          let focusedWork = this.state.focusedWork
          let pendingFocus = this.state.pendingFocus
          if (identity) {
            const local = first.works.findIndex(item => item.id === identity)
            if (local >= 0) {
              const index = first.offset + local
              focused = { index, id: identity }
              focusedWork = first.works[local]
              pendingFocus = { index, id: identity }
            } else {
              // The Work left the filtered ranking. Land on the nearest valid
              // position, choosing a loaded identity when one exists.
              const target = Math.min(focusIndex, Math.max(0, first.total - 1))
              let nearest: { work: Work; index: number; distance: number } | null = null
              for (const [n, page] of entries) {
                for (let localIndex = 0; localIndex < page.works.length; localIndex++) {
                  const index = n * PAGE + localIndex
                  if (index >= first.total) continue
                  const distance = Math.abs(index - target)
                  if (!nearest || distance < nearest.distance) nearest = { work: page.works[localIndex], index, distance }
                }
              }
              focused = nearest ? { index: target, id: nearest.work.id } : { index: target, id: null }
              focusedWork = nearest?.work ?? null
              pendingFocus = nearest ? { index: target, id: nearest.work.id } : { index: target }
            }
          }
          this.update({
            pages: Object.fromEntries(entries), total: first.total, queryError: null,
            ...(anchor ? { scrollAnchor: anchor } : {}),
            ...(identity ? { focused, focusedWork, pendingFocus } : {})
          })
          return
        } catch (error) {
          if (!current()) return
          const stale = String(error).includes('STALE_REVISION')
          if (stale && attempt < 2) continue
          this.update({
            queryError: stale
              ? 'This Deck is changing. Try loading its latest view again.'
              : 'Could not load this Deck. Your artwork and saved order are unchanged.'
          })
          return
        }
      }
    })())
  }
}

export function createBrowseSession(source: BrowsePageSource) {
  return new BrowseSession(source)
}
