import { useEffect, useId, useMemo, useRef, useState } from 'react'
import './palette.css'

export type Command = {
  id: string
  label: string
  group: 'Navigation' | 'Decks' | 'Artwork'
  keywords?: string
  shortcut?: string
  unavailable?: string
  action: () => void
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')

// Lower scores win. Match labels before aliases, and contiguous words before
// subsequences; original command order resolves ties without usage history.
function match(value: string, query: string): number {
  if (value === query) return 0
  if (value.startsWith(query)) return 10
  if (value.split(/[^\p{L}\p{N}]+/u).some(word => word.startsWith(query))) return 20
  if (value.includes(query)) return 30
  const tokens = query.split(' ')
  if (tokens.length > 1 && tokens.every(token => value.includes(token))) return 40
  let cursor = 0, first = -1, last = -1
  for (const char of query.replaceAll(' ', '')) {
    const index = value.indexOf(char, cursor)
    if (index < 0) return Infinity
    if (first < 0) first = index
    last = index
    cursor = index + char.length
  }
  return 60 + last - first + first / 1000 + value.length / 100000
}

export function rankCommands(commands: Command[], text: string) {
  const query = normalize(text)
  return commands.map((command, index) => ({ command, index, score: query ? Math.min(match(normalize(command.label), query), command.keywords ? 50 + match(normalize(command.keywords), query) : Infinity) : 0 }))
    .filter(item => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(item => item.command)
}

export function Palette({ text, setText, commands }: { text: string; setText: (value: string) => void; commands: Command[] }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState<string | null>(null)
  const ranked = useMemo(() => rankCommands(commands, text), [commands, text])
  // Groups follow their best match; commands retain ranking within each group.
  const groups = [...new Set(ranked.map(command => command.group))]
  const ordered = groups.flatMap(group => ranked.filter(command => command.group === group))
  const available = ordered.filter(command => !command.unavailable)
  const active = available.find(command => command.id === selection) || available[0]
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active?.id])
  return <div className="command-palette" onKeyDownCapture={e => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey || e.target !== input.current) return
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault(); e.stopPropagation()
      const index = available.findIndex(command => command.id === active?.id)
      setSelection(available[(index + (e.key === 'ArrowDown' ? 1 : -1) + available.length) % available.length]?.id || null)
    }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); active?.action() }
  }}>
    <input ref={input} autoFocus data-initial-focus role="combobox" aria-label="Search commands and Decks" aria-autocomplete="list" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={active ? `${id}-${active.id}` : undefined} aria-describedby={`${id}-hint`} value={text} onChange={e => { setText(e.target.value); setSelection(null) }} placeholder="Search commands and Decks…" />
    <div ref={list} id={`${id}-list`} role="listbox" aria-label="Commands" className="palette-results">
      {groups.map(group => <div role="group" aria-label={group} key={group}>
        <h2 className="palette-group" aria-hidden="true">{group}</h2>
        {ordered.filter(command => command.group === group).map(command => <div role="option" id={`${id}-${command.id}`} key={command.id} aria-selected={active?.id === command.id} aria-disabled={!!command.unavailable} className="palette-command" onMouseDown={e => e.preventDefault()} onClick={() => { if (!command.unavailable) command.action() }}>
          <span className="palette-command-copy"><span>{command.label}</span>{command.unavailable && <small>{command.unavailable}</small>}</span>
          <span className="palette-shortcut">{command.shortcut ? <kbd>{command.shortcut}</kbd> : active?.id === command.id ? <kbd>Enter</kbd> : <span>Via palette</span>}</span>
        </div>)}
      </div>)}
      {!ordered.length && <p className="palette-empty" role="status">No matching commands or Decks. Try a shorter name.</p>}
    </div>
    <p className="palette-hint" id={`${id}-hint`}><span><kbd>↑ ↓</kbd> select</span><span><kbd>Enter</kbd> run</span><span><kbd>Esc</kbd> close</span></p>
  </div>
}
