import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Deck, WorkPage } from '../shared/contract'
import { Icon } from './components/Icon'

export interface DeckMenuTarget { id: string; x: number; y: number; trigger: HTMLButtonElement }
type Mode = 'menu' | 'rename' | 'delete' | 'cover'
const pageSize = 12
const focusable = (node: HTMLElement) => Array.from(node.querySelectorAll<HTMLElement>('button,input,[tabindex="0"]')).filter(item => !item.matches(':disabled') && item.getClientRects().length > 0)

// The menu is invoked from a tile; the dialogs stay on Home and restore the
// tile's focus, or its neighbor/add tile when deletion removes the trigger.
export function DeckManagement({ deck, target, close, changed, report, image }: {
  deck: Deck; target: DeckMenuTarget; close: () => void; changed: () => Promise<unknown>
  report: (message: string) => void; image: (id: string) => React.ReactNode
}) {
  const [mode, setMode] = useState<Mode>('menu')
  const [name, setName] = useState(deck.name)
  const [purge, setPurge] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState<WorkPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [offset, setOffset] = useState(0)
  const [retry, setRetry] = useState(0)
  const node = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const [position, setPosition] = useState({ left: target.x, top: target.y })
  // Resolve the landing tile at close time: deletion removes the trigger, so
  // focus moves to its neighbour or the add tile instead of leaving the body.
  useEffect(() => {
    const trigger = target.trigger
    return () => {
      const tiles = Array.from(document.querySelectorAll<HTMLButtonElement>('.deck-row > button'))
      const index = tiles.indexOf(trigger)
      const landing = trigger.isConnected ? trigger : tiles[index + 1] ?? tiles[index - 1] ?? tiles.at(-1) ?? document.querySelector<HTMLElement>('.home button')
      landing?.focus({ preventScroll: true })
    }
  }, [target])
  const dismiss = useCallback(() => { if (!busy) close() }, [busy, close])
  useLayoutEffect(() => {
    const panel = node.current!
    if (mode === 'menu') {
      const rect = panel.getBoundingClientRect()
      setPosition({ left: Math.max(8, Math.min(target.x, window.innerWidth - rect.width - 8)), top: Math.max(8, Math.min(target.y, window.innerHeight - rect.height - 8)) })
    }
    const initial = panel.querySelector<HTMLElement>('[data-initial-focus]') || focusable(panel)[0]
    initial?.focus({ preventScroll: true })
    if (mode === 'rename') panel.querySelector('input')?.select()
  }, [mode, target])
  useEffect(() => {
    if (mode !== 'cover') return
    let current = true
    setLoading(true); setError('')
    // Each chooser page is an independent view of current members. Pinning later
    // pages to the first revision makes unrelated background updates reset it.
    void window.dekki.command({ op: 'cover-works', deck: deck.id, offset, limit: pageSize }).then(value => {
      if (current) setPage(value)
    }).catch(reason => {
      if (!current) return
      setError(reason instanceof Error ? reason.message : 'Could not load artwork. Try again.')
    })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [mode, deck.id, deck.adult, offset, retry])
  // A page replacement or busy state can remove/disable the focused choice.
  // Keep focus inside the dialog instead of letting the browser return to body.
  useLayoutEffect(() => {
    const prior = lastFocus.current, panel = node.current
    if (!prior || !panel || (prior.isConnected && !prior.matches(':disabled') && prior.getClientRects().length)) return
    const fallback = panel.querySelector<HTMLElement>('.automatic-cover:not(:disabled)') || focusable(panel)[0] || panel
    fallback.focus({ preventScroll: true })
  })
  const changingPage = loading || !!page && page.offset !== offset
  const act = async (operation: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true); setError('')
    try { await operation(); await changed(); close() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this change. Try again.') }
    finally { setBusy(false) }
  }
  const key = (event: React.KeyboardEvent) => {
    event.stopPropagation()
    if (event.key === 'Escape') { event.preventDefault(); dismiss(); return }
    const items = focusable(node.current!), index = items.indexOf(document.activeElement as HTMLElement)
    if (mode === 'menu') {
      const direction = ['ArrowDown', 'j'].includes(event.key) ? 1 : ['ArrowUp', 'k'].includes(event.key) ? -1 : 0
      if (direction || ['Home', 'End', 'g', 'G'].includes(event.key)) {
        event.preventDefault()
        const next = ['Home', 'g'].includes(event.key) ? 0 : ['End', 'G'].includes(event.key) ? items.length - 1 : (index + direction + items.length) % items.length
        items[next]?.focus()
      }
      if (event.key === 'Tab') { event.preventDefault(); dismiss() }
    } else if (!(event.target instanceof HTMLInputElement)) {
      const direction: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
      if (event.key in direction && items.length) {
        event.preventDefault(); items[(index + direction[event.key] + items.length) % items.length]?.focus()
      }
    }
    if (mode !== 'menu' && event.key === 'Tab') {
      if (!items.length) { event.preventDefault(); node.current?.focus(); return }
      if (index < 0) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0])?.focus(); return }
      if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1)?.focus() }
      else if (!event.shiftKey && index === items.length - 1) { event.preventDefault(); items[0]?.focus() }
    }
  }
  const choose = (work: string | null) => void act(() => window.dekki.command({ op: 'cover-deck', deck: deck.id, work }))
  const title = mode === 'rename' ? 'Rename Deck' : mode === 'delete' ? 'Delete Deck?' : 'Choose cover'
  return <div className={mode === 'menu' ? 'deck-menu-layer' : 'overlay deck-management-overlay'} onPointerDown={event => { if (event.target === event.currentTarget) dismiss() }} onContextMenu={event => event.preventDefault()} onKeyDown={key} onFocusCapture={event => { lastFocus.current = event.target as HTMLElement }}>
    {mode === 'menu' ? <div ref={node} tabIndex={-1} role="menu" aria-label={'Manage ' + deck.name} className="deck-context-menu" style={position} aria-busy={busy}>
      <button role="menuitem" tabIndex={-1} disabled={busy} onClick={() => { setMode('rename'); setError('') }}>Rename…</button>
      <button role="menuitem" tabIndex={-1} disabled={busy} onClick={() => void act(() => window.dekki.command({ op: 'pin-deck', deck: deck.id, value: !deck.pinned }))}>{deck.pinned ? 'Unpin' : 'Pin'}</button>
      <button role="menuitem" tabIndex={-1} disabled={busy} onClick={() => { setMode('cover'); setError('') }}>Choose cover…</button>
      <div role="separator" />
      <button role="menuitem" tabIndex={-1} disabled={busy} onClick={() => { setMode('delete'); setError('') }}>Delete…</button>
      {error && <p className="management-error" role="alert">{error}</p>}
    </div> : <div ref={node} tabIndex={-1} className={'panel deck-management-panel ' + (mode === 'cover' ? 'cover-panel' : '')} role="dialog" aria-modal="true" aria-label={title + ' — ' + deck.name} aria-busy={busy}>
      <header><h1>{title}</h1><button className="icon" disabled={busy} onClick={dismiss} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {mode === 'rename' && <form onSubmit={event => { event.preventDefault(); void act(() => window.dekki.command({ op: 'rename-deck', deck: deck.id, name })) }}>
        <label htmlFor="deck-name">Deck name</label>
        <input id="deck-name" data-initial-focus value={name} maxLength={200} required disabled={busy} autoComplete="off" spellCheck={false} onChange={event => setName(event.target.value)} />
        <div className="button-row"><button type="button" disabled={busy} onClick={dismiss}>Cancel</button><button className="primary" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save name'}</button></div>
      </form>}
      {mode === 'delete' && <>
        <p>Delete “{deck.name}” and its index from this library?</p>
        <p className="management-note">Its indexing jobs, order and visit history will be removed. Your other Decks and Keep marks will stay.</p>
        <label className="purge-option"><input type="checkbox" checked={purge} disabled={busy} onChange={event => setPurge(event.target.checked)} />Also remove cached art</label>
        <p className="management-note">Shared images, Kept art and protected downloads are preserved. With this off, cached images stay until normal cache cleanup removes them.</p>
        <div className="button-row"><button data-initial-focus disabled={busy} onClick={dismiss}>Cancel</button><button className="danger" disabled={busy} onClick={() => void act(async () => {
          const result = await window.dekki.command({ op: 'delete-deck', deck: deck.id, purge })
          if (result.cacheError) report(result.cacheError)
        })}>{busy ? 'Deleting…' : 'Delete Deck'}</button></div>
      </>}
      {mode === 'cover' && <>
        <p className="management-note">Choose artwork from “{deck.name}”. R-18 follows this Deck’s filter.</p>
        <button className="automatic-cover" data-initial-focus aria-pressed={!deck.coverOverride} disabled={busy} onClick={() => choose(null)}><span>Use top-ranked artwork</span>{!deck.coverOverride && <Icon name="check" />}</button>
        <div className="cover-choices" role="group" aria-label="Artwork in this Deck" aria-busy={changingPage}>
          {loading && <p role="status">Loading artwork…</p>}
          {page?.works.map(work => <button key={work.id} className="cover-choice" disabled={busy || changingPage} aria-label={'Use ' + work.title + ' by ' + work.artist + ' as cover'} aria-pressed={deck.cover === work.id} onClick={() => choose(work.id)}>{image(work.id)}<span>{work.title}</span></button>)}
          {page?.total === 0 && <p>No eligible artwork yet.</p>}
        </div>
        {page && page.total > pageSize && <div className="cover-pages">
          <button aria-disabled={busy || changingPage || offset === 0} onClick={() => { if (!busy && !changingPage && offset > 0) setOffset(Math.max(0, offset - pageSize)) }}>Previous</button>
          <span>{page.offset + 1}–{Math.min(page.offset + pageSize, page.total)} of {page.total.toLocaleString()}</span>
          <button aria-disabled={busy || changingPage || offset + pageSize >= page.total} onClick={() => { if (!busy && !changingPage && offset + pageSize < page.total) setOffset(offset + pageSize) }}>Next</button>
        </div>}
      </>}
      {error && <div className="management-error" role="alert"><span>{error}</span>{mode === 'cover' && <button disabled={busy || loading} onClick={() => setRetry(value => value + 1)}>Retry</button>}</div>}
    </div>}
  </div>
}
