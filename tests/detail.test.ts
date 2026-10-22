import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { unlink, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { command, imageRequest } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'

// Existing privileged request + command seam. Only external HTTP/vault/time vary.
test('returning to an aborted detail demand obtains a fresh image instead of reusing its failed request', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dekki-detail-'))
  const cache = join(directory, 'cache'); mkdirSync(cache)
  const store = new Store(directory)
  const artwork = (id: number) => ({ id, type: 'illust', title: 'Example', user: { name: 'Artist' }, tags: [], image_urls: { medium: `https://i.pximg.net/${id}.jpg`, large: `https://i.pximg.net/${id}.jpg` }, create_date: '2024-01-01T00:00:00Z', width: 1, height: 1, total_bookmarks: 1, total_view: 1, x_restrict: 0 })
  const api = new Pixiv(async () => null, () => {}, { fetch: async input => String(input).includes('/auth/token') ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : Response.json({ illusts: [artwork(1), artwork(2)], next_url: null }), sleep: async () => {} })
  await api.authorize('fake', 'fake')
  const crawler = new Crawler(store, api, () => {}, () => {})
  const bytes = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#123456' } }).png().toBuffer()
  let releaseOld!: () => void, firstStarted!: () => void, secondStarted!: () => void
  const first = new Promise<void>(r => { firstStarted = r })
  const second = new Promise<void>(r => { secondStarted = r })
  let firstCalls = 0
  const images = new Images(store, cache, () => {}, {
    unlink, palette: async () => 'rgb(1 2 3)',
    fetch: async (input, init) => {
      const signal = init!.signal!
      if (String(input).endsWith('/1.jpg')) {
        if (++firstCalls === 1) {
          firstStarted()
          await new Promise<void>(r => { releaseOld = r })
          signal.throwIfAborted()
        }
        return new Response(new Uint8Array(bytes))
      }
      secondStarted()
      await new Promise<void>((_, reject) => { if (signal.aborted) reject(signal.reason); else signal.addEventListener('abort', () => reject(signal.reason), { once: true }) })
      throw Error('Aborted request unexpectedly continued')
    },
  })
  const services = { store, api, crawler, images, changed: () => {} }
  try {
    await command({ op: 'search', tags: ['example'] }, services)
    const outgoing = imageRequest({ work: '1', page: 0, kind: 'full' }, services).catch(() => null)
    await first
    const intermediate = imageRequest({ work: '2', page: 0, kind: 'full' }, services).catch(() => null)
    await second
    const latest = imageRequest({ work: '1', page: 0, kind: 'full' }, services)
    releaseOld()
    const path = await latest
    assert.equal((await sharp(await readFile(path)).metadata()).format, 'webp')
    assert.equal(await outgoing, null)
    assert.equal(await intermediate, null)
  } finally { images.stop(); crawler.stop(); store.close(); rmSync(directory, { recursive: true, force: true }) }
})
