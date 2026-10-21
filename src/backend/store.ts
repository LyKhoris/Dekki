import Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { defaults, type Deck, type Preferences, type Sort, type WorkPage } from '../shared/contract'

export class Store {
  db: Database.Database
  revision = 1
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true })
    this.db = new Database(join(directory, 'library-v1.sqlite'))
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
    const version = this.db.pragma('user_version', { simple: true }) as number
    if (version > 5) throw Error('This library requires a newer Dekki')
    if (version === 0) this.db.transaction(() => {
      this.db.exec(`
        CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE decks (
          id TEXT PRIMARY KEY, identity TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tags TEXT NOT NULL,
          completeness TEXT NOT NULL DEFAULT 'Indexing', state TEXT NOT NULL DEFAULT 'queued', reason TEXT,
          sort TEXT NOT NULL, adult INTEGER NOT NULL DEFAULT 0, kept INTEGER NOT NULL DEFAULT 0,
          last_viewed INTEGER NOT NULL DEFAULT 0, visit_cutoff INTEGER NOT NULL DEFAULT 0,
          download_state TEXT NOT NULL DEFAULT 'none', download_error TEXT
        );
        CREATE TABLE works (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, tags TEXT NOT NULL,
          width INTEGER NOT NULL, height INTEGER NOT NULL, bookmarks INTEGER NOT NULL,
          views INTEGER NOT NULL, date TEXT NOT NULL, pages INTEGER NOT NULL,
          adult INTEGER NOT NULL, palette TEXT
        );
        CREATE TABLE pages (
          work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL,
          thumb TEXT NOT NULL, full TEXT NOT NULL, original TEXT NOT NULL,
          PRIMARY KEY(work,page)
        );
        CREATE TABLE membership (
          deck TEXT NOT NULL REFERENCES decks(id), work TEXT NOT NULL REFERENCES works(id),
          first_seen INTEGER NOT NULL, position REAL NOT NULL,
          PRIMARY KEY(deck,work)
        );
        CREATE INDEX membership_order ON membership(deck,position);
        CREATE TABLE keeps (work TEXT PRIMARY KEY REFERENCES works(id));
        CREATE TABLE windows (
          id TEXT PRIMARY KEY, deck TEXT NOT NULL REFERENCES decks(id),
          start TEXT NOT NULL, end TEXT NOT NULL, offset INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending', retry_at INTEGER NOT NULL DEFAULT 0,
          attempts INTEGER NOT NULL DEFAULT 0, reason TEXT
        );
        CREATE INDEX windows_queue ON windows(status,retry_at);
        CREATE TABLE cache (
          work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL,
          file TEXT NOT NULL, size INTEGER NOT NULL, used INTEGER NOT NULL,
          PRIMARY KEY(work,page,kind)
        );
        CREATE TABLE manifest (
          deck TEXT NOT NULL REFERENCES decks(id), work TEXT NOT NULL REFERENCES works(id),
          page INTEGER NOT NULL, kind TEXT NOT NULL,
          PRIMARY KEY(deck,work,page,kind)
        );
        CREATE TABLE recents (query TEXT PRIMARY KEY, used INTEGER NOT NULL);
        PRAGMA user_version = 1;
      `)
    })()
    if (version < 2) this.db.transaction(() => {
      this.db.exec(`CREATE TABLE image_jobs (work TEXT PRIMARY KEY REFERENCES works(id), retry_at INTEGER NOT NULL DEFAULT 0);
        INSERT INTO image_jobs(work) SELECT id FROM works WHERE NOT EXISTS(SELECT 1 FROM cache WHERE cache.work=works.id AND kind='thumb' AND page=0);
        PRAGMA user_version = 2;`)
    })()
    if (version < 3) this.db.transaction(() => {
      this.db.exec("ALTER TABLE cache ADD COLUMN source TEXT NOT NULL DEFAULT ''; PRAGMA user_version = 3;")
    })()
    if (version < 4) this.db.transaction(() => {
      this.db.exec(`ALTER TABLE decks ADD COLUMN freshness TEXT NOT NULL DEFAULT 'unchecked';
        ALTER TABLE decks ADD COLUMN last_checked INTEGER;
        ALTER TABLE windows ADD COLUMN kind TEXT NOT NULL DEFAULT 'history';
        PRAGMA user_version = 4;`)
    })()
    if (version < 5) this.db.transaction(() => {
      this.db.exec(`CREATE TABLE account_backoff (id INTEGER PRIMARY KEY CHECK(id=1), until INTEGER NOT NULL);
        INSERT INTO account_backoff VALUES (1,0);
        PRAGMA user_version = 5;`)
    })()
    this.db.prepare("UPDATE decks SET freshness='stale' WHERE freshness='checking'").run()
    this.db.prepare("UPDATE decks SET state='queued' WHERE state='running'").run()
    this.db.prepare("UPDATE decks SET download_state=CASE WHEN download_state='complete' THEN 'verifying' ELSE 'paused' END WHERE download_state IN ('running','complete')").run()
  }
  backoff(): number { return (this.db.prepare('SELECT until FROM account_backoff WHERE id=1').get() as {until:number}).until }
  setBackoff(until: number) { this.db.prepare('UPDATE account_backoff SET until=max(until,?) WHERE id=1').run(until) }
  preferences(): Preferences {
    const row = this.db.prepare("SELECT value FROM preferences WHERE key='app'").get() as { value: string } | undefined
    return row ? { ...defaults, ...JSON.parse(row.value) } : { ...defaults }
  }
  setPreferences(p: Preferences) {
    this.db.prepare("INSERT INTO preferences VALUES ('app',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(p))
    this.revision++
  }
  decks(): Deck[] {
    return (this.db.prepare(`
      SELECT d.*, (SELECT count(*) FROM membership WHERE deck=d.id) AS count,
      (SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=d.id AND (d.adult=1 OR w.adult=0) ORDER BY w.bookmarks DESC,w.id LIMIT 1) AS cover,
      (SELECT count(*) FROM membership WHERE deck=d.id AND first_seen>d.visit_cutoff AND d.visit_cutoff>0) AS newCount,
      (SELECT count(*) FROM manifest f JOIN cache c ON c.work=f.work AND c.page=f.page AND c.kind=f.kind WHERE f.deck=d.id) AS downloaded,
      (SELECT count(*) FROM manifest WHERE deck=d.id) AS downloadTotal
      FROM decks d ORDER BY d.last_viewed DESC,d.id
    `).all() as any[]).map(d => ({
      palette: d.cover ? (this.db.prepare('SELECT palette FROM works WHERE id=?').get(d.cover) as any)?.palette || null : null,
      id: d.id, name: d.name, tags: JSON.parse(d.tags), count: d.count, cover: d.cover,
      completeness: d.completeness, freshness: d.freshness, lastChecked: d.last_checked, state: d.state, reason: d.reason, sort: d.sort,
      adult: !!d.adult, kept: !!d.kept, lastViewed: d.last_viewed, newCount: d.newCount,
      downloadState: d.download_state, downloadError: d.download_error, downloaded: d.downloaded, downloadTotal: d.downloadTotal
    }))
  }
  deck(id: string) {
    const row = this.db.prepare('SELECT * FROM decks WHERE id=?').get(id) as any
    if (!row) throw Error('Deck no longer exists')
    return row
  }
  create(tags: string[]): string {
    const normalized = [...new Set(tags.map(t => t.trim()).filter(Boolean))].sort()
    const identity = JSON.stringify(normalized)
    const existing = this.db.prepare('SELECT id FROM decks WHERE identity=?').get(identity) as { id: string } | undefined
    if (existing) return existing.id
    const id = randomUUID()
    this.db.prepare('INSERT INTO decks(id,identity,name,tags,sort) VALUES (?,?,?,?,?)')
      .run(id, identity, normalized.join(' + '), identity, this.preferences().defaultSort)
    this.addWindow(id, '1970-01-01', new Date().toISOString().slice(0, 10))
    return id
  }
  addWindow(deck: string, start: string, end: string, kind = 'history') {
    this.db.prepare('INSERT INTO windows(id,deck,start,end,kind) VALUES (?,?,?,?,?)').run(randomUUID(), deck, start, end, kind)
  }
  recent(tags: string[]) {
    this.db.prepare('INSERT INTO recents VALUES (?,?) ON CONFLICT(query) DO UPDATE SET used=excluded.used').run(tags.join(' + '), Date.now())
    this.db.prepare('DELETE FROM recents WHERE query NOT IN (SELECT query FROM recents ORDER BY used DESC LIMIT 30)').run()
  }
  recents(): string[] { return (this.db.prepare('SELECT query FROM recents ORDER BY used DESC LIMIT 30').all() as any[]).map(r => r.query) }
  view(id: string) {
    const d = this.deck(id)
    this.db.prepare('UPDATE decks SET visit_cutoff=?,last_viewed=? WHERE id=?').run(d.last_viewed, Date.now(), id)
    this.revision++
  }
  filters(id: string, sort: Sort, adult: boolean, kept: boolean) {
    this.db.transaction(() => {
      const previous = this.deck(id).sort as Sort
      if (sort === 'custom' && previous !== 'custom') {
        const ordering: Record<Sort, string> = { popular: 'w.bookmarks DESC', views: 'w.views DESC', newest: 'w.date DESC', oldest: 'w.date ASC', custom: 'm.position ASC' }
        // Capture the whole prior order so hiding/revealing a work never resets curation.
        const rows = this.db.prepare(`SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=? ORDER BY ${ordering[previous]},w.id ASC`).all(id) as { work: string }[]
        const update = this.db.prepare('UPDATE membership SET position=? WHERE deck=? AND work=?')
        rows.forEach((row, position) => update.run(position, id, row.work))
      }
      this.db.prepare('UPDATE decks SET sort=?,adult=?,kept=? WHERE id=?').run(sort, Number(adult), Number(kept), id)
    })()
    this.revision++
  }
  works(deck: string, offset: number, limit: number, anchor?: string): WorkPage {
    const d = this.deck(deck)
    const where = 'm.deck=? AND (?=1 OR w.adult=0) AND (?=0 OR k.work IS NOT NULL)'
    const args = [deck, d.adult, d.kept]
    const order: Record<Sort, string> = { popular: 'w.bookmarks DESC', views: 'w.views DESC', newest: 'w.date DESC', oldest: 'w.date ASC', custom: 'm.position ASC' }
    if (anchor) {
      const found = this.db.prepare(`SELECT n FROM (SELECT w.id,row_number() OVER (ORDER BY ${order[d.sort as Sort]},w.id ASC)-1 AS n
        FROM membership m JOIN works w ON w.id=m.work LEFT JOIN keeps k ON k.work=w.id WHERE ${where}) WHERE id=?`).get(...args, anchor) as { n: number } | undefined
      if (found) offset = Math.floor(found.n / limit) * limit
    }
    const rows = this.db.prepare(`SELECT w.*, k.work AS kept, m.first_seen FROM membership m JOIN works w ON w.id=m.work LEFT JOIN keeps k ON k.work=w.id WHERE ${where} ORDER BY ${order[d.sort as Sort]},w.id ASC LIMIT ? OFFSET ?`).all(...args, limit, offset) as any[]
    const total = (this.db.prepare(`SELECT count(*) AS n FROM membership m JOIN works w ON w.id=m.work LEFT JOIN keeps k ON k.work=w.id WHERE ${where}`).get(...args) as any).n
    return { revision: this.revision, total, offset, works: rows.map(w => ({
      id: w.id, title: w.title, artist: w.artist, tags: JSON.parse(w.tags), width: w.width, height: w.height,
      bookmarks: w.bookmarks, views: w.views, date: w.date, pages: w.pages, adult: !!w.adult, kept: !!w.kept,
      isNew: d.visit_cutoff > 0 && w.first_seen > d.visit_cutoff, palette: w.palette
    })) }
  }
  keep(work: string, value: boolean) {
    if (value) this.db.prepare('INSERT OR IGNORE INTO keeps VALUES (?)').run(work)
    else this.db.prepare('DELETE FROM keeps WHERE work=?').run(work)
    this.revision++
  }
  reorder(deck: string, work: string, before: string | null) {
    this.db.transaction(() => {
      const d = this.deck(deck)
      const ordering: Record<Sort, string> = { popular: 'w.bookmarks DESC', views: 'w.views DESC', newest: 'w.date DESC', oldest: 'w.date ASC', custom: 'm.position ASC' }
      const rows = this.db.prepare(`SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=? ORDER BY ${ordering[d.sort as Sort]},w.id`).all(deck) as { work: string }[]
      const ids = rows.map(r => r.work).filter(id => id !== work)
      if (!rows.some(r => r.work === work) || (before && !ids.includes(before))) throw Error('Artwork is not in this Deck')
      ids.splice(before ? ids.indexOf(before) : ids.length, 0, work)
      const update = this.db.prepare('UPDATE membership SET position=? WHERE deck=? AND work=?')
      ids.forEach((id, index) => update.run(index, deck, id))
      this.db.prepare("UPDATE decks SET sort='custom' WHERE id=?").run(deck)
    })()
    this.revision++
  }
  commitPage(deck: string, window: string, works: any[], next: number | null) {
    this.db.transaction(() => {
      let position = (this.db.prepare('SELECT coalesce(max(position),-1) AS n FROM membership WHERE deck=?').get(deck) as any).n + 1
      for (const w of works) {
        // Ugoira animation is outside the illustrations/manga release.
        if (w.type !== 'illust' && w.type !== 'manga') continue
        if (!Number.isSafeInteger(w.id) || !w.user || !Array.isArray(w.tags) || !w.image_urls || !w.create_date) throw Error('Pixiv returned an unsupported artwork')
        const id = String(w.id)
        const pages = w.meta_pages?.length ? w.meta_pages.map((p: any) => p.image_urls) : [{ ...w.image_urls, original: w.meta_single_page?.original_image_url || '' }]
        this.db.prepare(`INSERT INTO works(id,title,artist,tags,width,height,bookmarks,views,date,pages,adult) VALUES (?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET title=excluded.title,artist=excluded.artist,tags=excluded.tags,bookmarks=excluded.bookmarks,views=excluded.views,width=excluded.width,height=excluded.height,date=excluded.date,pages=excluded.pages,adult=excluded.adult`)
          .run(id, w.title, w.user.name, JSON.stringify(w.tags.map((t: any) => t.name)), w.width, w.height, w.total_bookmarks, w.total_view, w.create_date, pages.length, Number(w.x_restrict > 0))
        pages.forEach((p: any, page: number) => {
          const previous = this.db.prepare('SELECT original FROM pages WHERE work=? AND page=?').get(id, page) as any
          if (previous && previous.original !== p.original) this.db.prepare("UPDATE decks SET download_state='paused',download_error='An original changed. Resume to update the download.' WHERE id IN (SELECT deck FROM manifest WHERE work=?) AND download_state='complete'").run(id)
          this.db.prepare('INSERT INTO pages VALUES (?,?,?,?,?) ON CONFLICT(work,page) DO UPDATE SET thumb=excluded.thumb,full=excluded.full,original=excluded.original')
          .run(id, page, p.medium || p.large, p.large || p.original, p.original || '')
        })
        this.db.prepare('DELETE FROM pages WHERE work=? AND page>=?').run(id, pages.length)
        this.db.prepare("INSERT OR IGNORE INTO image_jobs(work) SELECT ? WHERE NOT EXISTS(SELECT 1 FROM cache WHERE work=? AND kind='thumb' AND page=0)").run(id, id)
        const added = this.db.prepare('INSERT OR IGNORE INTO membership VALUES (?,?,?,?)').run(deck, id, Date.now(), position++)
        if (added.changes) this.db.prepare("UPDATE decks SET download_state=CASE WHEN download_state='complete' THEN 'paused' ELSE download_state END WHERE id=?").run(deck)
      }
      this.db.prepare('UPDATE windows SET offset=?, status=?, attempts=0, retry_at=0 WHERE id=?').run(next ?? 0, next === null ? 'done' : 'pending', window)
    })()
    this.revision++
  }
  close() { this.db.pragma('wal_checkpoint(TRUNCATE)'); this.db.close() }
}
