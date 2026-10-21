import { createHash } from 'node:crypto'

// Public mobile protocol identifiers, not user credentials.
// Protocol references: docs/development/auth.md (gallery-dl, checked 2026-10-21).
const client_id = 'MOBrBDS8blbauoSck0ZfDbtuzpyT'
const client_secret = 'lsACyCD94FhDUtGTXi3QzcFE2uU1hqtDaKeqrdwj'
const hashSalt = '28c1fdd170a5204386cb1313c7077b34f83e4aaf4aa829ce78c231e05b0bae2c'
export const callback = 'https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback'
const userAgent = 'PixivIOSApp/7.19.1 (iOS 16.7.2; iPhone12,8)'
export class RemoteError extends Error {
  constructor(public kind: 'auth' | 'offline' | 'throttle' | 'protocol', message: string, public retry = 60_000) { super(message) }
}
export class Pixiv {
  private access = ''
  private expires = 0
  private tail: Promise<unknown> = Promise.resolve()
  private last = 0
  private generation = 0
  private blockedUntil = 0
  private suggestionGeneration = 0
  session = 'Signed out'
  constructor(private vault: (op: 'read' | 'write' | 'delete', value?: string) => Promise<string | null>, private changed: () => void) {}
  private async token(params: Record<string, string>, generation = this.generation) {
    const time = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00')
    let response: Response
    try {
      response = await fetch('https://oauth.secure.pixiv.net/auth/token', {
        method: 'POST', signal: AbortSignal.timeout(25_000),
        headers: { 'User-Agent': userAgent, 'X-Client-Time': time, 'X-Client-Hash': createHash('md5').update(time + hashSalt).digest('hex') },
        body: new URLSearchParams({ client_id, client_secret, include_policy: 'true', ...params })
      })
    } catch { throw new RemoteError('offline', 'Cannot reach Pixiv. Your library is safe.') }
    if (!response.ok) throw new RemoteError('auth', 'Pixiv sign-in expired or was rejected. Please sign in again.')
    const json = await response.json()
    const t = json.response || json
    if (typeof t.access_token !== 'string' || typeof t.refresh_token !== 'string') throw new RemoteError('protocol', 'Unsupported Pixiv sign-in response')
    if (generation !== this.generation) return
    await this.vault('write', t.refresh_token)
    if (generation !== this.generation) { await this.vault('delete'); return }
    this.access = t.access_token
    this.expires = Date.now() + Math.max(60, Number(t.expires_in) || 3600) * 1000
    this.session = 'Signed in'
    this.changed()
  }
  async restore() {
    const generation = this.generation
    const refresh = await this.vault('read')
    if (refresh && generation === this.generation) await this.token({ grant_type: 'refresh_token', refresh_token: refresh }, generation)
  }
  async authorize(code: string, verifier: string) {
    await this.token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback })
  }
  async logout() {
    this.generation++
    this.access = ''; this.expires = 0; this.session = 'Signed out'
    await this.vault('delete')
    this.changed()
  }
  private async request(path: string, params: Record<string, string>, valid: () => boolean): Promise<any> {
    if (!valid()) return { tags: [] }
    if (Date.now() < this.blockedUntil) throw new RemoteError('throttle', 'Pixiv rate limit. Waiting before retrying.', this.blockedUntil - Date.now())
    if (!this.access) throw new RemoteError('auth', 'Sign in to Pixiv to continue')
    if (Date.now() > this.expires - 120_000) await this.restore()
    const wait = Math.max(0, this.last + 1000 - Date.now())
    if (wait) await new Promise(r => setTimeout(r, wait))
    if (!valid()) return { tags: [] }
    this.last = Date.now()
    let response: Response
    try {
      response = await fetch('https://app-api.pixiv.net' + path + '?' + new URLSearchParams(params), {
        headers: { Authorization: 'Bearer ' + this.access, 'User-Agent': userAgent, 'App-OS': 'ios', 'App-OS-Version': '16.7.2', 'App-Version': '7.19.1' },
        signal: AbortSignal.timeout(25_000)
      })
    } catch { throw new RemoteError('offline', 'Network unavailable. Indexing will retry automatically.') }
    if (response.status === 401 || response.status === 403) {
      this.access = ''; this.session = 'Sign in again'; this.changed()
      throw new RemoteError('auth', 'Pixiv needs you to sign in again')
    }
    if (response.status === 429) {
      const hint = response.headers.get('retry-after')
      const seconds = Number(hint)
      const retry = hint ? (Number.isFinite(seconds) ? seconds * 1000 : Date.parse(hint) - Date.now()) : 60_000
      this.blockedUntil = Date.now() + Math.max(1000, retry || 60_000)
      throw new RemoteError('throttle', 'Pixiv rate limit. Waiting before retrying.', this.blockedUntil - Date.now())
    }
    if (!response.ok) throw new RemoteError('protocol', 'Pixiv request failed (' + response.status + '). Progress is preserved.')
    const data = await response.json()
    if (data.error) throw new RemoteError('protocol', 'Pixiv rejected this request. Progress is preserved.')
    return data
  }
  call(path: string, params: Record<string, string>, valid = () => true) {
    const result = this.tail.then(() => this.request(path, params, valid))
    this.tail = result.catch(() => {})
    return result
  }
  async search(tags: string[], start: string, end: string, offset = 0) {
    const data = await this.call('/v1/search/illust', {
      word: tags.join(' '), search_target: 'exact_match_for_tags', sort: 'date_desc',
      start_date: start, end_date: end, offset: String(offset), filter: 'for_ios'
    })
    if (!Array.isArray(data.illusts)) throw new RemoteError('protocol', 'Unsupported Pixiv search response')
    let next: number | null = null
    if (data.next_url) {
      const url = new URL(data.next_url)
      if (url.origin !== 'https://app-api.pixiv.net' || url.pathname !== '/v1/search/illust') throw new RemoteError('protocol', 'Unexpected Pixiv pagination')
      next = Number(url.searchParams.get('offset'))
      if (!Number.isSafeInteger(next) || next <= offset) throw new RemoteError('protocol', 'Pixiv pagination did not advance')
    }
    return { works: data.illusts, next }
  }
  async suggest(text: string) {
    const generation = ++this.suggestionGeneration
    const data = await this.call('/v2/search/autocomplete', { word: text, merge_plain_keyword_results: 'true' }, () => generation === this.suggestionGeneration)
    if (generation !== this.suggestionGeneration) return []
    if (!Array.isArray(data.tags)) return []
    return data.tags.filter((t: any) => typeof t.name === 'string').slice(0, 12).map((t: any) => ({
      tag: t.name, count: Number.isFinite(t.illust_count) ? t.illust_count : null
    })).sort((a: any, b: any) => (b.count ?? -1) - (a.count ?? -1))
  }
}
