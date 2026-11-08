import { useEffect, useRef, useState } from 'react'
import type { Bridge, Deck, Snapshot } from '../../shared/contract'
import { Icon } from '../components/Icon'
import { useSuggestions } from '../suggestions'
import { useTagCount } from '../tag-count'

type Option =
  | { id: string; kind: 'tag'; tag: string; count: number | null; translation?: string }
  | { id: string; kind: 'typed'; tag: string }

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

// Building reports its own failure in place; synchronized commands still own
// successful library refresh without hiding this overlay's first-page errors.
export function Search({ command, open }: { state: Snapshot; decks: Deck[]; command: Bridge['command']; open: (id: string) => void }) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState('')
  const [composing, setComposing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const { results: suggestions, phase, error: suggestionError } = useSuggestions(text, attempt)
  const total = useTagCount(tags)

  useEffect(() => { setActiveId(null) }, [text, attempt])

  const query = text.trim()
  const eligible = tags.length > 0 && !query && !busy && !composing && (total.loading || total.count !== 0)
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
  const options: Option[] = [...tagOptions, ...(typedOption ? [typedOption] : [])]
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
    setActiveId(null)
    setTags(old => [...old, tag]); setText(''); setStatus(''); setFailure('')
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
    if (!eligible) return
    setBusy(true); setFailure(''); setStatus('Requesting the first page from Pixiv…')
    try {
      const result = await command({ op: 'search', tags })
      setStatus('')
      if (result?.deck) open(result.deck)
    } catch (error) {
      setStatus(''); setFailure(plainly(error))
    } finally { setBusy(false) }
  }

  const activate = (option: Option) => {
    add(option.tag)
  }

  const move = (direction: 1 | -1) => {
    if (!options.length) return
    const next = active < 0
      ? (direction === 1 ? 0 : options.length - 1)
      : (active + direction + options.length) % options.length
    setActiveId(options[next].id)
    document.getElementById(options[next].id)?.scrollIntoView({ block: 'nearest' })
  }

  const rows = options.map(option => {
      const selected = option.id === activeId
      const className = ['suggestion', selected ? 'is-active' : ''].filter(Boolean).join(' ')
      return <button type="button" role="option" id={option.id} key={option.id} aria-selected={selected} tabIndex={-1} disabled={busy}
        className={className} onMouseEnter={() => setActiveId(option.id)} onMouseDown={e => e.preventDefault()} onClick={() => activate(option)}>
        <span className="suggestion-name">{option.tag}{option.kind === 'tag' && option.translation && <span className="suggestion-translation" lang="en">{option.translation}</span>}</span>
        {option.kind === 'tag'
          ? <span className={'suggestion-count' + (option.count === null ? ' is-unknown' : '')} title={option.count === null ? undefined : 'Pixiv’s public illustration and manga total for this tag. Your account’s visibility and Deck filters may differ.'}>
            {option.count === null
              ? <span className={phase === 'counts' ? 'is-pending' : undefined}>{phase === 'counts' ? 'Counting…' : 'Count unavailable'}</span>
              : <><b>{option.count.toLocaleString()}</b> {option.count === 1 ? 'work' : 'works'}</>}
          </span>
          : <span className="suggestion-count is-action">Add tag</span>}
      </button>
    })

  return <div className={'search' + (busy ? ' is-busy' : '')}>
    <form onSubmit={e => e.preventDefault()} onKeyDown={e => {
      if (composing || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void build() }
    }}>
      <div className="tag-input">
        {tags.length > 0 && <div className="selected-tags" aria-label="Selected tags">{tags.map(tag => <span className="chip" key={tag}>
          <span className="chip-text" title={tag}>{tag}</span>
          <button type="button" className="chip-remove" disabled={busy} onClick={() => remove(tag)} aria-label={'Remove tag ' + tag}><Icon name="close" /></button>
        </span>)}</div>}
        <input ref={input} autoFocus data-initial-focus value={text} disabled={busy} autoComplete="off" spellCheck={false}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
          onChange={e => {
            setActiveId(null); setText(e.target.value); setStatus(''); setFailure('')
          }}
          onKeyDown={e => {
            if (composing || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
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
          placeholder={tags.length ? 'Add another tag…' : 'Search tags…'} aria-label="Pixiv tag to add"
          role="combobox" aria-autocomplete="list" aria-expanded={options.length > 0} aria-controls="search-options"
          aria-activedescendant={active >= 0 ? options[active].id : undefined} />
      </div>
      <div className="search-results">
    {failure
      ? <p className="search-error" role="alert">{failure}<span>Your tags are still here — try again, or adjust them.</span></p>
      : status
        ? <p className="suggestion-status" role="status">{status}</p>
        : <span className="visually-hidden" role="status" aria-live="polite">{phase === 'counts' ? 'Counting artwork totals.' : ''}</span>}
    {!failure && !status && phase === 'tags' && !suggestions.length && <p className="suggestion-status" role="status">Looking up Pixiv tags…</p>}
    {!failure && !status && !suggestionError && phase === 'idle' && /\s/.test(query) && !tagOptions.length && <p className="suggestion-status" role="status">No matching Pixiv tags found. Try another name for this tag.</p>}
    {suggestionError && <p className="search-error is-suggestion"><span role="status">{suggestionError}</span><button type="button" className="text-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>}

    <div id="search-options" role="listbox" aria-label="Search suggestions" aria-busy={phase !== 'idle' || busy}>
      {rows}
    </div>
    {!tags.length && tagOptions.length > 0 && <p className="suggestion-qualifier">Public illustrations &amp; manga</p>}
      </div>
      {tags.length > 0 && <div className="search-submit">
        <div className="selection-count" role="status" aria-live="polite" aria-atomic="true" aria-busy={total.loading}>
          <p>{total.loading ? 'Counting…' : total.count === null ? 'Count unavailable' : total.count === 0 ? 'No artworks found' : <><strong>{total.count.toLocaleString()}</strong> {total.count === 1 ? 'artwork' : 'artworks'}</>}</p>
          <span>Public illustrations &amp; manga</span>
        </div>
        <button type="button" onClick={() => void build()} disabled={!eligible} className="primary">{busy ? 'Creating…' : 'Create Deck'}</button>
      </div>}
    </form>
  </div>
}
