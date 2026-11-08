import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLibraryAdapter } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'

const artwork = (id: number, tags: string[], type = 'illust') => ({ id, type, title: String(id), user: { name: 'Artist' }, tags: tags.map(name => ({ name })), image_urls: { medium: 'https://i.pximg.net/example.jpg' }, create_date: '2026-11-07T00:00:00Z', width: 100, height: 100, total_bookmarks: id, total_view: 100, x_restrict: 0 })
const page = (works: unknown[], offset: number | null = null) => Response.json({ illusts: works, next_url: offset === null ? null : 'https://app-api.pixiv.net/v1/search/illust?offset=' + offset })

async function library(respond: (url: URL) => Response) {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-search-parity-'))
  const store = new Store(directory)
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : respond(new URL(String(input))), sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const crawler = new Crawler(store, api, () => {})
  const run = createLibraryAdapter({ store, api, crawler, images: new Images(store, join(directory, 'cache'), () => {}), changed: () => {} })
  return { run, close: () => { crawler.stop(); store.close(); rmSync(directory, { recursive: true, force: true }) } }
}

async function until(check: () => Promise<boolean>) {
  const end = performance.now() + 6000
  while (performance.now() < end) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.fail('Observable command state did not settle')
}

test('new Decks include containing tags throughout first page, history and catch-up while AND identity and membership stay deduplicated', async () => {
  let phase = 'initial'
  const app = await library(url => {
    const broader = url.searchParams.get('search_target') === 'partial_match_for_tags'
    // Controlled upstream result sets: AND excludes the unrelated solo-tag Work.
    if (url.searchParams.get('word') !== 'チェンソーマン レゼ') return page([artwork(99, ['レゼ'])])
    if (phase === 'catchup') return page(broader ? [artwork(2, ['レゼ(チェンソーマン)', 'チェンソーマン']), artwork(4, ['レゼ編', 'チェンソーマン'])] : [artwork(1, ['レゼ', 'チェンソーマン'])])
    if (url.searchParams.get('offset') === '30') return page(broader ? [artwork(2, ['レゼ(チェンソーマン)', 'チェンソーマン']), artwork(3, ['レゼ編', 'チェンソーマン'], 'manga')] : [])
    return page(broader ? [artwork(1, ['レゼ', 'チェンソーマン']), artwork(2, ['レゼ(チェンソーマン)', 'チェンソーマン']), artwork(90, ['レゼ'], 'ugoira')] : [artwork(1, ['レゼ', 'チェンソーマン'])], 30)
  })
  try {
    const { deck } = await app.run<'search'>({ op: 'search', tags: ['レゼ', 'チェンソーマン', 'レゼ'] })
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    assert.deepEqual((await app.run<'works'>({ op: 'works', deck, offset: 0, limit: 20 })).works.map(w => w.id), ['3', '2', '1'])
    phase = 'catchup'
    assert.equal((await app.run<'search'>({ op: 'search', tags: ['チェンソーマン', 'レゼ'] })).deck, deck)
    await until(async () => (await app.run<'snapshot'>({ op: 'snapshot' })).decks[0]!.state === 'idle')
    const snapshot = await app.run<'snapshot'>({ op: 'snapshot' })
    assert.equal(snapshot.decks.length, 1)
    assert.equal(snapshot.decks[0]!.count, 4)
    assert.equal(snapshot.decks[0]!.completeness, 'Complete')
    assert.deepEqual((await app.run<'works'>({ op: 'works', deck, offset: 0, limit: 20 })).works.map(w => w.id), ['4', '3', '2', '1'])
  } finally { app.close() }
})
