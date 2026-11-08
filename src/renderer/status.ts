import type { Deck } from '../shared/contract'

export type DeckStatus = 'Collecting' | 'Paused' | 'Finished'

// Coverage is independent of job state: a paused Partial index must never be
// presented as Finished, nor should a complete Deck checking for arrivals.
export function statusOf(deck: Deck): DeckStatus {
  if (deck.state === 'running' && !deck.waitingForSearch) return 'Collecting'
  if (deck.state === 'idle' && deck.completeness === 'Complete' && deck.freshness === 'current') return 'Finished'
  return 'Paused'
}

// A failure can remain attached after Pause/Resume. Job state determines which
// recovery is currently available; never advertise a timed retry while paused.
export function recoveryOf(deck: Deck): string | null {
  if (deck.state === 'queued') return 'Waiting for its turn. Collection will resume automatically.'
  if (deck.state === 'running' && deck.waitingForSearch) return 'Paused while New Deck searches and artwork counts finish. Collection will resume automatically.'
  if (deck.state === 'needs-login') return 'Sign in to resume collecting. Indexed works and available cached images remain browsable.'
  if (deck.state === 'paused') return 'Collection is paused. Resume when you’re ready; indexed works are preserved.'
  if (deck.state === 'backoff') {
    if (deck.failure === 'throttle') return 'Pixiv is limiting requests. Collection will retry automatically; indexed works are preserved.'
    if (deck.failure === 'offline') return 'Cannot reach Pixiv. Collection will retry automatically; browse indexed works and available cached images meanwhile.'
  }
  if (deck.state === 'error') return (deck.reason || 'Collection stopped after an unexpected response.') + ' Indexed works are preserved. Retry collection when you’re ready.'
  return null
}

export function coverageOf(deck: Deck): string {
  if (deck.completeness === 'Partial') return 'Partial index · some date windows could not be fully indexed'
  if (deck.completeness === 'Indexing') return 'Indexing · order may change as works arrive'
  return 'Complete index'
}
