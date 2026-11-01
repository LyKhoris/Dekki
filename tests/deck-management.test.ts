import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLibraryAdapter, imageRequest } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import { DeckLifecycle } from '../src/backend/lifecycle'
import { CacheLedger } from '../src/backend/cache-ledger'
import sharp from 'sharp'
import type { Command } from '../src/shared/contract'

const work = (id: number, bookmarks = id, adult = false) => ({ id, type: 'illust', title: 'Artwork ' + id, user: { name: 'Artist' }, tags: [], image_urls: { medium: `https://i.pximg.net/${id}_thumb.jpg`, large: `https://i.pximg.net/${id}_full.jpg` }, meta_single_page: { original_image_url: `https://i.pximg.net/${id}_original.jpg` }, create_date: '2024-01-01T00:00:00Z', width: 100, height: 200, total_bookmarks: bookmarks, total_view: 100, x_restrict: Number(adult) })
async function library(options: { directory?: string; response?: (url: URL) => Response | Promise<Response>; fetch?: typeof fetch; unlink?: typeof unlink } = {}) {
  const directory = options.directory || mkdtempSync(join(tmpdir(), 'dekki-management-'))
  const cache = join(directory, 'cache'); await mkdir(cache, { recursive: true })
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, { fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : options.response?.(new URL(String(input))) || Response.json({ illusts: [work(1), work(2)], next_url: null }), sleep: async () => {} })
  await api.authorize('fake', 'fake')
  const ledger = new CacheLedger(store, cache, { unlink: options.unlink })
  const images = new Images(store, cache, () => {}, { fetch: options.fetch || (async () => { throw Error('offline') }), unlink: options.unlink || unlink, palette: async () => 'rgb(1 2 3)' }, () => {}, ledger)
  const crawler = new Crawler(store, api, () => {}, new DeckLifecycle(store, () => {}, ledger))
  const dispatch = createLibraryAdapter({ store, api, crawler, images, changed: () => {} })
  // New operation requests deliberately cross the runtime public boundary even
  // before their types exist, so the first red is observable behavior.
  const run = (request: unknown) => dispatch(request as Command)
  return { directory, cache, run, init: () => images.init(), snapshot: () => dispatch<'snapshot'>({ op: 'snapshot' }), image: (id: string, kind: 'thumb' | 'full' | 'original' = 'original') => imageRequest({ work: id, page: 0, kind }, { images }), close: async (retain = false) => { crawler.stop(); images.stop(); while (!images.idle || !crawler.idle) await new Promise(r => setTimeout(r, 5)); store.close(); if (!retain) rmSync(directory, { recursive: true, force: true }) } }
}

test('renaming persists across reopen without changing the tag identity or another Deck', async () => {
  let app = await library()
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    const other = await app.run({ op: 'search', tags: ['second'] }) as { deck: string }
    await app.run({ op: 'rename-deck', deck, name: '  Favorite art  ' })
    assert.equal((await app.snapshot()).decks.find(d => d.id === deck)!.name, 'Favorite art')
    await assert.rejects(app.run({ op: 'rename-deck', deck, name: '   ' }), /name/i)
    const directory = app.directory; await app.close(true); app = await library({ directory })
    assert.equal((await app.snapshot()).decks.find(d => d.id === deck)!.name, 'Favorite art')
    assert.equal((await app.snapshot()).decks.find(d => d.id === other.deck)!.name, 'second')
    assert.deepEqual(await app.run({ op: 'search', tags: ['first'] }), { deck })
  } finally { await app.close() }
})

test('pinning moves a Deck before unpinned Decks, survives reopen and unpin restores the ordinary order', async () => {
  let app = await library()
  try {
    await app.run({ op: 'search', tags: ['one'] }); await app.run({ op: 'search', tags: ['two'] })
    const ordinary = (await app.snapshot()).decks.map(d => d.id)
    const deck = ordinary[1]!
    await app.run({ op: 'pin-deck', deck, value: true })
    assert.deepEqual((await app.snapshot()).decks.map(d => d.id), [deck, ordinary[0]])
    const directory = app.directory; await app.close(true); app = await library({ directory })
    assert.equal((await app.snapshot()).decks[0]!.id, deck)
    await app.run({ op: 'pin-deck', deck, value: false })
    assert.deepEqual((await app.snapshot()).decks.map(d => d.id), ordinary)
  } finally { await app.close() }
})

test('cover selection persists, checks membership and falls back safely when its adult work is hidden', async () => {
  let app = await library({ response: url => Response.json({ illusts: url.searchParams.get('word') === 'other' ? [work(99)] : [work(1, 30), work(2, 10), work(3, 90, true)], next_url: null }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'search', tags: ['other'] })
    const cover = async () => (await app.snapshot()).decks.find(d => d.id === deck)!.cover
    assert.equal(await cover(), '1')
    await app.run({ op: 'cover-deck', deck, work: '2' })
    assert.equal(await cover(), '2')
    await assert.rejects(app.run({ op: 'cover-deck', deck, work: '99' }), /not in this Deck/)
    assert.equal(await cover(), '2')
    await app.run({ op: 'filters', deck, sort: 'popular', adult: true, kept: true })
    await app.run({ op: 'cover-deck', deck, work: '3' })
    assert.equal(await cover(), '3')
    await app.run({ op: 'filters', deck, sort: 'popular', adult: false, kept: true })
    assert.equal(await cover(), '1')
    const directory = app.directory; await app.close(true); app = await library({ directory })
    assert.equal(await cover(), '1')
    await app.run({ op: 'filters', deck, sort: 'popular', adult: true, kept: true })
    assert.equal(await cover(), '3')
    await app.run({ op: 'cover-deck', deck, work: null })
    assert.equal(await cover(), '3', 'automatic cover is again the most bookmarked eligible work')
    await app.run({ op: 'filters', deck, sort: 'popular', adult: false, kept: true })
    assert.equal(await cover(), '1')
  } finally { await app.close() }
})

test('the Home cover picker pages all eligible Deck members independently of Show kept and retains browse filters', async () => {
  const app = await library({ response: () => Response.json({ illusts: [work(1, 30), work(2, 20), work(3, 90, true)], next_url: null }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'filters', deck, sort: 'oldest', adult: false, kept: true })
    const page = await app.run({ op: 'cover-works', deck, offset: 0, limit: 1 }) as import('../src/shared/contract').WorkPage
    assert.deepEqual([page.total, page.works.map(w => w.id)], [2, ['1']])
    const next = await app.run({ op: 'cover-works', deck, offset: 1, limit: 1, revision: page.revision }) as import('../src/shared/contract').WorkPage
    assert.deepEqual(next.works.map(w => w.id), ['2'])
    assert.deepEqual([(await app.snapshot()).decks[0]!.sort, (await app.snapshot()).decks[0]!.kept], ['oldest', true])
  } finally { await app.close() }
})

test('deleting without purge removes only that Deck and preserves cached files and global Keep across reopen', async () => {
  let app = await library({ fetch: async () => new Response(new Uint8Array([1, 2, 3])), response: url => Response.json({ illusts: url.searchParams.get('word') === 'other' ? [work(1)] : [work(1), work(2)], next_url: null }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    const other = (await app.run({ op: 'search', tags: ['other'] }) as { deck: string }).deck
    await app.run({ op: 'keep', work: '1', value: true })
    const cached = await app.image('2')
    await app.run({ op: 'delete-deck', deck, purge: false })
    assert.deepEqual((await app.snapshot()).decks.map(d => d.id), [other])
    await assert.rejects(app.run({ op: 'works', deck, offset: 0, limit: 10 }), /no longer exists/)
    const directory = app.directory; await app.close(true); app = await library({ directory })
    assert.equal(await app.image('2'), cached, 'cached original remains usable offline')
    const page = await app.run({ op: 'works', deck: other, offset: 0, limit: 10 }) as import('../src/shared/contract').WorkPage
    assert.equal(page.works.find(w => w.id === '1')!.kept, true)
    const recreated = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    assert.notEqual(recreated.deck, deck, 'the removed identity may be searched again as a new Deck')
  } finally { await app.close() }
})

test('purging removes only exclusive unprotected images, preserving shared and Kept images after deleting their Deck', async () => {
  let app = await library({ fetch: async () => new Response(new Uint8Array([1, 2, 3])), response: url => Response.json({ illusts: (url.searchParams.get('word') === 'other' ? [work(2)] : [work(1), work(2), work(3)]), next_url: null }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    const other = (await app.run({ op: 'search', tags: ['other'] }) as { deck: string }).deck
    await app.run({ op: 'keep', work: '3', value: true })
    const exclusive = await app.image('1'), shared = await app.image('2'), kept = await app.image('3')
    assert.deepEqual(await app.run({ op: 'delete-deck', deck, purge: true }), { deleted: true, cacheError: null })
    assert.equal(existsSync(exclusive), false)
    assert.equal(existsSync(shared), true)
    assert.equal(existsSync(kept), true)
    const directory = app.directory; await app.close(true); app = await library({ directory })
    assert.deepEqual((await app.snapshot()).decks.map(d => d.id), [other])
    assert.equal(await app.image('2'), shared)
    assert.equal(await app.image('3'), kept)
    await assert.rejects(app.image('1'), /unavailable|no longer/i)
  } finally { await app.close() }
})

async function until(check: () => boolean | Promise<boolean>) {
  const end = performance.now() + 5000
  while (performance.now() < end) { if (await check()) return; await new Promise(r => setTimeout(r, 10)) }
  assert.fail('observable state did not settle')
}

test('historical download protection survives deleting its owning Deck and continues to resist LRU after reopen', async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#888888' } }).png().toBuffer()
  let app = await library({ fetch: async input => new Response(new Uint8Array(!String(input).includes('_original.') ? png : new Uint8Array(60 * 1024 * 1024))) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['downloaded'] }) as { deck: string }
    await app.run({ op: 'download', deck, action: 'start' })
    await until(async () => (await app.snapshot()).decks[0]!.downloadState === 'complete')
    const one = await app.image('1'), two = await app.image('2'), full = await app.image('1', 'full')
    await app.run({ op: 'delete-deck', deck, purge: true })
    assert.equal(existsSync(full), false, 'historical protection preserves exact variants, not every variant of a Work')
    const directory = app.directory; await app.close(true); app = await library({ directory })
    await app.run({ op: 'preferences', value: { ...(await app.snapshot()).preferences, cacheGiB: 0.1 } })
    assert.deepEqual((await app.snapshot()).decks, [])
    assert.equal(await app.image('1'), one)
    assert.equal(await app.image('2'), two)
    assert.equal(readFileSync(one).length, 60 * 1024 * 1024)
    assert.equal(readFileSync(two).length, 60 * 1024 * 1024)
  } finally { await app.close() }
})

test('a failed cache purge reports partial cleanup, preserves bytes and retries the durable purge after restart', async () => {
  let deny = true
  let app = await library({ fetch: async () => new Response(new Uint8Array([4, 5, 6])), unlink: async path => { if (deny) { const error = new Error('denied') as NodeJS.ErrnoException; error.code = 'EACCES'; throw error } return unlink(path) } })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    const cached = await app.image('1')
    const result = await app.run({ op: 'delete-deck', deck, purge: true }) as { deleted: boolean; cacheError: string | null }
    assert.equal(result.deleted, true)
    assert.match(result.cacheError || '', /could not be removed.*restart/i)
    assert.deepEqual((await app.snapshot()).decks, [])
    assert.deepEqual([...readFileSync(cached)], [4, 5, 6])
    const directory = app.directory; await app.close(true); deny = false; app = await library({ directory })
    await app.init()
    assert.equal(existsSync(cached), false)
    assert.deepEqual((await app.snapshot()).decks, [])
  } finally { await app.close() }
})

test('deleting during an indexing request discards the late page and never restores the removed Deck', async () => {
  let complete: ((response: Response) => void) | undefined
  let calls = 0
  const app = await library({ response: async () => ++calls === 1 ? Response.json({ illusts: [work(1)], next_url: null }) : new Promise<Response>(resolve => { complete = resolve }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    await app.run({ op: 'view', deck })
    await until(() => !!complete)
    await app.run({ op: 'delete-deck', deck, purge: true })
    complete!(Response.json({ illusts: [work(99)], next_url: null }))
    await new Promise(r => setTimeout(r, 30))
    assert.deepEqual((await app.snapshot()).decks, [])
    await assert.rejects(app.run({ op: 'works', deck, offset: 0, limit: 10 }), /no longer exists/)
  } finally { complete?.(Response.json({ illusts: [], next_url: null })); await app.close() }
})

test('deleting during an image request prevents late cached bytes and background thumbnail jobs from resurrecting', async () => {
  let complete: ((response: Response) => void) | undefined
  const app = await library({ fetch: async () => new Promise<Response>(resolve => { complete = resolve }) })
  try {
    const { deck } = await app.run({ op: 'search', tags: ['example'] }) as { deck: string }
    const image = app.image('1').catch(error => error)
    await until(() => !!complete)
    const deleted = app.run({ op: 'delete-deck', deck, purge: true })
    complete!(new Response(new Uint8Array([1, 2, 3])))
    await deleted
    assert.ok(await image instanceof Error)
    assert.equal(existsSync(join(app.cache, '1-0-original.jpg')), false)
    assert.deepEqual((await app.snapshot()).decks, [])
  } finally { complete?.(new Response(new Uint8Array())); await app.close() }
})

test('Keep cannot report protection while a previously started purge is still removing that image', async () => {
  let release: (() => void) | undefined
  const app = await library({ fetch: async () => new Response(new Uint8Array([1, 2, 3])), unlink: async path => {
    await new Promise<void>(resolve => { release = resolve })
    return unlink(path)
  } })
  let deletion: Promise<unknown> | undefined
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    await app.image('1')
    deletion = app.run({ op: 'delete-deck', deck, purge: true })
    await until(() => !!release)
    let protectedNow = false
    const keep = app.run({ op: 'keep', work: '1', value: true }).then(() => { protectedNow = true })
    await new Promise(resolve => setTimeout(resolve, 20))
    const reportedBeforeRemoval = protectedNow
    release!(); await deletion; await keep
    assert.equal(reportedBeforeRemoval, false, 'protection is acknowledged only after the already-started removal settles')
    const replacement = await app.run({ op: 'search', tags: ['again'] }) as { deck: string }
    const page = await app.run({ op: 'works', deck: replacement.deck, offset: 0, limit: 12 }) as import('../src/shared/contract').WorkPage
    assert.equal(page.works.find(work => work.id === '1')!.kept, true)
  } finally { release?.(); await deletion; await app.close() }
})

test('a new search commits shared membership only after an already-started purge finishes', async () => {
  let release: (() => void) | undefined
  const app = await library({ fetch: async () => new Response(new Uint8Array([1, 2, 3])), unlink: async path => {
    await new Promise<void>(resolve => { release = resolve }); return unlink(path)
  } })
  let deletion: Promise<unknown> | undefined
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    await app.image('1')
    deletion = app.run({ op: 'delete-deck', deck, purge: true })
    await until(() => !!release)
    let completed = false
    const search = app.run({ op: 'search', tags: ['new'] }).then(value => { completed = true; return value as { deck: string } })
    await new Promise(resolve => setTimeout(resolve, 20))
    const decksBeforeRemoval = (await app.snapshot()).decks
    const acknowledgedBeforeRemoval = completed
    release!(); await deletion
    const replacement = await search
    assert.equal(acknowledgedBeforeRemoval, false)
    assert.deepEqual(decksBeforeRemoval, [], 'new shared ownership must not appear during the earlier unlink')
    const page = await app.run({ op: 'works', deck: replacement.deck, offset: 0, limit: 12 }) as import('../src/shared/contract').WorkPage
    assert.deepEqual(page.works.map(work => work.id), ['2', '1'])
  } finally { release?.(); await deletion; await app.close() }
})

test('an actual catch-up response waits for an active purge before publishing newly shared membership', async () => {
  let release: (() => void) | undefined
  let otherRequests = 0, catchupReturned = false
  const app = await library({ fetch: async () => new Response(new Uint8Array([1, 2, 3])), unlink: async path => {
    await new Promise<void>(resolve => { release = resolve }); return unlink(path)
  }, response: url => {
    if (url.searchParams.get('word') === 'first') return Response.json({ illusts: [work(1)], next_url: null })
    const ids = ++otherRequests === 1 ? [work(2)] : [work(1), work(2)]
    if (otherRequests > 1) catchupReturned = true
    return Response.json({ illusts: ids, next_url: null })
  } })
  let deletion: Promise<unknown> | undefined
  try {
    const { deck } = await app.run({ op: 'search', tags: ['first'] }) as { deck: string }
    const other = (await app.run({ op: 'search', tags: ['other'] }) as { deck: string }).deck
    await app.image('1')
    deletion = app.run({ op: 'delete-deck', deck, purge: true })
    await until(() => !!release)
    await app.run({ op: 'view', deck: other })
    await until(() => catchupReturned)
    await new Promise(resolve => setTimeout(resolve, 20))
    const before = await app.run({ op: 'works', deck: other, offset: 0, limit: 12 }) as import('../src/shared/contract').WorkPage
    release!(); await deletion
    await until(async () => (await app.snapshot()).decks[0]!.count === 2)
    assert.deepEqual(before.works.map(work => work.id), ['2'], 'the asynchronous crawler must use the same ownership ordering as foreground commands')
  } finally { release?.(); await deletion; await app.close() }
})
