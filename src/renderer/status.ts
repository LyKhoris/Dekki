import type { Deck } from '../shared/contract'

export type DeckStatus = 'Collecting' | 'Paused' | 'Rate limited' | 'Finished'

// Coverage is independent of job state: a paused Partial index must never be
// presented as Finished, nor should a complete Deck checking for arrivals.
export function statusOf(deck: Deck): DeckStatus {
  if (deck.state === 'backoff' && deck.failure === 'throttle') return 'Rate limited'
  if (deck.state === 'running' || deck.state === 'queued') return 'Collecting'
  if (deck.state === 'idle' && deck.completeness === 'Complete' && deck.freshness === 'current') return 'Finished'
  return 'Paused'
}
