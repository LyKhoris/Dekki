import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { command, imageRequest } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import { CacheLedger } from '../src/backend/cache-ledger'
import { DeckLifecycle } from '../src/backend/lifecycle'
import { defaults, validate, type Command, type Snapshot, type WorkPage } from '../src/shared/contract'

// Real temp folder + real SQLite; only Pixiv HTTP, palette and unlink are fake.
const work = (id: number, original = `${id}_original.jpg`) => ({ id, type: 'illust', title: 'Example', user: { name: 'Artist' }, tags: [], image_urls: { medium: `https://i.pximg.net/${id}_thumb.jpg`, large: `https://i.pximg.net/${id}_full.jpg` }, meta_single_page: { original_image_url: `https://i.pximg.net/${original}` }, create_date: new Date().toISOString(), width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const bytes = (value: Uint8Array) => new Response(new ReadableStream({ start(controller) { controller.enqueue(value); controller.close() } }))
const originals: typeof fetch = async () => bytes(new Uint8Array(60 * 1024 * 1024))
const thumbnail = () => sharp({ create: { width: 2, height: 2, channels: 3, background: '#c04060' } }).png().toBuffer()

async function library(options: { directory?: string; ids?: number[]; fetch?: typeof fetch; unlink?: typeof unlink; palette?: (file: string) => Promise<string>; response?: (url: URL) => Response | Promise<Response> } = {}) {
  const directory = options.directory || mkdtempSync(join(tmpdir(), 'dekki-ledger-'))
  const cache = join(directory, 'cache'); await mkdir(cache, { recursive: true })
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token')
      ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      : (options.response ? options.response(new URL(String(input))) : Response.json({ illusts: (options.ids || [1, 2, 3]).map(id => work(id)), next_url: null })),
    sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const ledger = new CacheLedger(store, cache, { unlink: options.unlink || unlink })
  const images = new Images(store, cache, () => {}, {
    fetch: options.fetch || (() => { throw Error('offline') }),
    unlink: options.unlink || unlink,
    palette: options.palette || (async () => 'rgb(1 2 3)'),
  }, () => {}, ledger)
  const crawler = new Crawler(store, api, () => {}, () => {}, new DeckLifecycle(store, () => {}, ledger))
  const services = { store, api, crawler, images, changed: () => {} }
  return {
    directory, cache, store, ledger, images,
    init: () => images.init(),
    run: (c: Command) => { validate(c); return command(c, services) },
    image: (id: string, kind: 'thumb' | 'full' | 'original' = 'thumb') => imageRequest({ work: id, page: 0, kind }, { images }),
    snapshot: () => command({ op: 'snapshot' }, services) as Promise<Snapshot>,
    close: async (retain = false) => {
      crawler.stop(); images.stop()
      while (!images.idle || !crawler.idle) await new Promise(resolve => setTimeout(resolve, 5))
      store.close()
      if (!retain) rmSync(directory, { recursive: true, force: true })
    },
  }
}

test('the ledger owns stored-byte accounting, the configured budget and least-recently-used eviction', async () => {
  const app = await library({ fetch: originals })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    await app.image('1', 'original'); await app.image('2', 'original'); await app.image('3', 'original')
    assert.equal(app.ledger.storage().used, 3 * 60 * 1024 * 1024)
    assert.equal(app.ledger.budget(), defaults.cacheGiB * 1024 ** 3)
    await app.run({ op: 'preferences', value: { ...defaults, cacheGiB: 0.1 } })
    const storage = app.ledger.storage()
    assert.ok(storage.used <= storage.budget)
    assert.deepEqual(readdirSync(app.cache).filter(file => !file.endsWith('.part')), ['3-0-original.jpg'], 'the newest artwork is the last to be evicted')
    assert.equal(((await app.run({ op: 'works', deck: (await app.snapshot()).decks[0]!.id, offset: 0, limit: 20 })) as WorkPage).total, 3, 'metadata is never evicted')
  } finally { await app.close() }
})

test('a failed eviction keeps its row and accounting so a later retry still knows what to remove', async () => {
  let deny = true
  const app = await library({ fetch: originals, unlink: async path => { if (deny) { const error = new Error('denied') as NodeJS.ErrnoException; error.code = 'EACCES'; throw error } return unlink(path) } })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    await app.image('1', 'original'); await app.image('2', 'original')
    const files = readdirSync(app.cache).filter(file => !file.endsWith('.part'))
    assert.equal(files.length, 2)
    await assert.rejects(app.run({ op: 'preferences', value: { ...defaults, cacheGiB: 0.1 } }), /free space|permissions|storage/i)
    assert.equal(app.ledger.storage().used, 2 * 60 * 1024 * 1024, 'a failed unlink keeps honest accounting')
    assert.deepEqual(readdirSync(app.cache).filter(file => !file.endsWith('.part')).sort(), files.sort(), 'a failed unlink keeps the row and file for a retry')
    deny = false
    await app.run({ op: 'preferences', value: { ...defaults, cacheGiB: 0.1 } })
    assert.equal(app.ledger.storage().used, 60 * 1024 * 1024)
    assert.equal(readdirSync(app.cache).filter(file => !file.endsWith('.part')).length, 1)
  } finally { await app.close() }
})

async function until(check: () => boolean | Promise<boolean>) {
  const end = performance.now() + 5000
  while (performance.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 20)) }
  assert.fail('observable state did not settle')
}

test('page commits queue durable thumbnail work and a restart resumes only unfinished thumbnails', async () => {
  let fetched = 0
  let app = await library({ fetch: async () => { fetched++; return bytes(await thumbnail()) } })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    await app.image('1')
    assert.equal(fetched, 1)
    const directory = app.directory
    await app.close(true)
    app = await library({ directory, fetch: async () => { fetched++; return bytes(await thumbnail()) } })
    await app.init()
    await until(() => readdirSync(app.cache).filter(file => !file.endsWith('.part')).length === 3)
    assert.equal(fetched, 3, 'only the two unfinished thumbnails are fetched after restart')
    assert.ok(app.ledger.storage().used > 0)
  } finally { await app.close() }
})

test('download completeness comes from the manifest, and a new arrival after completion pauses it', async () => {
  let calls = 0
  const app = await library({
    fetch: async () => bytes(await thumbnail()),
    response: () => Response.json({ illusts: (++calls === 1 ? [1, 2] : [3]).map(id => work(id)), next_url: null }),
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'download', deck, action: 'start' })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'complete')
    const complete = (await app.snapshot()).decks[0]!
    assert.equal(complete.downloaded, complete.downloadTotal, 'complete means every manifest entry is cached')
    assert.equal(complete.downloadTotal, 4, 'two originals and two first-page thumbnails')
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'paused')
    assert.notEqual((await app.snapshot()).decks[0]!.downloadState, 'complete')
    assert.equal((await app.snapshot()).decks[0]!.count, 3)
  } finally { await app.close() }
})

test('a changed original pauses an affected completed download', async () => {
  let calls = 0
  const app = await library({
    fetch: async () => bytes(await thumbnail()),
    response: () => Response.json({
      illusts: [calls++ === 0 ? work(1) : work(1, '1_changed_original.jpg')],
      next_url: null,
    }),
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'download', deck, action: 'start' })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'complete')
    await app.run({ op: 'view', deck })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'paused')
    assert.match((await app.snapshot()).decks[0]!.downloadError || '', /original changed/i)
  } finally { await app.close() }
})

test('kept artwork survives eviction pressure, protected bytes are reported beyond the budget, and unkeep evicts promptly', async () => {
  const app = await library({ ids: [1, 2, 3, 4], fetch: originals })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    await app.run({ op: 'keep', work: '1', value: true })
    await app.run({ op: 'keep', work: '2', value: true })
    await app.image('1', 'original'); await app.image('2', 'original'); await app.image('3', 'original'); await app.image('4', 'original')
    await app.run({ op: 'preferences', value: { ...defaults, cacheGiB: 0.1 } })
    const protectedStorage = app.ledger.storage()
    assert.equal(protectedStorage.protectedBytes, 2 * 60 * 1024 * 1024)
    assert.ok(protectedStorage.protectedOverBudget, 'the ledger reports protected bytes beyond the budget')
    assert.ok(protectedStorage.used > protectedStorage.budget)
    assert.deepEqual(readdirSync(app.cache).filter(file => !file.endsWith('.part')).sort(), ['1-0-original.jpg', '2-0-original.jpg', '4-0-original.jpg'])
    await app.run({ op: 'keep', work: '1', value: false })
    const afterUnkeep = app.ledger.storage()
    assert.equal(afterUnkeep.protectedBytes, 60 * 1024 * 1024)
    assert.deepEqual(readdirSync(app.cache).filter(file => !file.endsWith('.part')).sort(), ['2-0-original.jpg', '4-0-original.jpg'], 'unkeeping promptly returns art to the evictable budget')
    assert.equal(((await app.run({ op: 'works', deck: (await app.snapshot()).decks[0]!.id, offset: 0, limit: 20 })) as WorkPage).total, 4)
  } finally { await app.close() }
})

test('downloaded manifest artwork is protected from eviction pressure and reported', async () => {
  const app = await library({
    fetch: async input => String(input).includes('_thumb.') ? bytes(await thumbnail()) : originals(input),
    response: () => Response.json({ illusts: [work(1), work(2)], next_url: null }),
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'download', deck, action: 'start' })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'complete')
    await app.run({ op: 'preferences', value: { ...defaults, cacheGiB: 0.1 } })
    const storage = app.ledger.storage()
    assert.ok(storage.protectedOverBudget)
    assert.equal(storage.protectedBytes, storage.used)
    assert.equal(readdirSync(app.cache).filter(file => !file.endsWith('.part')).length, 4, 'manifest-protected art is never evicted')
  } finally { await app.close() }
})

test('a missing or changed cache file leaves accounting and is re-queued for recovery', async () => {
  let fetched = 0
  const app = await library({ fetch: async () => { fetched++; return bytes(await thumbnail()) } })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    const file = await app.image('1')
    assert.ok(app.ledger.storage().used > 0)
    await unlink(file)
    await app.ledger.reconcile()
    assert.equal(app.ledger.storage().used, 0, 'a missing file is removed from accounting')
    assert.ok(app.ledger.jobs().some(job => job.work === '1'), 'the missing thumbnail is re-queued')
    await app.image('1')
    assert.equal(fetched, 2)
    assert.ok(app.ledger.storage().used > 0)
    await writeFile(file, Buffer.from('changed'))
    await app.ledger.reconcile()
    assert.equal(app.ledger.storage().used, 0, 'a changed file is removed from accounting')
    await app.image('1')
    assert.equal(fetched, 3)
    assert.ok(app.ledger.storage().used > 0)
  } finally { await app.close() }
})

test('a failed write reports storage, preserves metadata and leaves accounting ready for retry', async () => {
  const app = await library({ fetch: async () => bytes(await thumbnail()) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    rmSync(app.cache, { recursive: true })
    await assert.rejects(app.image('1'), /free space.*permissions/i)
    assert.equal(app.ledger.storage().used, 0)
    assert.equal(((await app.run({ op: 'works', deck, offset: 0, limit: 20 })) as WorkPage).total, 3)
    await mkdir(app.cache)
    assert.ok((await app.image('1')).startsWith(app.cache))
    assert.ok(app.ledger.storage().used > 0)
  } finally { await app.close() }
})

test('a completed download is re-derived from its manifest after restart', async () => {
  let app = await library({
    fetch: async () => bytes(await thumbnail()),
    response: () => Response.json({ illusts: [work(1)], next_url: null }),
  })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'download', deck, action: 'start' })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'complete')
    const directory = app.directory
    await app.close(true)
    app = await library({ directory, fetch: async () => bytes(await thumbnail()), response: () => Response.json({ illusts: [work(1)], next_url: null }) })
    assert.equal((await app.snapshot()).decks[0]!.downloadState, 'verifying', 'startup distrusts the previous process before image reconciliation')
    await app.init()
    assert.equal((await app.snapshot()).decks[0]!.downloadState, 'complete')
  } finally { await app.close() }
})

test('a legacy library hands its thumbnail backfill to the ledger queue exactly once', async () => {
  let fetched = 0
  const app = await library({ fetch: async () => { fetched++; return bytes(await thumbnail()) } })
  try {
    await app.run({ op: 'search', tags: ['example'] })
    // Simulate a v1 library upgrading: metadata exists, but the old migration
    // has not yet backfilled durable thumbnail jobs. Only the ledger may do so.
    app.store.db.prepare('DELETE FROM image_jobs').run()
    app.store.db.prepare("INSERT OR REPLACE INTO preferences(key,value) VALUES ('image-jobs-backfill','1')").run()
    await app.init()
    await until(() => readdirSync(app.cache).filter(file => !file.endsWith('.part')).length === 3)
    assert.equal(fetched, 3)
    assert.equal((app.store.db.prepare("SELECT count(*) AS n FROM preferences WHERE key='image-jobs-backfill'").get() as { n: number }).n, 0)
  } finally { await app.close() }
})
