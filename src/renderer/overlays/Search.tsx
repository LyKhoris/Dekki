import { useEffect, useRef, useState } from 'react'
import type { Deck, Snapshot, Suggestion } from '../../shared/contract'
import type { Run } from '../types'
import { Icon } from '../components/Icon'

const modifier = /Mac/i.test(navigator.userAgent) ? '⌘' : 'Ctrl'

type Option =
  | { id: string; kind: 'tag'; tag: string; count: number | null; translation?: string }
  | { id: string; kind: 'typed'; tag: string }
  | { id: string; kind: 'deck'; deck: Deck }
  | { id: string; kind: 'recent'; tags: string[]; label: string }

const key = (prefix: string, value: string) => prefix + '-' + encodeURIComponent(value)

// Backend reasons are written for a Deck that already exists ("Progress is
// preserved"). A first page that never arrived has no Deck, so state the
// consequence and the next step here instead of repeating that copy.
function plainly(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error)
  const message = raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
  if (/no artworks match/i.test(message)) return 'No artworks match these tags, so no Deck was saved.'
  if (/rate limit/i.test(message)) return 'Pixiv is rate-limiting requests. Wait before building this Deck again.'
  if (/sign in|sign-in|expired|rejected/i.test(message)) return 'Pixiv needs you to sign in again. Sign in from Settings, then try building this Deck again.'
  return message || 'The Deck could not be opened. Your tags are still here; try again.'
}

// `run` stays in the signature because every overlay accepts it, but building
// reports its own failure in place: the App banner cannot say whether a Deck
// was saved, and a first-page failure is this overlay's to explain.
export function Search({ state, decks, open }: { state: Snapshot; decks: Deck[]; run: Run; open: (id: string) => void }) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'tags' | 'counts'>('idle')
  const [suggestionError, setSuggestionError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const sequence = useRef(0)

  useEffect(() => {
    const current = ++sequence.current
    const query = text.trim()
    setSuggestions([])
    setActiveId(null)
    setSuggestionError('')
    if (!query) { setPhase('idle'); return }
    setPhase('tags')
    const timer = setTimeout(() => {
      void (async () => {
        const names = await window.dekki.command({ op: 'suggest', text: query, counts: false })
        if (sequence.current !== current) return
        setSuggestions(names)
        // Names land first so the list is usable; totals then sort it.
        if (names.some(s => s.count === null)) {
          setPhase('counts')
          const counted = await window.dekki.command({ op: 'suggest', text: query, counts: true })
          if (sequence.current === current) setSuggestions(counted)
        }
      })().catch(() => {
        if (sequence.current === current) setSuggestionError('Pixiv tags aren’t available right now. Your saved Decks are still available. You can also type a tag you know and press Enter to add it.')
      }).finally(() => { if (sequence.current === current) setPhase('idle') })
    }, 300)
    return () => {
      clearTimeout(timer); sequence.current++
      // Invalidate queued aggregate lookups even when input is cleared or closed.
      void window.dekki.command({ op: 'suggest', text: '', counts: false }).catch(() => {})
    }
  }, [text, attempt])

  const query = text.trim()
  const lower = query.toLocaleLowerCase()
  const deckKeys = new Set(decks.map(d => d.tags.join(' + ')))
  const deckMatches = query
    ? decks.filter(d => d.name.toLocaleLowerCase().includes(lower) || d.tags.some(t => t.toLocaleLowerCase().includes(lower)))
    : decks
  const recentMatches = state.recents.filter(recent => {
    if (deckKeys.has(recent)) return false
    const combination = recent.split(' + ')
    if (combination.length === tags.length && combination.every(t => tags.includes(t))) return false
    return !query || recent.toLocaleLowerCase().includes(lower)
  })
  const tagOptions: Extract<Option, { kind: 'tag' }>[] = []
  const seen = new Set<string>()
  for (const suggestion of suggestions) {
    if (tags.includes(suggestion.tag) || seen.has(suggestion.tag)) continue
    seen.add(suggestion.tag)
    tagOptions.push({ id: key('tag', suggestion.tag), kind: 'tag', ...suggestion })
  }
  const typedOption: Option | null = query && !/\s/.test(query) && !tags.includes(query) && !suggestions.some(s => s.tag === query)
    ? { id: 'typed', kind: 'typed', tag: query }
    : null
  const pixivOptions = [...tagOptions, ...(typedOption ? [typedOption] : [])]
  const options: Option[] = [
    ...pixivOptions,
    ...deckMatches.slice(0, 5).map<Option>(d => ({ id: key('deck', d.id), kind: 'deck', deck: d })),
    ...recentMatches.slice(0, 4).map<Option>((recent, index) => ({ id: key('recent', String(index)), kind: 'recent', tags: recent.split(' + '), label: recent }))
  ]
  const active = options.findIndex(option => option.id === activeId)

  const add = (value: string) => {
    if (busy) return
    const tag = value.trim()
    if (!tag) return
    if (tags.includes(tag)) {
      setStatus('“' + tag + '” is already in this Deck.')
      input.current?.focus()
      return
    }
    sequence.current++
    setSuggestions([]); setActiveId(null)
    setTags(old => [...old, tag]); setText(''); setStatus(''); setFailure(''); setSuggestionError('')
    input.current?.focus()
  }

  const remove = (tag: string) => {
    if (busy) return
    setTags(old => old.filter(value => value !== tag))
    setStatus('')
    input.current?.focus()
  }

  const addTyped = () => {
    if (!query) { setStatus('Type a tag first, then press Enter to add it.'); return }
    if (/\s/.test(query)) {
      if (tagOptions.length === 1) add(tagOptions[0].tag)
      else setStatus(phase !== 'idle' ? 'Looking up this tag. Choose a match below when it appears.' : tagOptions.length ? 'Choose a matching tag below to add this phrase as one tag.' : 'No matching Pixiv tags found. Try another name for this tag.')
      return
    }
    add(query)
  }

  const build = async () => {
    if (!tags.length || busy) return
    setBusy(true); setFailure(''); setSuggestionError(''); setStatus('Requesting the first page from Pixiv…')
    try {
      const result = await window.dekki.command({ op: 'search', tags })
      setStatus('')
      if (result?.deck) open(result.deck)
    } catch (error) {
      setStatus(''); setFailure(plainly(error))
    } finally { setBusy(false) }
  }

  const activate = (option: Option) => {
    if (option.kind === 'tag' || option.kind === 'typed') add(option.tag)
    else if (option.kind === 'deck') open(option.deck.id)
    else {
      setSuggestions([]); setActiveId(null); setTags(option.tags); setText(''); setStatus(''); setFailure('')
      input.current?.focus()
    }
  }

  const move = (direction: 1 | -1) => {
    if (!options.length) return
    const next = active < 0
      ? (direction === 1 ? 0 : options.length - 1)
      : (active + direction + options.length) % options.length
    setActiveId(options[next].id)
    document.getElementById(options[next].id)?.scrollIntoView({ block: 'nearest' })
  }

  const group = (label: string, rows: Option[]) => rows.length > 0 && <div role="group" aria-label={label} className="suggestion-group">
    <h2 aria-hidden="true">{label}</h2>
    <div className="suggestions">{rows.map(option => {
      const selected = option.id === activeId
      const className = ['suggestion', selected ? 'is-active' : ''].filter(Boolean).join(' ')
      return <button type="button" role="option" id={option.id} key={option.id} aria-selected={selected} tabIndex={-1} disabled={busy}
        className={className} onMouseEnter={() => setActiveId(option.id)} onMouseDown={e => e.preventDefault()} onClick={() => activate(option)}>
        <span className="suggestion-name">{option.kind === 'deck' ? option.deck.name : option.kind === 'recent' ? option.label : option.tag}{option.kind === 'tag' && option.translation && <span className="suggestion-translation" lang="en">{option.translation}</span>}</span>
        {option.kind === 'tag'
          ? <span className={'suggestion-count' + (option.count === null ? ' is-unknown' : '')} title={option.count === null ? undefined : 'Pixiv’s public illustration and manga total. Restricted artwork may differ.'}>
            {option.count === null
              ? <span className={phase === 'counts' ? 'is-pending' : undefined}>{phase === 'counts' ? 'Counting…' : 'Count unavailable'}</span>
              : <><b>{option.count.toLocaleString()}</b> {option.count === 1 ? 'work' : 'works'}</>}
          </span>
          : option.kind === 'deck'
            ? <span className="suggestion-count"><b>{option.deck.count.toLocaleString()}</b> {option.deck.count === 1 ? 'work' : 'works'}</span>
            : option.kind === 'typed'
              ? <span className="suggestion-count is-action">Add tag</span>
              : <span className="suggestion-count is-action">{tags.length ? 'Replace' : 'Use'} tag{option.tags.length === 1 ? '' : 's'}</span>}
      </button>
    })}
    </div>
  </div>

  return <div className={'search' + (busy ? ' is-busy' : '')}>
    <form onSubmit={e => e.preventDefault()} onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void build() }
    }}>
      <div className="tag-input">
        {tags.map(tag => <span className="chip" key={tag}>
          <span className="chip-text" title={tag}>{tag}</span>
          <button type="button" className="chip-remove" disabled={busy} onClick={() => remove(tag)} aria-label={'Remove tag ' + tag}><Icon name="close" /></button>
        </span>)}
        <input ref={input} autoFocus data-initial-focus value={text} disabled={busy} autoComplete="off" spellCheck={false}
          onChange={e => {
            sequence.current++; setSuggestions([]); setActiveId(null); setText(e.target.value); setStatus(''); setFailure('')
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
            if (e.metaKey || e.ctrlKey) return
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); return }
            if (e.key === 'Enter') {
              e.preventDefault()
              const option = options.find(item => item.id === activeId)
              if (option) activate(option)
              else if (text.trim()) addTyped()
              else if (tags.length) void build()
              else setStatus('Type a tag first, then press Enter to add it.')
              return
            }
            if (e.key === 'Backspace' && !text && tags.length) { e.preventDefault(); remove(tags[tags.length - 1]) }
          }}
          placeholder={tags.length ? 'Add another tag…' : 'Search Pixiv tags…'} aria-label="Pixiv tag to add"
          role="combobox" aria-autocomplete="list" aria-expanded={options.length > 0} aria-controls="search-options"
          aria-activedescendant={active >= 0 ? options[active].id : undefined} aria-describedby="tag-entry-help" />
      </div>
      <div className="search-submit">
        <p id="tag-entry-help" className="search-hint">Search a name, then choose a tag. Spaces stay in your search.<span><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> add · <kbd>{modifier}</kbd><kbd>↵</kbd> build</span></p>
        <button type="button" onClick={() => void build()} disabled={busy || !tags.length} className="primary">
          {busy ? 'Starting…' : 'Build Deck'}<kbd aria-hidden="true">{modifier}↵</kbd>
        </button>
      </div>
    </form>
    {failure
      ? <p className="search-error" role="alert">{failure}<span>Your tags are still here — try again, or adjust them.</span></p>
      : status
        ? <p className="suggestion-status" role="status">{status}</p>
        : <span className="visually-hidden" role="status" aria-live="polite">{phase === 'counts' ? 'Counting artwork totals.' : ''}</span>}
    {!failure && !status && phase === 'tags' && !suggestions.length && <p className="suggestion-status" role="status">Looking up Pixiv tags…</p>}
    {!failure && !status && !suggestionError && phase === 'idle' && /\s/.test(query) && !tagOptions.length && <p className="suggestion-status" role="status">No matching Pixiv tags found. Try another name for this tag.</p>}
    {suggestionError && <p className="search-error is-suggestion"><span role="status">{suggestionError}</span><button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>}

    <div id="search-options" role="listbox" aria-label="Search suggestions" aria-busy={phase !== 'idle' || busy}>
      {group((tagOptions.length || phase !== 'idle') ? 'Pixiv tags' : 'Add this tag', pixivOptions)}
      {group('Your Decks', options.filter(option => option.kind === 'deck'))}
      {group('Recent searches', options.filter(option => option.kind === 'recent'))}
    </div>

    {!query && !tags.length && !failure && !tagOptions.length && !deckMatches.length && !recentMatches.length && <div className="search-empty">
      <p><strong>No Decks yet.</strong> Search a tag above — like <span>初音ミク</span> or <span>風景</span> — then press Enter to add it.</p>
      <p>Build the Deck and Dekki keeps indexing in the background while you’re away.</p>
    </div>}
    {!query && (deckMatches.length > 5 || recentMatches.length > 4) && <p className="search-footnote">Search to narrow the list. Home shows every Deck.</p>}
  </div>
}
