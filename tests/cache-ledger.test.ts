import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { mkdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { command, imageRequest } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import { CacheLedger } from '../src/backend/cache-ledger'
import { defaults, validate, type Command, type Snapshot, type WorkPage } from '../src/shared/contract'

// Real temp folder + real SQLite; only Pixiv HTTP, palette and unlink are fake.
const work = (id: number, original = `${id}_original.jpg`) => ({ id, type: 'illust', title: 'Example', user: { name: 'Artist' }, tags: [], image_urls: { medium: `https://i.pximg.net/${id}_thumb.jpg`, large: `https://i.pximg.net/${id}_full.jpg` }, meta_single_page: { original_image_url: `https://i.pximg.net/${original}` }, create_date: new Date().toISOString(), width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const bytes = (value: Uint8Array) => new Response(new ReadableStream({ start(controller) { controller.enqueue(value); controller.close() } }))
const originals: typeof fetch = async () => bytes(new Uint8Array(60 * 1024 * 1024))
const thumbnail = () => sharp({ create: { width: 2, height: 2, channels: 3, background: '#c04060' } }).png().toBuffer()

async function library(options: { directory?: string; ids?: number[]; fetch?: typeof fetch; unlink?: typeof unlink; palette?: (file: string) => Promise<string> } = {}) {
  const directory = options.directory || mkdtempSync(join(tmpdir(), 'dekki-ledger-'))
  const cache = join(directory, 'cache'); await mkdir(cache, { recursive: true })
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token')
      ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      : Response.json({ illusts: (options.ids || [1, 2, 3]).map(id => work(id)), next_url: null }),
    sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const ledger = new CacheLedger(store, cache, { unlink: options.unlink || unlink })
  const images = new Images(store, cache, () => {}, {
    fetch: options.fetch || (() => { throw Error('offline') }),
    unlink: options.unlink || unlink,
    palette: options.palette || (async () => 'rgb(1 2 3)'),
  }, () => {}, ledger)
  const crawler = new Crawler(store, api, () => {}, () => {})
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
