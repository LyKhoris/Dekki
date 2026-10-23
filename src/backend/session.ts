import type { Store } from './store'
import { RemoteError, type Pixiv } from './pixiv'
import type { Crawler } from './crawler'

interface SessionServices { store: Store; api: Pixiv; crawler: Crawler; changed: () => void }

// Existing privileged host lifecycles, shared by startup and explicit sign-in.
// Session code reports auth outcomes; Deck recovery belongs to the lifecycle.
export async function restoreSession({ store, api, crawler, changed }: SessionServices, closing = () => false) {
  const lifecycle = crawler.lifecycle
  await api.restore().then(restored => { if (restored && !closing()) lifecycle.authRestored() }).catch((error: Error) => {
    // An unreachable token endpoint is temporary, not evidence that credentials
    // expired. Let the durable crawler retry restoration after its backoff.
    if (error instanceof RemoteError && (error.kind === 'offline' || error.kind === 'throttle') && !closing()) lifecycle.authRestored()
    api.session = error.message; changed()
  }).finally(() => {
    if (closing()) return
    for (const deck of store.decks()) lifecycle.refresh(deck.id)
    crawler.wake(); changed()
  })
}
export async function authorizeSession(code: string, verifier: string, { api, crawler, changed }: SessionServices) {
  await api.authorize(code, verifier)
  crawler.lifecycle.authRestored()
  crawler.wake(); changed()
}
