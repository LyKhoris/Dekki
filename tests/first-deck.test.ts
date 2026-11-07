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
import type { Change, Snapshot, SuggestionState } from '../src/shared/contract'

// Observe the same progressive desktop events that Search consumes.
function suggest(api: Pixiv) {
  let finish!: (state: SuggestionState) => void
  const done = new Promise<SuggestionState>(resolve => { finish = resolve })
  const emit = (event: Change) => { if ('suggestions' in event && event.suggestions.phase === 'idle') finish(event.suggestions) }
  void command({ op: 'suggest', request: 'first-deck-check', text: 'example' }, { api, emit })
  return done
}

// Approved command/query seam: real storage/crawler, fake HTTP and vault only.
async function library(response: () => Response, vault: (op: 'read' | 'write' | 'delete', value?: string) => Promise<string | null> = async () => null, token?: (init?: RequestInit) => Promise<Response>) {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-first-deck-'))
  const store = new Store(directory)
  const api = new Pixiv(vault, () => {}, {
    fetch: async (input, init) => String(input).includes('/auth/token')
      ? token ? token(init) : Response.json({ access_token: 'fake-access', refresh_token: new URLSearchParams(init?.body as URLSearchParams).get('code') || 'fake-refresh', expires_in: 3600 }) : response(),
    sleep: async () => {},
  })
  await api.authorize('fake-code', 'fake-verifier')
  const crawler = new Crawler(store, api, () => {})
  const services = () => ({ store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} })
  return {
    authorize: (code: string) => api.authorize(code, 'fake-verifier'),
    logout: () => api.logout(),
    restore: () => api.restore(),
    query: (tags: string[]) => command({ op: 'search', tags }, services()) as Promise<{ deck: string }>,
    snapshot: () => command({ op: 'snapshot' }, services()) as Promise<Snapshot>,
    close: () => { crawler.stop(); store.close(); rmSync(directory, { recursive: true, force: true }) },
  }
}

test('a malformed successful response is a plain protocol failure, preserves the library and never becomes zero results', async () => {
  const app = await library(() => new Response('<html>private upstream diagnostic</html>', { headers: { 'content-type': 'text/html' } }))
  try {
    await assert.rejects(app.query(['example']), error => {
      assert.match((error as Error).message, /Unsupported Pixiv response/)
      assert.doesNotMatch((error as Error).message, /html|private|No artworks/)
      return true
    })
    assert.equal((await app.snapshot()).decks.length, 0)
  } finally { app.close() }
})

test('unsupported-only first pages do not persist an empty Deck or masquerade as a confirmed zero result', async () => {
  const app = await library(() => Response.json({ illusts: [{ id: 91, type: 'ugoira' }], next_url: null }))
  try {
    await assert.rejects(app.query(['example']), /No supported illustrations or manga.*No Deck was saved/)
    assert.equal((await app.snapshot()).decks.length, 0)
    assert.deepEqual((await app.snapshot()).recents, [])
  } finally { app.close() }
})

test('an empty page with a continuation is a protocol failure rather than a confirmed zero-result query', async () => {
  const app = await library(() => Response.json({ illusts: [], next_url: 'https://app-api.pixiv.net/v1/search/illust?offset=30' }))
  try {
    await assert.rejects(app.query(['example']), /empty page with more results/)
    assert.equal((await app.snapshot()).decks.length, 0)
  } finally { app.close() }
})


test('logout during authorization cannot let the old exchange erase a later sign-in', async () => {
  let saved: string | null = null
  let writing!: () => void
  const started = new Promise<void>(resolve => { writing = resolve })
  let release!: () => void
  const paused = new Promise<void>(resolve => { release = resolve })
  const app = await library(() => Response.json({ illusts: [], next_url: null }), async (op, value) => {
    if (op === 'write') {
      if (value === 'old-code') { writing(); await paused }
      saved = value!
    } else if (op === 'delete') saved = null
    return op === 'read' ? saved : null
  })
  try {
    const previous = app.authorize('old-code')
    // Attach before completing the deferred request to avoid an unhandled rejection.
    const canceled = assert.rejects(previous, /canceled/)
    await started
    const logout = app.logout()
    const latest = app.authorize('latest-code')
    await new Promise(resolve => setImmediate(resolve))
    release()
    await Promise.all([canceled, logout, latest])
    assert.equal((await app.snapshot()).session, 'Signed in')
    assert.equal(saved, 'latest-code')
  } finally { release(); app.close() }
})


test('a pending session restoration cannot replace a newer successful authorization', async () => {
  let saved: string | null = 'saved-refresh'
  let requested!: () => void
  const started = new Promise<void>(resolve => { requested = resolve })
  let complete!: (response: Response) => void
  const response = new Promise<Response>(resolve => { complete = resolve })
  const app = await library(() => Response.json({ illusts: [], next_url: null }), async (op, value) => {
    if (op === 'write') saved = value!
    else if (op === 'delete') saved = null
    return op === 'read' ? saved : null
  }, async init => {
    const body = new URLSearchParams(init?.body as URLSearchParams)
    if (body.get('grant_type') === 'refresh_token') { requested(); return response }
    return Response.json({ access_token: 'fake-access', refresh_token: body.get('code'), expires_in: 3600 })
  })
  try {
    const restoring = app.restore()
    await started
    await app.authorize('latest-code')
    complete(Response.json({ access_token: 'old-access', refresh_token: 'old-refresh', expires_in: 3600 }))
    await restoring
    assert.equal(saved, 'latest-code')
    assert.equal((await app.snapshot()).session, 'Signed in')
  } finally { complete(Response.json({})); app.close() }
})

test('a failed offline startup restoration retries saved credentials automatically instead of requiring login', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-offline-session-'))
  const store = new Store(directory)
  let offline = true, refreshes = 0, deleted = false
  const api = new Pixiv(async op => { if (op === 'delete') deleted = true; return op === 'read' ? 'saved-refresh' : null }, () => {}, {
    fetch: async input => {
      if (String(input).includes('/auth/token')) {
        refreshes++
        if (offline) throw new TypeError('offline')
        return Response.json({ access_token: 'restored-access', refresh_token: 'rotated-refresh', expires_in: 3600 })
      }
      return Response.json({ illusts: [{ id: 91, type: 'illust', title: 'Example', user: { name: 'Artist' }, tags: [], image_urls: { medium: 'https://i.pximg.net/example.jpg' }, create_date: '2026-10-21T00:00:00Z', width: 100, height: 100, total_bookmarks: 2, total_view: 3, x_restrict: 0 }], next_url: null })
    }, sleep: async () => {},
  })
  const crawler = new Crawler(store, api, () => {})
  const services = { store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} }
  try {
    await assert.rejects(api.restore(), error => (error as any).kind === 'offline')
    await assert.rejects(command({ op: 'search', tags: ['example'] }, services), error => (error as any).kind === 'offline')
    offline = false
    await command({ op: 'search', tags: ['example'] }, services)
    const snapshot = await command({ op: 'snapshot' }, services) as Snapshot
    assert.equal(snapshot.session, 'Signed in'); assert.equal(snapshot.decks.length, 1)
    assert.equal(refreshes, 3); assert.equal(deleted, false)
  } finally { crawler.stop(); store.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('a search during startup shares the saved-credential exchange instead of rotating the same refresh token twice', async () => {
  let exchanges = 0, complete!: (response: Response) => void, requested!: () => void
  const started = new Promise<void>(resolve => { requested = resolve })
  const pending = new Promise<Response>(resolve => { complete = resolve })
  const api = new Pixiv(async op => op === 'read' ? 'saved-refresh' : null, () => {}, {
    fetch: async input => {
      if (String(input).includes('/auth/token')) { exchanges++; requested(); return pending }
      return Response.json({ tags: [{ name: 'example' }] })
    }, sleep: async () => {},
  })
  const startup = api.restore()
  await started
  const searching = suggest(api)
  await new Promise(resolve => setImmediate(resolve))
  complete(Response.json({ access_token: 'restored', refresh_token: 'rotated', expires_in: 3600 }))
  await startup
  assert.deepEqual((await searching).results, [{ tag: 'example', count: null }])
  assert.equal(exchanges, 1)
})

test('temporary token server failures preserve saved credentials and the shared retry deadline', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let requests = 0, deleted = false, deadline = 0
  const api = new Pixiv(async op => { if (op === 'delete') deleted = true; return op === 'read' ? 'saved' : null }, () => {}, {
    fetch: async input => {
      if (!String(input).includes('/auth/token')) return Response.json({ tags: [] })
      requests++
      if (requests === 1) return new Response('', { status: 503 })
      if (requests === 2) return new Response('', { status: 429, headers: { 'retry-after': '120' } })
      return Response.json({ access_token: 'restored', refresh_token: 'rotated', expires_in: 3600 })
    }, sleep: async () => {},
  }, { read: () => deadline, write: until => { deadline = until } })
  const search = () => suggest(api)
  assert.match((await search()).error!, /Pixiv tags aren’t available/)
  assert.match((await search()).error!, /Pixiv tags aren’t available/)
  await assert.rejects(api.restore(), error => (error as any).kind === 'throttle')
  assert.equal(requests, 2)
  assert.equal(deadline, Date.now() + 120000)
  t.mock.timers.tick(120001)
  assert.deepEqual((await search()).results, [])
  assert.equal(api.session, 'Signed in'); assert.equal(deleted, false)
})

test('a stale failed restoration cannot report a failure after a newer sign-in succeeds', async () => {
  let requested!: () => void, reject!: (error: Error) => void
  const started = new Promise<void>(resolve => { requested = resolve })
  const pending = new Promise<Response>((_, fail) => { reject = fail })
  const app = await library(() => Response.json({ illusts: [], next_url: null }), async op => op === 'read' ? 'saved' : null, async init => {
    if (new URLSearchParams(init?.body as URLSearchParams).get('grant_type') === 'refresh_token') { requested(); return pending }
    return Response.json({ access_token: 'new', refresh_token: 'new', expires_in: 3600 })
  })
  try {
    const restoring = app.restore()
    await started
    await app.authorize('new')
    reject(new Error('offline'))
    assert.equal(await restoring, false)
    assert.equal((await app.snapshot()).session, 'Signed in')
  } finally { app.close() }
})
