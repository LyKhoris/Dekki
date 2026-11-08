import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from '../src/backend/commands'
import { authorizeSession, restoreSession } from '../src/backend/session'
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
  const crawler = new Crawler(store, api, () => {})
  const services = { store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} }
  return {
    directory,
    startup: () => restoreSession(services),
    authorize: () => authorizeSession('fake', 'fake', services),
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

test('concurrent equivalent searches converge on one Deck', async () => {
  const app = await library(() => page([1]))
  try {
    const [first, second] = await Promise.all([
      app.run({ op: 'search', tags: ['beta', 'alpha'] }) as Promise<{ deck: string }>,
      app.run({ op: 'search', tags: ['alpha', 'beta'] }) as Promise<{ deck: string }>,
    ])
    assert.equal(first.deck, second.deck)
    const snapshot = await app.snapshot()
    assert.equal(snapshot.decks.length, 1)
    assert.equal(snapshot.decks[0]!.count, 1)
  } finally { app.close() }
})

test('a late equivalent search preserves a pause and unfinished coverage', async () => {
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let requests = 0
  const app = await library(async () => {
    if (++requests === 1) return page([1], 30)
    await delayed
    return page([1])
  })
  try {
    const first = app.run({ op: 'search', tags: ['beta', 'alpha'] }) as Promise<{ deck: string }>
    const late = app.run({ op: 'search', tags: ['alpha', 'beta'] }) as Promise<{ deck: string }>
    const { deck } = await first
    await app.run({ op: 'job', deck, action: 'pause' })
    const paused = (await app.snapshot()).decks[0]!
    release()
    assert.equal((await late).deck, deck)
    const current = (await app.snapshot()).decks[0]!
    assert.equal(current.state, 'paused')
    assert.equal(current.completeness, 'Indexing')
    assert.equal(current.freshness, paused.freshness)
  } finally { release(); app.close() }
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

test('a new Deck shows its first page before history finishes and resumes from the committed page offset', async () => {
  let release!: (response: Response) => void
  let started!: () => void
  const requested = new Promise<void>(resolve => { started = resolve })
  const calls: URL[] = []
  let first = true
  const app = await library(url => {
    calls.push(url)
    if (first) { first = false; return page([1, 2], 30) }
    started()
    return new Promise<Response>(resolve => { release = resolve })
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    const immediate = await app.snapshot()
    assert.equal(immediate.decks[0]!.count, 2, 'the first page is visible as soon as search returns')
    assert.notEqual(immediate.decks[0]!.state, 'idle')
    await requested
    assert.equal(calls[1]!.searchParams.get('offset'), '30')
    release(page([2, 3], null))
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    const d = (await app.snapshot()).decks[0]!
    assert.equal(d.count, 3, 'overlapping Works keep one membership')
    assert.equal(d.completeness, 'Complete')
    const works = await app.run({ op: 'works', deck, offset: 0, limit: 20 }) as { works: { id: string }[] }
    assert.deepEqual(works.works.map(w => w.id).sort(), ['1', '2', '3'])
    assert.equal(calls[0]!.searchParams.get('start_date'), '1970-01-01')
  } finally { app.close() }
})

test('a temporary failure backoff survives restart without repeating the request before its deadline', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let calls = 0
  const offsets: string[] = []
  const response = (url: URL) => {
    offsets.push(url.searchParams.get('offset')!)
    calls++
    if (calls === 1) return page([1], 30)
    if (calls === 2) throw new TypeError('offline')
    if (calls === 3) return page([1])
    return page([2])
  }
  let app = await library(response)
  try {
    await app.run({ op: 'search', tags: ['example'] })
    await until(async () => (await app.snapshot()).decks[0]!.state === 'backoff')
    const directory = app.directory
    app.close(true)
    app = await library(response, directory)
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 1700))
    assert.equal(calls, 2, 'the persisted deadline blocks both startup catch-up and the history retry')
    t.mock.timers.tick(120000)
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    assert.equal(calls, 4)
    assert.deepEqual(offsets, ['0', '30', '0', '30'], 'history resumes from the committed checkpoint')
    assert.equal((await app.snapshot()).decks[0]!.count, 2)
  } finally { app.close() }
})

test('opening a Deck after Resume cannot restore an overridden local retry delay', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let recovering = false
  const app = await library(url => {
    if (url.searchParams.get('start_date') !== '1970-01-01') return page([1])
    if (url.searchParams.get('offset') === '0') return page([1], 30)
    return recovering ? page([2]) : new Response('', { status: 503 })
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.state === 'backoff')
    assert.ok((await app.snapshot()).decks[0]!.retryAt! > Date.now())
    recovering = true
    await app.run({ op: 'job', deck, action: 'resume' })
    await app.run({ op: 'view', deck })
    // The frozen clock never reaches the obsolete retry deadline. Both catch-up
    // and saved history must nevertheless finish after explicit intervention.
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    const current = (await app.snapshot()).decks[0]!
    assert.equal(current.count, 2)
    assert.equal(current.completeness, 'Complete')
    assert.equal(current.retryAt, null)
    assert.equal(current.failure, null)
  } finally { app.close() }
})

test('authorization resumes login-blocked Decks without losing their checkpoint', async () => {
  let calls = 0
  const app = await library(() => {
    calls++
    if (calls === 1) return page([1], 30)
    if (calls === 2) return new Response('', { status: 401 })
    return page([2])
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await until(async () => (await app.snapshot()).decks[0]!.state === 'needs-login')
    const blocked = (await app.snapshot()).decks[0]!
    assert.equal(blocked.count, 1)
    assert.equal(blocked.completeness, 'Indexing')
    assert.match(blocked.reason || '', /sign in/i)
    await app.authorize()
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    const recovered = (await app.snapshot()).decks[0]!
    assert.equal(recovered.id, deck)
    assert.equal(recovered.count, 2)
    assert.equal(recovered.completeness, 'Complete')
    assert.equal(recovered.reason, null)
  } finally { app.close() }
})

test('startup queues a Deck left running and turns its checking freshness stale', async () => {
  let started!: () => void
  const requested = new Promise<void>(resolve => { started = resolve })
  let release: ((response: Response) => void) | undefined
  let calls = 0
  let app = await library(() => {
    calls++
    if (calls === 1) return page([1], 30)
    started()
    return new Promise<Response>(resolve => { release = resolve })
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'view', deck })
    await requested
    await until(async () => {
      const d = (await app.snapshot()).decks[0]!
      return d.state === 'running' && d.freshness === 'checking'
    })
    const directory = app.directory
    app.close(true)
    app = await library(() => page([2]), directory)
    const restarted = (await app.snapshot()).decks[0]!
    assert.equal(restarted.state, 'queued')
    assert.equal(restarted.freshness, 'stale')
    assert.equal(restarted.count, 1)
    assert.equal(restarted.completeness, 'Indexing')
  } finally {
    release?.(page([2]))
    app.close()
  }
})

test('repeated opens use the previous visit as the cutoff without double-counting new arrivals', async () => {
  let calls = 0
  const app = await library(() => {
    calls++
    if (calls === 1) return page([1])
    return page([1, 2])
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    assert.equal((await app.snapshot()).decks[0]!.newCount, 0, 'a first visit has no earlier cutoff')
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.newCount === 1)
    let works = await app.run({ op: 'works', deck, offset: 0, limit: 20 }) as { works: { id: string; isNew: boolean }[] }
    assert.deepEqual(works.works.filter(w => w.isNew).map(w => w.id), ['2'])
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.state === 'idle')
    const d = (await app.snapshot()).decks[0]!
    assert.equal(d.newCount, 0, 'reopening without arrivals does not repeat the previous count')
    works = await app.run({ op: 'works', deck, offset: 0, limit: 20 }) as { works: { id: string; isNew: boolean }[] }
    assert.deepEqual(works.works.filter(w => w.isNew).map(w => w.id), [])
    assert.equal((await app.snapshot()).decks[0]!.count, 2)
  } finally { app.close() }
})
