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
