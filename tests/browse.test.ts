import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBrowseSession, PAGE, type BrowsePageRequest, type BrowsePageSource } from '../src/renderer/browse'
import { defaults, type Deck, type Snapshot, type Work, type WorkPage } from '../src/shared/contract'

const work = (id: number, kept = false): Work => ({
  id: String(id), title: 'Work ' + id, artist: 'Artist', tags: ['example'], width: 800, height: 1200,
  bookmarks: id, views: id, date: '2024-01-01T00:00:00Z', pages: 2, adult: false, kept,
  isNew: false, palette: null
})

const deck = (id = '1', overrides: Partial<Deck> = {}): Deck => ({
  id, name: 'Example', pinned: false, coverOverride: null, tags: ['example'], count: 5, cover: null, palette: null,
  freshness: 'current', lastChecked: null, failure: null, retryAt: null, completeness: 'Complete', state: 'idle', reason: null,
  sort: 'popular', adult: false, kept: false, lastViewed: 0, newCount: 0,
  downloadState: 'idle', downloadError: null, downloaded: 0, downloadTotal: 0, ...overrides
})

const snapshot = (revision: number, target: Deck): Snapshot => ({
  revision, decks: [target], preferences: defaults, recents: [], session: 'Signed in'
})

// A page source with the backend's anchor rule: a known anchor selects the
// page that contains it, and unknown anchors leave the requested offset.
function served(request: BrowsePageRequest, works: Work[], revision: number): WorkPage {
  let offset = request.offset
  if (request.anchor) {
    const found = works.findIndex(item => item.id === request.anchor)
    if (found >= 0) offset = Math.floor(found / request.limit) * request.limit
  }
  return { revision, total: works.length, offset, works: works.slice(offset, offset + request.limit) }
}

function pageSource(load: () => { works: Work[]; revision: number }) {
  const requests: BrowsePageRequest[] = []
  const source: BrowsePageSource = {
    async page(request) {
      requests.push({ ...request })
      const { works, revision } = load()
      return served(request, works, revision)
    }
  }
  return { requests, source }
}

type PendingPage = {
  request: BrowsePageRequest
  resolve: (page: WorkPage) => void
  reject: (error: Error) => void
}

// A page source whose reads settle only when the test says so.
function controlledSource(load: () => { works: Work[]; revision: number }) {
  const requests: BrowsePageRequest[] = []
  const pending: PendingPage[] = []
  const source: BrowsePageSource = {
    page(request) {
      requests.push({ ...request })
      return new Promise((resolve, reject) => { pending.push({ request: { ...request }, resolve, reject }) })
    }
  }
  const take = (predicate: (request: BrowsePageRequest) => boolean, consume = true) => {
    const index = pending.findIndex(item => predicate(item.request))
    assert.ok(index >= 0, 'expected a pending page read')
    return consume ? pending.splice(index, 1)[0] : pending[index]
  }
  return {
    requests, pending, source,
    async respond(predicate: (request: BrowsePageRequest) => boolean) {
      const read = take(predicate)
      const { works, revision } = load()
      read.resolve(served(read.request, works, revision))
      await tick()
    },
    async fail(predicate: (request: BrowsePageRequest) => boolean, error: Error) {
      take(predicate).reject(error)
      await tick()
    },
    at: (predicate: (request: BrowsePageRequest) => boolean) => take(predicate, false)
  }
}

const tick = () => new Promise<void>(resolve => setImmediate(resolve))

async function openDetail(session: ReturnType<typeof createBrowseSession>, pages: ReturnType<typeof controlledSource>, item: Work, index: number) {
  session.openDetail(item, index)
  await tick()
  await pages.respond(request => request.limit === 1 && request.anchor === item.id)
}

test('the session keeps focus on the same Work and preserves the measured anchor when ranking changes', async () => {
  let works = [1, 2, 3, 4, 5].map(id => work(id))
  const pages = pageSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck()))
  session.open('1')
  await session.idle()
  assert.equal(session.getState().total, 5)

  session.setFocusOwner(true)
  session.focusWork(works[0], 0)
  session.focusApplied()
  session.focusWork(works[2], 2)
  works = [5, 1, 2, 3, 4].map(id => work(id))
  session.reconcile(snapshot(2, deck()))

  assert.deepEqual(session.getState().reload, { token: 1, revision: true })
  session.reload({ id: '3', top: 42 })
  await session.idle()

  const request = pages.requests.at(-1)!
  assert.equal(request.anchor, '3')
  assert.deepEqual(session.getState().scrollAnchor, { id: '3', top: 42 })
  assert.deepEqual(session.getState().focused, { index: 3, id: '3' })
  assert.deepEqual(session.getState().pendingFocus, { index: 3, id: '3' })
  assert.equal(session.getState().focusedWork?.id, '3')

  session.anchorApplied()
  assert.equal(session.getState().scrollAnchor, null)
})

test('focus falls back to the nearest valid Work when the focused Work disappears', async () => {
  let works = [1, 2, 3, 4, 5].map(id => work(id))
  const pages = pageSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck()))
  session.open('1')
  await session.idle()

  session.setFocusOwner(true)
  session.focusWork(works[4], 4)
  session.focusApplied()
  works = [1, 2, 3, 4].map(id => work(id))
  session.reconcile(snapshot(2, deck('1', { count: 4 })))
  session.reload({ id: '5', top: 12 })
  await session.idle()

  assert.equal(pages.requests.at(-1)!.anchor, '5')
  assert.deepEqual(session.getState().focused, { index: 3, id: '4' })
  assert.deepEqual(session.getState().pendingFocus, { index: 3, id: '4' })
  assert.equal(session.getState().focusedWork?.id, '4')
  assert.equal(session.getState().total, 4)
})

test('the session owns the requested page window', async () => {
  const pages = pageSource(() => ({ works: Array.from({ length: PAGE * 2 }, (_, index) => work(index + 1)), revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck('1', { count: PAGE * 2 })))
  session.open('1')
  await session.idle()

  const before = pages.requests.length
  session.setBlock(1)
  await session.idle()

  assert.equal(session.getState().block, 1)
  assert.ok(pages.requests.slice(before).some(request => request.offset === PAGE))
  assert.equal(session.getState().pages[1].works[0].id, String(PAGE + 1))
})

test('rapid navigation accumulates against the latest confirmed position and ignores out-of-order responses', async () => {
  const works = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id => work(id))
  const pages = controlledSource(() => ({ works, revision: 5 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(5, deck('1', { count: works.length })))
  session.open('1')
  await pages.respond(request => request.offset === 0 && request.limit === PAGE)
  await session.idle()

  await openDetail(session, pages, works[2], 2)
  assert.equal(session.getState().detailTotal, 10)
  assert.deepEqual(session.getState().selection, { work: works[2], index: 2, page: 0, instance: 1 })

  session.navigate(1)
  await pages.respond(request => request.limit === 1 && request.anchor === '3')
  assert.ok(pages.at(request => request.limit === 1 && !request.anchor && request.offset === 3))

  // A second press accumulates from the latest confirmed position (2), not the
  // first request's requested position (3), and invalidates its older read.
  session.navigate(1)
  await pages.respond(request => request.limit === 1 && request.anchor === '3')
  assert.ok(pages.at(request => request.limit === 1 && !request.anchor && request.offset === 4))

  await pages.respond(request => request.limit === 1 && !request.anchor && request.offset === 4)
  assert.equal(session.getState().selection?.work.id, '5')
  assert.equal(session.getState().selection?.index, 4)
  assert.equal(session.getState().detailDirection, 1)

  await pages.respond(request => request.limit === 1 && !request.anchor && request.offset === 3)
  assert.equal(session.getState().selection?.work.id, '5')
  assert.equal(session.getState().selection?.index, 4)
})

test('Detail previous and next follow the current filtered order', async () => {
  const filtered = [1, 3, 5].map(id => work(id))
  const pages = controlledSource(() => ({ works: filtered, revision: 8 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(8, deck('1', { count: 5, kept: true })))
  session.open('1')
  await pages.respond(request => request.offset === 0 && request.limit === PAGE)
  await session.idle()

  await openDetail(session, pages, filtered[1], 1)
  assert.equal(session.getState().detailTotal, 3)

  session.navigate(1)
  await pages.respond(request => request.limit === 1 && request.anchor === '3')
  await pages.respond(request => request.limit === 1 && !request.anchor && request.offset === 2)
  assert.equal(session.getState().selection?.work.id, '5')
  assert.equal(session.getState().selection?.index, 2)

  session.navigate(-1)
  await pages.respond(request => request.limit === 1 && request.anchor === '5')
  await pages.respond(request => request.limit === 1 && !request.anchor && request.offset === 1)
  assert.equal(session.getState().selection?.work.id, '3')
  assert.equal(session.getState().selection?.index, 1)
})

test('closing Detail returns focus to the displayed card, or the nearest anchor when it disappeared', async () => {
  let works = [1, 2, 3, 4, 5].map(id => work(id))
  const pages = pageSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck()))
  session.open('1')
  await session.idle()

  session.setFocusOwner(true)
  session.focusWork(works[2], 2)
  session.focusApplied()
  session.openDetail(works[2], 2)
  await session.idle()
  session.navigate(1)
  await session.idle()
  assert.equal(session.getState().selection?.work.id, '4')

  session.closeDetail()
  assert.equal(session.getState().selection, null)
  assert.deepEqual(session.getState().pendingFocus, { index: 3, id: '4' })
  assert.equal(session.getState().focusOwner, true)

  // The card displayed at close time leaves the filtered ranking before it is restored.
  session.focusWork(works[4], 4)
  session.focusApplied()
  session.openDetail(works[4], 4)
  await session.idle()
  works = [1, 2, 3, 4].map(id => work(id))
  session.reconcile(snapshot(2, deck('1', { count: 4 })))
  session.reload({ id: '5', top: 80 })
  await session.idle()
  session.closeDetail()
  await session.idle()

  assert.deepEqual(session.getState().pendingFocus, { index: 3, id: '4' })
  assert.equal(session.getState().total, 4)
})

test('closing Detail returns to the displayed Work beyond the loaded grid window', async () => {
  const works = Array.from({ length: 500 }, (_, index) => work(index + 1))
  const pages = pageSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck('1', { count: 500 })))
  session.open('1')
  await session.idle()

  session.openDetail(works[119], 119)
  await session.idle()
  session.navigate(1)
  await session.idle()
  assert.equal(session.getState().selection?.work.id, '121')

  session.closeDetail()
  await session.idle()
  const state = session.getState()
  assert.equal(state.selection, null)
  assert.deepEqual(state.pendingFocus, { index: 120, id: '121' })
  assert.ok(Object.values(state.pages).some(page => page.works.some(item => item.id === '121')))
})

test('a confirmed Keep echoes through selection, focus and loaded cards from one owner', async () => {
  let works = [1, 2, 3].map(id => work(id))
  const pages = pageSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck('1', { count: 3 })))
  session.open('1')
  await session.idle()

  session.setFocusOwner(true)
  session.focusWork(works[1], 1)
  session.focusApplied()
  session.openDetail(works[1], 1)
  await session.idle()
  const image = session.getState().image?.identity

  works = works.map(item => item.id === '2' ? { ...item, kept: true } : item)
  session.confirmKeep('2', true)
  assert.equal(session.getState().selection?.work.kept, true)
  assert.equal(session.getState().focusedWork?.kept, true)
  assert.equal(session.getState().pages[0].works[1].kept, true)
  assert.equal(session.getState().image?.identity, image)
  await session.idle()
  assert.equal(session.getState().selection?.work.kept, true)
  assert.deepEqual(session.getState().selection?.index, 1)
})

test('one snapshot reconciliation feeds the same state to Grid and Detail', async () => {
  let works = [1, 2, 3].map(id => work(id))
  const pages = controlledSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck('1', { count: 3 })))
  session.open('1')
  await pages.respond(request => request.limit === PAGE)
  await session.idle()

  session.setFocusOwner(true)
  session.focusWork(works[1], 1)
  session.focusApplied()
  await openDetail(session, pages, works[1], 1)

  works = [2, 3, 1].map(id => work(id))
  session.reconcile(snapshot(2, deck('1', { count: 3 })))
  assert.deepEqual(session.getState().reload, { token: 1, revision: true })
  assert.equal(session.getState().deck?.count, 3)
  assert.equal(session.getState().decks[0].id, '1')
  await tick()
  assert.equal(pages.pending.filter(request => request.request.limit === 1 && request.request.anchor === '2').length, 1)

  session.reload({ id: '2', top: 24 })
  await tick()
  assert.ok(pages.at(request => request.limit === PAGE && request.anchor === '2'))

  await pages.respond(request => request.limit === 1 && request.anchor === '2')
  await pages.respond(request => request.limit === PAGE && request.anchor === '2')

  const state = session.getState()
  assert.equal(state.selection?.work.id, '2')
  assert.equal(state.selection?.index, 0)
  assert.equal(state.detailTotal, 3)
  assert.deepEqual(state.focused, { index: 0, id: '2' })
  assert.deepEqual(state.pages[0].works.map(item => item.id), ['2', '3', '1'])
  assert.deepEqual(state.scrollAnchor, { id: '2', top: 24 })

  // Re-applying the same snapshot does not produce a second reconciliation.
  session.reconcile(snapshot(2, deck('1', { count: 3 })))
  assert.equal(session.getState().reload, null)
  await tick()
  assert.equal(pages.pending.length, 0)
})

test('stale revision reads retry before the existing loading error is shown', async () => {
  const works = [1, 2, 3].map(id => work(id))
  const pages = controlledSource(() => ({ works, revision: 1 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(1, deck('1', { count: 3 })))
  session.open('1')

  await pages.fail(request => request.limit === PAGE, Error('STALE_REVISION'))
  await pages.fail(request => request.limit === PAGE, Error('STALE_REVISION'))
  await pages.respond(request => request.limit === PAGE)
  await session.idle()
  assert.equal(session.getState().queryError, null)
  assert.equal(session.getState().pages[0].works.length, 3)

  session.reconcile(snapshot(2, deck('1', { count: 3 })))
  session.reload(null)
  await pages.fail(request => request.limit === PAGE, Error('STALE_REVISION'))
  await pages.fail(request => request.limit === PAGE, Error('STALE_REVISION'))
  await pages.fail(request => request.limit === PAGE, Error('STALE_REVISION'))
  assert.equal(session.getState().queryError, 'This Deck is changing. Try loading its latest view again.')
  assert.equal(session.getState().pages[0].works.length, 3)
})

test('manga page navigation is separate from Work navigation and superseded image demands cannot win', async () => {
  const pages = controlledSource(() => ({ works: [work(1), work(2)], revision: 4 }))
  const session = createBrowseSession(pages.source)
  session.reconcile(snapshot(4, deck('1', { count: 2 })))
  session.open('1')
  await pages.respond(request => request.limit === PAGE)
  await session.idle()

  await openDetail(session, pages, work(1), 0)
  const firstImage = session.getState().image!
  assert.equal(firstImage.page, 0)

  session.detailPage(1)
  const secondImage = session.getState().image!
  assert.notEqual(secondImage.identity, firstImage.identity)
  assert.equal(secondImage.page, 1)
  assert.deepEqual(session.getState().selection, { work: work(1), index: 0, page: 1, instance: 1 })

  session.imageSettled(firstImage.identity, 'loaded')
  assert.equal(session.getState().image?.status, 'loading')
  assert.equal(session.getState().image?.identity, secondImage.identity)

  session.imageSettled(secondImage.identity, 'error')
  assert.equal(session.getState().image?.status, 'error')

  session.retryImage()
  assert.equal(session.getState().image?.status, 'loading')
  assert.notEqual(session.getState().image?.identity, secondImage.identity)
})
