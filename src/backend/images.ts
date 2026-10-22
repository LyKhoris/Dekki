import { createWriteStream } from 'node:fs'
import { mkdir, stat, rename, unlink } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'
import { Store } from './store'

type Kind = 'thumb' | 'full' | 'original'
interface ImageIO {
  fetch: typeof fetch
  unlink: typeof unlink
  palette: (file: string) => Promise<string>
}
const imageIO: ImageIO = {
  fetch: (...args) => fetch(...args), unlink,
  palette: async file => { const { dominant } = await sharp(file).stats(); return `rgb(${dominant.r} ${dominant.g} ${dominant.b})` }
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
  constructor(private store: Store, private directory: string, private changed: () => void, private io: ImageIO = imageIO, private report: (message: string) => void = () => {}) {}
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
  private async removeCached(row: any) {
    if (row.kind === 'thumb' && row.page === 0) this.store.db.prepare('INSERT OR IGNORE INTO image_jobs(work) VALUES (?)').run(row.work)
    try { await this.io.unlink(join(this.directory, row.file)) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { const message = 'Cannot replace cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.'; this.reportStorage(message); throw Error(message) } }
    this.store.db.prepare('DELETE FROM cache WHERE work=? AND page=? AND kind=?').run(row.work, row.page, row.kind)
  }
  private async initialize() {
    await mkdir(this.directory, { recursive: true })
    let cursor = 0
    for (;;) {
      const rows = this.store.db.prepare(`SELECT c.rowid AS cursor,c.*,p.thumb,p.full,p.original FROM cache c
        LEFT JOIN pages p ON p.work=c.work AND p.page=c.page WHERE c.rowid>? ORDER BY c.rowid LIMIT 100`).all(cursor) as any[]
      if (!rows.length || this.stopping) break
      for (const row of rows) {
        cursor = row.cursor
        const ok = row.source === row[row.kind] && await stat(join(this.directory, row.file)).then(s => s.isFile() && s.size === row.size).catch(() => false)
        if (!ok) await this.removeCached(row)
      }
    }
    if (this.stopping) return
    this.store.db.prepare(`INSERT OR IGNORE INTO image_jobs(work) SELECT w.id FROM works w
      WHERE w.palette IS NULL AND EXISTS(SELECT 1 FROM cache c WHERE c.work=w.id AND c.kind='thumb' AND c.page=0)`).run()
    this.store.db.prepare(`UPDATE decks SET download_state=CASE WHEN
      EXISTS(SELECT 1 FROM manifest WHERE deck=decks.id)
      AND NOT EXISTS(SELECT 1 FROM manifest m LEFT JOIN cache c ON c.work=m.work AND c.page=m.page AND c.kind=m.kind WHERE m.deck=decks.id AND c.file IS NULL)
      AND NOT EXISTS(SELECT 1 FROM pages p JOIN membership m ON m.work=p.work WHERE m.deck=decks.id AND NOT EXISTS(SELECT 1 FROM manifest f WHERE f.deck=m.deck AND f.work=p.work AND f.page=p.page AND f.kind='original'))
      THEN 'complete' ELSE 'paused' END WHERE download_state='verifying'`).run()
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
  async get(work: string, page: number, kind: Kind): Promise<string> {
    if (this.stopping) throw Error('Application is closing')
    const key = [work, page, kind].join(':')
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
  private async load(work: string, page: number, kind: Kind, signal: AbortSignal) {
    if (this.initializationFailed) this.init()
    await this.initialization
    const metadata = this.store.db.prepare('SELECT * FROM pages WHERE work=? AND page=?').get(work, page) as any
    if (!metadata) throw Error('Artwork page unavailable')
    const sourceURL = metadata[kind]
    const cached = this.store.db.prepare('SELECT * FROM cache WHERE work=? AND page=? AND kind=?').get(work, page, kind) as any
    if (cached) {
      const path = join(this.directory, cached.file)
      if (cached.source === sourceURL && await stat(path).then(s => s.isFile() && s.size === cached.size).catch(() => false)) {
        this.store.db.prepare('UPDATE cache SET used=? WHERE work=? AND page=? AND kind=?').run(Date.now(), work, page, kind)
        if (kind === 'thumb' && page === 0) await this.finishThumbnail(work, path)
        return path
      }
      await this.removeCached(cached)
      if (kind === 'thumb' && page === 0 && cached.source !== sourceURL) this.store.db.prepare('UPDATE works SET palette=NULL WHERE id=?').run(work)
      this.store.db.prepare("UPDATE decks SET download_state='paused' WHERE id IN (SELECT deck FROM manifest WHERE work=?) AND download_state='complete'").run(work)
      this.changed()
    }
    if (kind === 'thumb' && page === 0) this.store.db.prepare('INSERT OR IGNORE INTO image_jobs(work) VALUES (?)').run(work)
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
      await rename(temporary, target)
      const size = (await stat(target)).size
      this.store.db.prepare('INSERT INTO cache(work,page,kind,file,size,used,source) VALUES (?,?,?,?,?,?,?) ON CONFLICT(work,page,kind) DO UPDATE SET file=excluded.file,size=excluded.size,used=excluded.used,source=excluded.source')
        .run(work, page, kind, file, size, Date.now(), sourceURL)
      if (kind === 'thumb' && page === 0) await this.finishThumbnail(work, target, true)
      await this.evict(file)
      if (kind === 'thumb' && page === 0) this.store.db.prepare('DELETE FROM image_jobs WHERE work=?').run(work)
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
        const message = 'Artwork storage unavailable. Check free space and cache-folder permissions; then retry. Metadata is preserved.'
        this.reportStorage(message)
        throw Error(message)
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
    this.store.db.prepare('DELETE FROM image_jobs WHERE work=?').run(work)
  }
  private eviction: Promise<void> = Promise.resolve()
  private evicting = 0
  evict(exclude = ''): Promise<void> {
    this.evicting++
    const result = this.eviction.then(() => this.evictFiles(exclude)).finally(() => { this.evicting-- })
    this.eviction = result.catch(() => {})
    return result
  }
  private async evictFiles(exclude: string) {
    const budget = this.store.preferences().cacheGiB * 1024 ** 3
    let used = 0, previousUsed = Number.MAX_SAFE_INTEGER, previousRow = Number.MAX_SAFE_INTEGER
    for (;;) {
      const rows = this.store.db.prepare(`SELECT c.rowid AS cursor,c.* FROM cache c
        WHERE NOT EXISTS(SELECT 1 FROM keeps k WHERE k.work=c.work)
        AND NOT EXISTS(SELECT 1 FROM manifest m WHERE m.work=c.work AND m.page=c.page AND m.kind=c.kind)
        AND (used<? OR (used=? AND c.rowid<?)) ORDER BY used DESC,c.rowid DESC LIMIT 100`)
        .all(previousUsed, previousUsed, previousRow) as any[]
      if (!rows.length || this.stopping) break
      for (const row of rows) {
        previousUsed = row.used; previousRow = row.cursor
        used += row.size
        if (used <= budget || row.file === exclude || this.pending.has([row.work, row.page, row.kind].join(':'))) continue
        try { await this.io.unlink(join(this.directory, row.file)) }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { const message = 'Cannot clear cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.'; this.reportStorage(message); throw Error(message) } }
        this.store.db.prepare('DELETE FROM cache WHERE work=? AND page=? AND kind=?').run(row.work, row.page, row.kind)
      }
    }
  }
  thumbnails(_ids: string[]) { clearTimeout(this.backgroundTimer); void this.drain() }
  private draining = false
  private async drain() {
    if (this.draining || this.stopping) return
    this.draining = true
    try {
      // Only a small batch is resident; pending jobs survive restart.
      const jobs = this.store.db.prepare('SELECT work FROM image_jobs WHERE retry_at<=? ORDER BY rowid DESC LIMIT 20').all(Date.now()) as { work: string }[]
      for (const job of jobs) {
        if (this.stopping) break
        try {
          await this.get(job.work, 0, 'thumb')
          this.store.db.prepare('DELETE FROM image_jobs WHERE work=?').run(job.work)
        } catch {
          this.store.db.prepare('UPDATE image_jobs SET retry_at=? WHERE work=?').run(Date.now() + 60_000, job.work)
        }
      }
    } finally {
      this.draining = false
      if (!this.stopping) this.backgroundTimer = setTimeout(() => void this.drain(), 2000)
    }
  }
  async download(deck: string, start: boolean) {
    this.store.deck(deck)
    if (!start) {
      this.downloading.delete(deck)
      this.store.db.prepare("UPDATE decks SET download_state='paused' WHERE id=?").run(deck)
      this.changed(); return
    }
    if (this.downloading.has(deck)) return
    this.store.db.transaction(() => {
      this.store.db.prepare(`INSERT OR IGNORE INTO manifest
        SELECT ?,p.work,p.page,'original' FROM pages p JOIN membership m ON m.work=p.work WHERE m.deck=?`).run(deck, deck)
      this.store.db.prepare(`INSERT OR IGNORE INTO manifest
        SELECT ?,p.work,p.page,'thumb' FROM pages p JOIN membership m ON m.work=p.work WHERE m.deck=? AND p.page=0`).run(deck, deck)
      this.store.db.prepare("UPDATE decks SET download_state='running',download_error=NULL WHERE id=?").run(deck)
    })()
    this.downloading.add(deck); this.changed()
    void this.runDownload(deck)
  }
  private async runDownload(deck: string) {
    try {
      let cursor = 0
      for (;;) {
        const row = this.store.db.prepare('SELECT rowid AS cursor,work,page,kind FROM manifest WHERE deck=? AND rowid>? ORDER BY rowid LIMIT 1').get(deck, cursor) as any
        if (!row) break
        cursor = row.cursor
        if (!this.downloading.has(deck) || this.stopping) return
        await this.get(row.work, row.page, row.kind)
        this.changed()
      }
      if (!this.downloading.has(deck) || this.stopping) return
      // New memberships arriving during download require another explicit pass.
      const missing = this.store.db.prepare(`SELECT count(*) AS n FROM pages p JOIN membership m ON m.work=p.work
        WHERE m.deck=? AND NOT EXISTS(SELECT 1 FROM manifest f WHERE f.deck=m.deck AND f.work=p.work AND f.page=p.page AND f.kind='original')`).get(deck) as any
      this.store.db.prepare('UPDATE decks SET download_state=?,download_error=? WHERE id=?')
        .run(missing.n ? 'paused' : 'complete', missing.n ? 'New artwork arrived. Resume to include it.' : null, deck)
    } catch {
      this.store.db.prepare("UPDATE decks SET download_state='error',download_error='Download interrupted. Check connection, free space and folder permissions; then retry.' WHERE id=?").run(deck)
    } finally { this.downloading.delete(deck); this.changed() }
  }
  stop() { this.stopping = true; for (const controller of this.controllers.values()) controller.abort(); this.downloading.clear(); clearTimeout(this.backgroundTimer); clearTimeout(this.evictionTimer) }
  get idle() { return this.pending.size === 0 && !this.initializing && !this.draining && !this.evicting }
}
