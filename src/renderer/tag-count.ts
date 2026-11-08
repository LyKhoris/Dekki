import { useEffect, useMemo, useState } from 'react'

// Only confirmed tags participate. A changed selection hides its predecessor's
// result immediately, even before effect cleanup cancels the backend request.
export function useTagCount(tags: string[]) {
  const selection = JSON.stringify([...new Set(tags)].sort())
  const request = useMemo(() => crypto.randomUUID(), [selection])
  const [result, setResult] = useState<{ request: string; count: number | null }>()
  useEffect(() => {
    const selected: string[] = JSON.parse(selection)
    if (!selected.length) return
    let active = true
    void window.dekki.command({ op: 'count-tags', request, tags: selected }).then(value => {
      if (active) setResult({ request, count: value.count })
    }).catch(() => {
      if (active) setResult({ request, count: null })
    })
    return () => {
      active = false
      void window.dekki.command({ op: 'count-tags', request, tags: null }).catch(() => {})
    }
  }, [selection, request])
  return { count: result?.request === request ? result.count : null, loading: tags.length > 0 && result?.request !== request }
}
