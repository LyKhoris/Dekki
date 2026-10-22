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

export interface BrowseSelection {
  work: Work
  index: number
  page: number
  instance: number
}

export interface BrowseImageDemand {
  identity: string
  work: string
  page: number
  attempt: number
  status: 'loading' | 'loaded' | 'error'
}

export interface BrowseState {
  deck: Deck | null
  decks: Deck[]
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
  selection: BrowseSelection | null
  detailTotal: number | null
  detailDirection: -1 | 0 | 1
  navigationError: string | null
  image: BrowseImageDemand | null
}

const keyOf = (deck: Deck) => [deck.id, deck.sort, Number(deck.adult), Number(deck.kept)].join(':')

function emptyState(): BrowseState {
  return {
    deck: null, decks: [], revision: 0, block: 0, pages: {}, total: 0,
    focused: { index: 0, id: null }, focusedWork: null, focusOwner: false,
    pendingFocus: null, scrollAnchor: null, reload: null, queryError: null,
    selection: null, detailTotal: null, detailDirection: 0, navigationError: null, image: null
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
  private navGeneration = 0
  private navTarget = 0
  private selectionInstance = 0
  private imageGeneration = 0
  private imageAttempt = 0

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
    const decks = snapshot.decks
    this.decks = decks
    const deck = this.deckId ? decks.find(item => item.id === this.deckId) ?? null : null
    const revision = snapshot.revision
    const key = deck ? keyOf(deck) : ''
    const deckChanged = key !== this.deckKey
    const revisionChanged = revision !== this.state.revision
    if (!deck) {
      this.deckKey = ''
      this.navGeneration++
      this.update({
        deck: null, decks, revision, block: 0, pages: {}, total: 0,
        focused: { index: 0, id: null }, pendingFocus: null,
        scrollAnchor: null, reload: null, queryError: null,
        selection: null, detailTotal: null, detailDirection: 0, navigationError: null, image: null
      })
      return
    }
    if (deckChanged) {
      this.loadGeneration++
      this.deckKey = key
      this.lastLoadedRevision = revision
      this.update({
        deck, decks, revision, block: 0, pages: {}, total: deck.count,
        focused: { index: 0, id: null },
        pendingFocus: { index: 0 }, scrollAnchor: null, reload: null, queryError: null
      })
      this.loadWindow(null)
      this.resolveSelection()
      return
    }
    if (revisionChanged) {
      this.reloadToken++
      this.deckKey = key
      this.update({ deck, decks, revision, reload: { token: this.reloadToken, revision: true } })
      this.resolveSelection()
      return
    }
    this.deckKey = key
    this.update({ deck, decks, revision })
  }

  open(deckId: string) {
    this.deckId = deckId
    const deck = this.decks.find(item => item.id === deckId) ?? null
    this.loadGeneration++
    this.deckKey = deck ? keyOf(deck) : ''
    this.lastLoadedRevision = this.state.revision
    this.navGeneration++
    this.imageAttempt = 0
    this.update({
      deck, block: 0, pages: {}, total: deck?.count ?? 0,
      focused: { index: 0, id: null }, focusedWork: null, focusOwner: false,
      pendingFocus: { index: 0 }, scrollAnchor: null, reload: null, queryError: null,
      selection: null, detailTotal: null, detailDirection: 0, navigationError: null, image: null
    })
    if (deck) this.loadWindow(null)
  }

  home() {
    this.deckId = null
    this.deckKey = ''
    this.loadGeneration++
    this.reloadToken++
    this.navGeneration++
    this.update({
      deck: null, block: 0, pages: {}, total: 0,
      focused: { index: 0, id: null }, focusOwner: false,
      pendingFocus: null, scrollAnchor: null, reload: null, queryError: null,
      selection: null, detailTotal: null, detailDirection: 0, navigationError: null, image: null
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
    const revision = this.state.reload?.revision === true
    if (this.state.reload) this.update({ reload: null })
    this.loadWindow(anchor, revision || this.state.revision !== this.lastLoadedRevision)
  }

  retry() {
    if (!this.state.deck) return
    this.update({ reload: null })
    this.loadWindow(null)
  }

  setFocusOwner(owner: boolean) {
    if (owner === this.state.focusOwner) {
      if (!owner && this.state.pendingFocus) this.update({ pendingFocus: null })
      return
    }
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
    const selection = this.state.selection
    let pages = this.state.pages
    let pagesChanged = false
    for (const [key, page] of Object.entries(pages)) {
      const local = page.works.findIndex(item => item.id === workId)
      if (local < 0) continue
      if (pages === this.state.pages) pages = { ...pages }
      pages[Number(key)] = { ...page, works: page.works.map(item => item.id === workId ? { ...item, kept: value } : item) }
      pagesChanged = true
    }
    const nextFocused = focused?.id === workId ? { ...focused, kept: value } : focused
    const nextSelection = selection?.work.id === workId ? { ...selection, work: { ...selection.work, kept: value } } : selection
    this.update({
      ...(pagesChanged ? { pages } : {}),
      focusedWork: nextFocused,
      selection: nextSelection
    })
    if (selection?.work.id === workId) this.resolveSelection()
  }

  openDetail(work: Work, index: number) {
    if (!this.state.deck) return
    this.navGeneration++
    this.navTarget = index
    this.selectionInstance++
    this.imageAttempt = 0
    this.update({
      selection: { work, index, page: 0, instance: this.selectionInstance },
      detailTotal: null, detailDirection: 0, navigationError: null,
      image: this.demand(work.id, 0)
    })
    this.resolveSelection()
  }

  closeDetail() {
    const selection = this.state.selection
    if (!selection) return
    this.navGeneration++
    this.navTarget = selection.index
    const loaded: { work: Work; index: number }[] = []
    for (const [key, page] of Object.entries(this.state.pages)) {
      page.works.forEach((work, local) => loaded.push({ work, index: Number(key) * PAGE + local }))
    }
    const origin = loaded.find(item => item.work.id === selection.work.id)
    let target = origin
    if (!target) {
      const index = Math.max(0, Math.min(Math.max(0, this.state.total - 1), selection.index))
      target = loaded.reduce<{ work: Work; index: number } | undefined>((nearest, item) => {
        if (!nearest) return item
        return Math.abs(item.index - index) < Math.abs(nearest.index - index) ? item : nearest
      }, undefined)
    }
    this.update({
      selection: null, detailTotal: null, detailDirection: 0, navigationError: null, image: null,
      pendingFocus: target ? { index: target.index, id: target.work.id } : { index: selection.index },
      focusOwner: true
    })
  }

  navigate(delta: number) {
    const selection = this.state.selection
    const deck = this.state.deck
    if (!selection || !deck) return
    const desired = Math.max(0, this.navTarget + delta)
    if (desired === this.navTarget && delta < 0) return
    const base = selection
    const steps = desired - base.index
    const token = ++this.navGeneration
    this.navTarget = desired
    this.update({ navigationError: null })
    this.track((async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          // Resolve the displayed identity before applying accumulated rapid key presses.
          const anchor = await this.source.page({ deck: deck.id, offset: base.index, limit: 1, anchor: base.work.id })
          if (token !== this.navGeneration) return
          const present = anchor.works[0]?.id === base.work.id
          const n = Math.max(0, (present ? anchor.offset : base.index) + steps - (!present && steps > 0 ? 1 : 0))
          const data = await this.source.page({ deck: deck.id, offset: n, limit: 1, revision: anchor.revision })
          if (token !== this.navGeneration) return
          const next = data.works[0]
          if (!next) {
            this.navTarget = this.state.selection?.index ?? 0
            this.update({ detailTotal: data.total })
            return
          }
          this.navTarget = data.offset
          this.update({
            detailTotal: data.total,
            detailDirection: delta > 0 ? 1 : -1,
            selection: { work: next, index: data.offset, page: 0, instance: base.instance },
            image: this.demand(next.id, 0)
          })
          return
        } catch (error) {
          if (token !== this.navGeneration) return
          if (String(error).includes('STALE_REVISION') && attempt < 2) continue
          this.navTarget = this.state.selection?.index ?? 0
          this.update({ navigationError: 'Could not load the next artwork. Try moving again.' })
          return
        }
      }
    })())
  }

  detailPage(delta: number) {
    const selection = this.state.selection
    if (!selection) return
    const page = Math.max(0, Math.min(selection.work.pages - 1, selection.page + delta))
    if (page === selection.page) return
    this.update({ selection: { ...selection, page }, image: this.demand(selection.work.id, page) })
  }

  retryImage() {
    if (!this.state.selection) return
    this.imageAttempt++
    this.update({ image: this.demand(this.state.selection.work.id, this.state.selection.page) })
  }

  imageSettled(identity: string, status: 'loaded' | 'error') {
    const image = this.state.image
    if (!image || image.identity !== identity) return
    this.update({ image: { ...image, status } })
  }

  clearNavigationError() {
    if (this.state.navigationError) this.update({ navigationError: null })
  }

  private demand(workId: string, page: number): BrowseImageDemand {
    this.imageGeneration++
    return {
      identity: `${workId}:${page}:${this.imageAttempt}:${this.imageGeneration}`,
      work: workId, page, attempt: this.imageAttempt, status: 'loading'
    }
  }

  private resolveSelection() {
    const deck = this.state.deck
    const selection = this.state.selection
    if (!deck || !selection) return
    const token = this.navGeneration
    const identity = selection.work.id
    this.track((async () => {
      try {
        const data = await this.source.page({ deck: deck.id, offset: 0, limit: 1, anchor: identity })
        if (token !== this.navGeneration) return
        const current = this.state.selection
        if (!current || current.work.id !== identity || this.navTarget !== current.index) return
        if (data.works[0]?.id === identity) {
          this.navTarget = data.offset
          this.update({
            detailTotal: data.total,
            selection: { ...current, work: data.works[0], index: data.offset }
          })
        } else {
          this.update({ detailTotal: data.total })
        }
      } catch {}
    })())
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

  private loadWindow(anchor: BrowseAnchor | null, revisionChanged = this.state.revision !== this.lastLoadedRevision) {
    const deck = this.state.deck
    if (!deck) return
    const token = ++this.loadGeneration
    const changed = revisionChanged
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
