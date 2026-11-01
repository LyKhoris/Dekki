import type { CommandFor, Operation, Result, Sort, DeckState } from '../shared/contract'

export type Run = <K extends Operation>(command: CommandFor<K>) => Promise<Result<K> | null>

export const labels: Record<Sort, string> = { popular: 'Popular', newest: 'Newest', oldest: 'Oldest', views: 'Views', custom: 'Custom' }

export const deckActive: Record<DeckState, boolean> = { running: true, queued: true, backoff: true, paused: false, 'needs-login': false, error: false, idle: false }

export type VisitAnnouncement = { deck: string; count: number }
