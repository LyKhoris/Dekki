import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command } from '../src/backend/commands'
import { Pixiv } from '../src/backend/pixiv'

// Confirmed public command/query seam. Only HTTP, vault and time are substituted.
function harness(tags: string[], totals: Record<string, unknown>, summary?: (tag: string) => Promise<Response>) {
  const requests: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async (input: string | URL | Request) => {
      const url = new URL(String(input)); requests.push(url.pathname)
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake-access', refresh_token: 'fake-refresh', expires_in: 3600 })
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: tags.map(name => ({ name })) })
      const tag = decodeURIComponent(url.pathname.split('/').at(-1)!)
      if (summary) return summary(tag)
      return Response.json({ body: totals[tag] })
    },
    sleep: async () => {},
  })
  const query = (text: string, counts = true) => command({ op: 'suggest', text, counts }, { api })
  return { api, query, requests }
}

test('suggest command returns actual illustration plus manga totals, zero and deterministic unknown-last order', async () => {
  const { api, query } = harness(['z', 'unknown', 'b', 'zero', 'a'], {
    z: { illust: { total: 8 }, manga: { total: 2 }, novel: { total: 999 } },
    a: { illust: { total: 10 }, manga: { total: 0 } },
    b: { illust: { total: 100 }, manga: { total: 3 } },
    zero: { illust: { total: 0 }, manga: { total: 0 } },
  })
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('example'), [
    { tag: 'b', count: 103 }, { tag: 'a', count: 10 }, { tag: 'z', count: 10 },
    { tag: 'zero', count: 0 }, { tag: 'unknown', count: null },
  ])
})

test('multiword translation lookup is one autocomplete phrase and returns canonical tags', async () => {
  const words: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake-access', refresh_token: 'fake-refresh', expires_in: 3600 })
      words.push(url.searchParams.get('word')!)
      assert.equal(new Headers(init?.headers).get('Accept-Language'), 'en-US')
      return Response.json({ tags: [{ name: '異世界拷問姫', translated_name: 'Torture Princess' }] })
    },
    sleep: async () => {},
  })
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await command({ op: 'suggest', text: '  torture  princess  ', counts: false }, { api }), [{ tag: '異世界拷問姫', translation: 'Torture Princess', count: null }])
  assert.deepEqual(await command({ op: 'suggest', text: 'torture princess', counts: false }, { api }), [{ tag: '異世界拷問姫', translation: 'Torture Princess', count: null }])
  assert.deepEqual(words, ['torture_princess'])
})

test('English suggestion labels survive count enrichment and missing translations stay optional', async () => {
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake-access', refresh_token: 'fake-refresh', expires_in: 3600 })
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: [
        { name: '黒髪', translated_name: 'black hair' },
        { name: 'original', translated_name: 'original' },
        { name: 'unknown', translated_name: null },
      ] })
      return Response.json({ body: { illust: { total: 7 }, manga: { total: 3 } } })
    },
    sleep: async () => {},
  })
  await api.authorize('fake-code', 'fake-verifier')
  const names = await command({ op: 'suggest', text: 'black hair', counts: false }, { api })
  assert.deepEqual(names, [
    { tag: 'original', count: null }, { tag: 'unknown', count: null },
    { tag: '黒髪', translation: 'black hair', count: null },
  ])
  assert.deepEqual(await command({ op: 'suggest', text: 'black hair' }, { api }), names.map(s => ({ ...s, count: 10 })))
})

test('settled suggestions have a six-candidate request bound, count every candidate, and reuse cached real totals', async () => {
  const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const totals = Object.fromEntries(tags.map(tag => [tag, { illust: { total: 2 }, manga: { total: 1 } }]))
  const { api, query, requests } = harness(tags, totals)
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('first'), tags.slice(0, 6).map(tag => ({ tag, count: 3 })))
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 6)
  await query('second')
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 6)
  assert.ok(requests.every(path => !path.includes('/search/artworks/')))
})

test('count-source outage preserves usable unknown suggestions without a request fan-out', async () => {
  let lookups = 0
  const { api, query } = harness(['b', 'a', 'c'], {}, async () => { lookups++; throw Error('offline') })
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('example'), [{ tag: 'a', count: null }, { tag: 'b', count: null }, { tag: 'c', count: null }])
  assert.equal(lookups, 1)
})

test('clearing a query ignores in-flight totals and cancels remaining queued lookups', async () => {
  let started!: () => void
  const inFlight = new Promise<void>(resolve => { started = resolve })
  let complete!: (response: Response) => void
  const response = new Promise<Response>(resolve => { complete = resolve })
  const { api, query, requests } = harness(['a', 'b', 'c'], {}, async () => { started(); return response })
  await api.authorize('fake-code', 'fake-verifier')
  const previous = query('old')
  await inFlight
  assert.deepEqual(await query(''), [])
  complete(Response.json({ body: { illust: { total: 30 }, manga: { total: 5 } } }))
  assert.deepEqual(await previous, [])
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 1)
})

test('count-source throttling shares backoff with subsequent mobile queries', async () => {
  const { api, query, requests } = harness(['a', 'b'], {}, async () => new Response(null, { status: 429, headers: { 'retry-after': '60' } }))
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('example'), [{ tag: 'a', count: null }, { tag: 'b', count: null }])
  const before = requests.length
  await assert.rejects(query('again'), /rate limit/)
  assert.equal(requests.length, before)
})


test('suggest command can reveal names promptly before enriching cached suggestions with totals', async () => {
  const { api, query, requests } = harness(['a', 'b'], {
    a: { illust: { total: 1 }, manga: { total: 0 } },
    b: { illust: { total: 2 }, manga: { total: 0 } },
  })
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('example', false), [{ tag: 'a', count: null }, { tag: 'b', count: null }])
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 0)
  assert.deepEqual(await query('example'), [{ tag: 'b', count: 2 }, { tag: 'a', count: 1 }])
  assert.equal(requests.filter(path => path === '/v2/search/autocomplete').length, 1)
})


test('bounded candidate selection preserves the exact typed tag before ranking by artwork totals', async () => {
  const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const totals = Object.fromEntries(tags.map(tag => [tag, { illust: { total: tag === 'g' ? 50 : 2 }, manga: { total: 1 } }]))
  const { api, query } = harness(tags, totals)
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('g', false), ['a', 'b', 'c', 'd', 'e', 'g'].map(tag => ({ tag, count: null })))
  assert.deepEqual(await query('g'), [{ tag: 'g', count: 51 }, ...['a', 'b', 'c', 'd', 'e'].map(tag => ({ tag, count: 3 }))])
})
