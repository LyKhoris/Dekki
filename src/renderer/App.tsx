import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { Request, Result, Operation, CommandFor, Snapshot, Deck, Work, WorkPage, Suggestion, Preferences, Sort, DeckState, Completeness, Freshness } from '../shared/contract'
import { defaults, sorts } from '../shared/contract'

const art = (id: string, kind = 'thumb', page = 0) => `artwork://image/${id}/${kind}/${page}`
const initial: Snapshot = { revision: 0, decks: [], preferences: defaults, recents: [], session: 'Starting library…' }
const labels: Record<Sort, string> = { popular: 'Popular', newest: 'Newest', oldest: 'Oldest', views: 'Views', custom: 'Custom' }
const deckStatus: Record<DeckState, string> = { running: 'Indexing', queued: 'Waiting to index', backoff: 'Waiting to retry automatically', paused: 'Paused', 'needs-login': 'Sign in to continue', error: 'Needs attention', idle: '' }
const deckActive: Record<DeckState, boolean> = { running: true, queued: true, backoff: true, paused: false, 'needs-login': false, error: false, idle: false }
const coverageLabel: Record<Completeness, string> = { Complete: 'Index complete', Partial: 'Partial index', Indexing: 'Index incomplete' }
const freshnessLabel: Record<Exclude<Freshness, 'checking'>, string> = { current: 'Up to date', stale: 'Update pending', unchecked: 'Not checked yet' }
function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    check: <path d="m5 12 4 4 10-10" />, sort: <><path d="M4 6h16M4 12h11M4 18h6" /></>, filters: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="17" r="2" fill="currentColor" /></>, activity: <path d="M3 12h4l3-7 4 14 3-7h4" />, forward: <path d="m10 6 6 6-6 6" />,
    plus: <path d="M12 5v14M5 12h14" />, back: <path d="m14 5-7 7 7 7" />,
    close: <path d="m6 6 12 12M6 18 18 6" />, minimize: <path d="M5 12h14" />,
    maximize: <rect x="5" y="5" width="14" height="14" rx="1" />,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" />,
    link: <><path d="m10 13 4-4M9 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M15 9l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" /></>,
    external: <><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></>,
    download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
    settings: <><path d="M19.30 9.56L21.85 10.26L21.85 13.74L19.30 14.44L18.89 15.44L20.19 17.74L17.74 20.19L15.44 18.89L14.44 19.30L13.74 21.85L10.26 21.85L9.56 19.30L8.56 18.89L6.26 20.19L3.81 17.74L5.11 15.44L4.70 14.44L2.15 13.74L2.15 10.26L4.70 9.56L5.11 8.56L3.81 6.26L6.26 3.81L8.56 5.11L9.56 4.70L10.26 2.15L13.74 2.15L14.44 4.70L15.44 5.11L17.74 3.81L20.19 6.26L18.89 8.56Z" /><circle cx="12" cy="12" r="3.2" /></>
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || <circle cx="12" cy="12" r="8" />}</svg>
}
function Overlay({ title, close, children, wide = false, variant = '' }: { title: string; close: () => void; children: React.ReactNode; wide?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const prior = useRef(document.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    const node = ref.current!
    const focusables = () => Array.from(node.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex="0"]')).filter(e => !e.matches(':disabled') && e.getClientRects().length > 0)
    const initialField = node.querySelector<HTMLElement>('[data-initial-focus]')
    if (initialField) initialField.focus({ preventScroll: true })
    else if (variant === 'settings-panel') node.focus({ preventScroll: true })
    else if (!node.contains(document.activeElement)) (node.querySelector('[autofocus]') as HTMLElement || focusables()[0])?.focus()
    const trap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close() }
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement
      const direction: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
      if (!typing && e.key in direction) {
        const items = focusables(), index = items.indexOf(document.activeElement as HTMLElement)
        e.preventDefault(); items[(index + direction[e.key] + items.length) % items.length]?.focus()
      }
      if (e.key === 'Tab') {
        const items = focusables(), index = items.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && index <= 0) { e.preventDefault(); items.at(-1)?.focus() }
        else if (!e.shiftKey && index === items.length - 1) { e.preventDefault(); items[0]?.focus() }
      }
    }
    node.addEventListener('keydown', trap)
    return () => { node.removeEventListener('keydown', trap); if (prior.current?.isConnected) prior.current.focus({ preventScroll: true }) }
  }, [close, variant, title])
  return <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}>
      <header><h1>{title}</h1><button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
type ImageProps = { id: string; kind?: string; page?: number; title?: string; className?: string }
function Image(props: ImageProps) {
  return <ArtworkImage key={props.id + ':' + (props.kind || 'thumb') + ':' + (props.page || 0)} {...props} />
}
function ArtworkImage({ id, kind = 'thumb', page = 0, title = '', className = '' }: ImageProps) {
  // Resource identity owns its failure state; an effect must not erase a fast error.
  const [failed, setFailed] = useState(false)
  return failed ? <button className={'unavailable ' + className} onClick={() => setFailed(false)} aria-label={'Retry image: ' + title}>Image unavailable<span>Connect and retry</span></button>
    : <img className={className} src={art(id, kind, page)} alt={title} loading="lazy" decoding="async" onError={() => setFailed(true)} />
}
type Run = <K extends Operation>(command: CommandFor<K>) => Promise<Result<K> | null>
function isKeep(request: { op: Operation }): request is Request<'keep'> { return request.op === 'keep' }
function Actions({ work, page = 0, run }: { work: Work; page?: number; run: Run }) {
  return <div className="actions">
    <button className={'icon ' + (work.kept ? 'selected' : '')} onClick={e => { e.stopPropagation(); void run({ op: 'keep', work: work.id, value: !work.kept }) }} aria-label={work.kept ? 'Unkeep artwork' : 'Keep artwork'} title="Keep"><Icon name="star" /></button>
    {(['external', 'copy', 'save'] as const).map((op, index) => <button className="icon" key={op} aria-label={['Open on Pixiv', 'Copy link', 'Save original'][index]} title={['Open on Pixiv', 'Copy link', 'Save original'][index]} onClick={e => { e.stopPropagation(); void (op === 'save' ? run({ op: 'save', work: work.id, page }) : run({ op, work: work.id })) }}><Icon name={['external', 'link', 'download'][index]} /></button>)}
  </div>
}
function Search({ state, run, open }: { state: Snapshot; run: Run; open: (id: string) => void }) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [suggestionPhase, setSuggestionPhase] = useState<'idle' | 'tags' | 'counts'>('idle')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const sequence = useRef(0)
  useEffect(() => {
    const current = ++sequence.current
    setSuggestions([])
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
  const add = (tag: string) => { setTags(old => [...new Set([...old, tag])]); setText(''); setMessage(''); requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[aria-label="Pixiv tag"]')?.focus()) }
  const search = async (chosen = [...tags, ...text.trim().split(/\s+/).filter(Boolean)]) => {
    if (!chosen.length || busy) return
    setBusy(true); setMessage('Requesting the first page…')
    try {
      const result = await run({ op: 'search', tags: chosen })
      if (result?.deck) open(result.deck)
    } finally { setBusy(false); setMessage('') }
  }
  return <>
    <form onSubmit={e => { e.preventDefault(); void search() }}>
      <div className="tag-input">{tags.map(t => <button type="button" key={t} className="chip" onClick={() => setTags(tags.filter(x => x !== t))} aria-label={'Remove tag ' + t}>{t} ×</button>)}
        <input autoFocus data-initial-focus value={text} onChange={e => { setText(e.target.value); setMessage('') }} placeholder={tags.length ? 'Add another tag…' : 'Search Pixiv tags…'} aria-label="Pixiv tag" />
      </div>
      <div className="search-submit"><p>Combine tags to find works matching all of them.</p><button disabled={busy || (!tags.length && !text.trim())} className="primary">{busy ? 'Searching…' : 'Build Deck'}</button></div>
    </form>
    {message && <p className="muted" role="status">{message}</p>}
    {suggestionPhase !== 'idle' && <p className="suggestion-status" role="status">{suggestionPhase === 'tags' ? 'Finding tags…' : 'Counting artworks…'}</p>}
    <div className="suggestions" aria-busy={suggestionPhase !== 'idle'}>{suggestions.map(s => <button key={s.tag} onClick={() => add(s.tag)}><span>{s.tag}</span><small title={s.count !== null ? 'Pixiv’s public illustration and manga total. Restricted artwork may differ.' : undefined}>{s.count === null ? suggestionPhase === 'counts' ? 'Counting…' : 'Count unavailable' : s.count.toLocaleString() + (s.count === 1 ? ' work' : ' works')}</small></button>)}</div>
    {state.decks.some(d => d.name.toLocaleLowerCase().includes(text.toLocaleLowerCase())) && <div className="suggestions"><h2>Your Decks</h2>{state.decks.filter(d => d.name.toLocaleLowerCase().includes(text.toLocaleLowerCase())).map(d => <button key={d.id} onClick={() => open(d.id)}>{d.name}<small>Open Deck</small></button>)}</div>}
    {!!state.recents.length && <div className="suggestions"><h2>Recent searches</h2>{state.recents.slice(0, 8).map(r => <button key={r} onClick={() => { setTags(r.split(' + ')); setText('') }}>{r}<small>Use tags</small></button>)}</div>}
  </>
}
function Settings({ state, run }: { state: Snapshot; run: Run }) {
  const [code, setCode] = useState('')
  const [fallback, setFallback] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [cacheInput, setCacheInput] = useState(String(state.preferences.cacheGiB))
  const p = state.preferences
  const connected = state.session === 'Signed in'
  const preference = (value: Partial<Preferences>) => void run({ op: 'preferences', value: { ...p, ...value } })
  useEffect(() => setCacheInput(String(p.cacheGiB)), [p.cacheGiB])
  const signIn = async (browser = false) => {
    setSigningIn(true)
    try { await run({ op: 'login', browser }) } finally { setSigningIn(false) }
  }
  const commitCache = () => {
    const value = Number(cacheInput)
    if (Number.isFinite(value) && value >= .1 && value <= 1024) { setCacheInput(String(value)); preference({ cacheGiB: value }) }
    else setCacheInput(String(p.cacheGiB))
  }
  return <div className="settings">
    <section className="settings-section account-section" aria-labelledby="account-heading">
      <h2 id="account-heading">Account</h2>
      <div className="setting-row account-row">
        <div className="setting-copy"><span className="setting-label">Pixiv</span><p>{connected ? 'Connected' : 'Sign in to search for artwork.'}</p></div>
        <div className="setting-control">{connected ? <button className="setting-action" onClick={() => void run({ op: 'logout' })}>Sign out</button>
          : <button className="setting-action primary" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? 'Opening Pixiv…' : 'Sign in to Pixiv'}</button>}</div>
      </div>
      {!connected && <button className="text-button login-help" aria-expanded={fallback} onClick={() => setFallback(!fallback)}>Trouble signing in?</button>}
      {fallback && !connected && <div className="fallback">
        <p>If the sign-in window isn’t working, you can use your browser instead.</p>
        <button onClick={() => void signIn(true)} disabled={signingIn}>Sign in with your browser</button>
        <details><summary>Finish browser sign-in</summary><p>Open your browser’s Developer Tools and select Network before signing in. Find the Pixiv callback request after login, then paste its URL or code here within 30 seconds.</p>
          <form onSubmit={e => { e.preventDefault(); void run({ op: 'login-code', code }).then(() => setCode('')) }}><input aria-label="Pixiv callback URL or code" value={code} onChange={e => setCode(e.target.value)} placeholder="Paste the sign-in code" autoComplete="off" /><button disabled={!code.trim()}>Finish sign-in</button></form>
        </details>
      </div>}
    </section>
    <section className="settings-section" aria-labelledby="browsing-heading">
      <h2 id="browsing-heading">Browsing</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="default-sort">Default sort</label><p>How new Decks arrange their artwork.</p></div>
        <div className="setting-control"><select id="default-sort" value={p.defaultSort} onChange={e => preference({ defaultSort: e.target.value as Sort })}>{sorts.map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></div>
      </div>
    </section>
    <section className="settings-section" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading">Motion & effects</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="visual-effects">Visual effects</label><p>Automatic balances effects and performance.</p></div>
        <div className="setting-control"><select id="visual-effects" value={p.effects} onChange={e => preference({ effects: e.target.value as Preferences['effects'] })}><option value="auto">Automatic</option><option value="low">Low effects</option><option value="full">Full effects</option></select></div>
      </div>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="reduced-motion">Reduce motion</label><p>Less movement when opening and browsing artwork.</p></div>
        <div className="setting-control"><input id="reduced-motion" className="setting-switch" type="checkbox" role="switch" checked={p.reducedMotion} onChange={e => preference({ reducedMotion: e.target.checked })} /></div>
      </div>
    </section>
    <section className="settings-section" aria-labelledby="storage-heading">
      <h2 id="storage-heading">Storage</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="cache-size">Image cache</label><p>Older cached images are cleared to stay within this limit.</p></div>
        <div className="setting-control"><div className="unit-input"><input id="cache-size" type="number" min=".1" max="1024" step=".1" value={cacheInput} onChange={e => setCacheInput(e.target.value)} onBlur={commitCache} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /><span>GiB</span></div></div>
      </div>
      <p className="storage-note">Kept artwork stays saved, even when it exceeds this limit.</p>
    </section>
  </div>
}
interface Positioned { work: Work; index: number; x: number; y: number; width: number; height: number }
const PAGE = 60
function Grid({ deck, revision, run, open, ambient, onFocused }: { deck: Deck; revision: number; run: Run; open: (work: Work, index: number, rect: DOMRect) => void; ambient: (color: string) => void; onFocused: (work: Work) => void }) {
  const container = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: 1200, height: 800, scroll: 0 })
  const [pages, setPages] = useState<Record<number, WorkPage>>({})
  const [total, setTotal] = useState(deck.count)
  const [context, setContext] = useState<{ work: Work; index: number } | null>(null)
  const closeContext = useCallback(() => setContext(null), [])
  const [focused, setFocused] = useState(0)
  const [dealing, setDealing] = useState(true)
  const [queryError, setQueryError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const focusedId = useRef<string | null>(null)
  const ownsFocus = useRef(false)
  const pendingFocus = useRef<{ index: number; id?: string } | null>({ index: 0 })
  const heights = useRef(new Map<number, number>())
  const generation = useRef(0)
  const priorRevision = useRef(revision)
  const pendingAnchor = useRef<{ id: string; top: number } | null>(null)
  const columns = Math.max(2, Math.floor(viewport.width / 250))
  const cardWidth = (viewport.width - 16 * (columns + 1)) / columns
  const estimate = Math.ceil(PAGE / columns) * (cardWidth * 1.25 + 16)
  const blockTop = (n: number) => {
    let top = n * estimate
    for (const [key, value] of heights.current) if (key < n) top += value - estimate
    return top
  }
  const blocks = Math.ceil(total / PAGE)
  let block = Math.max(0, Math.floor(viewport.scroll / estimate))
  // Measured block sizes replace estimates without retaining artwork records.
  for (let n = Math.max(0, block - heights.current.size - 2); n < Math.min(blocks, block + heights.current.size + 3); n++) {
    if (blockTop(n) <= viewport.scroll && blockTop(n + 1) > viewport.scroll) { block = n; break }
  }
  useEffect(() => {
    const el = container.current!
    const resize = new ResizeObserver(() => {
      heights.current.clear()
      setViewport(v => ({ ...v, width: el.clientWidth, height: el.clientHeight }))
    })
    resize.observe(el)
    let last = el.scrollTop
    const scroll = () => {
      setDealing(false)
      el.dispatchEvent(new CustomEvent(el.scrollTop < last ? 'dekki-reveal' : 'dekki-hide', { bubbles: true }))
      last = el.scrollTop
      setViewport(v => ({ ...v, scroll: el.scrollTop }))
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => { resize.disconnect(); el.removeEventListener('scroll', scroll) }
  }, [])
  useEffect(() => {
    generation.current++; heights.current.clear(); pendingAnchor.current = null
    focusedId.current = null; pendingFocus.current = { index: 0 }
    setPages({}); setFocused(0); setTotal(deck.count); setQueryError(null)
    container.current?.scrollTo(0, 0)
    setViewport(v => ({ ...v, scroll: 0 }))
  }, [deck.id, deck.sort, deck.adult, deck.kept])
  useEffect(() => {
    const el = container.current!
    const releaseFocus = (event: Event) => {
      if (event.target instanceof Node && !el.contains(event.target)) {
        ownsFocus.current = false
        pendingFocus.current = null
      }
    }
    document.addEventListener('focusin', releaseFocus)
    document.addEventListener('pointerdown', releaseFocus)
    // Opening a Deck provides a keyboard entry point without taking focus from a dialog.
    if (!document.querySelector('[role="dialog"]')) {
      ownsFocus.current = true
      el.focus({ preventScroll: true })
    }
    return () => {
      document.removeEventListener('focusin', releaseFocus)
      document.removeEventListener('pointerdown', releaseFocus)
    }
  }, [deck.id])
  useEffect(() => {
    const token = ++generation.current
    let canceled = false
    const el = container.current!
    const changed = priorRevision.current !== revision
    priorRevision.current = revision
    const visible = changed ? Array.from(el.querySelectorAll<HTMLElement>('[data-work]')).find(node => {
      const rect = node.getBoundingClientRect()
      return rect.top >= -20 && rect.top < el.clientHeight
    }) : undefined
    const anchor = visible ? { id: visible.dataset.work!, top: visible.getBoundingClientRect().top } : null
    const current = () => !canceled && generation.current === token
    void (async () => {
      // A revision race invalidates the whole window. Retry reads only, at most twice.
      for (let attempt = 0; attempt < 3 && current(); attempt++) {
        try {
          const identity = changed && ownsFocus.current && !pendingFocus.current ? focusedId.current : null
          const first = await window.dekki.command({ op: 'works', deck: deck.id, offset: block * PAGE, limit: PAGE, ...((identity || anchor) ? { anchor: identity || anchor!.id } : {}) })
          if (!current()) return
          const base = Math.floor(first.offset / PAGE)
          const entries: [number, WorkPage][] = [[base, first]]
          for (const n of [base - 1, base + 1]) {
            if (n < 0 || n * PAGE >= first.total) continue
            const result = await window.dekki.command({ op: 'works', deck: deck.id, offset: n * PAGE, limit: PAGE, revision: first.revision })
            if (!current()) return
            entries.push([n, result])
          }
          if (anchor) pendingAnchor.current = anchor
          if (identity) {
            const local = first.works.findIndex(work => work.id === identity)
            const index = local < 0 ? Math.min(focused, Math.max(0, first.total - 1)) : first.offset + local
            pendingFocus.current = { index, ...(local < 0 ? {} : { id: identity }) }
            setFocused(index)
          }
          setPages(Object.fromEntries(entries)); setTotal(first.total); setQueryError(null)
          return
        } catch (error) {
          if (!current()) return
          const stale = String(error).includes('STALE_REVISION')
          if (stale && attempt < 2) continue
          setQueryError(stale ? 'This Deck is changing. Try loading its latest view again.' : 'Could not load this Deck. Your artwork and saved order are unchanged.')
          return
        }
      }
    })()
    return () => { canceled = true }
  }, [block, revision, deck.id, deck.sort, deck.adult, deck.kept, retry])
  const positioned: Positioned[] = []
  for (const [key, page] of Object.entries(pages).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const n = Number(key), columnHeights = Array(columns).fill(0) as number[]
    const top = blockTop(n)
    page.works.forEach((work, local) => {
      const column = columnHeights.indexOf(Math.min(...columnHeights))
      const height = Math.max(40, Math.min(cardWidth * work.height / Math.max(1, work.width), viewport.height * .85))
      positioned.push({ work, index: n * PAGE + local, x: 16 + column * (cardWidth + 16), y: top + columnHeights[column], width: cardWidth, height })
      columnHeights[column] += height + 16
    })
    heights.current.set(n, Math.max(...columnHeights))
  }
  useEffect(() => {
    const anchor = pendingAnchor.current
    if (anchor) {
      pendingAnchor.current = null
      const node = container.current?.querySelector<HTMLElement>(`[data-work="${anchor.id}"]`)
      if (node) container.current!.scrollTop += node.getBoundingClientRect().top - anchor.top
    }
  }, [pages])
  useEffect(() => {
    const color = positioned.find(p => p.y + p.height >= viewport.scroll && p.work.palette)?.work.palette
    if (!color) return
    const timer = setTimeout(() => ambient(color), 250)
    return () => clearTimeout(timer)
  }, [block, pages])
  const moveFocus = (index: number) => {
    if (!total) return
    const next = Math.max(0, Math.min(total - 1, index))
    ownsFocus.current = true
    pendingFocus.current = { index: next }
    setFocused(next); setDealing(false)
    const item = positioned.find(p => p.index === next)
    if (item) {
      if (item.y < viewport.scroll || item.y + item.height > viewport.scroll + viewport.height) container.current?.scrollTo({ top: Math.max(0, item.y - 80) })
    } else container.current?.scrollTo({ top: blockTop(Math.floor(next / PAGE)) })
  }
  useLayoutEffect(() => {
    const target = pendingFocus.current
    const el = container.current
    if (!target || !el || !ownsFocus.current) return
    const item = positioned.find(p => target.id ? p.work.id === target.id : p.index === target.index)
    if (!item) return
    if (item.y < el.scrollTop || item.y + item.height > el.scrollTop + el.clientHeight) {
      el.scrollTo({ top: Math.max(0, item.y - 80) })
    }
    const button = Array.from(el.querySelectorAll<HTMLButtonElement>('.art-open')).find(node => node.dataset.work === item.work.id)
    if (button) {
      pendingFocus.current = null
      button.focus({ preventScroll: true })
    }
  }, [pages, focused, viewport.scroll])
  const reorder = async (work: Work, index: number, direction: number) => {
    if (index + direction < 0 || index + direction >= total) return
    const result = await window.dekki.command({ op: 'works', deck: deck.id, offset: direction > 0 ? index + 2 : index - 1, limit: 1 })
    await run({ op: 'reorder', deck: deck.id, work: work.id, before: result.works[0]?.id || null })
  }
  return <>
    <div className="grid-scroll" ref={container} tabIndex={0} aria-label={deck.name + ' artwork grid'} onFocus={() => { ownsFocus.current = true }} onKeyDown={e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const item = positioned.find(p => p.index === focused)
        if (item) void reorder(item.work, focused, e.key === 'ArrowLeft' ? -1 : 1)
        return
      }
      if (e.key === 'Enter' && e.target === e.currentTarget) {
        e.preventDefault()
        const item = positioned.find(p => p.index === focused)
        const button = container.current?.querySelector<HTMLButtonElement>(`[data-index="${focused}"]`)
        if (item && button) open(item.work, item.index, button.getBoundingClientRect())
        else moveFocus(focused)
      }
      const delta: Record<string, number> = { ArrowRight: 1, l: 1, ArrowLeft: -1, h: -1, ArrowDown: columns, j: columns, ArrowUp: -columns, k: -columns }
      if (e.key in delta) { e.preventDefault(); moveFocus(focused + delta[e.key]) }
      if (e.key === 'g' || e.key === 'G') { e.preventDefault(); moveFocus(e.key === 'g' ? 0 : total - 1) }
    }}>
      {queryError && <div className="error-banner" role="alert"><span>{queryError}</span><button onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
      {!queryError && total === 0 && <div className="empty"><p>No works match these filters.</p><small>Change the R-18 or Keep filter to see more.</small></div>}
      <div className="masonry" style={{ height: Math.max(viewport.height, blockTop(blocks)) }}>
        {positioned.filter(p => p.y + p.height > viewport.scroll - viewport.height && p.y < viewport.scroll + viewport.height * 2).map(({ work, index, x, y, width, height }) => <motion.article
          key={work.id} layout="position" whileHover={{ y: -2, transition: { duration: .12 } }} whileTap={{ scale: .98 }} className="art-card" style={{ position: 'absolute', left: x, top: y, width, height }}
          initial={dealing && y < viewport.height ? { opacity: 0, y: 50, scale: .94 } : false} animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={dealing ? { type: 'spring', stiffness: 320, damping: 26, delay: Math.min(index * .035, .35), layout: { duration: .25 } } : { duration: 0, layout: { type: 'spring', stiffness: 400, damping: 32 } }}
          draggable onDragStartCapture={e => e.dataTransfer.setData('text/dekki-work', work.id)} onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const source = e.dataTransfer.getData('text/dekki-work'); if (source && source !== work.id) void run({ op: 'reorder', deck: deck.id, work: source, before: work.id }) }}
          onContextMenu={e => { e.preventDefault(); setContext({ work, index }) }}>
          <button className="art-open" data-index={index} data-work={work.id} tabIndex={index === focused ? 0 : -1}
            onFocus={() => { focusedId.current = work.id; setFocused(index); onFocused(work) }} onClick={e => { setDealing(false); open(work, index, e.currentTarget.getBoundingClientRect()) }}
            aria-label={work.title + ' by ' + work.artist}>
            <Image id={work.id} title={work.title} />
          </button>
          {work.pages > 1 && <span className="page-badge">{work.pages} pages</span>}
          {work.height / work.width > 3 && <span className="tall-badge">Tall</span>}
          <div className="card-hover"><span>{work.bookmarks.toLocaleString()} bookmarks</span><Actions work={work} run={run} /></div>
        </motion.article>)}
      </div>
    </div>
    {context && <Overlay title="Artwork actions" close={closeContext}><p>{context.work.title}</p><Actions work={context.work} run={run} /><div className="button-row"><button onClick={() => { void reorder(context.work, context.index, -1); closeContext() }}>Move earlier</button><button onClick={() => { void reorder(context.work, context.index, 1); closeContext() }}>Move later</button></div></Overlay>}
  </>
}
function Viewer({ deck, selected, run, close, reduced, ambient, updated, revision, low }: { deck: Deck; selected: { work: Work; index: number; rect: DOMRect }; run: Run; close: () => void; reduced: boolean; ambient: (color: string) => void; updated: (work: Work, index: number, page: number) => void; revision: number; low: boolean }) {
  const [current, setCurrent] = useState(selected)
  const [page, setPage] = useState(0)
  const [fullAttempt, setFullAttempt] = useState(0)
  const [imageState, setImageState] = useState<{ identity: string; status: 'loaded' | 'error' } | null>(null)
  const activeImage = useRef('')
  const imageGeneration = useRef({ key: '', generation: 0 })
  const [navigationError, setNavigationError] = useState<string | null>(null)
  const [viewTotal, setViewTotal] = useState<number | null>(null)
  const [, resized] = useState(0)
  useEffect(() => {
    const listener = () => resized(n => n + 1)
    window.addEventListener('resize', listener)
    return () => window.removeEventListener('resize', listener)
  }, [])
  const [direction, setDirection] = useState(0)
  const [exiting, setExiting] = useState(false)
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  const sequence = useRef(0)
  const target = useRef(selected.index)
  const currentRef = useRef(current)
  currentRef.current = current
  useEffect(() => {
    const token = sequence.current
    const identity = current.work.id
    let canceled = false
    void window.dekki.command({ op: 'works', deck: deck.id, offset: 0, limit: 1, anchor: identity }).then(result => {
      if (canceled || sequence.current !== token || currentRef.current.work.id !== identity || target.current !== currentRef.current.index) return
      const data = result
      setViewTotal(data.total)
      if (data.works[0]?.id === identity) {
        target.current = data.offset
        setCurrent(v => ({ ...v, index: data.offset, work: data.works[0] }))
      }
    }).catch(() => {})
    return () => { canceled = true }
  }, [revision, current.work.id, deck.id, selected.work.kept])
  // Keep commands from every surface update selected only after backend confirmation.
  useEffect(() => {
    setCurrent(value => value.work.id === selected.work.id && value.work.kept !== selected.work.kept
      ? { ...value, work: { ...value.work, kept: selected.work.kept } } : value)
  }, [selected.work.id, selected.work.kept])

  const card = useRef<HTMLDivElement>(null)
  const work = current.work
  const imageKey = work.id + ':' + page + ':' + fullAttempt
  if (imageGeneration.current.key !== imageKey) imageGeneration.current = { key: imageKey, generation: imageGeneration.current.generation + 1 }
  const imageIdentity = imageKey + ':' + imageGeneration.current.generation
  activeImage.current = imageIdentity
  const loaded = imageState?.identity === imageIdentity && imageState.status === 'loaded'
  const fullError = imageState?.identity === imageIdentity && imageState.status === 'error'
  useLayoutEffect(() => updated(work, current.index, page), [work.id, work.kept, current.index, page])
  const ratio = work.width / work.height
  const width = Math.min(window.innerWidth - 140, (window.innerHeight - 110) * ratio, 1800)
  const height = width / ratio
  const exit = useCallback(() => { if (!exiting) setExiting(true) }, [exiting])
  const navigate = useCallback((delta: number) => {
    if (exiting) setExiting(false)
    const base = currentRef.current
    const desired = Math.max(0, target.current + delta)
    if (desired === target.current && delta < 0) return
    const steps = desired - base.index
    const token = ++sequence.current
    target.current = desired
    setNavigationError(null)
    void (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          // Resolve the displayed identity before applying accumulated rapid key presses.
          const anchor = await window.dekki.command({ op: 'works', deck: deck.id, offset: base.index, limit: 1, anchor: base.work.id })
          if (sequence.current !== token) return
          const present = anchor.works[0]?.id === base.work.id
          const n = Math.max(0, (present ? anchor.offset : base.index) + steps - (!present && steps > 0 ? 1 : 0))
          const data = await window.dekki.command({ op: 'works', deck: deck.id, offset: n, limit: 1, revision: anchor.revision })
          if (sequence.current !== token) return
          setViewTotal(data.total)
          const next = data.works[0]
          if (!next) { target.current = currentRef.current.index; return }
          target.current = data.offset
          setDirection(delta); setCurrent({ work: next, index: data.offset, rect: base.rect }); setPage(0)
          if (next.palette) ambient(next.palette)
          return
        } catch (error) {
          if (sequence.current !== token) return
          if (String(error).includes('STALE_REVISION') && attempt < 2) continue
          target.current = currentRef.current.index
          setNavigationError('Could not load the next artwork. Try moving again.')
          return
        }
      }
    })()
  }, [deck.id, exiting, ambient])
  useEffect(() => () => { sequence.current++; activeImage.current = '' }, [])
  useEffect(() => {
    const prior = document.activeElement as HTMLElement
    card.current?.focus()
    return () => {
      const anchor = Array.from(document.querySelectorAll<HTMLButtonElement>('.grid-scroll .art-open')).find(node => node.dataset.work === currentRef.current.work.id)
      const destination = anchor || document.querySelector<HTMLElement>('.grid-scroll') || (prior?.isConnected ? prior : null)
      destination?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.closest('.panel, input, textarea, select, [contenteditable="true"]')) return
      if (['ArrowRight', 'l', 'ArrowLeft', 'h', 'ArrowDown', 'j', 'ArrowUp', 'k', 'Escape'].includes(e.key)) e.preventDefault()
      if (['ArrowRight', 'l'].includes(e.key)) navigate(1)
      if (['ArrowLeft', 'h'].includes(e.key)) navigate(-1)
      if (['ArrowDown', 'j'].includes(e.key)) { setPage(p => Math.min(work.pages - 1, p + 1)) }
      if (['ArrowUp', 'k'].includes(e.key)) { setPage(p => Math.max(0, p - 1)) }
      if (e.key === 'Escape') exit()
      if (e.key === 'Tab') {
        const buttons = Array.from(card.current!.closest('.viewer')!.querySelectorAll<HTMLElement>('button:not(:disabled)'))
        const i = buttons.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && i <= 0) { e.preventDefault(); buttons.at(-1)?.focus() }
        else if (!e.shiftKey && i === buttons.length - 1) { e.preventDefault(); buttons[0]?.focus() }
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [navigate, work.pages, exit])
  useEffect(() => { if (work.palette) ambient(work.palette) }, [work.id])
  const original = selected.rect
  const anchor = document.querySelector<HTMLElement>(`[data-work="${work.id}"]`)?.getBoundingClientRect()
  const destination = anchor && anchor.top > -anchor.height && anchor.top < window.innerHeight ? anchor : null
  const from = { x: original.x + original.width / 2 - window.innerWidth / 2, y: original.y + original.height / 2 - window.innerHeight / 2, scale: original.width / width }
  const to = destination ? { x: destination.x + destination.width / 2 - window.innerWidth / 2, y: destination.y + destination.height / 2 - window.innerHeight / 2, scale: destination.width / width, opacity: 1 } : { x: 0, y: 0, scale: .98, opacity: 0 }
  return <motion.div className={'viewer' + (exiting ? ' exiting' : '')} role="dialog" aria-modal="true" aria-label={work.title} initial={{ backgroundColor: 'rgba(0,0,0,0)' }} animate={{ backgroundColor: exiting ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,.8)' }} onMouseDown={e => { if (e.target === e.currentTarget) exit() }}>
    {!low && !reduced && <div className="zoom-ambient" style={{ backgroundImage: `url("${art(work.id)}")` }} />}
    <div ref={card} tabIndex={-1} className="viewer-controls">
      <button className="icon viewer-close" aria-label="Close artwork" onClick={exit}><Icon name="close" /></button>
      <button className="viewer-prev icon" aria-label="Previous artwork" disabled={current.index === 0} onClick={() => navigate(-1)}><Icon name="back" /></button>
      <button className="viewer-next icon" aria-label="Next artwork" disabled={viewTotal !== null && current.index >= viewTotal - 1} onClick={() => navigate(1)}><span className="reverse"><Icon name="back" /></span></button>
      <motion.div className="zoom-card" onContextMenu={e => { e.preventDefault(); setMenu(true) }} style={{ width, height }} initial={reduced ? { opacity: 0 } : from}
        animate={exiting ? (reduced ? { opacity: 0 } : to) : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 330, damping: 31 }}
        onAnimationComplete={() => { if (exiting) close() }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={work.id + ':' + page} className="zoom-image" initial={{ x: reduced ? 0 : direction * 70, opacity: .5 }} animate={{ x: 0, opacity: 1 }} exit={{ x: reduced ? 0 : direction * -70, opacity: 0 }} transition={{ duration: .18 }}>
            <Image id={work.id} page={page} title={work.title} />
            {!fullError && <img key={imageIdentity} className={'full-image ' + (loaded ? 'loaded' : '')} src={art(work.id, 'full', page)} alt="" onLoad={() => { if (activeImage.current === imageIdentity) setImageState({ identity: imageIdentity, status: 'loaded' }) }} onError={() => { if (activeImage.current === imageIdentity) setImageState({ identity: imageIdentity, status: 'error' }) }} />}
          </motion.div>
        </AnimatePresence>
        <div className="zoom-scrim"><h1>{work.title}</h1><p>{work.artist}</p><div className="zoom-tags">{work.tags.map(t => <span key={t}>{t}</span>)}</div></div>
      </motion.div>
      <div className="zoom-tools">{fullError && <button onClick={() => { setFullAttempt(n => n + 1) }}>Retry detail image</button>}<Actions work={work} page={page} run={run} />
        {work.pages > 1 && <div className="page-controls"><button disabled={page === 0} onClick={() => { setPage(p => p - 1) }}>Previous page</button><span>{page + 1} / {work.pages}</span><button disabled={page === work.pages - 1} onClick={() => { setPage(p => p + 1) }}>Next page</button></div>}
      </div>
    </div>
    {navigationError && <div className="error-banner" role="alert"><span>{navigationError}</span><button onClick={() => setNavigationError(null)} aria-label="Dismiss navigation error">Dismiss</button></div>}
    {menu && <Overlay title="Artwork actions" close={closeMenu}><Actions work={work} page={page} run={run} /></Overlay>}
  </motion.div>
}
function EdgeGroup({ visible, hold = false, edge, reduced, children }: { visible: boolean; hold?: boolean; edge: 'back' | 'window' | 'browse' | 'activity'; reduced: boolean; children: React.ReactNode }) {
  const [focused, setFocused] = useState(false)
  const shown = visible || hold || focused
  const offset = edge === 'browse' || edge === 'activity' ? 36 : -36
  return <motion.div className={'edge-group edge-' + edge} initial={false} animate={shown ? 'shown' : 'hidden'}
    variants={{
      shown: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 24, staggerChildren: reduced ? 0 : .045 } },
      hidden: { opacity: 0, y: reduced ? 0 : offset, scale: reduced ? 1 : .94, transition: { type: 'spring', stiffness: 460, damping: 32 } }
    }}
    style={{ pointerEvents: shown ? 'auto' : 'none' }}
    onFocusCapture={() => setFocused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}>
    {children}
  </motion.div>
}
function DeckTools({ deck, visible, reduced, filter }: { deck: Deck; visible: boolean; reduced: boolean; filter: (value: Partial<Pick<Deck, 'sort' | 'adult' | 'kept'>>) => void }) {
  const [panel, setPanel] = useState<'sort' | 'filters' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const close = () => { setPanel(null); trigger.current?.focus() }
  useEffect(() => {
    if (!panel) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setPanel(null) }
    document.addEventListener('pointerdown', outside)
    root.current?.querySelector<HTMLElement>('.browse-popover button, .browse-popover input')?.focus()
    return () => document.removeEventListener('pointerdown', outside)
  }, [panel])
  const toggle = (next: 'sort' | 'filters', button: HTMLButtonElement) => { trigger.current = button; setPanel(p => p === next ? null : next) }
  const item = { shown: { y: 0, opacity: 1 }, hidden: { y: reduced ? 0 : 10, opacity: 0 } }
  return <EdgeGroup edge="browse" visible={visible} hold={!!panel} reduced={reduced}>
    <div ref={root} className="browse-tools" onKeyDown={e => {
      if (!panel) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return }
      const directions: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
      if (e.key in directions) {
        const items = Array.from(root.current!.querySelectorAll<HTMLElement>('.browse-popover button, .browse-popover input'))
        const index = items.indexOf(document.activeElement as HTMLElement)
        e.preventDefault(); e.stopPropagation()
        items[(index + directions[e.key] + items.length) % items.length]?.focus()
      }
    }}>
      <AnimatePresence>{panel && <motion.div key="options" id="browse-options" role="dialog" aria-label={panel === 'sort' ? 'Sort artwork' : 'Filter artwork'} className="browse-popover"
        initial={{ opacity: 0, y: reduced ? 0 : 12, scale: reduced ? 1 : .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reduced ? 0 : 8, pointerEvents: 'none' }}
        onBlur={e => { if (!root.current?.contains(e.relatedTarget)) setPanel(null) }}>
        {panel === 'sort' ? <div className="sort-options" role="group" aria-label="Sort order">{sorts.map(sort => <button key={sort} aria-pressed={deck.sort === sort} onClick={() => { filter({ sort }); close() }}><span>{labels[sort]}</span>{deck.sort === sort && <Icon name="check" />}</button>)}</div>
          : <div className="filter-options"><label><span>Include R-18</span><input type="checkbox" checked={deck.adult} onChange={e => filter({ adult: e.target.checked })} /></label><label><span>Show kept</span><input type="checkbox" checked={deck.kept} onChange={e => filter({ kept: e.target.checked })} /></label></div>}
      </motion.div>}</AnimatePresence>
      <div className="browse-triggers">
        <motion.button variants={item} className="edge-button" aria-label={'Sort artwork: ' + labels[deck.sort]} aria-haspopup="dialog" aria-expanded={panel === 'sort'} aria-controls={panel === 'sort' ? 'browse-options' : undefined} onClick={e => toggle('sort', e.currentTarget)}><Icon name="sort" /><span>{labels[deck.sort]}</span></motion.button>
        <motion.button variants={item} className="edge-button" aria-label="Filters" aria-haspopup="dialog" aria-expanded={panel === 'filters'} aria-controls={panel === 'filters' ? 'browse-options' : undefined} onClick={e => toggle('filters', e.currentTarget)}><Icon name="filters" /><span>Filters</span>{(deck.adult || deck.kept) && <span className="filter-dot" aria-label="Filters active" />}</motion.button>
      </div>
    </div>
  </EdgeGroup>
}
function Activity({ state, run, open, signIn }: { state: Snapshot; run: Run; open: (id: string) => void; signIn: () => void }) {
  return <div className="activity-list">{!state.decks.length && <p className="muted">Your Decks will appear here as they build.</p>}{state.decks.map(d => {
    const active = deckActive[d.state]
    const status = deckStatus[d.state]
    const coverage = coverageLabel[d.completeness]
    const freshness = d.freshness === 'checking' ? (d.state === 'running' || d.state === 'queued' ? 'Checking for new work' : 'Update pending') : freshnessLabel[d.freshness]
    return <section key={d.id}>
      <div className="activity-summary"><button className="activity-deck" onClick={() => open(d.id)}>{d.name}<Icon name="forward" /></button><p>{d.count.toLocaleString()} works{d.newCount > 0 && <span>{d.newCount.toLocaleString()} new</span>}</p><p className="activity-progress"><span>{coverage}</span><span title={d.lastChecked ? 'Last checked ' + new Date(d.lastChecked).toLocaleString() : undefined}>{freshness}</span></p></div>
      <div className="activity-state">{status && <span className={'activity-status ' + (active ? 'working' : '')}>{status}</span>}
        {active && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'pause' })}>Pause</button>}
        {(d.state === 'paused' || d.state === 'error') && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'resume' })}>{d.state === 'error' ? 'Retry' : 'Resume'}</button>}
        {d.state === 'needs-login' && <button onClick={signIn}>Sign in</button>}
      </div>
      {d.reason && <p className="activity-reason">{d.reason}</p>}
    </section>
  })}</div>
}

function App() {
  const [state, setState] = useState<Snapshot>(initial)
  const [deckId, setDeckId] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<'search' | 'settings' | 'help' | 'palette' | 'activity' | 'login-error' | null>(null)
  const [selected, setSelected] = useState<{ work: Work; index: number; rect: DOMRect; page?: number; instance: number } | null>(null)
  const [focusedWork, setFocusedWork] = useState<Work | null>(null)
  const [loginError, setLoginError] = useState('')
  const [error, setError] = useState('')
  const [dismissedDeckFailure, setDismissedDeckFailure] = useState('')
  const [toast, setToast] = useState('')
  const [ambient, setAmbient] = useState('transparent')
  const [edges, setEdges] = useState({ back: false, window: false, browse: false, activity: false })
  const [peek, setPeek] = useState(false)
  const [paletteText, setPaletteText] = useState('')
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setSystemReduced(preference.matches)
    preference.addEventListener('change', update)
    update()
    return () => preference.removeEventListener('change', update)
  }, [])
  const reduced = !!systemReduced || state.preferences.reducedMotion
  const low = state.preferences.effects === 'low' || (state.preferences.effects === 'auto' && navigator.hardwareConcurrency <= 4)
  const deck = state.decks.find(d => d.id === deckId)
  const signedIn = state.session === 'Signed in'
  const deckFailure = deck?.reason && (deck.state === 'error' || deck.state === 'needs-login') ? JSON.stringify([deck.id, deck.state, deck.reason]) : ''
  const deckError = deckFailure && deckFailure !== dismissedDeckFailure ? deck!.reason : ''
  const visibleError = error || deckError
  const dismissError = () => { if (error) setError(''); else setDismissedDeckFailure(deckFailure) }
  const refresh = useCallback(async () => {
    try { setState(await window.dekki.command({ op: 'snapshot' })) }
    catch (e) { setError(String(e instanceof Error ? e.message : e)) }
  }, [])
  const run = useCallback<Run>(async command => {
    try {
      const result = await window.dekki.command(command)
      if (isKeep(command)) {
        setSelected(value => value?.work.id === command.work ? { ...value, work: { ...value.work, kept: command.value } } : value)
        setFocusedWork(value => value?.id === command.work ? { ...value, kept: command.value } : value)
      }
      if (!['suggest', 'works', 'window'].includes(command.op)) await refresh()
      if (command.op === 'copy') setToast('Link copied')
      return result
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); return null }
  }, [refresh])
  const [signingIn, setSigningIn] = useState(false)
  const signIn = useCallback(async (browser = false) => {
    setSigningIn(true)
    try { await run({ op: 'login', browser }) } finally { setSigningIn(false) }
  }, [run])
  const closeOverlay = useCallback(() => setOverlay(null), [])
  const updateViewer = useCallback((work: Work, index: number, page: number) => setSelected(v => v ? { ...v, work, index, page } : v), [])
  const closeViewer = useCallback(() => setSelected(null), [])
  const open = useCallback((id: string) => {
    setOverlay(null); setDeckId(id); setSelected(null); setFocusedWork(null); setPeek(false)
    void run({ op: 'view', deck: id })
  }, [run])
  useEffect(() => {
    void refresh()
    let peekTimer: ReturnType<typeof setTimeout> | undefined
    const reveal = () => { clearTimeout(peekTimer); setPeek(true); peekTimer = setTimeout(() => setPeek(false), 2200) }
    const hide = () => { clearTimeout(peekTimer); setPeek(false); setEdges({ back: false, window: false, browse: false, activity: false }) }
    document.addEventListener('dekki-hide', hide)
    document.addEventListener('dekki-reveal', reveal)
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = window.dekki.subscribe(event => {
      if ('loginError' in event) { setLoginError(event.loginError); setOverlay('login-error'); return }
      if ('error' in event) { setError(event.error); return }
      if (!timer) timer = setTimeout(() => { timer = undefined; void refresh() }, 750)
    })
    return () => { unsubscribe(); clearTimeout(timer); clearTimeout(peekTimer); document.removeEventListener('dekki-reveal', reveal); document.removeEventListener('dekki-hide', hide) }
  }, [refresh])
  // Deck failures belong to the affected view and disappear on recovery. Keep
  // operation failures separate so a snapshot cannot erase a failed native save.
  useEffect(() => { setDismissedDeckFailure('') }, [deckFailure])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2400); return () => clearTimeout(t) }, [toast])
  useEffect(() => {
    if (deck || selected) return
    const colors = state.decks.filter(d => {
      const tile = document.querySelector<HTMLElement>(`[data-deck="${d.id}"]`)
      if (!tile) return false
      const r = tile.getBoundingClientRect()
      return r.right > 0 && r.left < window.innerWidth && d.palette
    }).slice(0, 8).map(d => d.palette!.match(/\d+/g)!.map(Number))
    if (!colors.length) { setAmbient('transparent'); return }
    const average = [0, 1, 2].map(i => Math.round(colors.reduce((sum, c) => sum + c[i], 0) / colors.length))
    setAmbient(`rgb(${average.join(' ')})`)
  }, [deckId, selected, state.decks])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || (e.target as HTMLElement)?.isContentEditable
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOverlay('palette'); return }
      if (typing || overlay) return
      if (e.key === '/') { e.preventDefault(); if (signedIn) setOverlay('search'); return }
      if (e.key === '?') { e.preventDefault(); setOverlay('help'); return }
      if (selected) return
      if (e.key === 'Escape' || e.key === 'H') setDeckId(null)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [overlay, selected, signedIn])
  const filter = (value: Partial<Pick<Deck, 'sort' | 'adult' | 'kept'>>) => { if (deck) void run({ op: 'filters', deck: deck.id, sort: deck.sort, adult: deck.adult, kept: deck.kept, ...value }) }
  const actionWork = selected?.work || focusedWork
  const commands = [
    ...(signedIn ? [{ label: 'Build a new Deck', action: () => setOverlay('search') }] : []),
    { label: 'Go Home', action: () => { setOverlay(null); setSelected(null); setDeckId(null) } },
    { label: 'Settings & Pixiv sign-in', action: () => setOverlay('settings') },
    { label: 'Activity', action: () => setOverlay('activity') },
    { label: 'Keyboard shortcuts', action: () => setOverlay('help') },
    ...state.decks.map(d => ({ label: 'Open ' + d.name, action: () => open(d.id) })),
    ...(actionWork ? [
      { label: actionWork.kept ? 'Unkeep artwork' : 'Keep artwork', action: () => { void run({ op: 'keep', work: actionWork.id, value: !actionWork.kept }); setOverlay(null) } },
      ...(['external', 'copy', 'save'] as const).map((op, i) => ({
        label: ['Open artwork on Pixiv', 'Copy artwork link', 'Save original artwork'][i],
        action: () => { void (op === 'save' ? run({ op: 'save', work: actionWork.id, page: selected?.page || 0 }) : run({ op, work: actionWork.id })); setOverlay(null) }
      }))
    ] : [])
  ]
  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'} transition={{ type: 'spring', stiffness: 350, damping: 28 }}>
    <main className={[low ? 'low-effects' : '', reduced ? 'reduced-motion' : ''].filter(Boolean).join(' ')} style={{ '--ambient': ambient } as React.CSSProperties} onPointerMove={e => {
      const next = { back: e.clientY < 100 && e.clientX < 140, window: e.clientY < 80 && e.clientX > window.innerWidth - 190, browse: e.clientY > window.innerHeight - 110 && e.clientX < 300, activity: e.clientY > window.innerHeight - 100 && Math.abs(e.clientX - window.innerWidth / 2) < 110 }
      setEdges(old => Object.keys(next).every(k => next[k as keyof typeof next] === old[k as keyof typeof old]) ? old : next)
    }} onPointerLeave={() => setEdges({ back: false, window: false, browse: false, activity: false })}>
      <div className="ambient" aria-hidden="true" hidden={ambient === 'transparent'} />
      <div className="window-drag" />
      <EdgeGroup edge="window" visible={edges.window} reduced={reduced}>
        <div className="window-controls">{(['minimize', 'maximize', 'close'] as const).map(action => <button key={action} className="icon" aria-label={action + ' window'} onClick={() => void run({ op: 'window', action })}><Icon name={action} /></button>)}</div>
      </EdgeGroup>
      {!selected && <EdgeGroup edge={deck ? 'back' : 'browse'} visible={deck ? edges.back || peek : edges.browse} reduced={reduced}>
        {deck ? <button className="icon edge-button" aria-label="Go Home" onClick={() => { setDeckId(null); setPeek(false) }}><Icon name="back" /></button>
          : <button className="icon edge-button" aria-label="Settings" onClick={() => setOverlay('settings')}><Icon name="settings" /></button>}
      </EdgeGroup>}
      {deck ? <>
        <Grid key={deck.id} onFocused={setFocusedWork} deck={deck} revision={state.revision} run={run} ambient={setAmbient} open={(work, index, rect) => setSelected({ work, index, rect, instance: Date.now() })} />
        {!selected && <DeckTools key={'tools-' + deck.id} deck={deck} visible={edges.browse || peek} reduced={reduced} filter={filter} />}
      </> : signedIn ? <div className="home">
        <div className="deck-row" onKeyDown={e => {
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'))
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          if (['ArrowLeft', 'h', 'ArrowRight', 'l', 'g', 'G'].includes(e.key)) {
            e.preventDefault()
            const next = e.key === 'g' ? 0 : e.key === 'G' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (['ArrowLeft', 'h'].includes(e.key) ? -1 : 1)))
            buttons[next]?.focus()
          }
        }}>{state.decks.map((d, index) => <motion.button key={d.id} data-deck={d.id} className="deck-tile" aria-label={'Open ' + d.name} onClick={() => open(d.id)} whileHover={{ y: -3 }} whileTap={{ scale: .98 }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .045, .3) }}>
          {d.cover && <Image id={d.cover} title="" />}<span className="tile-name">{d.name}</span>
        </motion.button>)}<motion.button className="deck-tile add-tile" onClick={() => setOverlay('search')} aria-label="Build a new Deck" whileHover={{ y: -3 }} whileTap={{ scale: .98 }}><Icon name="plus" /><span className="tile-name">New Deck</span></motion.button></div>
        {state.decks.length === 0 && <div className="first-deck"><p>Search a tag to build your first Deck.</p></div>}
      </div> : <div className="home">
        <div className="signed-out">
          <h1>Sign in to Pixiv</h1>
          <p>Dekki needs your Pixiv account to search tags and build Decks.</p>
          <button className="primary" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? 'Opening Pixiv…' : 'Sign in to Pixiv'}</button>
          <button className="text-button" onClick={() => setOverlay('settings')}>Trouble signing in?</button>
        </div>
      </div>}
      {!deck && signedIn && <EdgeGroup edge="activity" visible={edges.activity} reduced={reduced}><button className="edge-button" aria-label="Activity" onClick={() => setOverlay('activity')}><Icon name="activity" /><span>Activity</span></button></EdgeGroup>}
      <AnimatePresence>{selected && <Viewer key={selected.instance} deck={deck!} selected={selected} run={run} close={closeViewer} reduced={reduced} low={low} ambient={setAmbient} updated={updateViewer} revision={state.revision} />}</AnimatePresence>
      <AnimatePresence>{overlay && <Overlay title={{ search: 'New Deck', settings: 'Settings', help: 'Keyboard shortcuts', palette: 'Jump to…', activity: 'Activity', 'login-error': 'Couldn’t open Pixiv' }[overlay]} close={closeOverlay} variant={overlay === 'settings' ? 'settings-panel' : ''}>
        {overlay === 'login-error' && <div className="login-error"><p>{loginError}</p><div className="button-row"><button className="primary" onClick={() => { setOverlay(null); void run({ op: 'login', browser: false }) }}>Try again</button><button onClick={closeOverlay}>Close</button></div></div>}
        {overlay === 'search' && (signedIn ? <Search state={state} run={run} open={open} /> : <div className="fallback"><p>Sign in to Pixiv to search for tags.</p><button className="primary" onClick={() => { setOverlay(null); void signIn() }}>Sign in to Pixiv</button></div>)}
        {overlay === 'activity' && <Activity state={state} run={run} open={open} signIn={() => void run({ op: 'login', browser: false })} />}
        {overlay === 'settings' && <Settings state={state} run={run} />}
        {overlay === 'help' && <div className="shortcuts">{[
          ['/', 'Search for tags'], ['Ctrl / ⌘ K', 'Command palette'], ['Arrows / hjkl', 'Navigate cards'], ['Enter', 'Open focused card'], ['↑ ↓ / k j', 'Pages in artwork detail'], ['← → / h l', 'Works in artwork detail'], ['g / G', 'First / last card'], ['Alt ← / →', 'Move card in Custom order'], ['H / Escape', 'Home / close'], ['?', 'This shortcut guide']
        ].map(([key, action]) => <div key={key}><kbd>{key}</kbd><span>{action}</span></div>)}</div>}
        {overlay === 'palette' && <><input autoFocus data-initial-focus aria-label="Search commands" value={paletteText} onChange={e => setPaletteText(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commands.find(c => c.label.toLocaleLowerCase().includes(paletteText.toLocaleLowerCase()))?.action() }
          if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('.panel')?.querySelector<HTMLButtonElement>('.suggestions button')?.focus() }
        }} placeholder="Search commands and Decks…" /><div className="suggestions">{commands.filter(c => c.label.toLocaleLowerCase().includes(paletteText.toLocaleLowerCase())).map(c => <button key={c.label} onClick={c.action}>{c.label}</button>)}</div></>}
      </Overlay>}</AnimatePresence>
      {visibleError && <div className="error-banner" role="alert"><span>{visibleError.replace(/^Error invoking remote method '[^']+': Error: /, '')}</span>{!error && deckError && <button onClick={() => { dismissError(); setOverlay('activity') }}>Activity</button>}<button onClick={dismissError} aria-label="Dismiss error"><Icon name="close" /></button></div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  </MotionConfig>
}
export default App
