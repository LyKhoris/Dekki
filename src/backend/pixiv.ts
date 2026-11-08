import { createHash } from 'node:crypto'
import { callback } from '../shared/contract'
import type { Change, Suggestion, SuggestionState } from '../shared/contract'

// Public mobile protocol identifiers, not user credentials.
// Protocol references: docs/development/auth.md (gallery-dl, checked 2026-10-21).
const client_id = 'MOBrBDS8blbauoSck0ZfDbtuzpyT'
const client_secret = 'lsACyCD94FhDUtGTXi3QzcFE2uU1hqtDaKeqrdwj'
const hashSalt = '28c1fdd170a5204386cb1313c7077b34f83e4aaf4aa829ce78c231e05b0bae2c'
const userAgent = 'PixivIOSApp/7.19.1 (iOS 16.7.2; iPhone12,8)'
export class RemoteError extends Error {
  constructor(public kind: 'auth' | 'offline' | 'throttle' | 'protocol', message: string, public retry = 60_000) { super(message) }
}
export class CanceledRequest extends Error {}
interface ExternalIO { fetch: typeof fetch; sleep: (ms: number) => Promise<void> }
interface PendingRequest {
  background: boolean
  valid: () => boolean
  run: () => Promise<any>
  resolve: (value: any) => void
  reject: (error: unknown) => void
}
const externalIO: ExternalIO = { fetch: (...args) => fetch(...args), sleep: ms => new Promise(resolve => setTimeout(resolve, ms)) }

export class Pixiv {
  private access = ''
  private expires = 0
  private requests: PendingRequest[] = []
  private draining = false
  private foregroundJobs = new Set<() => boolean>()
  private vaultTail: Promise<unknown> = Promise.resolve()
  private last = 0
  private generation = 0
  private restoring?: { generation: number; result: Promise<boolean> }
  private blockedUntil = 0
  private suggestionGeneration = 0
  private suggestionRequest: string | undefined
  private suggestions = new Map<string, { names: Omit<Suggestion, 'count'>[]; expires: number }>()
  private counts = new Map<string, { count: number | null; expires: number }>()
  private countGeneration = 0
  private countRequest: string | undefined
  session = 'Signed out'
  constructor(private vault: (op: 'read' | 'write' | 'delete', value?: string) => Promise<string | null>, private changed: () => void, private io: ExternalIO = externalIO, private backoff?: { read: () => number; write: (until: number) => void }) {}
  private async token(params: Record<string, string>, generation = this.generation) {
    if (params.grant_type === 'refresh_token') this.checkBackoff()
    const time = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00')
    let response: Response
    try {
      response = await this.io.fetch('https://oauth.secure.pixiv.net/auth/token', {
        method: 'POST', signal: AbortSignal.timeout(25_000),
        headers: { 'User-Agent': userAgent, 'X-Client-Time': time, 'X-Client-Hash': createHash('md5').update(time + hashSalt).digest('hex') },
        body: new URLSearchParams({ client_id, client_secret, include_policy: 'true', ...params })
      })
    } catch { throw new RemoteError('offline', 'Cannot reach Pixiv. Your library is safe.') }
    if (response.status === 429) this.throttled(response)
    if (response.status >= 500 || response.status === 408) throw new RemoteError('offline', 'Pixiv sign-in is temporarily unavailable. Retrying automatically. Your library is safe.')
    if (!response.ok) throw new RemoteError('auth', 'Pixiv sign-in expired or was rejected. Please sign in again.')
    const json = await this.json(response)
    const t = json.response || json
    if (typeof t.access_token !== 'string' || typeof t.refresh_token !== 'string') throw new RemoteError('protocol', 'Unsupported Pixiv sign-in response')
    if (generation !== this.generation) return false
    await this.vaultOperation('write', t.refresh_token, generation)
    if (generation !== this.generation) return false
    this.access = t.access_token
    this.expires = Date.now() + Math.max(60, Number(t.expires_in) || 3600) * 1000
    this.session = 'Signed in'
    this.changed()
    return true
  }
  private vaultOperation(op: 'read' | 'write' | 'delete', value?: string, generation?: number) {
    const result = this.vaultTail.then(() => {
      if (generation !== undefined && generation !== this.generation) return null
      return this.vault(op, value)
    })
    this.vaultTail = result.catch(() => {})
    return result
  }
  private async json(response: Response): Promise<any> {
    try {
      const data = await response.json()
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error()
      return data
    } catch { throw new RemoteError('protocol', 'Unsupported Pixiv response. Please try again. Your library is safe.') }
  }
  restore(): Promise<boolean> {
    const generation = this.generation
    if (this.restoring?.generation === generation) return this.restoring.result
    const result = (async () => {
      const refresh = await this.vaultOperation('read')
      if (refresh && generation === this.generation) return this.token({ grant_type: 'refresh_token', refresh_token: refresh }, generation)
      return false
    })().catch(error => {
      if (generation !== this.generation) return false
      throw error
    }).finally(() => {
      if (this.restoring?.result === result) this.restoring = undefined
    })
    this.restoring = { generation, result }
    return result
  }
  async authorize(code: string, verifier: string) {
    // A fresh sign-in owns the session; older restoration must not replace it.
    this.generation++
    if (!(await this.token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback }))) {
      throw new RemoteError('auth', 'This sign-in attempt was canceled. Please try again.')
    }
  }
  async logout() {
    this.generation++
    this.suggestionGeneration++
    this.countGeneration++
    this.countRequest = undefined
    this.access = ''; this.expires = 0; this.session = 'Signed out'
    await this.vaultOperation('delete')
    this.foregroundChanged()
  }
  private checkBackoff() {
    this.blockedUntil = Math.max(this.blockedUntil, this.backoff?.read() || 0)
    if (Date.now() < this.blockedUntil) throw new RemoteError('throttle', 'Pixiv rate limit. Waiting before retrying.', this.blockedUntil - Date.now())
  }
  private throttled(response: Response): never {
    const hint = response.headers.get('retry-after')
    const seconds = Number(hint)
    const retry = hint ? (Number.isFinite(seconds) ? seconds * 1000 : Date.parse(hint) - Date.now()) : 60_000
    this.blockedUntil = Date.now() + Math.max(1000, retry || 60_000)
    this.backoff?.write(this.blockedUntil)
    throw new RemoteError('throttle', 'Pixiv rate limit. Waiting before retrying.', this.blockedUntil - Date.now())
  }
  private async request(path: string, params: Record<string, string>, valid: () => boolean, web: boolean): Promise<any> {
    if (!valid()) throw new CanceledRequest()
    this.checkBackoff()
    if (!web && (!this.access || Date.now() > this.expires - 120_000)) await this.restore()
    if (!web && !this.access) throw new RemoteError('auth', 'Sign in to Pixiv to continue')
    if (!valid()) throw new CanceledRequest()
    this.last = Date.now()
    let response: Response
    try {
      response = await this.io.fetch((web ? 'https://www.pixiv.net' : 'https://app-api.pixiv.net') + path + '?' + new URLSearchParams(params), {
        headers: web ? { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.pixiv.net/' } : { Authorization: 'Bearer ' + this.access, 'User-Agent': userAgent, 'Accept-Language': 'en-US', 'App-OS': 'ios', 'App-OS-Version': '16.7.2', 'App-Version': '7.19.1' },
        signal: AbortSignal.timeout(25_000)
      })
    } catch { throw new RemoteError('offline', 'Network unavailable. Indexing will retry automatically.') }
    if (!web && (response.status === 401 || response.status === 403)) {
      this.access = ''; this.session = 'Sign in again'; this.changed()
      throw new RemoteError('auth', 'Pixiv needs you to sign in again')
    }
    if (response.status === 429) this.throttled(response)
    if (response.status === 408 || response.status >= 500) throw new RemoteError('offline', 'Pixiv is temporarily unavailable. Indexing will retry automatically. Progress is preserved.')
    if (!response.ok) throw new RemoteError('protocol', 'Pixiv request failed (' + response.status + '). Progress is preserved.')
    const data = await this.json(response)
    if (data.error) throw new RemoteError('protocol', 'Pixiv rejected this request. Progress is preserved.')
    return data
  }
  get foregroundBusy() { return [...this.foregroundJobs].some(valid => valid()) }
  private foregroundChanged() {
    this.changed()
    void this.drain()
  }
  private async foreground<T>(valid: () => boolean, run: () => Promise<T>): Promise<T> {
    this.foregroundJobs.add(valid)
    this.foregroundChanged()
    try { return await run() }
    finally { this.foregroundJobs.delete(valid); this.foregroundChanged() }
  }
  private nextRequest() {
    const canceled = this.requests.findIndex(request => !request.valid())
    if (canceled >= 0) return canceled
    const foreground = this.requests.findIndex(request => !request.background)
    if (foreground >= 0) return foreground
    return this.foregroundBusy ? -1 : this.requests.length ? 0 : -1
  }
  private async drain() {
    if (this.draining) return
    this.draining = true
    try {
      while (this.nextRequest() >= 0) {
        let index = this.nextRequest()
        if (this.requests[index].valid()) {
          const wait = Math.max(0, this.last + 1000 - Date.now())
          if (wait) await this.io.sleep(wait)
          // Foreground work may arrive during pacing. Choose again before
          // sending HTTP, not when a background page first joined the queue.
          index = this.nextRequest()
          if (index < 0) break
        }
        const [request] = this.requests.splice(index, 1)
        if (!request.valid()) { request.reject(new CanceledRequest()); continue }
        try { request.resolve(await request.run()) }
        catch (error) { request.reject(error) }
      }
    } finally { this.draining = false }
  }
  call(path: string, params: Record<string, string>, valid = () => true, web = false, background = false) {
    return new Promise<any>((resolve, reject) => {
      this.requests.push({ background, valid, run: () => this.request(path, params, valid, web), resolve, reject })
      void this.drain()
    })
  }
  search(tags: string[], start: string, end: string, offset = 0, options: { background?: boolean; valid?: () => boolean } = {}) {
    const valid = options.valid ?? (() => true)
    const run = () => this.searchPage(tags, start, end, offset, valid, !!options.background)
    return options.background ? run() : this.foreground(valid, run)
  }
  private async searchPage(tags: string[], start: string, end: string, offset: number, valid: () => boolean, background: boolean) {
    // Pixiv's normal website s_tag search matches containing/related tags.
    // The same mobile search path serves first pages, history and catch-up.
    // Source observations and scope differences: docs/development/pixiv-search.md.
    const data = await this.call('/v1/search/illust', {
      word: tags.join(' '), search_target: 'partial_match_for_tags', sort: 'date_desc',
      // Logical windows include their end day. Pad the remote bound so an
      // exclusive end_date cannot silently turn a daily window into no coverage.
      // Inclusive servers may return boundary duplicates; membership deduplicates.
      start_date: start, end_date: new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10), offset: String(offset), filter: 'for_ios'
    }, valid, false, background)
    if (!Array.isArray(data.illusts)) throw new RemoteError('protocol', 'Unsupported Pixiv search response')
    let next: number | null = null
    if (data.next_url) {
      const url = new URL(data.next_url)
      if (url.origin !== 'https://app-api.pixiv.net' || url.pathname !== '/v1/search/illust') throw new RemoteError('protocol', 'Unexpected Pixiv pagination')
      next = Number(url.searchParams.get('offset'))
      if (!Number.isSafeInteger(next) || next <= offset) throw new RemoteError('protocol', 'Pixiv pagination did not advance')
    }
    if (!data.illusts.length && next !== null) throw new RemoteError('protocol', 'Pixiv returned an empty page with more results. Please try again. Your library is safe.')
    return { works: data.illusts, next }
  }
  async countTags(request: string, tags: string[] | null) {
    if (tags === null) {
      if (this.countRequest === request) { this.countGeneration++; this.countRequest = undefined }
      this.foregroundChanged()
      return { count: null }
    }
    this.countRequest = request
    const generation = ++this.countGeneration
    const valid = () => generation === this.countGeneration
    return this.foreground(valid, async () => {
      // Match Deck identity without changing Unicode/case. Spaces are Pixiv's
      // AND operator; these are confirmed individual tags, never draft text.
      const word = [...new Set(tags.map(tag => tag.trim()))].sort().join(' ')
      const cached = this.counts.get(word)
      if (!cached || cached.expires <= Date.now()) await this.io.sleep(300)
      if (!valid()) return { count: null }
      try {
        const count = await this.artworkTotal(word, valid)
        return { count: valid() ? count : null }
      } catch { return { count: null } }
    })
  }
  private async artworkTotal(word: string, valid: () => boolean): Promise<number | null> {
    const cached = this.counts.get(word)
    if (cached && cached.expires > Date.now()) return cached.count
    let count: number | null = null
    try {
      // The overview ignores s_mode. These two aggregates support Pixiv's
      // broader matching and AND queries. Discard samples; never paginate.
      const params = { word, s_mode: 's_tag', mode: 'all', lang: 'en', p: '1' }
      const illustration = (await this.call('/ajax/search/illustrations/' + encodeURIComponent(word), {
        ...params, type: 'illust'
      }, valid, true)).body?.illust?.total
      if (!valid()) return null
      if (Number.isSafeInteger(illustration) && illustration >= 0) {
        const manga = (await this.call('/ajax/search/manga/' + encodeURIComponent(word), params, valid, true)).body?.manga?.total
        if (!valid()) return null
        if (Number.isSafeInteger(manga) && manga >= 0 && Number.isSafeInteger(illustration + manga)) count = illustration + manga
      }
      return count
    } finally {
      // Superseded responses cannot poison a later selection's cache.
      if (valid()) {
        this.counts.delete(word)
        this.counts.set(word, { count, expires: Date.now() + (count === null ? 60_000 : 15 * 60_000) })
        while (this.counts.size > 256) this.counts.delete(this.counts.keys().next().value!)
      }
    }
  }
  async suggest(request: string, text: string | null, emit: (event: Change) => void = () => {}) {
    // Cancellation is scoped to its owner: delayed close/clear cleanup cannot
    // invalidate a later query (including one from a reopened Search).
    if (text === null) {
      if (this.suggestionRequest === request) { this.suggestionGeneration++; this.suggestionRequest = undefined }
      this.foregroundChanged()
      return null
    }
    this.suggestionRequest = request
    const generation = ++this.suggestionGeneration
    const valid = () => generation === this.suggestionGeneration
    const publish = (phase: SuggestionState['phase'], results: Suggestion[], error?: string) => {
      if (generation === this.suggestionGeneration) emit({ suggestions: { request, phase, results, ...(error ? { error } : {}) } })
    }
    publish('tags', [])
    void this.foreground(valid, () => this.suggestionResults(text, generation, results => publish('counts', results)))
      .then(results => publish('idle', results))
      .catch(() => publish('idle', [], 'Pixiv tags aren’t available right now. Your saved Decks are still available. You can also type a tag you know and press Enter to add it.'))
    return null
  }
  private async suggestionResults(text: string, generation: number, namesReady: (results: Suggestion[]) => void) {
    const valid = () => generation === this.suggestionGeneration
    // A settled query gets at most six tag totals (two media summaries each), never pagination.
    // Superseded work is checked both before and after the shared request queue.
    const lookup = text.trim().replace(/\s+/gu, '_')
    if (!lookup) return []
    await this.io.sleep(300)
    if (!valid()) return []
    const previous = this.suggestions.get(lookup)
    let names = previous && previous.expires > Date.now() ? previous.names : undefined
    if (!names) {
      // Pixiv's autocomplete uses underscores to look up multiword translations.
      // Only this lookup changes; selected tags keep their canonical identity.
      const data = await this.call('/v2/search/autocomplete', { word: lookup, merge_plain_keyword_results: 'true' }, valid)
      if (!valid() || !Array.isArray(data.tags)) return []
      const candidates: Omit<Suggestion, 'count'>[] = []
      const seen = new Set<string>()
      for (const item of data.tags) {
        if (typeof item?.name !== 'string' || !item.name.trim() || seen.has(item.name)) continue
        seen.add(item.name)
        const translation = typeof item.translated_name === 'string' ? item.translated_name.trim() : ''
        candidates.push({ tag: item.name, ...(translation && translation !== item.name ? { translation } : {}) })
      }
      // Preserve an exact/plain candidate if Pixiv supplies it, then retain mobile
      // relevance for the remaining slots. Counts determine the final display order.
      const exact = candidates.find(candidate => candidate.tag === lookup)
      names = exact ? [exact, ...candidates.filter(candidate => candidate !== exact)].slice(0, 6) : candidates.slice(0, 6)
      this.suggestions.delete(lookup)
      this.suggestions.set(lookup, { names, expires: Date.now() + 60_000 })
      while (this.suggestions.size > 32) this.suggestions.delete(this.suggestions.keys().next().value!)
    }
    const order = (results: Suggestion[]) => results.sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0))
    const early = names.map(candidate => {
      const cached = this.counts.get(candidate.tag)
      return { ...candidate, count: cached && cached.expires > Date.now() ? cached.count : null }
    })
    namesReady(order(early))
    const results: Suggestion[] = []
    let sourceUnavailable = false
    for (const candidate of names) {
      const { tag } = candidate
      if (!valid()) return []
      const cached = this.counts.get(tag)
      let count = cached && cached.expires > Date.now() ? cached.count : null
      if ((!cached || cached.expires <= Date.now()) && !sourceUnavailable) {
        try {
          count = await this.artworkTotal(tag, valid)
          if (!valid()) return []
        } catch {
          // Keep autocomplete useful offline or when the public count source fails.
          // A source-wide error must not fan out into the remaining media lookups.
          sourceUnavailable = true
        }
      }
      results.push({ ...candidate, count })
    }
    return valid() ? order(results) : []
  }
}
