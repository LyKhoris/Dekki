import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { Store } from './store'

export type ImageKind = 'thumb' | 'full' | 'original'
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
export interface LedgerIO {
  unlink?: typeof unlink
  report?: (message: string) => void
}

export const cacheKey = (work: string, page: number, kind: ImageKind) => [work, page, kind].join(':')

export const storageMessages = {
  replace: 'Cannot replace cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
  evict: 'Cannot clear cached artwork. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
  write: 'Artwork storage unavailable. Check free space and cache-folder permissions; then retry. Metadata is preserved.',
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
      OR EXISTS(SELECT 1 FROM manifest m WHERE m.work=c.work AND m.page=c.page AND m.kind=c.kind)`).get() as { n: number }).n
    return {
      used, budget, protectedBytes, evictableBytes: Math.max(0, used - protectedBytes),
      overBudget: used > budget, protectedOverBudget: protectedBytes > budget,
    }
  }

  get(work: string, page: number, kind: ImageKind): CacheRow | undefined {
    return this.store.db.prepare('SELECT * FROM cache WHERE work=? AND page=? AND kind=?').get(work, page, kind) as CacheRow | undefined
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
    try { await this.unlink(join(this.directory, row.file)) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.reportStorage(storageMessages.replace)
        throw Error(storageMessages.replace)
      }
    }
    this.forget(row)
  }

  page(cursor: number) {
    return this.store.db.prepare(`SELECT c.rowid AS cursor,c.*,p.thumb,p.full,p.original FROM cache c
      LEFT JOIN pages p ON p.work=c.work AND p.page=c.page WHERE c.rowid>? ORDER BY c.rowid LIMIT 100`).all(cursor) as (CacheRow & { cursor: number; thumb: string | null; full: string | null; original: string | null })[]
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
        AND NOT EXISTS(SELECT 1 FROM manifest m WHERE m.work=c.work AND m.page=c.page AND m.kind=c.kind)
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

  private reportStorage(message: string) {
    if (message !== this.lastStorageError) { this.lastStorageError = message; this.report(message) }
  }
}
