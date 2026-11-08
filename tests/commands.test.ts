import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command, createLibraryAdapter, type CommandServices } from '../src/backend/commands'
import type { Pixiv } from '../src/backend/pixiv'
import { defaults, operations, type LibraryOperation, type Request, type Snapshot, type Suggestion, type WorkPage } from '../src/shared/contract'

// In-memory adapter: the same declared library dispatcher used by the utility
// process, with no SQLite, HTTP or file system.
function memory() {
  const calls: string[] = []
  const page: WorkPage = { revision: 7, total: 1, offset: 0, works: [] }
  const snapshot: Snapshot = { revision: 7, decks: [], preferences: defaults, recents: ['example'], session: 'Signed in' }
  const suggestions: Suggestion[] = [{ tag: 'example', count: 12 }]
  const store = {
    revision: 7,
    decks: () => { calls.push('decks'); return snapshot.decks },
    preferences: () => { calls.push('preferences'); return defaults },
    recents: () => { calls.push('recents'); return snapshot.recents },
    setPreferences: () => { calls.push('setPreferences') },
    works: () => { calls.push('works'); return page },
    view: () => { calls.push('view') },
    filters: () => { calls.push('filters') },
    keep: () => { calls.push('keep') },
    reorder: () => { calls.push('reorder') },
    rename: () => { calls.push('rename') },
    pin: () => { calls.push('pin') },
    cover: () => { calls.push('cover') },
  }
  const api = {
    session: 'Signed in', suggest: async () => { calls.push('suggest'); return null },
    countTags: async () => { calls.push('countTags'); return { count: 12 } },
  }
  const crawler = {
    first: async () => { calls.push('first'); return 'deck-1' },
    wake: () => { calls.push('wake') },
    lifecycle: {
      open: () => { calls.push('open') },
      remove: () => { calls.push('remove') },
      act: () => { calls.push('act') },
    },
  }
  const images = {
    ledger: { retain: async (commit: () => unknown) => commit() },
    evict: async () => { calls.push('evict') },
    download: async () => { calls.push('download') },
    deletedDeck: async () => { calls.push('deletedDeck'); return null },
  }
  const services = { store, api, crawler, images, changed: () => { calls.push('changed') } } as unknown as CommandServices
  return { calls, page, snapshot, suggestions, services, adapter: createLibraryAdapter(services) }
}

test('every current library operation is declared with its owner', () => {
  const library = Object.entries(operations).filter(([, definition]) => definition.owner === 'library').map(([op]) => op).sort()
  assert.deepEqual(library, ['count-tags', 'cover-deck', 'cover-works', 'delete-deck', 'download', 'filters', 'job', 'keep', 'pin-deck', 'preferences', 'rename-deck', 'reorder', 'search', 'snapshot', 'suggest', 'view', 'works'])
  for (const definition of Object.values(operations)) assert.equal(typeof definition.validate, 'function')
})

test('the in-memory adapter routes every declared library operation and returns its declared result', async () => {
  const app = memory()
  assert.deepEqual(await app.adapter({ op: 'snapshot' }), app.snapshot)
  assert.equal(await app.adapter({ op: 'preferences', value: defaults }), null)
  assert.deepEqual(await app.adapter({ op: 'search', tags: ['example'] }), { deck: 'deck-1' })
  assert.deepEqual(await app.adapter({ op: 'suggest', request: 'test', text: 'exa' }), null)
  assert.deepEqual(await app.adapter({ op: 'count-tags', request: 'test', tags: ['example'] }), { count: 12 })
  assert.deepEqual(await app.adapter({ op: 'works', deck: '1', offset: 0, limit: 60 }), app.page)
  assert.equal(await app.adapter({ op: 'rename-deck', deck: '1', name: 'Renamed' }), null)
  assert.equal(await app.adapter({ op: 'pin-deck', deck: '1', value: true }), null)
  assert.equal(await app.adapter({ op: 'cover-deck', deck: '1', work: null }), null)
  assert.deepEqual(await app.adapter({ op: 'cover-works', deck: '1', offset: 0, limit: 12 }), app.page)
  assert.deepEqual(await app.adapter({ op: 'delete-deck', deck: '1', purge: false }), { deleted: true, cacheError: null })
  assert.equal(await app.adapter({ op: 'view', deck: '1' }), null)
  assert.equal(await app.adapter({ op: 'filters', deck: '1', sort: 'popular', adult: false, kept: false }), null)
  assert.equal(await app.adapter({ op: 'keep', work: '1', value: true }), null)
  assert.equal(await app.adapter({ op: 'reorder', deck: '1', work: '1', before: null }), null)
  assert.equal(await app.adapter({ op: 'job', deck: '1', action: 'pause' }), null)
  assert.equal(await app.adapter({ op: 'download', deck: '1', action: 'start' }), null)
  assert.deepEqual(new Set(app.calls), new Set([
    'decks', 'preferences', 'recents', 'setPreferences', 'first', 'suggest', 'countTags', 'works', 'open', 'filters',
    'keep', 'reorder', 'act', 'download', 'evict', 'changed', 'wake', 'rename', 'pin', 'cover', 'remove', 'deletedDeck'
  ]))
})

test('the adapter validates through the same declaration before routing', async () => {
  const app = memory()
  await assert.rejects(app.adapter({ op: 'keep', work: 'not-an-id', value: true }), /Invalid artwork/)
  await assert.rejects(app.adapter({ op: 'search', tags: ['two words'] }), /Enter individual tags without spaces/)
  await assert.rejects(app.adapter({ op: 'works', deck: '1', offset: -1, limit: 60 }), /Invalid page/)
  await assert.rejects(app.adapter({ op: 'unknown' } as unknown as Request<LibraryOperation>), /Unknown operation/)
  assert.deepEqual(app.calls, [])
})

test('the in-memory adapter propagates each library operation failure', async () => {
  const fail = () => { throw Error('service failed') }
  const services = {
    store: { revision: 1, decks: fail, preferences: fail, recents: fail, setPreferences: fail, works: fail, view: fail, filters: fail, keep: fail, reorder: fail, rename: fail, pin: fail, cover: fail },
    api: { session: 'Signed out', suggest: async () => fail(), countTags: async () => fail() },
    crawler: { first: async () => fail(), wake: fail, lifecycle: { open: fail, act: fail, remove: fail } },
    images: { ledger: { retain: async (commit: () => unknown) => commit() }, evict: async () => fail(), download: async () => fail() },
    changed: () => {},
  } as unknown as CommandServices
  const adapter = createLibraryAdapter(services)
  const requests: Request<LibraryOperation>[] = [
    { op: 'snapshot' }, { op: 'preferences', value: defaults }, { op: 'search', tags: ['example'] },
    { op: 'suggest', request: 'test', text: 'example' }, { op: 'works', deck: '1', offset: 0, limit: 20 },
    { op: 'count-tags', request: 'test', tags: ['example'] },
    { op: 'view', deck: '1' }, { op: 'filters', deck: '1', sort: 'popular', adult: false, kept: false },
    { op: 'keep', work: '1', value: true }, { op: 'reorder', deck: '1', work: '1', before: null },
    { op: 'job', deck: '1', action: 'pause' }, { op: 'download', deck: '1', action: 'start' },
    { op: 'rename-deck', deck: '1', name: 'Name' }, { op: 'pin-deck', deck: '1', value: true },
    { op: 'cover-deck', deck: '1', work: null }, { op: 'cover-works', deck: '1', offset: 0, limit: 12 },
    { op: 'delete-deck', deck: '1', purge: false }
  ]
  for (const request of requests) await assert.rejects(adapter(request), /service failed/)
})

test('the public command seam delegates to the declared dispatcher', async () => {
  const app = memory()
  assert.deepEqual(await command({ op: 'search', tags: ['example'] }, app.services) as { deck: string }, { deck: 'deck-1' })
  assert.deepEqual(await command({ op: 'suggest', request: 'test', text: 'exa' }, { api: { suggest: async () => null } as unknown as Pixiv }), null)
})
