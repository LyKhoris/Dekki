import { test } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLibraryAdapter, imageRequest } from '../src/backend/commands'
import { restoreSession, authorizeSession } from '../src/backend/session'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import { DeckLifecycle } from '../src/backend/lifecycle'
import { defaults } from '../src/shared/contract'

const work = (id: number) => ({ id, type: 'illust', title: String(id), user: { name: 'Artist' }, tags: [{ name: 'レゼ(チェンソーマン)' }], image_urls: { medium: `https://i.pximg.net/${id}_thumb.jpg`, large: `https://i.pximg.net/${id}_full.jpg` }, meta_single_page: { original_image_url: `https://i.pximg.net/${id}_original.jpg` }, create_date: '2026-10-01T00:00:00Z', width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const page = (ids: number[], next: number | null = null) => Response.json({ illusts: ids.map(work), next_url: next === null ? null : `https://app-api.pixiv.net/v1/search/illust?offset=${next}` })
const preferences = { ...defaults, reducedMotion: true, defaultSort: 'oldest' as const }
const oldDeck = '11111111-1111-4111-8111-111111111111'

// An older persisted library is external input. SQL only constructs that input;
// all upgrade assertions use the production command/query and image boundaries.
function narrowLibrary(policy: { state?: string; retry?: number; deckRetry?: number | null; accountBackoff?: number } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-coverage-upgrade-'))
  const db = new Database(join(directory, 'library-v1.sqlite'))
  db.exec(readFileSync(join(process.cwd(), 'tests/fixtures/narrow-library-v7.sql'), 'utf8'))
  db.prepare('INSERT INTO preferences VALUES (?,?)').run('app', JSON.stringify(preferences))
  db.prepare('INSERT INTO recents VALUES (?,?)').run('レゼ', 50)
  db.prepare(`INSERT INTO decks(id,identity,name,tags,sort,adult,kept,last_viewed,visit_cutoff,pinned,cover_override,completeness,state,freshness,last_checked)
    VALUES ('11111111-1111-4111-8111-111111111111','["レゼ"]','My Reze','["レゼ"]','custom',1,1,200,100,1,NULL,'Complete','idle','current',300)`).run()
  for (const [id, firstSeen, position] of [[1, 90, 1], [2, 150, 0]]) {
    db.prepare('INSERT INTO works VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(String(id), String(id), 'Artist', '["レゼ"]', 100, 100, id, 100, '2026-10-01T00:00:00Z', 1, 0, 'rgb(1 2 3)')
    db.prepare('INSERT INTO pages VALUES (?,?,?,?,?)').run(String(id), 0, `https://i.pximg.net/${id}_thumb.jpg`, `https://i.pximg.net/${id}_full.jpg`, `https://i.pximg.net/${id}_original.jpg`)
    db.prepare('INSERT INTO membership VALUES (?,?,?,?)').run('11111111-1111-4111-8111-111111111111', String(id), firstSeen, position)
    db.prepare('INSERT INTO keeps VALUES (?)').run(String(id))
  }
  db.prepare("UPDATE decks SET cover_override='1' WHERE id='11111111-1111-4111-8111-111111111111'").run()
  // Every old coverage claim must be discarded, including old cap gaps.
  for (const [index, status] of ['done', 'split', 'unresolved', 'pending'].entries()) {
    db.prepare('INSERT INTO windows(id,deck,start,end,offset,status,reason,kind) VALUES (?,?,?,?,?,?,?,?)')
      .run('old-' + index, '11111111-1111-4111-8111-111111111111', '2026-10-01', '2026-10-01', 4980, status, 'Old narrow coverage', index === 3 ? 'catchup' : 'history')
  }
  mkdirSync(join(directory, 'cache'))
  const cached = join(directory, 'cache', 'saved-original.jpg')
  writeFileSync(cached, 'saved artwork bytes')
  db.prepare('INSERT INTO cache(work,page,kind,file,size,used,source) VALUES (?,?,?,?,?,?,?)')
    .run('1', 0, 'original', 'saved-original.jpg', 19, 100, 'https://i.pximg.net/1_original.jpg')
  if (policy.state) db.prepare("UPDATE decks SET state=?,reason='Existing recovery message',failure=?,retry_at=?").run(policy.state, policy.state === 'backoff' ? 'offline' : null, policy.deckRetry === undefined ? policy.retry ?? null : policy.deckRetry)
  if (policy.retry) db.prepare("UPDATE windows SET retry_at=?,attempts=3 WHERE status='pending'").run(policy.retry)
  if (policy.accountBackoff) db.prepare('UPDATE account_backoff SET until=?').run(policy.accountBackoff)
  db.close()
  return directory
}

async function library(directory: string, respond: (url: URL) => Response | Promise<Response>) {
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : respond(new URL(String(input))),
    sleep: async () => {},
  }, { read: () => store.backoff(), write: until => store.setBackoff(until) })
  await api.authorize('fake', 'fake')
  const images = new Images(store, join(directory, 'cache'), () => {}, { fetch: async () => { throw Error('Images offline') }, unlink, palette: async () => '' })
  const crawler = new Crawler(store, api, () => {}, new DeckLifecycle(store, () => {}, images.ledger))
  const services = { store, api, crawler, images, changed: () => {} }
  const run = createLibraryAdapter(services)
  return { run, startup: () => restoreSession(services), authorize: () => authorizeSession('fake', 'fake', services),
    image: () => imageRequest({ work: '1', page: 0, kind: 'original' }, services),
    close: async () => { crawler.stop(); images.stop(); while (!crawler.idle || !images.idle) await new Promise(r => setTimeout(r, 5)); store.close() } }
}

async function until(check: () => Promise<boolean>) {
  const end = performance.now() + 7000
  while (performance.now() < end) { if (await check()) return; await new Promise(r => setTimeout(r, 20)) }
  assert.fail('Observable upgrade state did not settle')
}

test('a persisted narrow Deck re-enumerates full history in place, retaining curation, visits, settings and cached art', async () => {
  const directory = narrowLibrary()
  const requests: URL[] = []
  const app = await library(directory, url => { requests.push(url); return page([1, 2, 3]) })
  try {
    const initial = await app.run<'snapshot'>({ op: 'snapshot' })
    assert.equal(initial.decks[0]!.completeness, 'Indexing', 'old Finished cannot establish corrected coverage')
    assert.equal(initial.decks[0]!.state, 'queued')
    assert.equal(initial.decks[0]!.lastChecked, null)
    assert.deepEqual(initial.preferences, preferences)
    assert.deepEqual(initial.recents, ['レゼ'])
    assert.deepEqual([initial.decks[0]!.id, initial.decks[0]!.name, initial.decks[0]!.pinned, initial.decks[0]!.coverOverride, initial.decks[0]!.lastViewed], ['11111111-1111-4111-8111-111111111111', 'My Reze', true, '1', 200])
    assert.deepEqual([initial.decks[0]!.sort, initial.decks[0]!.adult, initial.decks[0]!.kept], ['custom', true, true])
    assert.equal(readFileSync(await app.image(), 'utf8'), 'saved artwork bytes')
    await app.run<'job'>({ op: 'job', deck: '11111111-1111-4111-8111-111111111111', action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    const d = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(d.completeness, 'Complete', 'old unresolved coverage cannot keep corrected exhaustion Partial')
    assert.equal(d.count, 3)
    assert.equal(d.newCount, 2, 'existing first-seen timestamps remain intact')
    assert.deepEqual(requests.map(url => [url.searchParams.get('start_date'), url.searchParams.get('offset')]), [['1970-01-01', '0']])
    assert.deepEqual((await app.run<'works'>({ op: 'works', deck: '11111111-1111-4111-8111-111111111111', offset: 0, limit: 20 })).works.map(w => [w.id, w.kept, w.isNew]), [['2', true, true], ['1', true, false]])
    await app.run<'filters'>({ op: 'filters', deck: '11111111-1111-4111-8111-111111111111', sort: 'custom', adult: true, kept: false })
    assert.deepEqual((await app.run<'works'>({ op: 'works', deck: '11111111-1111-4111-8111-111111111111', offset: 0, limit: 20 })).works.map(w => w.id), ['2', '1', '3'], 'new members append to Custom order')
    assert.equal(readFileSync(await app.image(), 'utf8'), 'saved artwork bytes')
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('upgrading during backoff retains the existing local deadline even when startup queues catch-up', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const deadline = Date.now() + 60000
  const directory = narrowLibrary({ state: 'backoff', retry: deadline })
  let requests = 0
  const app = await library(directory, () => { requests++; return page([1, 2, 3]) })
  try {
    const before = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(before.state, 'backoff')
    assert.equal(before.retryAt, deadline)
    assert.equal(before.reason, 'Existing recovery message')
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    assert.equal(requests, 0, 'startup catch-up must not bypass the persisted local retry deadline')
    t.mock.timers.tick(60001)
    await app.run<'search'>({ op: 'search', tags: ['レゼ'] })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count, 3)
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('startup also respects a legacy retry deadline recorded only on the narrow pending window', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const directory = narrowLibrary({ state: 'backoff', retry: Date.now() + 60000, deckRetry: null })
  let requests = 0
  const app = await library(directory, () => { requests++; return page([1, 2]) })
  try {
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    assert.equal(requests, 0, 'old window-only backoff must also gate startup catch-up')
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('an interrupted correction resumes its saved page after restart, preserves an explicit pause and never repeats the upgrade', async () => {
  const directory = narrowLibrary()
  let app = await library(directory, () => page([1, 2, 3], 30))
  const requests: URL[] = []
  try {
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count === 3)
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'pause' })
    await app.close()
    app = await library(directory, url => {
      requests.push(url)
      return page(url.searchParams.get('start_date') === '1970-01-01' ? [3, 4] : [2, 3])
    })
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state, 'paused')
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    assert.equal(requests.length, 0, 'startup respects the persisted pause')
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.deepEqual(requests.filter(url => url.searchParams.get('start_date') === '1970-01-01').map(url => url.searchParams.get('offset')), ['30'])
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count, 4)
    await app.close()
    requests.length = 0
    app = await library(directory, url => { requests.push(url); return page([1, 2, 3, 4]) })
    const finished = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(finished.completeness, 'Complete')
    assert.equal(finished.state, 'idle')
    await app.startup()
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.equal(requests.length, 1)
    assert.notEqual(requests[0]!.searchParams.get('start_date'), '1970-01-01', 'a completed upgrade only catches up on subsequent launches')
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count, 4)
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('a login-blocked old Deck retains its recovery state and only corrects coverage after authorization', async () => {
  const directory = narrowLibrary({ state: 'needs-login' })
  const requests: URL[] = []
  const app = await library(directory, url => { requests.push(url); return page([1, 2, 3]) })
  try {
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    const blocked = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(blocked.state, 'needs-login')
    assert.equal(blocked.completeness, 'Indexing')
    assert.equal(blocked.reason, 'Existing recovery message')
    assert.equal(requests.length, 0)
    await app.authorize()
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count, 3)
    assert.ok(requests.some(url => url.searchParams.get('start_date') === '1970-01-01' && url.searchParams.get('offset') === '0'))
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('an explicit pause in a narrow library survives the upgrade and another launch before correction begins', async () => {
  const directory = narrowLibrary({ state: 'paused' })
  const requests: URL[] = []
  const respond = (url: URL) => { requests.push(url); return page([1, 2, 3]) }
  let app = await library(directory, respond)
  try {
    const initial = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(initial.state, 'paused')
    assert.equal(initial.completeness, 'Indexing')
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    await app.close()
    app = await library(directory, respond)
    await app.startup()
    await new Promise(resolve => setTimeout(resolve, 250))
    assert.equal(requests.length, 0)
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state, 'paused')
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.deepEqual(requests.filter(url => url.searchParams.get('start_date') === '1970-01-01').map(url => url.searchParams.get('offset')), ['0'])
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.count, 3)
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('the account throttle survives upgrade, restart and explicit resume until its deadline', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const deadline = Date.now() + 60000
  const directory = narrowLibrary({ accountBackoff: deadline })
  let requests = 0
  const respond = () => { requests++; return page([1, 2, 3]) }
  let app = await library(directory, respond)
  try {
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'backoff')
    assert.equal(requests, 0)
    await app.close()
    app = await library(directory, respond)
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'backoff')
    assert.equal(requests, 0, 'explicit resume cannot override the durable account deadline')
    t.mock.timers.tick(60001)
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.equal(requests, 1)
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.completeness, 'Complete')
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('a corrected saturated daily history remains Partial across restart', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const directory = narrowLibrary()
  let app = await library(directory, () => page([1, 2, 3], 5000))
  try {
    await app.run<'job'>({ op: 'job', deck: oldDeck, action: 'resume' })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    const partial = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(partial.completeness, 'Partial')
    assert.match(partial.reason || '', /saturated/i)
    await app.close()
    app = await library(directory, () => { throw Error('No request expected') })
    assert.equal((await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.completeness, 'Partial')
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})

test('new broader-search Decks keep their completed coverage when reopened', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-new-coverage-'))
  let requests = 0
  let app = await library(directory, () => { requests++; return page([7]) })
  try {
    const { deck } = await app.run<'search'>({ op: 'search', tags: ['new'] })
    await app.close()
    app = await library(directory, () => { requests++; return page([7]) })
    const reopened = (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!
    assert.equal(reopened.id, deck)
    assert.equal(reopened.completeness, 'Complete')
    assert.equal(reopened.state, 'idle')
    assert.equal(requests, 1)
  } finally { await app.close(); rmSync(directory, { recursive: true, force: true }) }
})
