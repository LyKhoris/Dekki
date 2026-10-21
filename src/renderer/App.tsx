import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import type { Command, HostCommand, Snapshot, Deck, Work, WorkPage, Suggestion, Preferences, Sort } from '../shared/contract'
import { defaults, sorts } from '../shared/contract'

const art = (id: string, kind = 'thumb', page = 0) => `artwork://image/${id}/${kind}/${page}`
const initial: Snapshot = { revision: 0, decks: [], preferences: defaults, recents: [], session: 'Starting library…' }
const labels: Record<Sort, string> = { popular: 'Popular', newest: 'Newest', oldest: 'Oldest', views: 'Views', custom: 'Custom' }
function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />, back: <path d="m14 5-7 7 7 7" />,
    close: <path d="m6 6 12 12M6 18 18 6" />, minimize: <path d="M5 12h14" />,
    maximize: <rect x="5" y="5" width="14" height="14" rx="1" />,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" />,
    link: <><path d="m10 13 4-4M9 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M15 9l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" /></>,
    external: <><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></>,
    download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
    settings: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" /></>
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || <circle cx="12" cy="12" r="8" />}</svg>
}
function Overlay({ title, close, children, wide = false, variant = '' }: { title: string; close: () => void; children: React.ReactNode; wide?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prior = document.activeElement as HTMLElement
    const node = ref.current!
    const focusables = () => Array.from(node.querySelectorAll<HTMLElement>('button,input,select,[tabindex="0"]')).filter(e => !e.hasAttribute('disabled'))
    ;(node.querySelector('[autofocus]') as HTMLElement || focusables()[0])?.focus()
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
    return () => { node.removeEventListener('keydown', trap); prior?.focus() }
  }, [close])
  return <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}>
      <header><h1>{title}</h1><button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
function Image({ id, kind = 'thumb', page = 0, title = '', className = '' }: { id: string; kind?: string; page?: number; title?: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [id, kind, page])
  return failed ? <button className={'unavailable ' + className} onClick={() => setFailed(false)} aria-label={'Retry image: ' + title}>Image unavailable<span>Connect and retry</span></button>
    : <img className={className} src={art(id, kind, page)} alt={title} loading="lazy" decoding="async" onError={() => setFailed(true)} />
}
type Run = (command: Command | HostCommand) => Promise<any>
function Actions({ work, page = 0, run }: { work: Work; page?: number; run: Run }) {
  return <div className="actions">
    <button className={'icon ' + (work.kept ? 'selected' : '')} onClick={e => { e.stopPropagation(); void run({ op: 'keep', work: work.id, value: !work.kept }) }} aria-label={work.kept ? 'Unkeep artwork' : 'Keep artwork'} title="Keep"><Icon name="star" /></button>
    {(['external', 'copy', 'save'] as const).map((op, index) => <button className="icon" key={op} aria-label={['Open on Pixiv', 'Copy link', 'Save original'][index]} title={['Open on Pixiv', 'Copy link', 'Save original'][index]} onClick={e => { e.stopPropagation(); void run(op === 'save' ? { op, work: work.id, page } : { op, work: work.id }) }}><Icon name={['external', 'link', 'download'][index]} /></button>)}
  </div>
}
function Search({ state, run, open }: { state: Snapshot; run: Run; open: (id: string) => void }) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const sequence = useRef(0)
  useEffect(() => {
    const current = ++sequence.current
    setSuggestions([])
    if (!text.trim()) return
    const timer = setTimeout(() => {
      void window.dekki.command({ op: 'suggest', text: text.trim() }).then(s => { if (sequence.current === current) setSuggestions(s as Suggestion[]) }).catch(() => {
        if (sequence.current === current) setMessage('Pixiv suggestions unavailable. Saved Decks and recents still work.')
      })
    }, 300)
    return () => { clearTimeout(timer); sequence.current++ }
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
        <input autoFocus value={text} onChange={e => { setText(e.target.value); setMessage('') }} placeholder={tags.length ? 'Add another tag…' : 'Search Pixiv tags…'} aria-label="Pixiv tag" />
      </div>
      <div className="search-submit"><p>Combine tags to find works matching all of them.</p><button disabled={busy || (!tags.length && !text.trim())} className="primary">{busy ? 'Searching…' : 'Build Deck'}</button></div>
    </form>
    {message && <p className="muted" role="status">{message}</p>}
    <div className="suggestions">{suggestions.map(s => <button key={s.tag} onClick={() => add(s.tag)}><span>{s.tag}</span><small>{s.count === null ? 'Count unavailable' : s.count.toLocaleString() + ' works'}</small></button>)}</div>
    {!!state.decks.length && <div className="suggestions"><h2>Your Decks</h2>{state.decks.filter(d => d.name.toLocaleLowerCase().includes(text.toLocaleLowerCase())).map(d => <button key={d.id} onClick={() => open(d.id)}>{d.name}<small>Open Deck</small></button>)}</div>}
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
      <h2 id="account-heading">Pixiv account</h2>
      <div className="account-row">
        <div className="account-identity">
          <span className="account-icon" aria-hidden="true"><Icon name="external" /></span>
          <div><h3>{connected ? 'Connected to Pixiv' : 'Connect your Pixiv account'}</h3><p>{connected ? 'You’re ready to search and build Decks.' : 'Search tags and save artwork in Decks.'}</p></div>
        </div>
        {connected ? <button className="setting-control" onClick={() => void run({ op: 'logout' })}>Sign out</button>
          : <button className="primary" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? 'Opening Pixiv…' : 'Sign in to Pixiv'}</button>}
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
        <div className="setting-copy"><label htmlFor="visual-effects">Visual effects</label><p>Automatic adapts effects to your computer.</p></div>
        <div className="setting-control"><select id="visual-effects" value={p.effects} onChange={e => preference({ effects: e.target.value as Preferences['effects'] })}><option value="auto">Automatic</option><option value="low">Low effects</option><option value="full">Full effects</option></select></div>
      </div>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="reduced-motion">Reduce motion</label><p>Your system’s reduced motion preference always applies.</p></div>
        <div className="setting-control"><input id="reduced-motion" className="setting-switch" type="checkbox" role="switch" checked={p.reducedMotion} onChange={e => preference({ reducedMotion: e.target.checked })} /></div>
      </div>
    </section>
    <section className="settings-section" aria-labelledby="storage-heading">
      <h2 id="storage-heading">Storage</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="cache-size">Image cache</label><p>Space for artwork you browse. Older cached images are cleared automatically.</p></div>
        <div className="setting-control"><div className="unit-input"><input id="cache-size" type="number" min=".1" max="1024" step=".5" value={cacheInput} onChange={e => setCacheInput(e.target.value)} onBlur={commitCache} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /><span>GiB</span></div></div>
      </div>
      <p className="storage-note">Kept artwork and downloaded Decks stay saved, even when they exceed this limit.</p>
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
      if (el.scrollTop < last) el.dispatchEvent(new CustomEvent('dekki-reveal', { bubbles: true }))
      last = el.scrollTop
      setViewport(v => ({ ...v, scroll: el.scrollTop }))
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => { resize.disconnect(); el.removeEventListener('scroll', scroll) }
  }, [])
  useEffect(() => {
    generation.current++; heights.current.clear(); pendingAnchor.current = null
    setPages({}); setFocused(0); setTotal(deck.count)
    container.current?.scrollTo(0, 0)
    setViewport(v => ({ ...v, scroll: 0 }))
  }, [deck.id, deck.sort, deck.adult, deck.kept])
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
    void (async () => {
      const first = await window.dekki.command({ op: 'works', deck: deck.id, offset: block * PAGE, limit: PAGE, ...(anchor ? { anchor: anchor.id } : {}) }) as WorkPage
      const base = Math.floor(first.offset / PAGE)
      const entries: [number, WorkPage][] = [[base, first]]
      for (const n of [base - 1, base + 1]) {
        if (n < 0 || n * PAGE >= first.total) continue
        const result = await window.dekki.command({ op: 'works', deck: deck.id, offset: n * PAGE, limit: PAGE, revision: first.revision }) as WorkPage
        entries.push([n, result])
      }
      if (canceled || generation.current !== token) return
      if (anchor) pendingAnchor.current = anchor
      setPages(Object.fromEntries(entries)); setTotal(first.total)
    })().catch(() => {})
    return () => { canceled = true }
  }, [block, revision, deck.id, deck.sort, deck.adult, deck.kept])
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
    const next = Math.max(0, Math.min(total - 1, index))
    setFocused(next); setDealing(false)
    const item = positioned.find(p => p.index === next)
    if (item) {
      if (item.y < viewport.scroll || item.y + item.height > viewport.scroll + viewport.height) container.current?.scrollTo({ top: Math.max(0, item.y - 80) })
      requestAnimationFrame(() => container.current?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus({ preventScroll: true }))
    } else container.current?.scrollTo({ top: blockTop(Math.floor(next / PAGE)) })
  }
  useEffect(() => {
    if (container.current?.contains(document.activeElement)) container.current.querySelector<HTMLButtonElement>(`[data-index="${focused}"]`)?.focus({ preventScroll: true })
  }, [pages])
  const reorder = async (work: Work, index: number, direction: number) => {
    if (index + direction < 0 || index + direction >= total) return
    const result = await window.dekki.command({ op: 'works', deck: deck.id, offset: direction > 0 ? index + 2 : index - 1, limit: 1 }) as WorkPage
    await run({ op: 'reorder', deck: deck.id, work: work.id, before: result.works[0]?.id || null })
  }
  return <>
    <div className="grid-scroll" ref={container} tabIndex={0} aria-label={deck.name + ' artwork grid'} onKeyDown={e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const item = positioned.find(p => p.index === focused)
        if (item) void reorder(item.work, focused, e.key === 'ArrowLeft' ? -1 : 1)
        return
      }
      const delta: Record<string, number> = { ArrowRight: 1, l: 1, ArrowLeft: -1, h: -1, ArrowDown: columns, j: columns, ArrowUp: -columns, k: -columns }
      if (e.key in delta) { e.preventDefault(); moveFocus(focused + delta[e.key]) }
      if (e.key === 'g' || e.key === 'G') { e.preventDefault(); moveFocus(e.key === 'g' ? 0 : total - 1) }
    }}>
      {total === 0 && <div className="empty"><p>No works match these filters.</p><small>Change the R-18 or Keep filter to see more.</small></div>}
      <div className="masonry" style={{ height: Math.max(viewport.height, blockTop(blocks)) }}>
        {positioned.filter(p => p.y + p.height > viewport.scroll - viewport.height && p.y < viewport.scroll + viewport.height * 2).map(({ work, index, x, y, width, height }) => <motion.article
          key={work.id} layout="position" whileHover={{ y: -2, transition: { duration: .12 } }} whileTap={{ scale: .98 }} className="art-card" style={{ position: 'absolute', left: x, top: y, width, height }}
          initial={dealing && y < viewport.height ? { opacity: 0, y: 50, scale: .94 } : false} animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={dealing ? { type: 'spring', stiffness: 320, damping: 26, delay: Math.min(index * .035, .35), layout: { duration: .25 } } : { duration: 0, layout: { type: 'spring', stiffness: 400, damping: 32 } }}
          draggable onDragStartCapture={e => e.dataTransfer.setData('text/dekki-work', work.id)} onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const source = e.dataTransfer.getData('text/dekki-work'); if (source && source !== work.id) void run({ op: 'reorder', deck: deck.id, work: source, before: work.id }) }}
          onContextMenu={e => { e.preventDefault(); setContext({ work, index }) }}>
          <button className="art-open" data-index={index} data-work={work.id} tabIndex={index === focused ? 0 : -1}
            onFocus={() => { setFocused(index); onFocused(work) }} onClick={e => { setDealing(false); open(work, index, e.currentTarget.getBoundingClientRect()) }}
            aria-label={work.title + ' by ' + work.artist}>
            <Image id={work.id} title={work.title} />
          </button>
          {work.pages > 1 && <span className="page-badge">{work.pages} pages</span>}
          {work.height / work.width > 3 && <span className="tall-badge">Tall</span>}
          {work.isNew && <span className="new-badge">NEW</span>}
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
  const [loaded, setLoaded] = useState(false)
  const [fullError, setFullError] = useState(false)
  const [fullAttempt, setFullAttempt] = useState(0)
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
  useEffect(() => {
    const token = sequence.current
    void window.dekki.command({ op: 'works', deck: deck.id, offset: 0, limit: 1, anchor: current.work.id }).then(result => {
      if (sequence.current !== token) return
      const data = result as WorkPage
      if (data.works[0]?.id === current.work.id) {
        target.current = data.offset
        setCurrent(v => ({ ...v, index: data.offset }))
      }
    }).catch(() => {})
  }, [revision])

  const card = useRef<HTMLDivElement>(null)
  const work = current.work
  useEffect(() => { setFullError(false) }, [work.id, page])
  useEffect(() => updated(work, current.index, page), [work.id, work.kept, current.index, page])
  const ratio = work.width / work.height
  const width = Math.min(window.innerWidth - 140, (window.innerHeight - 110) * ratio, 1800)
  const height = width / ratio
  const exit = useCallback(() => { if (!exiting) setExiting(true) }, [exiting])
  const navigate = useCallback((delta: number) => {
    if (exiting) setExiting(false)
    const n = Math.max(0, target.current + delta), token = ++sequence.current
    target.current = n
    void window.dekki.command({ op: 'works', deck: deck.id, offset: n, limit: 1 }).then(result => {
      if (sequence.current !== token) return
      const data = result as WorkPage, next = data.works[0]
      if (!next) { target.current = current.index; return }
      setDirection(delta); setCurrent({ work: next, index: n, rect: current.rect }); setPage(0); setLoaded(false)
      if (next.palette) ambient(next.palette)
    }).catch(() => { target.current = current.index })
  }, [deck.id, current, exiting])
  useEffect(() => {
    const prior = document.activeElement as HTMLElement
    card.current?.focus()
    return () => {
      if (prior?.isConnected) prior.focus({ preventScroll: true })
      else document.querySelector<HTMLElement>('.grid-scroll')?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as HTMLElement)?.closest('.panel')) return
      if (['ArrowRight', 'l', 'ArrowLeft', 'h', 'ArrowDown', 'j', 'ArrowUp', 'k', 'Escape'].includes(e.key)) e.preventDefault()
      if (['ArrowRight', 'l'].includes(e.key)) navigate(1)
      if (['ArrowLeft', 'h'].includes(e.key)) navigate(-1)
      if (['ArrowDown', 'j'].includes(e.key)) { setPage(p => Math.min(work.pages - 1, p + 1)); setLoaded(false) }
      if (['ArrowUp', 'k'].includes(e.key)) { setPage(p => Math.max(0, p - 1)); setLoaded(false) }
      if (e.key === 'Escape') exit()
      if (e.key === 'Tab') {
        const buttons = Array.from(card.current!.querySelectorAll<HTMLElement>('button'))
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
      <button className="viewer-next icon" aria-label="Next artwork" onClick={() => navigate(1)}><span className="reverse"><Icon name="back" /></span></button>
      <motion.div className="zoom-card" onContextMenu={e => { e.preventDefault(); setMenu(true) }} style={{ width, height }} initial={reduced ? { opacity: 0 } : from}
        animate={exiting ? (reduced ? { opacity: 0 } : to) : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 330, damping: 31 }}
        onAnimationComplete={() => { if (exiting) close() }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={work.id + ':' + page} className="zoom-image" initial={{ x: reduced ? 0 : direction * 70, opacity: .5 }} animate={{ x: 0, opacity: 1 }} exit={{ x: reduced ? 0 : direction * -70, opacity: 0 }} transition={{ duration: .18 }}>
            <Image id={work.id} page={page} title={work.title} />
            <img key={work.id + ':' + page + ':' + fullAttempt} className={'full-image ' + (loaded ? 'loaded' : '')} src={art(work.id, 'full', page)} alt="" onLoad={() => { setLoaded(true); setFullError(false) }} onError={() => setFullError(true)} />
          </motion.div>
        </AnimatePresence>
        <div className="zoom-scrim"><h1>{work.title}</h1><p>{work.artist}</p><div className="zoom-tags">{work.tags.map(t => <span key={t}>{t}</span>)}</div></div>
      </motion.div>
      <div className="zoom-tools">{fullError && <button onClick={() => { setFullAttempt(n => n + 1); setFullError(false) }}>Retry detail image</button>}<Actions work={work} page={page} run={async c => { const result = await run(c); if (c.op === 'keep') setCurrent(v => ({ ...v, work: { ...v.work, kept: c.value } })); return result }} />
        {work.pages > 1 && <div className="page-controls"><button disabled={page === 0} onClick={() => { setPage(p => p - 1); setLoaded(false) }}>Previous page</button><span>{page + 1} / {work.pages}</span><button disabled={page === work.pages - 1} onClick={() => { setPage(p => p + 1); setLoaded(false) }}>Next page</button></div>}
      </div>
    </div>
    {menu && <Overlay title="Artwork actions" close={closeMenu}><Actions work={work} page={page} run={run} /></Overlay>}
  </motion.div>
}
function App() {
  const [state, setState] = useState<Snapshot>(initial)
  const [deckId, setDeckId] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<'search' | 'settings' | 'help' | 'palette' | 'queue' | 'login-error' | null>(null)
  const [selected, setSelected] = useState<{ work: Work; index: number; rect: DOMRect; page?: number; instance: number } | null>(null)
  const [focusedWork, setFocusedWork] = useState<Work | null>(null)
  const [loginError, setLoginError] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [ambient, setAmbient] = useState('transparent')
  const [chrome, setChrome] = useState(false)
  const [paletteText, setPaletteText] = useState('')
  const systemReduced = useReducedMotion()
  const reduced = !!systemReduced || state.preferences.reducedMotion
  const low = state.preferences.effects === 'low' || (state.preferences.effects === 'auto' && navigator.hardwareConcurrency <= 4)
  const deck = state.decks.find(d => d.id === deckId)
  const refresh = useCallback(async () => {
    try { setState(await window.dekki.command({ op: 'snapshot' }) as Snapshot) }
    catch (e) { setError(String(e instanceof Error ? e.message : e)) }
  }, [])
  const run = useCallback<Run>(async command => {
    try {
      const result = await window.dekki.command(command)
      if (!['suggest', 'works', 'window'].includes(command.op)) await refresh()
      if (command.op === 'copy') setToast('Link copied')
      return result
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); return null }
  }, [refresh])
  const closeOverlay = useCallback(() => setOverlay(null), [])
  const updateViewer = useCallback((work: Work, index: number, page: number) => setSelected(v => v ? { ...v, work, index, page } : v), [])
  const closeViewer = useCallback(() => setSelected(null), [])
  const open = useCallback((id: string) => {
    setOverlay(null); setDeckId(id); setSelected(null); setFocusedWork(null)
    void run({ op: 'view', deck: id })
  }, [run])
  useEffect(() => {
    void refresh()
    const reveal = () => { setChrome(true); setTimeout(() => setChrome(false), 2200) }
    document.addEventListener('dekki-reveal', reveal)
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = window.dekki.subscribe(event => {
      if ('loginError' in event) { setLoginError(event.loginError); setOverlay('login-error'); return }
      if ('error' in event) { setError(event.error); return }
      if (!timer) timer = setTimeout(() => { timer = undefined; void refresh() }, 750)
    })
    return () => { unsubscribe(); clearTimeout(timer); document.removeEventListener('dekki-reveal', reveal) }
  }, [refresh])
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
      if (typing || selected || overlay) return
      if (e.key === '/') { e.preventDefault(); setOverlay('search') }
      if (e.key === '?') setOverlay('help')
      if (e.key === 'Escape' || e.key === 'H') setDeckId(null)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [overlay, selected])
  const filter = (value: Partial<Pick<Deck, 'sort' | 'adult' | 'kept'>>) => { if (deck) void run({ op: 'filters', deck: deck.id, sort: deck.sort, adult: deck.adult, kept: deck.kept, ...value }) }
  const actionWork = selected?.work || focusedWork
  const commands = [
    { label: 'Build a new Deck', action: () => setOverlay('search') },
    { label: 'Go Home', action: () => { setOverlay(null); setSelected(null); setDeckId(null) } },
    { label: 'Settings & Pixiv sign-in', action: () => setOverlay('settings') },
    { label: 'Indexing & download queue', action: () => setOverlay('queue') },
    { label: 'Keyboard shortcuts', action: () => setOverlay('help') },
    ...state.decks.map(d => ({ label: 'Open ' + d.name, action: () => open(d.id) })),
    ...(deck ? [
      { label: 'Refresh this Deck', action: () => { void run({ op: 'job', deck: deck.id, action: 'refresh' }); setOverlay(null) } },
      { label: 'Download this Deck', action: () => { void run({ op: 'download', deck: deck.id, action: 'start' }); setOverlay(null) } }
    ] : []),
    ...(actionWork ? [
      { label: actionWork.kept ? 'Unkeep artwork' : 'Keep artwork', action: () => { void run({ op: 'keep', work: actionWork.id, value: !actionWork.kept }); setOverlay(null) } },
      ...(['external', 'copy', 'save'] as const).map((op, i) => ({
        label: ['Open artwork on Pixiv', 'Copy artwork link', 'Save original artwork'][i],
        action: () => { void run(op === 'save' ? { op, work: actionWork.id, page: selected?.page || 0 } : { op, work: actionWork.id }); setOverlay(null) }
      }))
    ] : [])
  ]
  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'} transition={{ type: 'spring', stiffness: 350, damping: 28 }}>
    <main className={low ? 'low-effects' : ''} style={{ '--ambient': ambient } as React.CSSProperties} onPointerMove={e => setChrome(e.clientY < 100)}>
      <div className="ambient" aria-hidden="true" hidden={ambient === 'transparent'} />
      <div className={'window-chrome ' + (chrome ? 'visible' : '')}>
        <div className="drag-region" />
        <button className="icon" aria-label="Settings" onClick={() => setOverlay('settings')}><Icon name="settings" /></button>
        {(['minimize', 'maximize', 'close'] as const).map(action => <button key={action} className="icon" aria-label={action + ' window'} onClick={() => void run({ op: 'window', action })}><Icon name={action} /></button>)}
      </div>
      {deck ? <>
        <Grid key={deck.id} onFocused={setFocusedWork} deck={deck} revision={state.revision} run={run} ambient={setAmbient} open={(work, index, rect) => setSelected({ work, index, rect, instance: Date.now() })} />
        <div className={'deck-chrome ' + (chrome ? 'visible' : '')}>
          <div className="deck-heading"><button className="icon" aria-label="Go Home" onClick={() => setDeckId(null)}><Icon name="back" /></button><div><h1>{deck.name}</h1><p>{deck.completeness === 'Complete' ? 'Complete' : deck.completeness === 'Partial' ? 'Partial' : 'Provisional'} · {deck.count.toLocaleString()} works <span className="job-state">{deck.state}</span></p></div>
            <button onClick={() => void run({ op: 'job', deck: deck.id, action: 'refresh' })}>Refresh</button>
            <button onClick={() => void run({ op: 'job', deck: deck.id, action: deck.state === 'paused' || deck.state === 'error' || deck.state === 'needs-login' ? 'resume' : 'pause' })}>{['paused', 'error', 'needs-login'].includes(deck.state) ? 'Resume' : 'Pause'}</button>
            <button onClick={() => void run({ op: 'download', deck: deck.id, action: deck.downloadState === 'running' ? 'cancel' : 'start' })}>{deck.downloadState === 'running' ? 'Cancel download' : deck.downloadState === 'complete' ? 'Downloaded' : 'Download Deck'}</button>
          </div>
          <div className="filter-row"><button className="chip" onClick={() => setOverlay('queue')}>Queue</button><select aria-label="Deck sort" value={deck.sort} onChange={e => filter({ sort: e.target.value as Sort })}>{sorts.map(s => <option key={s} value={s}>{labels[s]}</option>)}</select><label className="chip"><input type="checkbox" checked={deck.adult} onChange={e => filter({ adult: e.target.checked })} />Include R-18</label><label className="chip"><input type="checkbox" checked={deck.kept} onChange={e => filter({ kept: e.target.checked })} />Show kept</label>{deck.newCount > 0 && <small>{deck.newCount.toLocaleString()} new since your last visit</small>}</div>
          {deck.reason && <p className="deck-reason" role="status">{deck.reason}</p>}
          {deck.downloadState !== 'none' && <p className="deck-reason">Offline download: {deck.downloadState} · {deck.downloaded} / {deck.downloadTotal} files. {deck.downloadError}</p>}
        </div>
      </> : <div className="home">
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
        {state.decks.length === 0 && <div className="first-deck"><p>Search a tag to build your first Deck.</p><button className="text-button" onClick={() => state.session === 'Signed in' ? setOverlay('settings') : void run({ op: 'login', browser: false })}>{state.session === 'Signed in' ? 'Account & settings' : 'Sign in to Pixiv'}</button></div>}
      </div>}
      <AnimatePresence>{selected && <Viewer key={selected.instance} deck={deck!} selected={selected} run={run} close={closeViewer} reduced={reduced} low={low} ambient={setAmbient} updated={updateViewer} revision={state.revision} />}</AnimatePresence>
      <AnimatePresence>{overlay && <Overlay title={{ search: 'New Deck', settings: 'Settings', help: 'Keyboard shortcuts', palette: 'Jump to…', queue: 'Indexing & downloads', 'login-error': 'Couldn’t open Pixiv' }[overlay]} close={closeOverlay} variant={overlay === 'settings' ? 'settings-panel' : ''}>
        {overlay === 'login-error' && <div className="login-error"><p>{loginError}</p><div className="button-row"><button className="primary" onClick={() => { setOverlay(null); void run({ op: 'login', browser: false }) }}>Try again</button><button onClick={closeOverlay}>Close</button></div></div>}
        {overlay === 'search' && <Search state={state} run={run} open={open} />}
        {overlay === 'queue' && <div className="queue">{state.decks.length === 0 && <p className="muted">Your first search will appear here.</p>}{state.decks.map(d => <section key={d.id}><h2>{d.name}</h2><p>{d.completeness} · {d.state} · {d.count.toLocaleString()} works</p>{d.reason && <p className="muted">{d.reason}</p>}<div className="button-row"><button onClick={() => open(d.id)}>Open</button><button onClick={() => void run({ op: 'job', deck: d.id, action: ['paused', 'error', 'needs-login'].includes(d.state) ? 'resume' : 'pause' })}>{['paused', 'error', 'needs-login'].includes(d.state) ? 'Resume' : 'Pause'}</button><button onClick={() => void run({ op: 'job', deck: d.id, action: 'refresh' })}>Refresh</button></div>{d.downloadState !== 'none' && <p className="muted">Download: {d.downloadState} · {d.downloaded}/{d.downloadTotal} files. {d.downloadError}</p>}</section>)}</div>}
        {overlay === 'settings' && <Settings state={state} run={run} />}
        {overlay === 'help' && <div className="shortcuts">{[
          ['/', 'Search for tags'], ['Ctrl / ⌘ K', 'Command palette'], ['Arrows / hjkl', 'Navigate cards'], ['Enter', 'Open focused card'], ['↑ ↓ / k j', 'Pages in artwork detail'], ['← → / h l', 'Works in artwork detail'], ['g / G', 'First / last card'], ['Alt ← / →', 'Move card in Custom order'], ['H / Escape', 'Home / close'], ['?', 'This shortcut guide']
        ].map(([key, action]) => <div key={key}><kbd>{key}</kbd><span>{action}</span></div>)}</div>}
        {overlay === 'palette' && <><input autoFocus aria-label="Search commands" value={paletteText} onChange={e => setPaletteText(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commands.find(c => c.label.toLocaleLowerCase().includes(paletteText.toLocaleLowerCase()))?.action() }
          if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('.panel')?.querySelector<HTMLButtonElement>('.suggestions button')?.focus() }
        }} placeholder="Search commands and Decks…" /><div className="suggestions">{commands.filter(c => c.label.toLocaleLowerCase().includes(paletteText.toLocaleLowerCase())).map(c => <button key={c.label} onClick={c.action}>{c.label}</button>)}</div></>}
      </Overlay>}</AnimatePresence>
      {error && <div className="error-banner" role="alert"><span>{error.replace(/^Error invoking remote method '[^']+': Error: /, '')}</span><button onClick={() => setError('')} aria-label="Dismiss error"><Icon name="close" /></button></div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  </MotionConfig>
}
export default App
