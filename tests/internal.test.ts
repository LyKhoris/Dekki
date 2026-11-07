import { test } from 'node:test'
import assert from 'node:assert/strict'
import { callback, validateHostMessage, validateWorkerMessage, type WorkerMessage } from '../src/shared/contract'
import { VaultChannel } from '../src/backend/vault-channel'
import { storageUnavailable, vaultResponse } from '../src/main/vault'

test('the Pixiv callback constant is shared, not owned by the library implementation', () => {
  assert.equal(callback, 'https://app-api.pixiv.net/web/v1/users/auth/pixiv/callback')
})

test('host messages accept every declared request and reject malformed shapes', () => {
  assert.doesNotThrow(() => validateHostMessage({ type: 'init', data: '/data', cache: '/cache' }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'shutdown' }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'auth', id: 1, code: 'code', verifier: 'verifier' }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'logout', id: 2 }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'image', id: 3, work: '42', page: 0, kind: 'original' }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'command', id: 4, command: { op: 'search', tags: ['example'] } }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'vault-result', id: 5, value: null }))
  assert.doesNotThrow(() => validateHostMessage({ type: 'vault-result', id: 5, error: 'unavailable' }))
  assert.throws(() => validateHostMessage({ type: 'command', id: 4, command: { op: 'view', deck: 'not-a-deck' } }), /Invalid Deck/)
  assert.throws(() => validateHostMessage({ type: 'image', id: 3, work: '42', page: 0, kind: 'gif' }), /Invalid internal message/)
  assert.throws(() => validateHostMessage({ type: 'image', id: -1, work: '42', page: 0, kind: 'thumb' }), /Invalid internal message/)
  assert.throws(() => validateHostMessage({ type: 'unknown' }), /Invalid internal message/)
  assert.throws(() => validateHostMessage(null), /Invalid internal message/)
})

test('worker messages accept every declared event and reject malformed shapes', () => {
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'ready' }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'stopped' }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'event', event: { revision: 2 } }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'event', event: { error: 'message' } }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'event', event: { loginError: 'message' } }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'event', event: { suggestions: { request: 'search-1', phase: 'counts', results: [{ tag: 'canonical', translation: 'English label', count: 0 }, { tag: 'unknown', count: null }] } } }))
  assert.throws(() => validateWorkerMessage({ type: 'event', event: { suggestions: { request: '', phase: 'idle', results: [] } } }), /Invalid internal message/)
  assert.throws(() => validateWorkerMessage({ type: 'event', event: { suggestions: { request: 'search-1', phase: 'idle', results: [{ tag: 'bad', count: -1 }] } } }), /Invalid internal message/)
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'vault', id: 1, op: 'read' }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'reply', id: 2, result: null }))
  assert.doesNotThrow(() => validateWorkerMessage({ type: 'failure', id: 3, error: 'message', fatal: true }))
  assert.throws(() => validateWorkerMessage({ type: 'event', event: {} }), /Invalid internal message/)
  assert.throws(() => validateWorkerMessage({ type: 'vault', id: 1, op: 'rename' }), /Invalid internal message/)
  assert.throws(() => validateWorkerMessage({ type: 'reply' }), /Invalid internal message/)
  assert.throws(() => validateWorkerMessage({ type: 'failure', id: 3, error: 9 }), /Invalid internal message/)
})

test('vault replies settle only the explicitly correlated request', async () => {
  const posted: WorkerMessage[] = []
  const vault = new VaultChannel(message => posted.push(message))
  const read = vault.request('read')
  assert.deepEqual(posted, [{ type: 'vault', id: 1, op: 'read', value: undefined }])
  assert.equal(vault.settle(99, 'wrong'), false)
  let settled = false
  void read.then(() => { settled = true })
  await Promise.resolve()
  assert.equal(settled, false)
  assert.equal(vault.settle(1, 'saved-refresh'), true)
  assert.equal(await read, 'saved-refresh')

  const write = vault.request('write', 'secret-refresh')
  assert.deepEqual(posted.at(-1), { type: 'vault', id: 2, op: 'write', value: 'secret-refresh' })
  assert.equal(vault.settle(2, undefined, 'provider unavailable'), true)
  await assert.rejects(write, /provider unavailable/)
  assert.equal(vault.settle(2, 'late'), false)
})

test('vault failures are sanitized to the user-facing storage message', async () => {
  const response = await vaultResponse(7, 'read', undefined, async () => { throw Error('/home/user/private/session.vault') })
  assert.deepEqual(response, { type: 'vault-result', id: 7, error: storageUnavailable })
  assert.doesNotMatch(JSON.stringify(response), /private|session\.vault/)
  assert.deepEqual(await vaultResponse(8, 'write', 'value', async () => null), { type: 'vault-result', id: 8, value: null })
})
