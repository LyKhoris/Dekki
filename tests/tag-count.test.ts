import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command } from '../src/backend/commands'
import { Pixiv } from '../src/backend/pixiv'
import { operations } from '../src/shared/contract'

// Public command/query seam; previewing must not require a Store or crawler.
function harness(totals: Record<string, { illustration: unknown; manga: unknown }>) {
  const requests: URL[] = [], sleeps: number[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async (input, init) => {
      const url = new URL(String(input)); requests.push(url)
      assert.equal(new Headers(init?.headers).has('Authorization'), false)
      const word = url.searchParams.get('word')!
      assert.equal(decodeURIComponent(url.pathname.split('/').at(-1)!), word)
      assert.equal(url.searchParams.get('s_mode'), 's_tag')
      assert.equal(url.searchParams.get('mode'), 'all')
      assert.equal(url.searchParams.get('p'), '1')
      if (url.pathname.startsWith('/ajax/search/illustrations/')) {
        assert.equal(url.searchParams.get('type'), 'illust')
        return Response.json({ body: { illust: { total: totals[word]?.illustration } } })
      }
      assert.ok(url.pathname.startsWith('/ajax/search/manga/'))
      return Response.json({ body: { manga: { total: totals[word]?.manga } } })
    },
    sleep: async ms => { sleeps.push(ms) },
  })
  let sequence = 0
  const count = (tags: string[]) => command({ op: 'count-tags', request: 'count-' + ++sequence, tags }, { api })
  return { api, count, requests, sleeps }
}

test('confirmed tags count illustrations and manga for the AND intersection, not individual sums', async () => {
  const { count, requests, sleeps } = harness({
    'HonkaiStarRail': { illustration: 100, manga: 10 },
    'HonkaiStarRail 花火(スターレイル)': { illustration: 7, manga: 2 },
  })
  assert.deepEqual(await count(['HonkaiStarRail']), { count: 110 })
  assert.deepEqual(await count(['花火(スターレイル)', 'HonkaiStarRail']), { count: 9 })
  assert.deepEqual(requests.map(url => url.searchParams.get('word')), [
    'HonkaiStarRail', 'HonkaiStarRail', 'HonkaiStarRail 花火(スターレイル)', 'HonkaiStarRail 花火(スターレイル)',
  ])
  const before = requests.length
  sleeps.length = 0
  assert.deepEqual(await count(['HonkaiStarRail', '花火(スターレイル)', 'HonkaiStarRail']), { count: 9 })
  assert.deepEqual(await count(['HonkaiStarRail']), { count: 110 })
  assert.equal(requests.length, before)
  assert.deepEqual(sleeps, [])
  assert.equal(operations['count-tags'].refresh, false)
})

test('zero is distinct from absent, malformed or incomplete totals', async () => {
  const { count } = harness({
    zero: { illustration: 0, manga: 0 },
    missing: { illustration: 5, manga: undefined },
    negative: { illustration: -1, manga: 1 },
    string: { illustration: '5', manga: 1 },
    overflow: { illustration: Number.MAX_SAFE_INTEGER, manga: 1 },
  })
  assert.deepEqual(await count(['zero']), { count: 0 })
  for (const tag of ['missing', 'negative', 'string', 'overflow']) {
    assert.deepEqual(await count([tag]), { count: null })
  }
})

test('confirmed single-tag totals reuse suggestion counts without another request or debounce', async () => {
  let requests = 0, sleeps = 0
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      requests++
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: [{ name: 'レゼ' }] })
      return Response.json({ body: { illust: { total: 20 }, manga: { total: 3 } } })
    }, sleep: async () => { sleeps++ },
  })
  await api.authorize('fake-code', 'fake-verifier')
  await new Promise<void>((resolve, reject) => {
    void command({ op: 'suggest', request: 'suggestion', text: 'レゼ' }, { api, emit: event => {
      if ('suggestions' in event && event.suggestions.phase === 'idle') resolve()
    } }).catch(reject)
  })
  const before = { requests, sleeps }
  assert.deepEqual(await command({ op: 'count-tags', request: 'confirmed', tags: ['レゼ'] }, { api }), { count: 23 })
  assert.deepEqual({ requests, sleeps }, before)
})

test('superseded selections and delayed old cleanup do not count or cancel the current selection', async () => {
  const releases: (() => void)[] = [], words: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      words.push(new URL(String(input)).searchParams.get('word')!)
      return Response.json({ body: { illust: { total: 4 }, manga: { total: 1 } } })
    },
    sleep: async ms => { if (ms === 300) await new Promise<void>(resolve => releases.push(resolve)) },
  })
  const old = command({ op: 'count-tags', request: 'old', tags: ['a'] }, { api })
  const current = command({ op: 'count-tags', request: 'current', tags: ['a', 'b'] }, { api })
  await command({ op: 'count-tags', request: 'old', tags: null }, { api })
  releases.forEach(release => release())
  assert.deepEqual(await old, { count: null })
  assert.deepEqual(await current, { count: 5 })
  assert.deepEqual(words, ['a b', 'a b'])
})

test('clearing confirmed tags before the debounce prevents any count request', async () => {
  let release!: () => void, requests = 0
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async () => { requests++; return Response.json({}) },
    sleep: () => new Promise<void>(resolve => { release = resolve }),
  })
  const pending = command({ op: 'count-tags', request: 'closed', tags: ['a'] }, { api })
  await command({ op: 'count-tags', request: 'closed', tags: null }, { api })
  release()
  assert.deepEqual(await pending, { count: null })
  assert.equal(requests, 0)
})

test('in-flight stale totals cannot replace a new selection or queue the stale manga request', async () => {
  let release!: (response: Response) => void, started!: () => void
  const inFlight = new Promise<void>(resolve => { started = resolve })
  const pendingResponse = new Promise<Response>(resolve => { release = resolve })
  const words: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const word = new URL(String(input)).searchParams.get('word')!
      words.push(word)
      if (words.length === 1) { started(); return pendingResponse }
      return Response.json({ body: { illust: { total: 2 }, manga: { total: 1 } } })
    }, sleep: async () => {},
  })
  const old = command({ op: 'count-tags', request: 'old', tags: ['a'] }, { api })
  await inFlight
  const current = command({ op: 'count-tags', request: 'current', tags: ['a', 'b'] }, { api })
  release(Response.json({ body: { illust: { total: 1000 } } }))
  assert.deepEqual(await old, { count: null })
  assert.deepEqual(await current, { count: 3 })
  assert.deepEqual(words, ['a', 'a b', 'a b'])
})

test('failed counts stay unavailable and throttling still blocks subsequent mobile requests', async () => {
  let requests = 0
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async () => { requests++; return new Response(null, { status: 429, headers: { 'retry-after': '60' } }) },
    sleep: async () => {},
  })
  assert.deepEqual(await command({ op: 'count-tags', request: 'throttled', tags: ['a', 'b'] }, { api }), { count: null })
  assert.deepEqual(await command({ op: 'count-tags', request: 'again', tags: ['c'] }, { api }), { count: null })
  await assert.rejects(api.search(['d'], '2026-01-01', '2026-01-02'), /Pixiv rate limit/)
  assert.equal(requests, 1)
})

test('the count command rejects unconfirmed phrases and malformed request ownership', async () => {
  const { api, requests } = harness({})
  for (const tags of [[], ['two words'], [''], ['a'.repeat(201)]]) {
    await assert.rejects(command({ op: 'count-tags', request: 'invalid', tags }, { api }), /individual tags/)
  }
  await assert.rejects(command({ op: 'count-tags', request: '', tags: ['a'] }, { api }), /count request/)
  assert.equal(requests.length, 0)
})
