import { Store } from './store'
import { Pixiv, RemoteError, CanceledRequest } from './pixiv'
import { DeckLifecycle, type CrawlWork } from './lifecycle'

// The crawler is a request loop only: it asks the lifecycle for eligible work,
// performs one Pixiv request and reports the outcome. Deck and window state
// transitions live in DeckLifecycle.
export class Crawler {
  private busy = false
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined
  readonly lifecycle: DeckLifecycle
  constructor(store: Store, private api: Pixiv, changed: () => void, lifecycle?: DeckLifecycle) {
    this.lifecycle = lifecycle ?? new DeckLifecycle(store, changed)
  }
  wake() {
    if (this.stopped || this.busy) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.tick(), 100)
  }
  async first(tags: string[]) {
    const existing = this.lifecycle.find(tags)
    if (existing) { this.lifecycle.refresh(existing); this.wake(); return existing }
    const normalized = this.lifecycle.normalize(tags)
    const end = new Date().toISOString().slice(0, 10)
    const page = await this.api.search(normalized, '1970-01-01', end)
    if (!page.works.length) throw Error('No artworks match these tags. No empty Deck was saved.')
    if (!page.works.some((work: any) => work && (work.type === 'illust' || work.type === 'manga'))) {
      throw Error('No supported illustrations or manga were returned on the first page. No Deck was saved.')
    }
    const id = await this.lifecycle.start(tags, page.works, page.next)
    this.wake()
    return id
  }
  private async tick() {
    if (this.stopped || this.busy) return
    this.busy = true
    let work: CrawlWork | null = null
    try {
      // Once selected, finish one Deck before moving to the next.
      if (this.api.foregroundBusy) return
      work = this.lifecycle.next()
      if (!work) return
      const current = work
      const page = await this.api.search(work.tags, work.start, work.end, work.offset, {
        background: true, valid: () => !this.stopped && this.lifecycle.canCollect(current),
      })
      if (this.stopped) return
      await this.lifecycle.complete(work, page.works, page.next)
    } catch (error) {
      if (work && !this.stopped && !(error instanceof CanceledRequest)) {
        const e = error instanceof RemoteError ? error : new RemoteError('protocol', 'Indexing stopped after an unexpected response. Progress is preserved.')
        this.lifecycle.fail(work, e)
      }
    } finally {
      this.busy = false
      if (!this.stopped) this.timer = setTimeout(() => void this.tick(), 1500)
    }
  }
  stop() { this.stopped = true; clearTimeout(this.timer) }
  get idle() { return !this.busy }
}
