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
  id, name: 'Example', tags: ['example'], count: 5, cover: null, palette: null,
  freshness: 'current', lastChecked: null, completeness: 'Complete', state: 'idle', reason: null,
  sort: 'popular', adult: false, kept: false, lastViewed: 0, newCount: 0,
  downloadState: 'idle', downloadError: null, downloaded: 0, downloadTotal: 0, ...overrides
})

const snapshot = (revision: number, target: Deck): Snapshot => ({
  revision, decks: [target], preferences: defaults, recents: [], session: 'Signed in'
})

// A page source with the backend's anchor rule: a known anchor selects the
// page that contains it, and unknown anchors leave the requested offset.
function pageSource(load: () => { works: Work[]; revision: number }) {
  const requests: BrowsePageRequest[] = []
  const source: BrowsePageSource = {
    async page(request) {
      requests.push({ ...request })
      const { works, revision } = load()
      let offset = request.offset
      if (request.anchor) {
        const found = works.findIndex(item => item.id === request.anchor)
        if (found >= 0) offset = Math.floor(found / request.limit) * request.limit
      }
      return { revision, total: works.length, offset, works: works.slice(offset, offset + request.limit) }
    }
  }
  return { requests, source }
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
