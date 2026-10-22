import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from '../src/backend/commands'
import { restoreSession } from '../src/backend/session'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import type { Command, Snapshot } from '../src/shared/contract'

// Approved command/query seam: real disposable SQLite, fake HTTP/vault/time.
const artwork = (id: number) => ({ id, type: 'illust', title: 'Example', user: { name: 'Artist' }, tags: [], image_urls: { medium: 'https://i.pximg.net/example.jpg', large: 'https://i.pximg.net/example.jpg' }, create_date: new Date().toISOString(), width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const page = (ids: number[], next: number | null = null) => Response.json({ illusts: ids.map(artwork), next_url: next === null ? null : 'https://app-api.pixiv.net/v1/search/illust?offset=' + next })

async function library(response: (url: URL) => Promise<Response> | Response, saved?: string) {
  const directory = saved || mkdtempSync(join(tmpdir(), 'dekki-lifecycle-'))
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : response(new URL(String(input))),
    sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const crawler = new Crawler(store, api, () => {}, () => {})
  const services = { store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} }
  return {
    directory,
    startup: () => restoreSession(services),
    run: (c: Command) => command(c, services),
    snapshot: () => command({ op: 'snapshot' }, services) as Promise<Snapshot>,
    close: (retain = false) => { crawler.stop(); store.close(); if (!retain) rmSync(directory, { recursive: true, force: true }) },
  }
}
async function until(check: () => Promise<boolean>) {
  const end = performance.now() + 5000
  while (performance.now() < end) { if (await check()) return; await new Promise(r => setTimeout(r, 20)) }
  assert.fail('observable state did not settle')
}

test('equivalent tag combinations reopen exactly one Deck and one recents entry', async () => {
  let requests = 0
  const app = await library(() => { requests++; return page([1]) })
  try {
    const first = await app.run({ op: 'search', tags: ['beta', 'alpha', 'beta'] }) as { deck: string }
    const again = await app.run({ op: 'search', tags: [' alpha ', 'beta'] }) as { deck: string }
    assert.equal(again.deck, first.deck)
    assert.equal(requests, 1, 'reopening an equivalent Deck must not fetch a second first page')
    const snapshot = await app.snapshot()
    assert.equal(snapshot.decks.length, 1)
    assert.deepEqual(snapshot.decks[0]!.tags, ['alpha', 'beta'])
    assert.equal(snapshot.decks[0]!.name, 'alpha + beta')
    assert.deepEqual(snapshot.recents, ['alpha + beta'])
  } finally { app.close() }
})

test('a genuinely new tag combination creates one Deck and records its normalized recents entry', async () => {
  const app = await library(() => page([1]))
  try {
    const first = await app.run({ op: 'search', tags: ['beta', 'alpha'] }) as { deck: string }
    const second = await app.run({ op: 'search', tags: ['gamma'] }) as { deck: string }
    assert.notEqual(first.deck, second.deck)
    const snapshot = await app.snapshot()
    assert.equal(snapshot.decks.length, 2)
    assert.deepEqual(snapshot.recents.sort(), ['alpha + beta', 'gamma'])
    assert.deepEqual(snapshot.decks.find(d => d.id === first.deck)!.tags, ['alpha', 'beta'])
  } finally { app.close() }
})

test('search remains network-free for an existing Deck and still surfaces its first page', async () => {
  let requests = 0
  const app = await library(() => { requests++; return page([1, 2]) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    assert.equal(requests, 1)
    await app.run({ op: 'search', tags: ['example'] })
    assert.equal(requests, 1)
    const works = await app.run({ op: 'works', deck, offset: 0, limit: 20 }) as { total: number }
    assert.equal(works.total, 2)
    const d = (await app.snapshot()).decks[0]!
    assert.equal(d.completeness, 'Complete')
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
  } finally { app.close() }
})
