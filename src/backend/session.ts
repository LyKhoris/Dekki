import type { Store } from './store'
import { RemoteError, type Pixiv } from './pixiv'
import type { Crawler } from './crawler'

interface SessionServices { store: Store; api: Pixiv; crawler: Crawler; changed: () => void }

// Existing privileged host lifecycles, shared by startup and explicit sign-in.
export async function restoreSession({ store, api, crawler, changed }: SessionServices, closing = () => false) {
  await api.restore().then(restored => { if (restored && !closing()) resumeLoginBlocked(store) }).catch((error: Error) => {
    // An unreachable token endpoint is temporary, not evidence that credentials
    // expired. Let the durable crawler retry restoration after its backoff.
    if (error instanceof RemoteError && (error.kind === 'offline' || error.kind === 'throttle') && !closing()) resumeLoginBlocked(store)
    api.session = error.message; changed()
  }).finally(() => {
    if (closing()) return
    for (const deck of store.decks()) crawler.lifecycle.refresh(deck.id)
    crawler.wake(); changed()
  })
}
export async function authorizeSession(code: string, verifier: string, { store, api, crawler, changed }: SessionServices) {
  await api.authorize(code, verifier)
  resumeLoginBlocked(store)
  crawler.wake(); changed()
}
function resumeLoginBlocked(store: Store) {
  store.db.transaction(() => {
    store.db.prepare("UPDATE windows SET retry_at=0,attempts=0 WHERE status='pending' AND deck IN (SELECT id FROM decks WHERE state='needs-login')").run()
    store.db.prepare("UPDATE decks SET state='queued',reason=NULL WHERE state='needs-login'").run()
  })()
}
