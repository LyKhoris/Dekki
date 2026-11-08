import { test } from 'node:test'
import assert from 'node:assert/strict'
import { command } from '../src/backend/commands'
import { Pixiv } from '../src/backend/pixiv'
import type { Change, SuggestionState } from '../src/shared/contract'

function lifecycle(api: Pixiv) {
  let sequence = 0
  const start = (text: string) => {
    const request = 'query-' + ++sequence
    const events: SuggestionState[] = []
    let namesReady!: (results: SuggestionState['results']) => void
    let finished!: (state: SuggestionState) => void
    const names = new Promise<SuggestionState['results']>(resolve => { namesReady = resolve })
    const done = new Promise<SuggestionState>(resolve => { finished = resolve })
    const emit = (event: Change) => {
      if (!('suggestions' in event) || event.suggestions.request !== request) return
      const state = event.suggestions
      events.push(state)
      if (state.phase === 'counts') namesReady(state.results)
      if (state.phase === 'idle') { namesReady(state.results); finished(state) }
    }
    const accepted = command({ op: 'suggest', request, text }, { api, emit })
    return { request, events, names, done, accepted, cancel: () => command({ op: 'suggest', request, text: null }, { api, emit }) }
  }
  const query = async (text: string) => {
    const state = await start(text).done
    if (state.error) throw Error(state.error)
    return state.results
  }
  return { start, query }
}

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
  return { api, ...lifecycle(api), requests }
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
      if (url.pathname !== '/v2/search/autocomplete') return Response.json({})
      words.push(url.searchParams.get('word')!)
      assert.equal(new Headers(init?.headers).get('Accept-Language'), 'en-US')
      return Response.json({ tags: [{ name: '異世界拷問姫', translated_name: 'Torture Princess' }] })
    },
    sleep: async () => {},
  })
  await api.authorize('fake-code', 'fake-verifier')
  const { query } = lifecycle(api)
  assert.deepEqual(await query('  torture  princess  '), [{ tag: '異世界拷問姫', translation: 'Torture Princess', count: null }])
  assert.deepEqual(await query('torture princess'), [{ tag: '異世界拷問姫', translation: 'Torture Princess', count: null }])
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
  const search = lifecycle(api).start('black hair')
  const names = await search.names
  assert.deepEqual(names, [
    { tag: 'original', count: null }, { tag: 'unknown', count: null },
    { tag: '黒髪', translation: 'black hair', count: null },
  ])
  assert.deepEqual((await search.done).results, names.map(s => ({ ...s, count: 10 })))
})

test('settled suggestions have a six-candidate request bound, count every candidate, and reuse cached real totals', async () => {
  const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const totals = Object.fromEntries(tags.map(tag => [tag, { illust: { total: 2 }, manga: { total: 1 } }]))
  const { api, query, requests } = harness(tags, totals)
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('first'), tags.slice(0, 6).map(tag => ({ tag, count: 3 })))
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 12)
  await query('second')
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 12)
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
  const { api, start, requests } = harness(['a', 'b', 'c'], {}, async () => { started(); return response })
  await api.authorize('fake-code', 'fake-verifier')
  const previous = start('old')
  await inFlight
  assert.equal(await previous.cancel(), null)
  complete(Response.json({ body: { illust: { total: 30 }, manga: { total: 5 } } }))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(previous.events.map(state => state.phase), ['tags', 'counts'])
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 1)
})

test('count-source throttling shares backoff with subsequent mobile queries', async () => {
  const { api, query, requests } = harness(['a', 'b'], {}, async () => new Response(null, { status: 429, headers: { 'retry-after': '60' } }))
  await api.authorize('fake-code', 'fake-verifier')
  assert.deepEqual(await query('example'), [{ tag: 'a', count: null }, { tag: 'b', count: null }])
  const before = requests.length
  await assert.rejects(query('again'), /Pixiv tags aren’t available/)
  assert.equal(requests.length, before)
})


test('bounded candidate selection preserves the exact typed tag before ranking by artwork totals', async () => {
  const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const totals = Object.fromEntries(tags.map(tag => [tag, { illust: { total: tag === 'g' ? 50 : 2 }, manga: { total: 1 } }]))
  const { api, start } = harness(tags, totals)
  await api.authorize('fake-code', 'fake-verifier')
  const search = start('g')
  assert.deepEqual(await search.names, ['a', 'b', 'c', 'd', 'e', 'g'].map(tag => ({ tag, count: null })))
  assert.deepEqual((await search.done).results, [{ tag: 'g', count: 51 }, ...['a', 'b', 'c', 'd', 'e'].map(tag => ({ tag, count: 3 }))])
})


test('one suggestion lifecycle publishes usable names before slow totals finish', async () => {
  let release!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const { api } = harness(['a', 'b'], {}, async () => (await pending).clone())
  await api.authorize('fake-code', 'fake-verifier')
  const search = lifecycle(api).start('example')
  assert.equal(await search.accepted, null)
  await search.names
  assert.deepEqual(search.events.at(-1)?.results, [{ tag: 'a', count: null }, { tag: 'b', count: null }])
  release(Response.json({ body: { illust: { total: 2 }, manga: { total: 1 } } }))
  await search.done
  assert.deepEqual(search.events.at(-1)?.results, [{ tag: 'a', count: 3 }, { tag: 'b', count: 3 }])
})

test('rapid typing shares one backend debounce and obsolete close cannot cancel the reopened owner', async () => {
  const sleeps: (() => void)[] = [], words: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      words.push(url.searchParams.get('word')!)
      return Response.json({ tags: [] })
    },
    sleep: ms => ms === 300 ? new Promise(resolve => sleeps.push(resolve)) : Promise.resolve(),
  })
  await api.authorize('fake', 'fake')
  const { start } = lifecycle(api)
  const old = start('old'), reopened = start('new')
  await old.cancel()
  assert.equal(sleeps.length, 2)
  sleeps.forEach(release => release())
  await reopened.done
  assert.deepEqual(words, ['new'])
  assert.deepEqual(old.events.map(state => state.phase), ['tags'])
})

test('superseded names in flight and names queued behind them never launch obsolete summaries', async () => {
  let release!: (response: Response) => void, started!: () => void
  const pending = new Promise<Response>(resolve => { release = resolve })
  const inFlight = new Promise<void>(resolve => { started = resolve })
  const requests: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      requests.push(url.pathname + ':' + url.searchParams.get('word'))
      if (url.searchParams.get('word') === 'old') { started(); return pending }
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: [{ name: 'current' }] })
      return Response.json({ body: { illust: { total: 4 }, manga: { total: 1 } } })
    }, sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const { start } = lifecycle(api)
  const old = start('old')
  await inFlight
  const queued = start('queued')
  await new Promise(resolve => setImmediate(resolve))
  const current = start('current')
  release(Response.json({ tags: [{ name: 'obsolete' }] }))
  assert.deepEqual((await current.done).results, [{ tag: 'current', count: 5 }])
  assert.deepEqual(requests, ['/v2/search/autocomplete:old', '/v2/search/autocomplete:current', '/ajax/search/illustrations/current:current', '/ajax/search/manga/current:current'])
  assert.deepEqual(old.events.map(state => state.phase), ['tags'])
  assert.deepEqual(queued.events.map(state => state.phase), ['tags'])
})

test('closing during the shared pacing wait suppresses the queued remote count request', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let waiting!: () => void, release!: () => void
  const paused = new Promise<void>(resolve => { release = resolve })
  const pacing = new Promise<void>(resolve => { waiting = resolve })
  const requests: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input)); requests.push(url.pathname)
      return url.pathname === '/auth/token' ? Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 }) : Response.json({ tags: [{ name: 'a' }] })
    }, sleep: async ms => { if (ms !== 300) { waiting(); await paused } },
  })
  await api.authorize('fake', 'fake')
  const search = lifecycle(api).start('example')
  await pacing
  await search.cancel()
  release()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(requests, ['/auth/token', '/v2/search/autocomplete'])
  assert.deepEqual(search.events.map(state => state.phase), ['tags', 'counts'])
})

test('names and real totals reuse their own expiration windows', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { api, query, requests } = harness(['a'], { a: { illust: { total: 2 }, manga: { total: 1 } } })
  await api.authorize('fake', 'fake')
  await query('example'); await query('example')
  assert.equal(requests.filter(path => path === '/v2/search/autocomplete').length, 1)
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 2)
  t.mock.timers.tick(60_001)
  await query('example')
  assert.equal(requests.filter(path => path === '/v2/search/autocomplete').length, 2)
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 2)
  t.mock.timers.tick(15 * 60_000)
  await query('example')
  assert.equal(requests.filter(path => path.startsWith('/ajax/')).length, 4)
})

test('names and count reuse remain bounded when many distinct queries arrive', async () => {
  const requests: string[] = []
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input)); requests.push(url.pathname + ':' + url.searchParams.get('word'))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: Array.from({ length: 6 }, (_, n) => ({ name: url.searchParams.get('word') + '-' + n })) })
      return Response.json({ body: { illust: { total: 2 }, manga: { total: 1 } } })
    }, sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  const { query } = lifecycle(api)
  for (let n = 0; n < 44; n++) await query('query' + n)
  const before = requests.length
  await query('query0')
  assert.equal(requests.length - before, 13) // one name lookup and two media summaries for six evicted totals
})

test('unavailable totals are cached briefly and can recover after expiry', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  let summaries = 0
  const { api, query } = harness(['a'], {}, async () => {
    if (++summaries === 1) throw Error('offline')
    return Response.json({ body: { illust: { total: 0 }, manga: { total: 0 } } })
  })
  await api.authorize('fake', 'fake')
  assert.deepEqual(await query('example'), [{ tag: 'a', count: null }])
  assert.deepEqual(await query('example'), [{ tag: 'a', count: null }])
  assert.equal(summaries, 1)
  t.mock.timers.tick(60_001)
  assert.deepEqual(await query('example'), [{ tag: 'a', count: 0 }])
  assert.equal(summaries, 3)
})

test('suggestions advertise the broader eligible search total and keep a failed media total unknown', async () => {
  const api = new Pixiv(async () => null, () => {}, {
    fetch: async input => {
      const url = new URL(String(input))
      if (url.pathname === '/auth/token') return Response.json({ access_token: 'fake', refresh_token: 'fake', expires_in: 3600 })
      if (url.pathname === '/v2/search/autocomplete') return Response.json({ tags: [{ name: 'レゼ' }, { name: 'unknown' }] })
      // The public overview remains exact even if s_mode is changed. The broader
      // artwork aggregate also includes animation, outside Dekki's media scope.
      if (url.pathname.includes('/top/')) return Response.json({ body: { illust: { total: 14994 }, manga: { total: 996 } } })
      if (url.pathname.includes('/artworks/')) return Response.json({ body: { illustManga: { total: 36530 } } })
      if (url.searchParams.get('s_mode') !== 's_tag') return Response.json({ body: { illust: { total: 14994 }, manga: { total: 996 } } })
      if (url.pathname.endsWith('/unknown')) return Response.json({ body: { illust: { total: 5 } } })
      if (url.pathname.includes('/illustrations/')) return Response.json({ body: { illust: { total: url.searchParams.get('type') === 'illust' ? 32853 : 32975 } } })
      return Response.json({ body: { manga: { total: 3555 } } })
    }, sleep: async () => {},
  })
  await api.authorize('fake', 'fake')
  assert.deepEqual(await lifecycle(api).query('reze'), [{ tag: 'レゼ', count: 36408 }, { tag: 'unknown', count: null }])
})
