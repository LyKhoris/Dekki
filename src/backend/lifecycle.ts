import { randomUUID } from 'node:crypto'
import type { Store } from './store'

// Sole owner of Deck identity. Every search, recent entry and stored Deck uses
// this one normalisation rule so equivalent tag combinations share a Deck.
export class DeckLifecycle {
  constructor(private store: Store, private changed: () => void = () => {}) {}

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
    this.store.db.prepare('INSERT INTO decks(id,identity,name,tags,sort) VALUES (?,?,?,?,?)')
      .run(id, JSON.stringify(normalized), normalized.join(' + '), JSON.stringify(normalized), this.store.preferences().defaultSort)
    this.addWindow(id, '1970-01-01', new Date().toISOString().slice(0, 10))
    this.store.recent(normalized)
    return id
  }

  addWindow(deck: string, start: string, end: string, kind = 'history') {
    this.store.db.prepare('INSERT INTO windows(id,deck,start,end,kind) VALUES (?,?,?,?,?)').run(randomUUID(), deck, start, end, kind)
  }
}
