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
import type { Change, Command, Snapshot } from '../src/shared/contract'

const artwork = (id: number) => ({ id, type: 'illust', title: String(id), user: { name: 'Artist' }, tags: [], image_urls: { medium: 'https://i.pximg.net/example.jpg' }, create_date: '2026-11-08T00:00:00Z', width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const page = (id: number, offset: number | null = null) => Response.json({ illusts: [artwork(id)], next_url: offset === null ? null : 'https://app-api.pixiv.net/v1/search/illust?offset=' + offset })
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

// Approved public command/query seam, with real SQLite and controlled HTTP/time.
async function library(respond: (url: URL) => Promise<Response> | Response, emit?: (event: Change) => void, sleep: (ms: number) => Promise<void> = async () => {}) {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-priority-'))
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : respond(new URL(String(input))),
    sleep,
  }, { read: () => store.backoff(), write: until => store.setBackoff(until) })
  await api.authorize('fake', 'fake')
  const crawler = new Crawler(store, api, () => {})
  const services = { store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {}, emit }
  return {
    run: (request: Command) => command(request, services),
    snapshot: () => command({ op: 'snapshot' }, services) as Promise<Snapshot>,
    close: () => { crawler.stop(); store.close(); rmSync(directory, { recursive: true, force: true }) },
  }
}

test('foreground AND counting finishes before any background Deck page is sent', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void, started!: () => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requested = new Promise<void>(resolve => { started = resolve })
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname.startsWith('/ajax/search/illustrations/')) {
      requests.push('count-illustrations'); started(); return pending
    }
    if (url.pathname.startsWith('/ajax/search/manga/')) {
      requests.push('count-manga'); return Response.json({ body: { manga: { total: 2 } } })
    }
    const word = url.searchParams.get('word')!, offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${word}-${offset}`)
    return page(offset ? 10 : word.charCodeAt(0), offset ? null : 30)
  })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    requests.length = 0
    const counting = app.run({ op: 'count-tags', request: 'foreground', tags: ['x', 'y'] })
    await requested
    t.mock.timers.tick(100)
    await flush()
    release(Response.json({ body: { illust: { total: 7 } } }))
    assert.deepEqual(await counting, { count: 9 })
    await flush()
    assert.deepEqual(requests.slice(0, 2), ['count-illustrations', 'count-manga'])
  } finally { release(Response.json({})); await flush(); app.close() }
})

test('three queued Decks collect one at a time and finish the selected Deck before starting the next', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requests: string[] = []
  const app = await library(url => {
    const word = url.searchParams.get('word')!, offset = Number(url.searchParams.get('offset'))
    requests.push(`${word}-${offset}`)
    if (word === 'a' && offset === 30) return pending
    return page(word.charCodeAt(0) + offset, offset ? null : 30)
  })
  try {
    for (const tag of ['a', 'b', 'c']) await app.run({ op: 'search', tags: [tag] })
    assert.ok((await app.snapshot()).decks.every(deck => deck.state === 'queued'))
    requests.length = 0
    t.mock.timers.tick(100); await flush()
    const collecting = (await app.snapshot()).decks
    assert.equal(collecting.filter(deck => deck.state === 'running').length, 1)
    assert.equal(collecting.filter(deck => deck.state === 'queued').length, 2)
    release(page(200, 60)); await flush()
    for (let next = 0; next < 3; next++) {
      t.mock.timers.tick(1500); await flush()
      assert.ok((await app.snapshot()).decks.filter(deck => deck.state === 'running').length <= 1)
    }
    assert.deepEqual(requests, ['a-30', 'a-60', 'b-30', 'c-30'])
    assert.ok((await app.snapshot()).decks.every(deck => deck.state === 'idle'))
  } finally { release(page(200)); await flush(); app.close() }
})

test('an already-sent collection page commits safely before a foreground first page, with no parallel HTTP', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void, active = 0, maximum = 0
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requests: string[] = []
  const app = await library(async url => {
    active++; maximum = Math.max(maximum, active)
    try {
      const word = url.searchParams.get('word')!, offset = Number(url.searchParams.get('offset'))
      requests.push(`${word}-${offset}`)
      return word === 'a' && offset === 30 ? await pending : page(word.charCodeAt(0) + offset, offset ? null : 30)
    } finally { active-- }
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['a'] }) as { deck: string }
    t.mock.timers.tick(100); await flush()
    const foreground = app.run({ op: 'search', tags: ['b'] })
    assert.equal((await app.snapshot()).decks.find(d => d.id === deck)!.waitingForSearch, true)
    release(page(200, 60)); await foreground; await flush()
    assert.equal((await app.snapshot()).decks.find(d => d.id === deck)!.count, 2)
    assert.equal((await app.snapshot()).decks.find(d => d.id === deck)!.waitingForSearch, false)
    t.mock.timers.tick(1500); await flush()
    assert.deepEqual(requests, ['a-0', 'a-30', 'b-0', 'a-60'])
    assert.equal(maximum, 1)
  } finally { release(page(200)); await flush(); app.close() }
})

test('autocomplete and every suggestion total hold collection until the complete foreground lifecycle settles', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void, finished!: () => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const done = new Promise<void>(resolve => { finished = resolve })
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname === '/v2/search/autocomplete') {
      requests.push('autocomplete'); return Response.json({ tags: [{ name: 'x' }, { name: 'y' }] })
    }
    if (url.pathname.startsWith('/ajax/')) {
      const media = url.pathname.includes('/illustrations/') ? 'illustration' : 'manga'
      const word = url.searchParams.get('word')!
      requests.push(`${media}-${word}`)
      if (media === 'illustration' && word === 'x') return pending
      return Response.json({ body: { illust: { total: 5 }, manga: { total: 1 } } })
    }
    const offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${offset}`); return page(offset + 1, offset ? null : 30)
  }, event => { if ('suggestions' in event && event.suggestions.phase === 'idle') finished() })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    await app.run({ op: 'suggest', request: 'suggestions', text: 'example' }); await flush()
    t.mock.timers.tick(5000); await flush()
    assert.deepEqual(requests, ['crawl-0', 'autocomplete', 'illustration-x'])
    release(Response.json({ body: { illust: { total: 5 } } })); await done; await flush()
    assert.deepEqual(requests, ['crawl-0', 'autocomplete', 'illustration-x', 'manga-x', 'illustration-y', 'manga-y'])
    t.mock.timers.tick(1500); await flush()
    assert.equal(requests.at(-1), 'crawl-30')
    assert.equal((await app.snapshot()).decks[0]!.count, 2)
  } finally { release(Response.json({})); await flush(); app.close() }
})

test('foreground work overtakes a background page that is still waiting for the shared pacing slot', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let pausePacing = false, release!: () => void
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname.startsWith('/ajax/')) {
      requests.push(url.pathname.includes('/illustrations/') ? 'count-illustration' : 'count-manga')
      return Response.json({ body: { illust: { total: 4 }, manga: { total: 1 } } })
    }
    const offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${offset}`); return page(offset + 1, offset ? null : 30)
  }, undefined, async ms => {
    if (pausePacing && ms !== 300) {
      pausePacing = false
      await new Promise<void>(resolve => { release = resolve })
    }
  })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    pausePacing = true
    t.mock.timers.tick(100); await flush()
    const counting = app.run({ op: 'count-tags', request: 'priority', tags: ['x'] }); await flush()
    assert.equal((await app.snapshot()).decks[0]!.waitingForSearch, true)
    t.mock.timers.tick(900); release(); await counting; await flush()
    assert.deepEqual(requests, ['crawl-0', 'count-illustration', 'count-manga', 'crawl-30'])
    assert.equal((await app.snapshot()).decks[0]!.state, 'idle')
  } finally { release?.(); await flush(); app.close() }
})

test('canceling foreground counts releases collection without sending the canceled manga lookup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname.startsWith('/ajax/')) { requests.push('count'); return pending }
    const offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${offset}`); return page(offset + 1, offset ? null : 30)
  })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    const counting = app.run({ op: 'count-tags', request: 'closed', tags: ['x'] }); await flush()
    t.mock.timers.tick(100); await flush()
    await app.run({ op: 'count-tags', request: 'closed', tags: null })
    t.mock.timers.tick(1500); await flush()
    assert.deepEqual(requests, ['crawl-0', 'count'], 'an already-sent request still owns the single HTTP slot')
    release(Response.json({ body: { illust: { total: 99 } } })); await counting; await flush()
    assert.deepEqual(requests, ['crawl-0', 'count', 'crawl-30'])
    assert.equal((await app.snapshot()).decks[0]!.state, 'idle')
  } finally { release(Response.json({})); await flush(); app.close() }
})

test('a user pause during foreground work is not cleared when lookup failure releases priority', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname.startsWith('/ajax/')) { requests.push('count'); return pending }
    const offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${offset}`); return page(offset + 1, offset ? null : 30)
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['a'] }) as { deck: string }
    const counting = app.run({ op: 'count-tags', request: 'failed', tags: ['x'] }); await flush()
    await app.run({ op: 'job', deck, action: 'pause' })
    t.mock.timers.tick(1500); await flush()
    release(new Response(null, { status: 503 })); await counting; await flush()
    t.mock.timers.tick(1500); await flush()
    assert.equal((await app.snapshot()).decks[0]!.state, 'paused')
    assert.deepEqual(requests, ['crawl-0', 'count'])
    await app.run({ op: 'job', deck, action: 'resume' })
    t.mock.timers.tick(100); await flush()
    assert.deepEqual(requests, ['crawl-0', 'count', 'crawl-30'])
    assert.equal((await app.snapshot()).decks[0]!.count, 2)
  } finally { release(Response.json({})); await flush(); app.close() }
})

test('a failed foreground lookup automatically releases an unpaused Deck at its saved offset', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let release!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const requests: string[] = []
  const app = await library(url => {
    if (url.pathname.startsWith('/ajax/')) { requests.push('count'); return pending }
    const offset = Number(url.searchParams.get('offset'))
    requests.push(`crawl-${offset}`); return page(offset + 1, offset ? null : 30)
  })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    const counting = app.run({ op: 'count-tags', request: 'failed', tags: ['x'] }); await flush()
    t.mock.timers.tick(1500); await flush()
    release(new Response(null, { status: 503 })); assert.deepEqual(await counting, { count: null }); await flush()
    t.mock.timers.tick(1500); await flush()
    assert.deepEqual(requests, ['crawl-0', 'count', 'crawl-30'])
    assert.equal((await app.snapshot()).decks[0]!.state, 'idle')
  } finally { release(Response.json({})); await flush(); app.close() }
})

test('foreground priority never bypasses a persisted account throttle', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
  let requests = 0
  const app = await library(url => {
    requests++
    return url.pathname.startsWith('/ajax/') ? new Response(null, { status: 429, headers: { 'retry-after': '3600' } }) : page(1, 30)
  })
  try {
    await app.run({ op: 'search', tags: ['a'] })
    assert.deepEqual(await app.run({ op: 'count-tags', request: 'limited', tags: ['x'] }), { count: null })
    t.mock.timers.tick(1500); await flush()
    const deck = (await app.snapshot()).decks[0]!
    assert.equal(deck.state, 'backoff')
    assert.equal(deck.failure, 'throttle')
    assert.ok(deck.retryAt! > Date.now())
    await assert.rejects(app.run({ op: 'search', tags: ['b'] }), /Pixiv rate limit/)
    assert.equal(requests, 2)
  } finally { app.close() }
})
