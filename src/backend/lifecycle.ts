import { randomUUID } from 'node:crypto'
import type { Store } from './store'
import type { CacheLedger } from './cache-ledger'
import { RemoteError } from './pixiv'

const searchVersion = 2 // Pixiv default (partial tag) matching; v1 was exact.

export type WindowKind = 'history' | 'catchup'
export interface CrawlWork {
  id: string
  deck: string
  kind: WindowKind
  start: string
  end: string
  offset: number
  attempts: number
  tags: string[]
}

// Sole owner of Deck identity, crawl windows, state and derived completeness.
// Search, visits, jobs, sessions and the crawler all express intent here; no
// other module writes Deck or window transition state.
export class DeckLifecycle {
  constructor(private store: Store, private changed: () => void = () => {}, private cache?: CacheLedger) {
    this.reconcileStartup()
  }

  // A Deck that was running at shutdown is queued on next launch. Freshness
  // that was being checked cannot be trusted, so it becomes stale.
  private reconcileStartup() {
    this.store.db.transaction(() => {
      const old = this.store.db.prepare('SELECT id,retry_at FROM decks WHERE search_version<?').all(searchVersion) as { id: string; retry_at: number | null }[]
      for (const deck of old) {
        const pending = this.store.db.prepare("SELECT max(retry_at) AS retry,max(attempts) AS attempts FROM windows WHERE deck=? AND status='pending'").get(deck.id) as { retry: number | null; attempts: number | null }
        // No exact-tag cursor, exhausted window or saturated gap can establish
        // coverage for the broader search. Retain every membership and its
        // curation while replacing only the coverage checkpoint.
        this.store.db.prepare('DELETE FROM windows WHERE deck=?').run(deck.id)
        this.addWindow(deck.id, '1970-01-01', new Date().toISOString().slice(0, 10))
        this.store.db.prepare('UPDATE windows SET retry_at=?,attempts=? WHERE deck=?')
          .run(Math.max(pending.retry ?? 0, deck.retry_at ?? 0), pending.attempts ?? 0, deck.id)
        this.store.db.prepare(`UPDATE decks SET search_version=?,completeness='Indexing',freshness='unchecked',last_checked=NULL,
          state=CASE WHEN state IN ('idle','running') THEN 'queued' ELSE state END,
          reason=CASE WHEN state IN ('backoff','needs-login','error') THEN reason ELSE NULL END
          WHERE id=?`).run(searchVersion, deck.id)
      }
      this.store.db.prepare("UPDATE decks SET freshness='stale' WHERE freshness='checking'").run()
      this.store.db.prepare("UPDATE decks SET state='queued' WHERE state='running'").run()
    })()
  }

  normalize(tags: string[]): string[] {
    return [...new Set(tags.map(tag => tag.trim()).filter(Boolean))].sort()
  }

  identity(tags: string[]): string {
    return JSON.stringify(this.normalize(tags))
  }

  find(tags: string[]): string | null {
    const row = this.store.db.prepare('SELECT id FROM decks WHERE identity=?').get(this.identity(tags)) as { id: string } | undefined
    return row?.id ?? null
  }

  create(tags: string[]): string {
    const normalized = this.normalize(tags)
    const id = randomUUID()
    this.store.db.prepare('INSERT INTO decks(id,identity,name,tags,sort,search_version) VALUES (?,?,?,?,?,?)')
      .run(id, JSON.stringify(normalized), normalized.join(' + '), JSON.stringify(normalized), this.store.preferences().defaultSort, searchVersion)
    this.addWindow(id, '1970-01-01', new Date().toISOString().slice(0, 10))
    this.store.recent(normalized)
    return id
  }

  // First page and Deck creation are one atomic commit: an invalid first page
  // never leaves an empty Deck behind.
  async start(tags: string[], works: any[], next: number | null): Promise<string> {
    const normalized = this.normalize(tags)
    const commit = this.store.db.transaction(() => {
      const existing = this.store.db.prepare('SELECT id FROM decks WHERE identity=?').get(JSON.stringify(normalized)) as { id: string } | undefined
      // Another initial search may have committed while this response waited.
      // Its Deck now owns the checkpoint and any intervening user actions.
      if (existing) { this.store.recent(normalized); return existing.id }
      const deck = this.create(normalized)
      const window = this.store.db.prepare('SELECT id FROM windows WHERE deck=? ORDER BY rowid LIMIT 1').get(deck) as { id: string }
      this.commit(deck, window.id, works, next)
      if (next === null) {
        this.store.db.prepare("UPDATE decks SET state='idle',completeness='Complete',freshness='current',last_checked=? WHERE id=?").run(Date.now(), deck)
      }
      return deck
    })
    const id = this.cache ? await this.cache.retain(commit) : commit()
    this.changed()
    return id
  }

  remove(deck: string, purge: boolean) {
    this.store.db.transaction(() => {
      this.store.deck(deck)
      this.cache?.detachDeck(deck, purge)
      this.store.db.prepare('DELETE FROM windows WHERE deck=?').run(deck)
      this.store.db.prepare('DELETE FROM membership WHERE deck=?').run(deck)
      this.store.db.prepare('DELETE FROM decks WHERE id=?').run(deck)
      this.cache?.discardOrphanJobs()
    })()
    this.store.revision++
    this.changed()
  }

  open(deck: string) {
    const d = this.store.deck(deck)
    this.store.db.prepare('UPDATE decks SET visit_cutoff=?,last_viewed=? WHERE id=?').run(d.last_viewed, Date.now(), deck)
    this.store.revision++
    this.refresh(deck)
  }

  // A shallow catch-up window runs ahead of unfinished history. Reopening
  // before it settles reuses the queued window instead of duplicating work.
  refresh(deck: string) {
    this.store.deck(deck)
    this.store.db.transaction(() => {
      const pending = this.store.db.prepare("SELECT id FROM windows WHERE deck=? AND kind='catchup' AND status='pending'").get(deck)
      if (!pending) {
        const latest = this.store.db.prepare('SELECT max(w.date) AS date FROM works w JOIN membership m ON m.work=w.id WHERE m.deck=?').get(deck) as { date: string | null }
        const start = latest.date ? new Date(Date.parse(latest.date) - 86400000).toISOString().slice(0, 10) : '1970-01-01'
        this.addWindow(deck, start, new Date().toISOString().slice(0, 10), 'catchup')
        // A newly queued catch-up must respect the Deck's existing temporary
        // failure deadline, including when startup follows a coverage upgrade.
        this.store.db.prepare(`UPDATE windows SET retry_at=max(retry_at,coalesce((SELECT retry_at FROM decks WHERE id=?),0),
          coalesce((SELECT max(retry_at) FROM windows WHERE deck=? AND status='pending'),0))
          WHERE deck=? AND kind='catchup' AND status='pending'`).run(deck, deck, deck)
      }
      this.store.db.prepare("UPDATE decks SET state=CASE WHEN state='idle' THEN 'queued' ELSE state END,freshness=CASE WHEN state IN ('error','needs-login') THEN freshness ELSE 'checking' END WHERE id=?").run(deck)
    })()
    this.changed()
  }

  act(deck: string, action: 'pause' | 'resume' | 'refresh') {
    if (action === 'refresh') return this.refresh(deck)
    this.store.deck(deck)
    this.store.db.transaction(() => {
      // Explicit intervention retries local failures immediately. Pixiv's separate
      // durable account deadline still gates every HTTP request.
      if (action === 'resume') {
        this.store.db.prepare("UPDATE windows SET retry_at=0,attempts=0 WHERE deck=? AND status='pending'").run(deck)
        // Opening the Deck may queue a catch-up before the retry runs. Do not
        // let it inherit a local deadline that this intervention just cleared.
        this.store.db.prepare('UPDATE decks SET failure=NULL,retry_at=NULL WHERE id=?').run(deck)
      }
      this.store.db.prepare('UPDATE decks SET state=?,reason=NULL WHERE id=?').run(action === 'pause' ? 'paused' : 'queued', deck)
    })()
    this.changed()
  }

  authRestored() {
    this.store.db.transaction(() => {
      this.store.db.prepare("UPDATE windows SET retry_at=0,attempts=0 WHERE status='pending' AND deck IN (SELECT id FROM decks WHERE state='needs-login')").run()
      this.store.db.prepare("UPDATE decks SET state='queued',reason=NULL,failure=NULL,retry_at=NULL WHERE state='needs-login'").run()
    })()
    this.changed()
  }

  logout() {
    this.store.db.prepare("UPDATE decks SET state='needs-login',failure=NULL,retry_at=NULL WHERE state IN ('running','queued','backoff')").run()
    this.changed()
  }

  // The request loop asks for exactly one eligible unit of work. Starting the
  // work and recognising a saturated window is a lifecycle decision, not a
  // crawler decision.
  next(now = Date.now()): CrawlWork | null {
    const w = this.store.db.prepare(`SELECT w.*,d.tags FROM windows w JOIN decks d ON d.id=w.deck
      WHERE w.status='pending' AND d.state IN ('queued','running','backoff')
      ORDER BY CASE WHEN d.state IN ('running','backoff') THEN 0 ELSE 1 END,d.rowid,CASE WHEN w.kind='catchup' THEN 0 ELSE 1 END,w.end DESC,w.start DESC LIMIT 1`).get() as any
    if (!w || w.retry_at > now) return null
    const work: CrawlWork = {
      id: w.id, deck: w.deck, kind: w.kind === 'catchup' ? 'catchup' : 'history',
      start: w.start, end: w.end, offset: w.offset, attempts: w.attempts, tags: JSON.parse(w.tags),
    }
    this.begin(work)
    if (work.offset >= 5000) { this.split(work); return null }
    return work
  }

  async complete(work: CrawlWork, works: any[], next: number | null) {
    const commit = () => {
      // Deletion may have removed this window while its page waited for cache
      // removal. Recheck inside the serialized ownership commit.
      if (!this.store.db.prepare('SELECT 1 FROM windows WHERE id=? AND deck=?').get(work.id, work.deck)) return
      this.store.db.transaction(() => this.commit(work.deck, work.id, works, next))()
      this.settle(work)
      this.changed()
    }
    if (this.cache) await this.cache.retain(commit)
    else commit()
  }

  canCollect(work: CrawlWork): boolean {
    return !!this.store.db.prepare(`SELECT 1 FROM windows w JOIN decks d ON d.id=w.deck
      WHERE w.id=? AND w.deck=? AND w.status='pending' AND d.state IN ('running','queued','backoff')`).get(work.id, work.deck)
  }

  fail(work: CrawlWork, error: RemoteError) {
    const attempts = work.attempts + 1
    const retry = Math.max(error.retry, Math.min(3600_000, 2000 * 2 ** Math.min(attempts, 10)))
    const retryAt = Date.now() + retry
    const state = error.kind === 'auth' ? 'needs-login' : error.kind === 'protocol' ? 'error' : 'backoff'
    this.store.db.transaction(() => {
      this.store.db.prepare('UPDATE windows SET retry_at=?,attempts=? WHERE id=?').run(retryAt, attempts, work.id)
      this.store.db.prepare("UPDATE decks SET state=CASE WHEN state='paused' THEN state ELSE ? END,reason=?,failure=?,retry_at=?,freshness=CASE WHEN ?='catchup' THEN 'stale' ELSE freshness END WHERE id=?")
        .run(state, error.message, error.kind, state === 'backoff' ? retryAt : null, work.kind, work.deck)
      if (error.kind === 'throttle') this.store.db.prepare("UPDATE windows SET retry_at=max(retry_at,?) WHERE status='pending'").run(retryAt)
    })()
    this.changed()
  }

  private begin(work: CrawlWork) {
    this.store.db.transaction(() => {
      this.store.db.prepare("UPDATE decks SET state='queued' WHERE state='running' AND id<>?").run(work.deck)
      this.store.db.prepare("UPDATE decks SET state='running',freshness=CASE WHEN ?='catchup' THEN 'checking' ELSE freshness END WHERE id=?").run(work.kind, work.deck)
    })()
    this.changed()
  }

  private split(work: CrawlWork) {
    const start = Date.parse(work.start), end = Date.parse(work.end)
    this.store.db.transaction(() => {
      if (end === start) {
        this.store.db.prepare("UPDATE windows SET status='unresolved',reason='Smallest date window saturated at the API offset cap' WHERE id=?").run(work.id)
        this.store.db.prepare("UPDATE decks SET completeness='Partial',reason='A saturated daily window cannot be enumerated exhaustively' WHERE id=?").run(work.deck)
      } else {
        // Inclusive one-day overlap protects boundary dates; membership deduplicates IDs.
        const middle = new Date(start + Math.floor((end - start) / 86400000 / 2) * 86400000).toISOString().slice(0, 10)
        this.store.db.prepare("UPDATE windows SET status='split' WHERE id=?").run(work.id)
        this.addWindow(work.deck, work.start, middle, work.kind)
        this.addWindow(work.deck, end - start <= 86400000 ? work.end : middle, work.end, work.kind)
      }
    })()
    this.settle(work)
    this.changed()
  }

  private settle(work: CrawlWork) {
    const remaining = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='history' AND status='pending'").get(work.deck) as { n: number }
    const unresolved = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND status='unresolved'").get(work.deck) as { n: number }
    this.store.db.prepare("UPDATE decks SET completeness=?,reason=CASE WHEN ? THEN 'Some date windows remain saturated; available API coverage is incomplete' ELSE reason END WHERE id=?")
      .run(unresolved.n ? 'Partial' : remaining.n ? 'Indexing' : 'Complete', unresolved.n, work.deck)
    const catchup = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='catchup' AND status='pending'").get(work.deck) as { n: number }
    const gaps = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='catchup' AND status='unresolved'").get(work.deck) as { n: number }
    if (work.kind === 'catchup' && !catchup.n) {
      this.store.db.prepare("UPDATE decks SET freshness=?,last_checked=CASE WHEN ? THEN ? ELSE last_checked END WHERE id=?")
        .run(gaps.n ? 'stale' : 'current', Number(!gaps.n), Date.now(), work.deck)
    }
    if (!remaining.n && !catchup.n && !unresolved.n) {
      this.store.db.prepare("UPDATE decks SET freshness='current',last_checked=? WHERE id=? AND freshness='unchecked'").run(Date.now(), work.deck)
    }
    if (!remaining.n && !catchup.n) {
      this.store.db.prepare("UPDATE decks SET state=CASE WHEN state IN ('paused','needs-login') THEN state ELSE 'idle' END,reason=CASE WHEN ? THEN reason ELSE NULL END WHERE id=?")
        .run(unresolved.n || gaps.n, work.deck)
    }
  }

  private addWindow(deck: string, start: string, end: string, kind: WindowKind = 'history') {
    this.store.db.prepare('INSERT INTO windows(id,deck,start,end,kind) VALUES (?,?,?,?,?)').run(randomUUID(), deck, start, end, kind)
  }

  // Page processing and the crawl checkpoint share one transaction so restart
  // resumes from the exact saved offset even after overlapping pages.
  private commit(deck: string, window: string, works: any[], next: number | null) {
    let position = (this.store.db.prepare('SELECT coalesce(max(position),-1) AS n FROM membership WHERE deck=?').get(deck) as { n: number }).n + 1
    for (const w of works) {
      // Ugoira animation is outside the illustrations/manga release.
      if (w.type !== 'illust' && w.type !== 'manga') continue
      if (!Number.isSafeInteger(w.id) || !w.user || !Array.isArray(w.tags) || !w.image_urls || !w.create_date) throw Error('Pixiv returned an unsupported artwork')
      const id = String(w.id)
      const pages = w.meta_pages?.length ? w.meta_pages.map((p: any) => p.image_urls) : [{ ...w.image_urls, original: w.meta_single_page?.original_image_url || '' }]
      this.store.db.prepare(`INSERT INTO works(id,title,artist,tags,width,height,bookmarks,views,date,pages,adult) VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,artist=excluded.artist,tags=excluded.tags,bookmarks=excluded.bookmarks,views=excluded.views,width=excluded.width,height=excluded.height,date=excluded.date,pages=excluded.pages,adult=excluded.adult`)
        .run(id, w.title, w.user.name, JSON.stringify(w.tags.map((t: any) => t.name)), w.width, w.height, w.total_bookmarks, w.total_view, w.create_date, pages.length, Number(w.x_restrict > 0))
      pages.forEach((p: any, page: number) => {
        const previous = this.store.db.prepare('SELECT original FROM pages WHERE work=? AND page=?').get(id, page) as { original: string } | undefined
        if (previous && previous.original !== p.original) this.cache?.originalChanged(id)
        this.store.db.prepare('INSERT INTO pages VALUES (?,?,?,?,?) ON CONFLICT(work,page) DO UPDATE SET thumb=excluded.thumb,full=excluded.full,original=excluded.original')
          .run(id, page, p.medium || p.large, p.large || p.original, p.original || '')
      })
      this.store.db.prepare('DELETE FROM pages WHERE work=? AND page>=?').run(id, pages.length)
      this.cache?.queueMissingThumbnail(id)
      const added = this.store.db.prepare('INSERT OR IGNORE INTO membership VALUES (?,?,?,?)').run(deck, id, Date.now(), position++)
      if (added.changes) this.cache?.newArrival(deck)
    }
    this.store.db.prepare('UPDATE windows SET offset=?, status=?, attempts=0, retry_at=0 WHERE id=?').run(next ?? 0, next === null ? 'done' : 'pending', window)
    this.store.db.prepare('UPDATE decks SET failure=NULL,retry_at=NULL,reason=NULL WHERE id=?').run(deck)
    this.store.revision++
  }
}
