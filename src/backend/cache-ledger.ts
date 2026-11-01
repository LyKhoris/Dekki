import { stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImageKind } from '../shared/contract'
import type { Store } from './store'

export interface CacheRow {
  work: string
  page: number
  kind: ImageKind
  file: string
  size: number
  used: number
  source: string
}
export interface CacheStorage {
  used: number
  budget: number
  protectedBytes: number
  evictableBytes: number
  overBudget: boolean
  protectedOverBudget: boolean
}
export interface DurableJob { work: string; retryAt: number }
export interface ManifestEntry { cursor: number; work: string; page: number; kind: ImageKind }
export interface LedgerIO {
  unlink?: typeof unlink
  report?: (message: string) => void
}

export const cacheKey = (work: string, page: number, kind: ImageKind) => [work, page, kind].join(':')

export const storageMessages = {
  replace: 'Cannot replace cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
  purge: 'Deck deleted, but some cached art could not be removed. Check cache-folder permissions and restart Dekki to retry. Shared, Kept and protected art is preserved.',
  evict: 'Cannot clear cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
  write: 'Artwork storage unavailable. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
} as const
export const downloadMessages = {
  newArtwork: 'New artwork arrived. Resume to include it.',
  changedOriginal: 'An original changed. Resume to update the download.',
  interrupted: 'Download interrupted. Check connection, free space and folder permissions; then retry.',
} as const

const gibibyte = 1024 ** 3

// Sole owner of cache rows, stored-byte accounting, the cache budget and
// eviction. The artwork fetcher writes bytes and asks this ledger to record
// what now exists; no other module reads or writes cache accounting rules.
export class CacheLedger {
  private eviction: Promise<void> = Promise.resolve()
  private evicting = 0
  private stopped = false
  private lastStorageError = ''
  private unlink: typeof unlink
  private report: (message: string) => void
  constructor(private store: Store, private directory: string, io: LedgerIO = {}) {
    this.unlink = io.unlink ?? unlink
    this.report = io.report ?? (() => {})
    // Match store-open behavior: a download reported complete by a previous
    // process is not trusted until its manifest is reconciled after images.
    this.markUnverifiedDownloads()
  }

  budget(): number {
    return this.store.preferences().cacheGiB * gibibyte
  }

  used(): number {
    return (this.store.db.prepare('SELECT coalesce(sum(size),0) AS n FROM cache').get() as { n: number }).n
  }

  // Protected bytes are Kept or manifest-backed artwork. They are deliberately
  // allowed to exceed the budget, so the report distinguishes the evictable
  // part from the part the user or a download pinned.
  storage(): CacheStorage {
    const used = this.used()
    const budget = this.budget()
    const protectedBytes = (this.store.db.prepare(`SELECT coalesce(sum(c.size),0) AS n FROM cache c
      WHERE EXISTS(SELECT 1 FROM keeps k WHERE k.work=c.work)
      OR EXISTS(SELECT 1 FROM cache_protection m WHERE m.work=c.work AND m.page=c.page AND m.kind=c.kind)`).get() as { n: number }).n
    return {
      used, budget, protectedBytes, evictableBytes: Math.max(0, used - protectedBytes),
      overBudget: used > budget, protectedOverBudget: protectedBytes > budget,
    }
  }

  get(work: string, page: number, kind: ImageKind): CacheRow | undefined {
    return this.store.db.prepare('SELECT * FROM cache WHERE work=? AND page=? AND kind=?').get(work, page, kind) as CacheRow | undefined
  }

  // A row is only usable when it still points at the current source and the
  // bytes on disk match the accounting. Both demand reads and startup
  // reconciliation use this one rule.
  async valid(row: CacheRow, source: string | null = row.source): Promise<boolean> {
    return row.source === source &&
      await stat(join(this.directory, row.file)).then(s => s.isFile() && s.size === row.size).catch(() => false)
  }

  touch(work: string, page: number, kind: ImageKind, now = Date.now()) {
    this.store.db.prepare('UPDATE cache SET used=? WHERE work=? AND page=? AND kind=?').run(now, work, page, kind)
  }

  record(row: CacheRow) {
    this.store.db.prepare(`INSERT INTO cache(work,page,kind,file,size,used,source) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(work,page,kind) DO UPDATE SET file=excluded.file,size=excluded.size,used=excluded.used,source=excluded.source`)
      .run(row.work, row.page, row.kind, row.file, row.size, row.used, row.source)
  }

  forget(row: Pick<CacheRow, 'work' | 'page' | 'kind'>) {
    this.store.db.prepare('DELETE FROM cache WHERE work=? AND page=? AND kind=?').run(row.work, row.page, row.kind)
  }

  // A cache file is removed from accounting only after the file is gone. A
  // failed unlink leaves the row and its bytes in place so a retry knows what
  // to remove and cannot claim storage that is still occupied.
  async remove(row: CacheRow) {
    if (row.kind === 'thumb' && row.page === 0) this.queueThumbnail(row.work)
    try { await this.unlink(join(this.directory, row.file)) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.reportStorage(storageMessages.replace)
        throw Error(storageMessages.replace)
      }
    }
    this.forget(row)
  }

  // Cache rows are promises, not facts. A row whose file disappeared, whose
  // source changed or whose bytes no longer match is removed from accounting
  // and its thumbnail is queued for recovery. Metadata is never touched.
  async reconcile() {
    let cursor = 0
    for (;;) {
      const rows = this.page(cursor)
      if (!rows.length || this.stopped) break
      for (const row of rows) {
        cursor = row.cursor
        if (!await this.valid(row, row[row.kind])) await this.remove(row)
      }
    }
  }

  page(cursor: number) {
    return this.store.db.prepare(`SELECT c.rowid AS cursor,c.*,p.thumb,p.full,p.original FROM cache c
      LEFT JOIN pages p ON p.work=c.work AND p.page=c.page WHERE c.rowid>? ORDER BY c.rowid LIMIT 100`).all(cursor) as (CacheRow & { cursor: number; thumb: string | null; full: string | null; original: string | null })[]
  }

  // Protection and membership commits share the removal lane. A synchronous
  // commit either precedes the next unlink's eligibility check or follows its
  // completion; it cannot announce protection while bytes are being removed.
  retain<T>(commit: () => T): Promise<T> {
    this.evicting++
    const result = this.eviction.then(commit).finally(() => { this.evicting-- })
    this.eviction = result.then(() => {}, () => {})
    return result
  }

  evict(exclude = '', pending: (row: CacheRow) => boolean = () => false): Promise<void> {
    this.evicting++
    const result = this.eviction.then(() => this.evictFiles(exclude, pending)).finally(() => { this.evicting-- })
    this.eviction = result.catch(() => {})
    return result
  }

  private async evictFiles(exclude: string, pending: (row: CacheRow) => boolean) {
    const budget = this.budget()
    let used = 0, previousUsed = Number.MAX_SAFE_INTEGER, previousRow = Number.MAX_SAFE_INTEGER
    for (;;) {
      const rows = this.store.db.prepare(`SELECT c.rowid AS cursor,c.* FROM cache c
        WHERE NOT EXISTS(SELECT 1 FROM keeps k WHERE k.work=c.work)
        AND NOT EXISTS(SELECT 1 FROM cache_protection m WHERE m.work=c.work AND m.page=c.page AND m.kind=c.kind)
        AND (used<? OR (used=? AND c.rowid<?)) ORDER BY used DESC,c.rowid DESC LIMIT 100`)
        .all(previousUsed, previousUsed, previousRow) as (CacheRow & { cursor: number })[]
      if (!rows.length || this.stopped) break
      for (const row of rows) {
        previousUsed = row.used; previousRow = row.cursor
        used += row.size
        // Keep the newest resident artwork and anything a live request needs.
        if (used <= budget || row.file === exclude || pending(row)) continue
        try { await this.unlink(join(this.directory, row.file)) }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            this.reportStorage(storageMessages.evict)
            throw Error(storageMessages.evict)
          }
        }
        this.forget(row)
      }
    }
  }

  stop() { this.stopped = true }
  get idle() { return this.evicting === 0 }

  // Durable thumbnail jobs. Page commits and cache invalidation only enqueue;
  // the queue itself is the single trigger for background thumbnail work.
  queueThumbnail(work: string) {
    if (!this.needed(work, 0, 'thumb')) return
    this.store.db.prepare('INSERT OR IGNORE INTO image_jobs(work) VALUES (?)').run(work)
  }

  queueMissingThumbnail(work: string) {
    this.store.db.prepare(`INSERT OR IGNORE INTO image_jobs(work) SELECT ? WHERE NOT EXISTS(
      SELECT 1 FROM cache WHERE work=? AND kind='thumb' AND page=0)`).run(work, work)
  }

  // A v1 library that upgrades gains the image_jobs table; the migration marks
  // the backfill as pending and the ledger performs it here, once, so no schema
  // code owns runtime job writes.
  completeLegacyJobBackfill() {
    const pending = this.store.db.prepare("SELECT value FROM preferences WHERE key='image-jobs-backfill'").get()
    if (!pending) return
    this.store.db.transaction(() => {
      this.store.db.prepare(`INSERT OR IGNORE INTO image_jobs(work) SELECT id FROM works WHERE NOT EXISTS(
        SELECT 1 FROM cache WHERE cache.work=works.id AND kind='thumb' AND page=0)`).run()
      this.store.db.prepare("DELETE FROM preferences WHERE key='image-jobs-backfill'").run()
    })()
  }

  // Thumbnails cached before a restart may still need their palette extracted.
  queueInterruptedPalettes() {
    this.store.db.prepare(`INSERT OR IGNORE INTO image_jobs(work) SELECT w.id FROM works w
      WHERE w.palette IS NULL AND EXISTS(SELECT 1 FROM cache c WHERE c.work=w.id AND c.kind='thumb' AND c.page=0)
      AND (EXISTS(SELECT 1 FROM membership m WHERE m.work=w.id) OR EXISTS(SELECT 1 FROM keeps k WHERE k.work=w.id)
        OR EXISTS(SELECT 1 FROM cache_protection p WHERE p.work=w.id AND p.kind='thumb' AND p.page=0))`).run()
  }

  jobs(now = Date.now(), limit = 20): DurableJob[] {
    return this.store.db.prepare('SELECT work,retry_at AS retryAt FROM image_jobs WHERE retry_at<=? ORDER BY rowid DESC LIMIT ?')
      .all(now, limit) as DurableJob[]
  }

  hasJob(work: string): boolean {
    return !!this.store.db.prepare('SELECT 1 FROM image_jobs WHERE work=?').get(work)
  }

  completeJob(work: string) {
    this.store.db.prepare('DELETE FROM image_jobs WHERE work=?').run(work)
  }

  retryJob(work: string, at: number) {
    this.store.db.prepare('UPDATE image_jobs SET retry_at=? WHERE work=?').run(at, work)
  }

  // Transfer historical protection before its owning Deck is removed, then
  // schedule only exclusive and unprotected cache entries for removal.
  detachDeck(deck: string, purge: boolean) {
    this.store.db.prepare('INSERT OR IGNORE INTO retained_manifest SELECT work,page,kind FROM manifest WHERE deck=?').run(deck)
    this.store.db.prepare('DELETE FROM manifest WHERE deck=?').run(deck)
    if (purge) this.store.db.prepare(`INSERT OR IGNORE INTO cache_purges SELECT c.work,c.page,c.kind FROM cache c
      JOIN membership m ON m.work=c.work WHERE m.deck=?
      AND NOT EXISTS(SELECT 1 FROM membership other WHERE other.work=c.work AND other.deck<>?)
      AND NOT EXISTS(SELECT 1 FROM keeps k WHERE k.work=c.work)
      AND NOT EXISTS(SELECT 1 FROM cache_protection p WHERE p.work=c.work AND p.page=c.page AND p.kind=c.kind)`).run(deck, deck)
  }

  needed(work: string, page: number, kind: ImageKind): boolean {
    return !!this.store.db.prepare(`SELECT 1 WHERE EXISTS(SELECT 1 FROM membership WHERE work=?)
      OR EXISTS(SELECT 1 FROM keeps WHERE work=?)
      OR EXISTS(SELECT 1 FROM cache_protection WHERE work=? AND page=? AND kind=?)`).get(work, work, work, page, kind)
  }

  queueCancelledImage(work: string, page: number, kind: ImageKind) {
    if (!this.needed(work, page, kind)) this.store.db.prepare('INSERT OR IGNORE INTO cache_purges VALUES (?,?,?)').run(work, page, kind)
  }

  purging(work: string, page: number, kind: ImageKind): boolean {
    return !!this.store.db.prepare('SELECT 1 FROM cache_purges WHERE work=? AND page=? AND kind=?').get(work, page, kind)
  }

  // Share the eviction lane: accounting is forgotten only after unlink succeeds.
  // The durable queue resumes after interruption, and protection is rechecked so
  // a new membership or Keep can rescue an image before its purge starts.
  purge(): Promise<void> {
    this.evicting++
    const result = this.eviction.then(async () => {
      for (;;) {
        const rows = this.store.db.prepare(`SELECT p.rowid AS cursor,p.work,p.page,p.kind,c.file,c.size,c.used,c.source
          FROM cache_purges p LEFT JOIN cache c ON c.work=p.work AND c.page=p.page AND c.kind=p.kind ORDER BY p.rowid LIMIT 100`).all() as (CacheRow & { cursor: number })[]
        if (!rows.length || this.stopped) return
        for (const row of rows) {
          if (row.file && !this.needed(row.work, row.page, row.kind)) {
            try { await this.unlink(join(this.directory, row.file)) }
            catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                this.reportStorage(storageMessages.purge)
                throw Error(storageMessages.purge)
              }
            }
            this.forget(row)
          }
          this.store.db.prepare('DELETE FROM cache_purges WHERE rowid=?').run(row.cursor)
        }
      }
    }).finally(() => { this.evicting-- })
    this.eviction = result.catch(() => {})
    return result
  }

  discardOrphanJobs() {
    this.store.db.prepare(`DELETE FROM image_jobs WHERE NOT EXISTS(SELECT 1 FROM membership m WHERE m.work=image_jobs.work)
      AND NOT EXISTS(SELECT 1 FROM keeps k WHERE k.work=image_jobs.work)
      AND NOT EXISTS(SELECT 1 FROM cache_protection p WHERE p.work=image_jobs.work AND p.page=0 AND p.kind='thumb')`).run()
  }

  // A manifest row durably protects exactly its Work/page/variant.
  beginDownload(deck: string) {
    this.store.db.transaction(() => {
      this.store.db.prepare(`INSERT OR IGNORE INTO manifest
        SELECT ?,p.work,p.page,'original' FROM pages p JOIN membership m ON m.work=p.work WHERE m.deck=?`).run(deck, deck)
      this.store.db.prepare(`INSERT OR IGNORE INTO manifest
        SELECT ?,p.work,p.page,'thumb' FROM pages p JOIN membership m ON m.work=p.work WHERE m.deck=? AND p.page=0`).run(deck, deck)
      this.store.db.prepare("UPDATE decks SET download_state='running',download_error=NULL WHERE id=?").run(deck)
    })()
  }

  pauseDownload(deck: string) {
    this.store.db.prepare("UPDATE decks SET download_state='paused' WHERE id=?").run(deck)
  }

  nextManifest(deck: string, cursor: number): ManifestEntry | undefined {
    return this.store.db.prepare('SELECT rowid AS cursor,work,page,kind FROM manifest WHERE deck=? AND rowid>? ORDER BY rowid LIMIT 1')
      .get(deck, cursor) as ManifestEntry | undefined
  }

  finishDownload(deck: string) {
    const missing = this.missingManifestEntries(deck)
    this.store.db.prepare('UPDATE decks SET download_state=?,download_error=? WHERE id=?')
      .run(this.downloadComplete(deck) ? 'complete' : 'paused', missing ? downloadMessages.newArtwork : null, deck)
  }

  failDownload(deck: string) {
    this.store.db.prepare("UPDATE decks SET download_state='error',download_error=? WHERE id=?").run(downloadMessages.interrupted, deck)
  }

  // Startup verification: a complete download is re-derived from its manifest
  // instead of trusting the last process's state. An interrupted run pauses.
  verifyDownloads() {
    this.store.db.transaction(() => {
      this.markUnverifiedDownloads()
      const rows = this.store.db.prepare("SELECT id FROM decks WHERE download_state='verifying'").all() as { id: string }[]
      const update = this.store.db.prepare('UPDATE decks SET download_state=? WHERE id=?')
      for (const row of rows) update.run(this.downloadComplete(row.id) ? 'complete' : 'paused', row.id)
    })()
  }

  // A new membership after a completed download means the copy silently omits
  // art, so it pauses until the owner resumes it.
  newArrival(deck: string) {
    this.store.db.prepare("UPDATE decks SET download_state='paused' WHERE id=? AND download_state='complete'").run(deck)
  }

  originalChanged(work: string) {
    this.store.db.prepare("UPDATE decks SET download_state='paused',download_error=? WHERE id IN (SELECT deck FROM manifest WHERE work=?) AND download_state='complete'")
      .run(downloadMessages.changedOriginal, work)
  }

  pauseDownloads(work: string) {
    this.store.db.prepare("UPDATE decks SET download_state='paused' WHERE id IN (SELECT deck FROM manifest WHERE work=?) AND download_state='complete'").run(work)
  }

  // A download reported complete by a previous process is not trusted until its
  // manifest is reconciled; an interrupted run pauses. The constructor and
  // startup verification apply this one rule.
  private markUnverifiedDownloads() {
    this.store.db.prepare("UPDATE decks SET download_state=CASE WHEN download_state='complete' THEN 'verifying' ELSE 'paused' END WHERE download_state IN ('running','complete')").run()
  }

  private missingManifestEntries(deck: string): number {
    return (this.store.db.prepare(`SELECT count(*) AS n FROM pages p JOIN membership m ON m.work=p.work
      WHERE m.deck=? AND NOT EXISTS(SELECT 1 FROM manifest f WHERE f.deck=m.deck AND f.work=p.work AND f.page=p.page AND f.kind='original')`)
      .get(deck) as { n: number }).n
  }

  private downloadComplete(deck: string): boolean {
    const manifest = (this.store.db.prepare('SELECT count(*) AS n FROM manifest WHERE deck=?').get(deck) as { n: number }).n
    if (!manifest) return false
    const uncached = (this.store.db.prepare(`SELECT count(*) AS n FROM manifest m LEFT JOIN cache c
      ON c.work=m.work AND c.page=m.page AND c.kind=m.kind WHERE m.deck=? AND c.file IS NULL`).get(deck) as { n: number }).n
    return !uncached && !this.missingManifestEntries(deck)
  }

  private reportStorage(message: string) {
    if (message !== this.lastStorageError) { this.lastStorageError = message; this.report(message) }
  }
}
