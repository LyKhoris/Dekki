import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { Deck, Work } from '../../shared/contract'
import { PAGE, type BrowseState, type BrowseSession } from '../browse'
import { Image } from '../components/ArtworkImage'
import { Actions } from '../components/Actions'
import { Overlay } from '../components/Overlay'
import type { Run } from '../types'
import './deck.css'

// The outer frame is wider than the column gap so the art edge lines up with
// the floating controls and never reads as clipped by the window.
const GUTTER = 20
const GAP = 16

interface Positioned { work: Work; index: number; x: number; y: number; width: number; height: number; capped: boolean }

export function Grid({ deck, browse, session, run, open, reduced, completion, entryRect }: { deck: Deck; browse: BrowseState; session: BrowseSession; run: Run; open: (work: Work, index: number, rect: DOMRect) => void; reduced: boolean; completion: boolean; entryRect: DOMRect | null }) {
  const container = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight, scroll: 0 })
  const [context, setContext] = useState<{ work: Work; index: number } | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const closeContext = useCallback(() => setContext(null), [])
  const [dealing, setDealing] = useState(true)
  const entrance = useRef(new Set<string>())
  const dealt = useRef(new Set<string>())
  // Keep only resident-page identities. Scrolling/remounting a NEW card is not
  // an arrival; a newly observed work gets a pop only if it is already visible.
  const resident = useRef(new Set<string>())
  const arrivals = useRef(new Set<string>())
  const previousWindow = useRef({ keys: '', revision: -1 })
  const firstScreen = useRef(false)
  useEffect(() => {
    if (!Object.values(browse.pages).some(page => page.works.length)) return
    const timer = setTimeout(() => setDealing(false), 1200)
    return () => clearTimeout(timer)
  }, [!!Object.values(browse.pages).some(page => page.works.length)])
  const pages = browse.pages
  const total = browse.total
  const focused = browse.focused.index
  const heights = useRef(new Map<number, number>())
  const columns = Math.max(2, Math.floor(viewport.width / 250))
  const cardWidth = (viewport.width - GUTTER * 2 - GAP * (columns - 1)) / columns
  const estimate = Math.ceil(PAGE / columns) * (cardWidth * 1.25 + GAP)
  const blockTop = (n: number) => {
    let top = GUTTER + n * estimate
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
      el.dispatchEvent(new CustomEvent(el.scrollTop < last ? 'dekki-reveal' : 'dekki-hide', { bubbles: true }))
      last = el.scrollTop
      setViewport(v => ({ ...v, scroll: el.scrollTop }))
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => { resize.disconnect(); el.removeEventListener('scroll', scroll) }
  }, [])
  useEffect(() => { session.setBlock(block) }, [block, session])
  useEffect(() => {
    heights.current.clear()
    container.current?.scrollTo(0, 0)
    setViewport(v => ({ ...v, scroll: 0 }))
  }, [deck.id, deck.sort, deck.adult, deck.kept])
  useEffect(() => {
    const el = container.current!
    const releaseFocus = (event: Event) => {
      if (event.target instanceof Node && !el.contains(event.target)) session.setFocusOwner(false)
    }
    document.addEventListener('focusin', releaseFocus)
    document.addEventListener('pointerdown', releaseFocus)
    // Opening a Deck provides a keyboard entry point without taking focus from a dialog.
    if (!document.querySelector('[role="dialog"]')) {
      session.setFocusOwner(true)
      el.focus({ preventScroll: true })
    }
    return () => {
      document.removeEventListener('focusin', releaseFocus)
      document.removeEventListener('pointerdown', releaseFocus)
    }
  }, [deck.id, session])
  useEffect(() => {
    const reload = browse.reload
    if (!reload) return
    const el = container.current!
    const visible = reload.revision ? Array.from(el.querySelectorAll<HTMLElement>('[data-work]')).find(node => {
      const rect = node.getBoundingClientRect()
      return rect.top >= -20 && rect.top < el.clientHeight
    }) : undefined
    session.reload(visible ? { id: visible.dataset.work!, top: visible.getBoundingClientRect().top } : null)
  }, [browse.reload?.token, session])
  const positioned: Positioned[] = []
  for (const [key, page] of Object.entries(pages).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const n = Number(key), columnHeights = Array(columns).fill(0) as number[]
    const top = blockTop(n)
    page.works.forEach((work, local) => {
      const column = columnHeights.indexOf(Math.min(...columnHeights))
      const natural = cardWidth * work.height / Math.max(1, work.width)
      const cap = viewport.height * .85
      const height = Math.max(40, Math.min(natural, cap))
      // Mark the work only when the cap actually shrank it: the marker explains
      // the letterboxing instead of claiming a fixed ratio is "tall".
      positioned.push({ work, index: n * PAGE + local, x: GUTTER + column * (cardWidth + GAP), y: top + columnHeights[column], width: cardWidth, height, capped: natural > cap })
      columnHeights[column] += height + GAP
    })
    heights.current.set(n, Math.max(...columnHeights))
  }
  useEffect(() => {
    const anchor = browse.scrollAnchor
    if (!anchor) return
    const node = container.current?.querySelector<HTMLElement>(`[data-work="${anchor.id}"]`)
    if (node) container.current!.scrollTop += node.getBoundingClientRect().top - anchor.top
    session.anchorApplied()
  }, [browse.pages, browse.scrollAnchor, session])
  if (!firstScreen.current && positioned.length) {
    for (const item of positioned) if (item.y + item.height > viewport.scroll && item.y < viewport.scroll + viewport.height) entrance.current.add(item.work.id)
    firstScreen.current = true
  }
  const windowKeys = Object.keys(pages).sort().join(',')
  const windowRevision = Math.max(-1, ...Object.values(pages).map(page => page.revision))
  // Only replacement data for the same resident window can announce arrivals.
  // Loading an evicted page is navigation, even when its works still carry NEW.
  const revisedWindow = windowKeys !== '' && windowKeys === previousWindow.current.keys && windowRevision > previousWindow.current.revision
  useLayoutEffect(() => {
    previousWindow.current = { keys: windowKeys, revision: windowRevision }
    const ids = new Set(positioned.map(item => item.work.id))
    for (const id of arrivals.current) if (!ids.has(id)) arrivals.current.delete(id)
    for (const item of positioned) {
      if (entrance.current.has(item.work.id) && item.y + item.height > viewport.scroll - viewport.height && item.y < viewport.scroll + viewport.height * 2) dealt.current.add(item.work.id)
    }
    resident.current = ids
  })
  const moveFocus = (index: number) => {
    if (!total) return
    const next = Math.max(0, Math.min(total - 1, index))
    session.moveFocus(next)
    const item = positioned.find(p => p.index === next)
    if (item) {
      if (item.y < viewport.scroll || item.y + item.height > viewport.scroll + viewport.height) container.current?.scrollTo({ top: Math.max(0, item.y - 80) })
    } else container.current?.scrollTo({ top: blockTop(Math.floor(next / PAGE)) })
  }
  useLayoutEffect(() => {
    const target = browse.pendingFocus
    const el = container.current
    if (!target || !el || !browse.focusOwner) return
    const item = positioned.find(p => target.id ? p.work.id === target.id : p.index === target.index)
    if (!item) {
      if (!total) { session.focusApplied(); el.focus({ preventScroll: true }) }
      return
    }
    if (item.y < el.scrollTop || item.y + item.height > el.scrollTop + el.clientHeight) {
      el.scrollTo({ top: Math.max(0, item.y - 80) })
    }
    const button = Array.from(el.querySelectorAll<HTMLButtonElement>('.art-open')).find(node => node.dataset.work === item.work.id)
    if (button) {
      session.focusApplied()
      button.focus({ preventScroll: true })
    }
  }, [browse.pages, browse.focused.index, browse.pendingFocus, browse.focusOwner, viewport.scroll, session])
  const reorder = async (work: Work, index: number, direction: number) => {
    if (index + direction < 0 || index + direction >= total) return
    const before = await session.neighbour(index, direction)
    await run({ op: 'reorder', deck: deck.id, work: work.id, before })
  }
  return <>
    {dealing && entryRect && deck.cover && <motion.div className="deck-lift" style={{ left: entryRect.left, top: entryRect.top, width: entryRect.width, height: entryRect.height }} initial={{ opacity: .8 }} animate={{ opacity: 0, y: reduced ? 0 : -28, scale: reduced ? 1 : 1.08 }} transition={{ duration: .55 }} aria-hidden="true"><Image id={deck.cover} /></motion.div>}
    <motion.div layoutScroll className="grid-scroll" ref={container} tabIndex={0} aria-label={deck.name + ' artwork grid'} onFocus={() => session.setFocusOwner(true)} onKeyDown={e => {
      if (e.defaultPrevented || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || e.ctrlKey || e.metaKey) return
      if (e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const item = positioned.find(p => p.index === focused)
        if (item) void reorder(item.work, focused, e.key === 'ArrowLeft' ? -1 : 1)
        return
      }
      if (e.altKey) return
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
      {browse.queryError && <div className="error-banner" role="alert"><span>{browse.queryError}</span><button onClick={() => session.retry()}>Try again</button></div>}
      {!browse.queryError && !Object.keys(pages).length && <div className="empty" role="status"><p>Loading works…</p></div>}
      {!browse.queryError && Object.keys(pages).length > 0 && total === 0 && <div className="empty" role="status"><p>{deck.count === 0 ? 'No works indexed yet.' : 'No works match these filters.'}</p><small>{deck.count === 0 ? 'Open Activity to check collection progress.' : 'Change the R-18 or Keep filter to see more.'}</small></div>}
      <div className="masonry" style={{ height: Math.max(viewport.height, blockTop(blocks) + GUTTER - GAP) }}>
        {positioned.filter(p => p.y + p.height > viewport.scroll - viewport.height && p.y < viewport.scroll + viewport.height * 2).map(({ work, index, x, y, width, height, capped }) => {
          const deal = dealing && entrance.current.has(work.id)
          const arrival = revisedWindow && !dealing && work.isNew && !resident.current.has(work.id) && !arrivals.current.has(work.id) && y + height > viewport.scroll && y < viewport.scroll + viewport.height
          if (arrival) arrivals.current.add(work.id)
          return <motion.article
          key={work.id} layout={reduced ? false : "position"} whileHover={{ y: reduced ? 0 : -3, scale: reduced ? 1 : 1.01, transition: { duration: .12 } }} className={'art-card' + (dragging === work.id ? ' is-dragging' : '') + (dropTarget === work.id ? ' is-drop-target' : '')} data-palette={work.palette || undefined} style={{ position: 'absolute', left: x, top: y, width, height }}
          initial={deal && !dealt.current.has(work.id) ? { opacity: .2, y: reduced ? 0 : 50, scale: reduced ? 1 : .94 } : arrival ? { opacity: .45, y: reduced ? 0 : 12, scale: reduced ? 1 : .98 } : false} animate={completion ? { opacity: [1, .94, 1], y: reduced ? 0 : [0, -3, 0], scale: 1 } : { opacity: 1, y: 0, scale: 1 }}
          transition={reduced ? { duration: .12 } : completion ? { duration: .7, delay: Math.min(index % PAGE * .025, .3) } : { type: 'spring', stiffness: 320, damping: 24, delay: deal ? Math.min(index * .035, .28) : 0, layout: { type: 'spring', stiffness: 180, damping: 28 } }}
          draggable
          onDragStartCapture={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/dekki-work', work.id); setDragging(work.id) }}
          onDragEnd={() => { setDragging(null); setDropTarget(null) }}
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragging && dragging !== work.id && dropTarget !== work.id) setDropTarget(work.id) }}
          onDrop={e => { e.preventDefault(); setDragging(null); setDropTarget(null); const source = e.dataTransfer.getData('text/dekki-work'); if (source && source !== work.id) void run({ op: 'reorder', deck: deck.id, work: source, before: work.id }) }}
          onContextMenu={e => { e.preventDefault(); setContext({ work, index }) }}>
          <button className="art-open" data-index={index} data-work={work.id} tabIndex={index === focused ? 0 : -1}
            onFocus={() => session.focusWork(work, index)} onClick={e => open(work, index, e.currentTarget.getBoundingClientRect())}
            aria-label={work.title + ' by ' + work.artist}>
            <Image id={work.id} title={work.title} retry={false} />
          </button>
          {work.isNew && <span className="new-marker">New</span>}
          {work.pages > 1 && <span className="page-badge">{work.pages} pages</span>}
          {capped && <span className="tall-badge">Tall</span>}
          <div className="card-hover"><span>{work.bookmarks.toLocaleString()} bookmarks</span><Actions work={work} run={run} /></div>
        </motion.article>})}
      </div>
    </motion.div>
    {context && <Overlay title="Artwork actions" close={closeContext}><p>{context.work.title}</p><Actions work={context.work} run={run} /><div className="button-row"><button onClick={() => { void reorder(context.work, context.index, -1); closeContext() }}>Move earlier</button><button onClick={() => { void reorder(context.work, context.index, 1); closeContext() }}>Move later</button></div></Overlay>}
  </>
}
