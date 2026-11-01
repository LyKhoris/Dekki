import { useEffect, useRef, useState } from 'react'
import type { Deck, Snapshot, Suggestion } from '../../shared/contract'
import type { Run } from '../types'

export function Search({ state, decks, run, open }: { state: Snapshot; decks: Deck[]; run: Run; open: (id: string) => void }) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [highlightedTag, setHighlightedTag] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [suggestionPhase, setSuggestionPhase] = useState<'idle' | 'tags' | 'counts'>('idle')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const sequence = useRef(0)
  useEffect(() => {
    const current = ++sequence.current
    setSuggestions([])
    setHighlightedTag(null)
    setSuggestionPhase(text.trim() ? 'tags' : 'idle')
    if (!text.trim()) return
    const timer = setTimeout(() => {
      void (async () => {
        const names = await window.dekki.command({ op: 'suggest', text: text.trim(), counts: false })
        if (sequence.current !== current) return
        setSuggestions(names)
        if (names.some(s => s.count === null)) {
          setSuggestionPhase('counts')
          const counted = await window.dekki.command({ op: 'suggest', text: text.trim(), counts: true })
          if (sequence.current === current) setSuggestions(counted)
        }
      })().catch(() => {
        if (sequence.current === current) setMessage('Pixiv suggestions unavailable. Saved Decks and recents still work.')
      }).finally(() => { if (sequence.current === current) setSuggestionPhase('idle') })
    }, 300)
    return () => {
      clearTimeout(timer); sequence.current++
      // Invalidate queued aggregate lookups even when input is cleared or closed.
      void window.dekki.command({ op: 'suggest', text: '', counts: false }).catch(() => {})
    }
  }, [text])
  const add = (tag: string) => {
    if (busy) return
    sequence.current++; setSuggestions([]); setHighlightedTag(null)
    setTags(old => [...new Set([...old, tag])]); setText(''); setMessage('')
    input.current?.focus()
  }
  const search = async () => {
    if (!tags.length || busy) return
    setBusy(true); setMessage('Requesting the first page…')
    try {
      const result = await run({ op: 'search', tags })
      if (result?.deck) open(result.deck)
    } finally { setBusy(false); setMessage('') }
  }
  const highlightedIndex = suggestions.findIndex(s => s.tag === highlightedTag)
  return <div onKeyDown={e => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void search() }
  }}>
    <form onSubmit={e => e.preventDefault()}>
      <div className="tag-input">{tags.map(t => <button type="button" disabled={busy} key={t} className="chip" onClick={() => { setTags(old => old.filter(x => x !== t)); input.current?.focus() }} aria-label={'Remove tag ' + t}>{t} ×</button>)}
        <input ref={input} autoFocus data-initial-focus value={text} disabled={busy} onChange={e => {
          sequence.current++; setSuggestions([]); setHighlightedTag(null); setText(e.target.value); setMessage('')
        }} onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          if (e.metaKey || e.ctrlKey) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (suggestions.length) {
              const next = highlightedIndex < 0 ? e.key === 'ArrowDown' ? 0 : suggestions.length - 1 : (highlightedIndex + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length
              setHighlightedTag(suggestions[next].tag)
              document.getElementById('tag-suggestion-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            if (highlightedIndex >= 0) add(suggestions[highlightedIndex].tag)
            else setMessage('Pick a tag from the suggestions. Use ↑ or ↓, then Enter to add it.')
          }
        }} placeholder={tags.length ? 'Add another tag…' : 'Search Pixiv tags…'} aria-label="Pixiv tag to add" role="combobox" aria-autocomplete="list" aria-expanded={suggestions.length > 0} aria-controls="tag-suggestions" aria-activedescendant={highlightedIndex >= 0 ? 'tag-suggestion-' + highlightedIndex : undefined} aria-describedby="tag-entry-help" />
      </div>
      <div className="search-submit"><p id="tag-entry-help">↑ / ↓ to pick a tag, Enter to add. Build uses added tags only. Cmd/Ctrl+Enter to build.</p><button type="button" onClick={() => void search()} disabled={busy || !tags.length} className="primary">{busy ? 'Searching…' : 'Build Deck'}</button></div>
    </form>
    {message && <p className="muted" role="status">{message}</p>}
    {suggestionPhase !== 'idle' && <p className="suggestion-status" role="status">{suggestionPhase === 'tags' ? 'Finding tags…' : 'Counting artworks…'}</p>}
    <div id="tag-suggestions" role="listbox" aria-label="Pixiv tag suggestions" className="suggestions" aria-busy={suggestionPhase !== 'idle'}>{suggestions.map((s, index) => <button type="button" role="option" id={'tag-suggestion-' + index} aria-selected={s.tag === highlightedTag} aria-label={'Add tag ' + s.tag + (s.count === null ? ', count unavailable' : ', ' + s.count.toLocaleString() + ' works')} disabled={busy} key={s.tag} onFocus={() => setHighlightedTag(s.tag)} onClick={() => add(s.tag)}><span>{s.tag}</span><small title={s.count !== null ? 'Pixiv’s public illustration and manga total. Restricted artwork may differ.' : undefined}>{s.count === null ? suggestionPhase === 'counts' ? 'Counting…' : 'Count unavailable' : s.count.toLocaleString() + (s.count === 1 ? ' work' : ' works')}</small></button>)}</div>
    {decks.some(d => d.name.toLocaleLowerCase().includes(text.toLocaleLowerCase())) && <div className="suggestions"><h2>Your Decks</h2>{decks.filter(d => d.name.toLocaleLowerCase().includes(text.toLocaleLowerCase())).map(d => <button key={d.id} onClick={() => open(d.id)}>{d.name}<small>Open Deck</small></button>)}</div>}
    {!!state.recents.length && <div className="suggestions"><h2>Recent searches</h2>{state.recents.slice(0, 8).map(r => <button disabled={busy} key={r} onClick={() => { sequence.current++; setSuggestions([]); setHighlightedTag(null); setTags(r.split(' + ')); setText(''); setMessage(''); input.current?.focus() }}>{r}<small>Use tags</small></button>)}</div>}
  </div>
}
