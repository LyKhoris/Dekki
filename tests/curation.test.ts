import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import type { Command, Snapshot, WorkPage } from '../src/shared/contract'

// Approved public command/query seam: real disposable SQLite, fake HTTP/vault/time.
const art = (id: number, bookmarks: number, adult = false) => ({ id, type: 'illust', title: String(id), user: { name: 'Artist' }, tags: [], image_urls: { medium: 'https://i.pximg.net/example.jpg', large: 'https://i.pximg.net/example.jpg' }, create_date: `2024-01-${String(id).padStart(2, '0')}T00:00:00Z`, width: 100, height: 200, total_bookmarks: bookmarks, total_view: 100 - id, x_restrict: Number(adult) })
async function library(response: () => unknown[], saved?: string) {
  const directory = saved || mkdtempSync(join(tmpdir(), 'dekki-curation-'))
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, { fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : Response.json({ illusts: response(), next_url: null }), sleep: async () => {} })
  await api.authorize('fake', 'fake')
  const crawler = new Crawler(store, api, () => {}, () => {})
  const services = { store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} }
  const run = (c: Command) => command(c, services)
  return { directory, run, snapshot: () => run({ op: 'snapshot' }) as Promise<Snapshot>, works: (deck: string) => run({ op: 'works', deck, offset: 0, limit: 200 }) as Promise<WorkPage>, close: (retain = false) => { crawler.stop(); store.close(); if (!retain) rmSync(directory, { recursive: true, force: true }) } }
}

test('selecting Custom preserves the previous ranked order and appends later arrivals after reopen', async () => {
  let response = [art(1, 10), art(2, 30), art(3, 20)]
  let app = await library(() => response)
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['2', '3', '1'])
    await app.run({ op: 'filters', deck, sort: 'custom', adult: false, kept: false })
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['2', '3', '1'])
    const directory = app.directory; app.close(true); app = await library(() => response, directory)
    response = [art(4, 99), ...response]
    await app.run({ op: 'search', tags: ['example'] })
    const until = performance.now() + 5000
    while ((await app.works(deck)).total < 4 && performance.now() < until) await new Promise(r => setTimeout(r, 10))
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['2', '3', '1', '4'])
    assert.equal((await app.snapshot()).decks[0]!.sort, 'custom')
  } finally { app.close() }
})

test('remembered sorts and SFW/Keep filters remain deterministic and Keep is shared across reopened Decks', async () => {
  let app = await library(() => [art(4, 20), art(3, 90, true), art(2, 20), art(1, 10)])
  try {
    const first = (await app.run({ op: 'search', tags: ['first'] }) as { deck: string }).deck
    const second = (await app.run({ op: 'search', tags: ['second'] }) as { deck: string }).deck
    assert.deepEqual((await app.works(first)).works.map(w => w.id), ['2', '4', '1'])
    await app.run({ op: 'filters', deck: first, sort: 'newest', adult: false, kept: false })
    assert.deepEqual((await app.works(first)).works.map(w => w.id), ['4', '2', '1'])
    await app.run({ op: 'filters', deck: first, sort: 'oldest', adult: false, kept: false })
    assert.deepEqual((await app.works(first)).works.map(w => w.id), ['1', '2', '4'])
    await app.run({ op: 'filters', deck: first, sort: 'views', adult: true, kept: false })
    assert.deepEqual((await app.works(first)).works.map(w => w.id), ['1', '2', '3', '4'])
    await app.run({ op: 'keep', work: '3', value: true })
    await app.run({ op: 'filters', deck: second, sort: 'popular', adult: false, kept: true })
    assert.equal((await app.works(second)).total, 0)
    await app.run({ op: 'filters', deck: second, sort: 'newest', adult: true, kept: true })
    assert.deepEqual((await app.works(second)).works.map(w => [w.id, w.kept]), [['3', true]])
    const directory = app.directory; app.close(true); app = await library(() => [], directory)
    const reopened = (await app.snapshot()).decks.find(d => d.id === second)!
    assert.deepEqual([reopened.sort, reopened.adult, reopened.kept], ['newest', true, true])
    assert.deepEqual((await app.works(second)).works.map(w => [w.id, w.kept]), [['3', true]])
    assert.equal((await app.works(first)).works.find(w => w.id === '3')!.kept, true)
    await app.run({ op: 'keep', work: '3', value: false })
    assert.equal((await app.works(second)).total, 0)
  } finally { app.close() }
})

test('reorder switches into Custom, retains hidden relative order and rejects unrelated membership without mutation', async () => {
  const app = await library(() => [art(1, 10), art(2, 30, true), art(3, 20)])
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'reorder', deck, work: '1', before: '3' })
    assert.equal((await app.snapshot()).decks[0]!.sort, 'custom')
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['1', '3'])
    await app.run({ op: 'filters', deck, sort: 'custom', adult: true, kept: false })
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['2', '1', '3'])
    await app.run({ op: 'reorder', deck, work: '2', before: null })
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['1', '3', '2'])
    await assert.rejects(app.run({ op: 'reorder', deck, work: '99', before: '1' }), /not in this Deck/)
    assert.deepEqual((await app.works(deck)).works.map(w => w.id), ['1', '3', '2'])
  } finally { app.close() }
})

test('window queries anchor identities in the current rank and reject stale revision continuation', async () => {
  const app = await library(() => [art(1, 10), art(2, 30), art(3, 20)])
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    const initial = await app.run({ op: 'works', deck, offset: 0, limit: 1 }) as WorkPage
    assert.equal(initial.works[0]!.id, '2')
    await app.run({ op: 'filters', deck, sort: 'oldest', adult: false, kept: false })
    await assert.rejects(app.run({ op: 'works', deck, offset: 1, limit: 1, revision: initial.revision }), /STALE_REVISION/)
    const anchored = await app.run({ op: 'works', deck, offset: 0, limit: 1, anchor: '2' }) as WorkPage
    assert.equal(anchored.offset, 1)
    assert.equal(anchored.works[0]!.id, '2')
    const next = await app.run({ op: 'works', deck, offset: anchored.offset + 1, limit: 1, revision: anchored.revision }) as WorkPage
    assert.equal(next.works[0]!.id, '3')
  } finally { app.close() }
})
