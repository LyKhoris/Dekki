import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { defaults, type Completeness, type Deck, type DeckState, type DeckFailure, type Freshness, type Preferences, type Sort, type WorkPage } from '../shared/contract'

const ordering: Record<Sort, string> = { popular: 'w.bookmarks DESC', views: 'w.views DESC', newest: 'w.date DESC', oldest: 'w.date ASC', custom: 'm.position ASC' }

export class Store {
  db: Database.Database
  revision = 1
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true })
    this.db = new Database(join(directory, 'library-v1.sqlite'))
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
    const version = this.db.pragma('user_version', { simple: true }) as number
    if (version > 8) throw Error('This library requires a newer Dekki')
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
    // The image-jobs-backfill marker is set only when upgrading a v1 library
    // that already has Works, so those existing Works have their missing
    // thumbnails queued once. A library already at v2 or later keeps its
    // original migration outcome, so no user_version bump is needed.
    if (version < 2) this.db.transaction(() => {
      this.db.exec(`CREATE TABLE image_jobs (work TEXT PRIMARY KEY REFERENCES works(id), retry_at INTEGER NOT NULL DEFAULT 0);
        INSERT INTO preferences(key,value) SELECT 'image-jobs-backfill','1' WHERE EXISTS(SELECT 1 FROM works);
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
    if (version < 6) this.db.transaction(() => {
      this.db.exec(`ALTER TABLE decks ADD COLUMN failure TEXT;
        ALTER TABLE decks ADD COLUMN retry_at INTEGER;
        PRAGMA user_version = 6;`)
    })()
    if (version < 7) this.db.transaction(() => {
      this.db.exec(`ALTER TABLE decks ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE decks ADD COLUMN cover_override TEXT REFERENCES works(id);
        CREATE TABLE retained_manifest (work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(work,page,kind));
        CREATE TABLE cache_purges (work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(work,page,kind));
        CREATE VIEW cache_protection AS SELECT work,page,kind FROM manifest UNION ALL SELECT work,page,kind FROM retained_manifest;
        PRAGMA user_version = 7;`)
    })()
    if (version < 8) this.db.transaction(() => {
      // Existing checkpoints describe exact-tag searches. The lifecycle owns
      // their replacement and advances each Deck's marker atomically with it.
      this.db.exec(`ALTER TABLE decks ADD COLUMN search_version INTEGER NOT NULL DEFAULT 1;
        PRAGMA user_version = 8;`)
    })()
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
      coalesce((SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=d.id AND m.work=d.cover_override AND (d.adult=1 OR w.adult=0)),
        (SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=d.id AND (d.adult=1 OR w.adult=0) ORDER BY w.bookmarks DESC,w.id LIMIT 1)) AS cover,
      (SELECT count(*) FROM membership WHERE deck=d.id AND first_seen>d.visit_cutoff AND d.visit_cutoff>0) AS newCount,
      (SELECT count(*) FROM manifest f JOIN cache c ON c.work=f.work AND c.page=f.page AND c.kind=f.kind WHERE f.deck=d.id) AS downloaded,
      (SELECT count(*) FROM manifest WHERE deck=d.id) AS downloadTotal
      FROM decks d ORDER BY d.pinned DESC,d.last_viewed DESC,d.id
    `).all() as any[]).map((d): Deck => ({
      palette: d.cover ? (this.db.prepare('SELECT palette FROM works WHERE id=?').get(d.cover) as any)?.palette || null : null,
      id: d.id, name: d.name, pinned: !!d.pinned, coverOverride: d.cover_override, tags: JSON.parse(d.tags), count: d.count, cover: d.cover,
      completeness: d.completeness as Completeness, freshness: d.freshness as Freshness, lastChecked: d.last_checked,
      state: d.state as DeckState, reason: d.reason, failure: d.failure as DeckFailure | null, retryAt: d.retry_at, sort: d.sort as Sort,
      adult: !!d.adult, kept: !!d.kept, lastViewed: d.last_viewed, newCount: d.newCount,
      downloadState: d.download_state, downloadError: d.download_error, downloaded: d.downloaded, downloadTotal: d.downloadTotal
    }))
  }
  deck(id: string) {
    const row = this.db.prepare('SELECT * FROM decks WHERE id=?').get(id) as any
    if (!row) throw Error('Deck no longer exists')
    return row
  }
  cover(id: string, work: string | null) {
    const deck = this.deck(id)
    if (work !== null) {
      const member = this.db.prepare('SELECT w.adult FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=? AND m.work=?').get(id, work) as { adult: number } | undefined
      if (!member) throw Error('Artwork is not in this Deck')
      if (member.adult && !deck.adult) throw Error('Enable R-18 for this Deck before choosing that cover')
    }
    this.db.prepare('UPDATE decks SET cover_override=? WHERE id=?').run(work, id)
    this.revision++
  }
  pin(id: string, value: boolean) {
    this.deck(id)
    this.db.prepare('UPDATE decks SET pinned=? WHERE id=?').run(Number(value), id)
    this.revision++
  }
  rename(id: string, name: string) {
    this.deck(id)
    this.db.prepare('UPDATE decks SET name=? WHERE id=?').run(name.trim(), id)
    this.revision++
  }
  recent(tags: string[]) {
    this.db.prepare('INSERT INTO recents VALUES (?,?) ON CONFLICT(query) DO UPDATE SET used=excluded.used').run(tags.join(' + '), Date.now())
    this.db.prepare('DELETE FROM recents WHERE query NOT IN (SELECT query FROM recents ORDER BY used DESC LIMIT 30)').run()
  }
  recents(): string[] { return (this.db.prepare('SELECT query FROM recents ORDER BY used DESC LIMIT 30').all() as any[]).map(r => r.query) }
  filters(id: string, sort: Sort, adult: boolean, kept: boolean) {
    this.db.transaction(() => {
      const previous = this.deck(id).sort as Sort
      if (sort === 'custom' && previous !== 'custom') {
        // Capture the whole prior order so hiding/revealing a work never resets curation.
        const rows = this.db.prepare(`SELECT m.work FROM membership m JOIN works w ON w.id=m.work WHERE m.deck=? ORDER BY ${ordering[previous]},w.id ASC`).all(id) as { work: string }[]
        const update = this.db.prepare('UPDATE membership SET position=? WHERE deck=? AND work=?')
        rows.forEach((row, position) => update.run(position, id, row.work))
      }
      this.db.prepare('UPDATE decks SET sort=?,adult=?,kept=? WHERE id=?').run(sort, Number(adult), Number(kept), id)
    })()
    this.revision++
  }
  works(deck: string, offset: number, limit: number, anchor?: string, cover = false): WorkPage {
    const saved = this.deck(deck)
    const d = cover ? { ...saved, sort: 'popular', kept: 0 } : saved
    const where = 'm.deck=? AND (?=1 OR w.adult=0) AND (?=0 OR k.work IS NOT NULL)'
    const args = [deck, d.adult, d.kept]
    if (anchor) {
      const found = this.db.prepare(`SELECT n FROM (SELECT w.id,row_number() OVER (ORDER BY ${ordering[d.sort as Sort]},w.id ASC)-1 AS n
        FROM membership m JOIN works w ON w.id=m.work LEFT JOIN keeps k ON k.work=w.id WHERE ${where}) WHERE id=?`).get(...args, anchor) as { n: number } | undefined
      if (found) offset = Math.floor(found.n / limit) * limit
    }
    const rows = this.db.prepare(`SELECT w.*, k.work AS kept, m.first_seen FROM membership m JOIN works w ON w.id=m.work LEFT JOIN keeps k ON k.work=w.id WHERE ${where} ORDER BY ${ordering[d.sort as Sort]},w.id ASC LIMIT ? OFFSET ?`).all(...args, limit, offset) as any[]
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
  close() { this.db.pragma('wal_checkpoint(TRUNCATE)'); this.db.close() }
}
