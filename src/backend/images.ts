import { createWriteStream } from 'node:fs'
import { mkdir, stat, rename, unlink } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'
import type { ImageKind } from '../shared/contract'
import { Store } from './store'
import { CacheLedger, cacheKey, storageMessages } from './cache-ledger'

interface ImageIO {
  fetch: typeof fetch
  unlink: typeof unlink
  palette: (file: string) => Promise<string>
}
const imageIO: ImageIO = {
  fetch: (...args) => fetch(...args), unlink,
  palette: thumbnailPalette
}
// A tiny thumbnail sample bounds palette work in the utility process. Buckets
// retain actual average image colours rather than inventing a fixed brand tint.
async function thumbnailPalette(file: string): Promise<string> {
  const { data, info } = await sharp(file).resize({ width: 32, height: 32, fit: 'inside' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const buckets = new Map<number, { count: number; channels: number[] }>()
  for (let offset = 0; offset < data.length; offset += info.channels) {
    const rgb = [data[offset], data[offset + 1], data[offset + 2]]
    const key = (rgb[0] >> 5) * 64 + (rgb[1] >> 5) * 8 + (rgb[2] >> 5)
    const bucket = buckets.get(key) ?? { count: 0, channels: [0, 0, 0] }
    bucket.count++
    rgb.forEach((value, channel) => { bucket.channels[channel] += value })
    buckets.set(key, bucket)
  }
  const samples = [...buckets.values()].sort((a, b) => b.count - a.count)
    .filter(bucket => bucket.count >= Math.max(1, info.width * info.height * .02))
    .map(bucket => bucket.channels.map(value => Math.round(value / bucket.count)))
  const dominant = samples[0] ?? [0, 0, 0]
  const luminance = (rgb: number[]) => rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
  const chroma = (rgb: number[]) => Math.max(...rgb) - Math.min(...rgb)
  const deep = samples.reduce((best, color) => luminance(color) < luminance(best) ? color : best, dominant)
  const accent = samples.reduce((best, color) => chroma(color) > chroma(best) ? color : best, dominant)
  return [deep, dominant, accent].map(rgb => `rgb(${rgb.join(' ')})`).join(' ')
}
// Cached file handles prevent artwork replacement/removal on Windows.
sharp.cache({ memory: 24, files: 0, items: 32 })
sharp.concurrency(1)
export class Images {
  private active = 0
  private waiting: (() => void)[] = []
  private pending = new Map<string, Promise<string>>()
  private controllers = new Map<string, AbortController>()
  private backgroundTimer: ReturnType<typeof setTimeout> | undefined
  private downloading = new Set<string>()
  private stopping = false
  readonly ledger: CacheLedger
  constructor(private store: Store, private directory: string, private changed: () => void, private io: ImageIO = imageIO, private report: (message: string) => void = () => {}, ledger?: CacheLedger) {
    this.ledger = ledger ?? new CacheLedger(store, directory, { unlink: io.unlink, report })
  }
  private initialization: Promise<void> | undefined
  private initializationFailed = false
  private initializing = false
  init(): Promise<void> {
    if (!this.initialization) {
      this.initializationFailed = false
      this.initializing = true
      this.initialization = this.initialize().catch(error => {
        this.initialization = undefined; this.initializationFailed = true
        throw error
      }).finally(() => { this.initializing = false })
    }
    return this.initialization
  }
  private async initialize() {
    await mkdir(this.directory, { recursive: true })
    await this.ledger.purge()
    await this.ledger.reconcile()
    if (this.stopping) return
    this.ledger.completeLegacyJobBackfill()
    this.ledger.queueInterruptedPalettes()
    this.ledger.verifyDownloads()
    this.changed()
    await this.evict()
    void this.drain()
  }
  private async slot(priority = false) {
    if (this.waiting.length >= 64) throw Error('Artwork queue is busy. Try again shortly.')
    if (this.active >= 3) await new Promise<void>(resolve => priority ? this.waiting.unshift(resolve) : this.waiting.push(resolve))
    this.active++
  }
  private evictionTimer: ReturnType<typeof setTimeout> | undefined
  private release() {
    this.active--; this.waiting.shift()?.()
    // Reapply the budget after request-finally handlers release protected paths.
    clearTimeout(this.evictionTimer)
    if (!this.stopping) this.evictionTimer = setTimeout(() => { void this.evict().catch(() => {}) }, 0)
  }
  async get(work: string, page: number, kind: ImageKind): Promise<string> {
    if (this.stopping) throw Error('Application is closing')
    if (this.ledger.purging(work, page, kind)) throw Error('Artwork is no longer available from this Deck')
    const key = cacheKey(work, page, kind)
    const existing = this.pending.get(key)
    if (existing && !this.controllers.get(key)?.signal.aborted) return existing
    if (kind === 'full') for (const [other, controller] of this.controllers) if (other !== key && other.endsWith(':full')) controller.abort()
    const controller = new AbortController()
    this.controllers.set(key, controller)
    // Let superseded work clean up its part file before this demand uses that path.
    const load = () => { controller.signal.throwIfAborted(); return this.load(work, page, kind, controller.signal) }
    const promise = (existing ? existing.catch(() => {}).then(load) : load()).finally(() => {
      if (this.pending.get(key) === promise) this.pending.delete(key)
      if (this.controllers.get(key) === controller) this.controllers.delete(key)
    })
    this.pending.set(key, promise)
    return promise
  }
  private async load(work: string, page: number, kind: ImageKind, signal: AbortSignal) {
    if (this.initializationFailed) this.init()
    await this.initialization
    const metadata = this.store.db.prepare('SELECT * FROM pages WHERE work=? AND page=?').get(work, page) as any
    if (!metadata) throw Error('Artwork page unavailable')
    const sourceURL = metadata[kind]
    const cached = this.ledger.get(work, page, kind)
    if (cached) {
      const path = join(this.directory, cached.file)
      if (await this.ledger.valid(cached, sourceURL)) {
        this.ledger.touch(work, page, kind)
        if (kind === 'thumb' && page === 0) await this.finishThumbnail(work, path)
        return path
      }
      await this.ledger.remove(cached)
      if (kind === 'thumb' && page === 0 && cached.source !== sourceURL) this.store.db.prepare('UPDATE works SET palette=NULL WHERE id=?').run(work)
      this.ledger.pauseDownloads(work)
      this.changed()
    }
    if (!this.ledger.needed(work, page, kind)) throw Error('Artwork is no longer available from this Deck')
    if (kind === 'thumb' && page === 0) this.ledger.queueThumbnail(work)
    const url = new URL(metadata[kind === 'thumb' ? 'thumb' : kind === 'full' ? 'full' : 'original'])
    if (url.protocol !== 'https:' || !(url.hostname === 'i.pximg.net' || url.hostname.endsWith('.pximg.net')) || url.username || url.password || url.port) throw Error('Unsupported artwork host')
    const extension = kind === 'original' ? extname(url.pathname).toLowerCase() : '.webp'
    if (!['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif'].includes(extension)) throw Error('Unsupported image format')
    const file = work + '-' + page + '-' + kind + extension
    const target = join(this.directory, file), temporary = target + '.part'
    await this.slot(kind === 'full')
    try {
      signal.throwIfAborted()
      if (this.stopping) throw Error('Application is closing')
      const response = await this.io.fetch(url, { headers: { Referer: 'https://www.pixiv.net/' }, signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]), redirect: 'error' })
      if (!response.ok || !response.body) throw Error('Artwork unavailable offline or on Pixiv (' + response.status + ')')
      let bytes = 0
      const max = kind === 'original' ? 256 * 1024 * 1024 : 64 * 1024 * 1024
      const source = Readable.fromWeb(response.body as any)
      source.on('data', chunk => { bytes += chunk.length; if (bytes > max) source.destroy(Error('Artwork exceeds the safe file size')) })
      if (kind === 'original') await pipeline(source, createWriteStream(temporary, { mode: 0o600 }))
      else await pipeline(source, sharp({ limitInputPixels: 40_000_000, animated: false }).resize({
        width: kind === 'thumb' ? 480 : 2560, height: kind === 'thumb' ? 960 : 2560, fit: 'inside', withoutEnlargement: true
      }).webp({ quality: kind === 'thumb' ? 80 : 90 }), createWriteStream(temporary, { mode: 0o600 }))
      signal.throwIfAborted()
      await rename(temporary, target)
      const size = (await stat(target)).size
      this.ledger.record({ work, page, kind, file, size, used: Date.now(), source: sourceURL })
      if (signal.aborted) this.ledger.queueCancelledImage(work, page, kind)
      signal.throwIfAborted()
      if (kind === 'thumb' && page === 0) await this.finishThumbnail(work, target, true)
      await this.evict(file)
      if (kind === 'thumb' && page === 0) this.ledger.completeJob(work)
      this.lastStorageError = ''
      this.changed()
      return target
    } catch (error) {
      await this.io.unlink(temporary).catch(() => {})
      const failure = error as NodeJS.ErrnoException
      // Windows reports ENOENT when a cache parent is a file, as well as
      // when it was removed. Only destination-file failures are storage errors.
      const missingDestination = failure.code === 'ENOENT' && (failure.path === temporary || failure.path === target)
      if (missingDestination || ['ENOSPC', 'EDQUOT', 'EACCES', 'EPERM', 'EROFS', 'ENOTDIR'].includes(failure.code || '')) {
        this.reportStorage(storageMessages.write)
        throw Error(storageMessages.write)
      }
      throw error
    } finally { this.release() }
  }
  private lastStorageError = ''
  private reportStorage(message: string) {
    if (message !== this.lastStorageError) { this.lastStorageError = message; this.report(message) }
  }
  private async finishThumbnail(work: string, path: string, ownsSlot = false) {
    const row = this.store.db.prepare('SELECT palette FROM works WHERE id=?').get(work) as { palette: string | null }
    if (!row.palette) {
      if (!ownsSlot) await this.slot()
      try {
        if (this.stopping) throw Error('Application is closing')
        const palette = await this.io.palette(path)
        this.store.db.prepare('UPDATE works SET palette=? WHERE id=?').run(palette, work)
        this.changed()
      } finally { if (!ownsSlot) this.release() }
    }
    this.ledger.completeJob(work)
  }
  evict(exclude = ''): Promise<void> {
    return this.ledger.evict(exclude, row => this.pending.has(cacheKey(row.work, row.page, row.kind)))
  }
  private draining = false
  private async drain() {
    if (this.draining || this.stopping) return
    this.draining = true
    try {
      // Only a small batch is resident; pending jobs survive restart.
      const jobs = this.ledger.jobs()
      for (const job of jobs) {
        if (this.stopping) break
        if (!this.ledger.hasJob(job.work)) continue
        try {
          await this.get(job.work, 0, 'thumb')
          this.ledger.completeJob(job.work)
        } catch {
          this.ledger.retryJob(job.work, Date.now() + 60_000)
        }
      }
    } finally {
      this.draining = false
      if (!this.stopping) this.backgroundTimer = setTimeout(() => void this.drain(), 2000)
    }
  }
  async deletedDeck(deck: string): Promise<string | null> {
    this.downloading.delete(deck)
    const cancelled: Promise<unknown>[] = []
    for (const [key, controller] of this.controllers) {
      const [work, page, kind] = key.split(':')
      if (!this.ledger.needed(work!, Number(page), kind as ImageKind)) {
        controller.abort()
        const pending = this.pending.get(key)
        if (pending) cancelled.push(pending)
      }
    }
    await Promise.allSettled(cancelled)
    try { await this.ledger.purge(); return null }
    catch { return storageMessages.purge }
  }
  async download(deck: string, start: boolean) {
    this.store.deck(deck)
    if (!start) {
      this.downloading.delete(deck)
      this.ledger.pauseDownload(deck)
      this.changed(); return
    }
    if (this.downloading.has(deck)) return
    this.ledger.beginDownload(deck)
    this.downloading.add(deck); this.changed()
    void this.runDownload(deck)
  }
  private async runDownload(deck: string) {
    try {
      let cursor = 0
      for (;;) {
        const row = this.ledger.nextManifest(deck, cursor)
        if (!row) break
        cursor = row.cursor
        if (!this.downloading.has(deck) || this.stopping) return
        await this.get(row.work, row.page, row.kind)
        this.changed()
      }
      if (!this.downloading.has(deck) || this.stopping) return
      // New memberships arriving during download require another explicit pass.
      this.ledger.finishDownload(deck)
    } catch {
      this.ledger.failDownload(deck)
    } finally { this.downloading.delete(deck); this.changed() }
  }
  stop() { this.stopping = true; this.ledger.stop(); for (const controller of this.controllers.values()) controller.abort(); this.downloading.clear(); clearTimeout(this.backgroundTimer); clearTimeout(this.evictionTimer) }
  get idle() { return this.pending.size === 0 && !this.initializing && !this.draining && this.ledger.idle }
}
