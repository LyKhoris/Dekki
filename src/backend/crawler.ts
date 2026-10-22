import { Store } from './store'
import { Pixiv, RemoteError } from './pixiv'
import { DeckLifecycle } from './lifecycle'

export class Crawler {
  private busy = false
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined
  readonly lifecycle: DeckLifecycle
  constructor(private store: Store, private api: Pixiv, private changed: () => void, private thumbs: (ids: string[]) => void, lifecycle?: DeckLifecycle) {
    this.lifecycle = lifecycle ?? new DeckLifecycle(store, changed)
  }
  wake() {
    if (this.stopped || this.busy) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.tick(), 100)
  }
  async first(tags: string[]) {
    const existing = this.lifecycle.find(tags)
    if (existing) { this.refresh(existing, true); return existing }
    const normalized = this.lifecycle.normalize(tags)
    const end = new Date().toISOString().slice(0, 10)
    const page = await this.api.search(normalized, '1970-01-01', end)
    if (!page.works.length) throw Error('No artworks match these tags. No empty Deck was saved.')
    if (!page.works.some((work: any) => work && (work.type === 'illust' || work.type === 'manga'))) {
      throw Error('No supported illustrations or manga were returned on the first page. No Deck was saved.')
    }
    let id = ''
    this.store.db.transaction(() => {
      id = this.lifecycle.create(normalized)
      const w = this.store.db.prepare('SELECT id FROM windows WHERE deck=?').get(id) as any
      this.store.commitPage(id, w.id, page.works, page.next)
      if (page.next === null) this.store.db.prepare("UPDATE decks SET state='idle',completeness='Complete',freshness='current',last_checked=? WHERE id=?").run(Date.now(), id)
    })()
    this.thumbs(page.works.filter((w: any) => w.x_restrict === 0).map((w: any) => String(w.id)))
    this.changed(); this.wake()
    return id
  }
  refresh(id: string, _shallow = true) {
    this.store.deck(id)
    this.store.db.transaction(() => {
      const pending = this.store.db.prepare("SELECT id FROM windows WHERE deck=? AND kind='catchup' AND status='pending'").get(id)
      if (!pending) {
        const latest = this.store.db.prepare('SELECT max(w.date) AS date FROM works w JOIN membership m ON m.work=w.id WHERE m.deck=?').get(id) as any
        const start = latest.date ? new Date(Date.parse(latest.date) - 86400000).toISOString().slice(0, 10) : '1970-01-01'
        this.store.addWindow(id, start, new Date().toISOString().slice(0, 10), 'catchup')
      }
      this.store.db.prepare("UPDATE decks SET state=CASE WHEN state='idle' THEN 'queued' ELSE state END,freshness=CASE WHEN state IN ('error','needs-login') THEN freshness ELSE 'checking' END WHERE id=?").run(id)
    })()
    this.changed(); this.wake()
  }
  action(id: string, action: 'pause' | 'resume' | 'refresh') {
    if (action === 'refresh') return this.refresh(id)
    this.store.deck(id)
    this.store.db.transaction(() => {
      // Explicit intervention retries local failures immediately. Pixiv's separate
      // durable account deadline still gates every HTTP request.
      if (action === 'resume') this.store.db.prepare("UPDATE windows SET retry_at=0,attempts=0 WHERE deck=? AND status='pending'").run(id)
      this.store.db.prepare('UPDATE decks SET state=?,reason=NULL WHERE id=?').run(action === 'pause' ? 'paused' : 'queued', id)
    })()
    this.changed(); this.wake()
  }
  private split(w: any) {
    const start = Date.parse(w.start), end = Date.parse(w.end)
    this.store.db.transaction(() => {
      if (end === start) {
        this.store.db.prepare("UPDATE windows SET status='unresolved',reason='Smallest date window saturated at the API offset cap' WHERE id=?").run(w.id)
        this.store.db.prepare("UPDATE decks SET completeness='Partial',reason='A saturated daily window cannot be enumerated exhaustively' WHERE id=?").run(w.deck)
      } else {
        // Inclusive one-day overlap protects boundary dates; membership deduplicates IDs.
        const middle = new Date(start + Math.floor((end - start) / 86400000 / 2) * 86400000).toISOString().slice(0, 10)
        this.store.db.prepare("UPDATE windows SET status='split' WHERE id=?").run(w.id)
        this.store.addWindow(w.deck, w.start, middle, w.kind)
        this.store.addWindow(w.deck, end - start <= 86400000 ? w.end : middle, w.end, w.kind)
      }
    })()
  }
  private async tick() {
    if (this.stopped || this.busy) return
    this.busy = true
    let w: any
    try {
      // Once selected, finish one Deck before moving to the next.
      w = this.store.db.prepare(`SELECT w.*,d.tags FROM windows w JOIN decks d ON d.id=w.deck
        WHERE w.status='pending' AND d.state IN ('queued','running','backoff')
        ORDER BY CASE WHEN d.state IN ('running','backoff') THEN 0 ELSE 1 END,d.rowid,CASE WHEN w.kind='catchup' THEN 0 ELSE 1 END,w.end DESC,w.start DESC LIMIT 1`).get()
      if (!w || w.retry_at > Date.now()) return
      this.store.db.prepare("UPDATE decks SET state='running',freshness=CASE WHEN ?='catchup' THEN 'checking' ELSE freshness END WHERE id=?").run(w.kind, w.deck)
      this.changed()
      if (w.offset >= 5000) this.split(w)
      else {
        const page = await this.api.search(JSON.parse(w.tags), w.start, w.end, w.offset)
        if (this.stopped) return
        this.store.commitPage(w.deck, w.id, page.works, page.next)
        this.thumbs(page.works.filter((a: any) => !a.x_restrict).map((a: any) => String(a.id)))
      }
      const remaining = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='history' AND status='pending'").get(w.deck) as any
      const unresolved = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND status='unresolved'").get(w.deck) as any
      this.store.db.prepare("UPDATE decks SET completeness=?,reason=CASE WHEN ? THEN 'Some date windows remain saturated; available API coverage is incomplete' ELSE reason END WHERE id=?")
        .run(unresolved.n ? 'Partial' : remaining.n ? 'Indexing' : 'Complete', unresolved.n, w.deck)
      const catchup = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='catchup' AND status='pending'").get(w.deck) as any
      const gaps = this.store.db.prepare("SELECT count(*) AS n FROM windows WHERE deck=? AND kind='catchup' AND status='unresolved'").get(w.deck) as any
      if (w.kind === 'catchup' && !catchup.n) {
        this.store.db.prepare("UPDATE decks SET freshness=?,last_checked=CASE WHEN ? THEN ? ELSE last_checked END WHERE id=?")
          .run(gaps.n ? 'stale' : 'current', Number(!gaps.n), Date.now(), w.deck)
      }
      if (!remaining.n && !catchup.n && !unresolved.n) {
        this.store.db.prepare("UPDATE decks SET freshness='current',last_checked=? WHERE id=? AND freshness='unchecked'").run(Date.now(), w.deck)
      }
      if (!remaining.n && !catchup.n) {
        this.store.db.prepare("UPDATE decks SET state=CASE WHEN state IN ('paused','needs-login') THEN state ELSE 'idle' END,reason=CASE WHEN ? THEN reason ELSE NULL END WHERE id=?")
          .run(unresolved.n || gaps.n, w.deck)
      }
      this.changed()
    } catch (error) {
      if (w && !this.stopped) {
        const e = error instanceof RemoteError ? error : new RemoteError('protocol', 'Indexing stopped after an unexpected response. Progress is preserved.')
        const attempts = w.attempts + 1
        const retry = Math.max(e.retry, Math.min(3600_000, 2000 * 2 ** Math.min(attempts, 10)))
        const state = e.kind === 'auth' ? 'needs-login' : e.kind === 'protocol' ? 'error' : 'backoff'
        this.store.db.prepare('UPDATE windows SET retry_at=?,attempts=? WHERE id=?').run(Date.now() + retry, attempts, w.id)
        this.store.db.prepare("UPDATE decks SET state=CASE WHEN state='paused' THEN state ELSE ? END,reason=?,freshness=CASE WHEN ?='catchup' THEN 'stale' ELSE freshness END WHERE id=?").run(state, e.message, w.kind, w.deck)
        if (e.kind === 'throttle') this.store.db.prepare("UPDATE windows SET retry_at=max(retry_at,?) WHERE status='pending'").run(Date.now() + retry)
        this.changed()
      }
    } finally {
      this.busy = false
      if (!this.stopped) this.timer = setTimeout(() => void this.tick(), 1500)
    }
  }
  stop() { this.stopped = true; clearTimeout(this.timer) }
  get idle() { return !this.busy }
}
