import { useEffect, useMemo, useState } from 'react'
import type { SuggestionState } from '../shared/contract'

// The bridge owns progressive delivery; this binding only keeps the current
// subscription relevant to its mounted Search and drops late transport events.
export function useSuggestions(text: string, attempt: number) {
  const query = text.trim()
  const request = useMemo(() => crypto.randomUUID(), [query, attempt])
  const [current, setCurrent] = useState<SuggestionState>()
  useEffect(() => {
    if (!query) { setCurrent(undefined); return }
    let active = true
    const unsubscribe = window.dekki.subscribe(event => {
      if (active && 'suggestions' in event && event.suggestions.request === request) {
        setCurrent(event.suggestions)
      }
    })
    void window.dekki.command({ op: 'suggest', request, text: query }).catch(() => {
      if (active) setCurrent({ request, phase: 'idle', results: [], error: 'Pixiv tags aren’t available right now. Your saved Decks are still available. You can also type a tag you know and press Enter to add it.' })
    })
    return () => {
      active = false
      unsubscribe()
      void window.dekki.command({ op: 'suggest', request, text: null }).catch(() => {})
    }
  }, [query, request])
  return current?.request === request ? current : {
    results: [], phase: query ? 'tags' as const : 'idle' as const, error: undefined,
  }
}
