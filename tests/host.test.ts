import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCommandRouter, type RouterDependencies } from '../src/main/router'
import { defaults, type HostHandlers, type LibraryOperation, type Request, type Snapshot, type WorkPage } from '../src/shared/contract'

function harness(options: { ready?: Promise<void>; authorized?: boolean } = {}) {
  const hostCalls: { op: string; request: unknown }[] = []
  const sent: Request<LibraryOperation>[] = []
  const snapshot: Snapshot = { revision: 3, decks: [], preferences: defaults, recents: [], session: 'Signed out' }
  const page: WorkPage = { revision: 3, total: 0, offset: 0, works: [] }
  const host: HostHandlers = {
    login: async request => { hostCalls.push({ op: request.op, request }); return null },
    'login-code': async request => { hostCalls.push({ op: request.op, request }); return null },
    logout: async request => { hostCalls.push({ op: request.op, request }); return null },
    external: async request => { hostCalls.push({ op: request.op, request }); return null },
    copy: async request => { hostCalls.push({ op: request.op, request }); return null },
    save: async request => { hostCalls.push({ op: request.op, request }); return null },
    window: async request => { hostCalls.push({ op: request.op, request }); return null }
  }
  const send = (async request => {
    sent.push(request)
    if (request.op === 'snapshot') return snapshot
    if (request.op === 'works') return page
    if (request.op === 'search') return { deck: 'deck-1' }
    return null
  }) as RouterDependencies['send']
  const route = createCommandRouter({ authorized: () => options.authorized ?? true, ready: options.ready ?? Promise.resolve(), host, send })
  return { route, hostCalls, sent, snapshot, page }
}

test('every declared host operation stays host-owned and never reaches the library', async () => {
  const app = harness()
  const requests = [
    { op: 'login', browser: false }, { op: 'login-code', code: 'code' }, { op: 'logout' },
    { op: 'external', work: '42' }, { op: 'copy', work: '42' }, { op: 'save', work: '42', page: 0 },
    { op: 'window', action: 'minimize' }
  ] as const
  for (const request of requests) assert.equal(await app.route({}, request), null)
  assert.deepEqual(app.hostCalls.map(call => call.op), requests.map(request => request.op))
  assert.deepEqual(app.sent, [])
})

test('library operations route through the declared send path with operation-specific results', async () => {
  const app = harness()
  assert.deepEqual(await app.route({}, { op: 'snapshot' }), app.snapshot)
  assert.deepEqual(await app.route({}, { op: 'works', deck: '1', offset: 0, limit: 60 }), app.page)
  assert.deepEqual(await app.route({}, { op: 'search', tags: ['example'] }), { deck: 'deck-1' })
  assert.deepEqual(app.sent.map(request => request.op), ['snapshot', 'works', 'search'])
  assert.deepEqual(app.hostCalls, [])
})

test('unauthorized senders are rejected before validation or dispatch', async () => {
  const app = harness({ authorized: false })
  await assert.rejects(app.route({ sender: 'other' }, { op: 'window', action: 'minimize' }), /Unauthorized sender/)
  await assert.rejects(app.route({ sender: 'other' }, null), /Unauthorized sender/)
  assert.deepEqual(app.hostCalls, [])
  assert.deepEqual(app.sent, [])
})

test('the ready gate defers host and library work but never window controls', async () => {
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  const app = harness({ ready })
  assert.equal(await app.route({}, { op: 'window', action: 'maximize' }), null)
  let settled = false
  const login = app.route({}, { op: 'login', browser: false }).then(() => { settled = true })
  const snapshot = app.route({}, { op: 'snapshot' }).then(() => { settled = true })
  await Promise.resolve()
  assert.equal(settled, false)
  assert.deepEqual(app.hostCalls.map(call => call.op), ['window'])
  release()
  await Promise.all([login, snapshot])
  assert.equal(settled, true)
  assert.deepEqual(app.hostCalls.map(call => call.op), ['window', 'login'])
})

test('the router keeps the existing validation rules and messages', async () => {
  const app = harness()
  await assert.rejects(app.route({}, { op: 'save', work: '42', page: -1 }), /Invalid page/)
  await assert.rejects(app.route({}, { op: 'login', browser: 'yes' }), /Invalid login/)
  await assert.rejects(app.route({}, { op: 'view', deck: 'not-a-deck' }), /Invalid Deck/)
  await assert.rejects(app.route({}, { op: 'unknown' }), /Unknown operation/)
  assert.deepEqual(app.hostCalls, [])
  assert.deepEqual(app.sent, [])
})
