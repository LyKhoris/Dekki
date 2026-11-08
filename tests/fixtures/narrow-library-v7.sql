-- Persisted version 7 library schema, frozen before the search-coverage upgrade.
CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE decks (
          id TEXT PRIMARY KEY, identity TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tags TEXT NOT NULL,
          completeness TEXT NOT NULL DEFAULT 'Indexing', state TEXT NOT NULL DEFAULT 'queued', reason TEXT,
          sort TEXT NOT NULL, adult INTEGER NOT NULL DEFAULT 0, kept INTEGER NOT NULL DEFAULT 0,
          last_viewed INTEGER NOT NULL DEFAULT 0, visit_cutoff INTEGER NOT NULL DEFAULT 0,
          download_state TEXT NOT NULL DEFAULT 'none', download_error TEXT
        , freshness TEXT NOT NULL DEFAULT 'unchecked', last_checked INTEGER, failure TEXT, retry_at INTEGER, pinned INTEGER NOT NULL DEFAULT 0, cover_override TEXT REFERENCES works(id));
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
CREATE TABLE keeps (work TEXT PRIMARY KEY REFERENCES works(id));
CREATE TABLE windows (
          id TEXT PRIMARY KEY, deck TEXT NOT NULL REFERENCES decks(id),
          start TEXT NOT NULL, end TEXT NOT NULL, offset INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending', retry_at INTEGER NOT NULL DEFAULT 0,
          attempts INTEGER NOT NULL DEFAULT 0, reason TEXT
        , kind TEXT NOT NULL DEFAULT 'history');
CREATE TABLE cache (
          work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL,
          file TEXT NOT NULL, size INTEGER NOT NULL, used INTEGER NOT NULL, source TEXT NOT NULL DEFAULT '',
          PRIMARY KEY(work,page,kind)
        );
CREATE TABLE manifest (
          deck TEXT NOT NULL REFERENCES decks(id), work TEXT NOT NULL REFERENCES works(id),
          page INTEGER NOT NULL, kind TEXT NOT NULL,
          PRIMARY KEY(deck,work,page,kind)
        );
CREATE TABLE recents (query TEXT PRIMARY KEY, used INTEGER NOT NULL);
CREATE TABLE image_jobs (work TEXT PRIMARY KEY REFERENCES works(id), retry_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE account_backoff (id INTEGER PRIMARY KEY CHECK(id=1), until INTEGER NOT NULL);
CREATE TABLE retained_manifest (work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(work,page,kind));
CREATE TABLE cache_purges (work TEXT NOT NULL REFERENCES works(id), page INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(work,page,kind));
CREATE INDEX membership_order ON membership(deck,position);
CREATE INDEX windows_queue ON windows(status,retry_at);
CREATE VIEW cache_protection AS SELECT work,page,kind FROM manifest UNION ALL SELECT work,page,kind FROM retained_manifest;
INSERT INTO account_backoff VALUES (1,0);
PRAGMA user_version=7;
