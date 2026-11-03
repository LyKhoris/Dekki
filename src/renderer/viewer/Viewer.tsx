import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { BrowseImageDemand, BrowseState, BrowseSession } from '../browse'
import { art } from '../components/ArtworkImage'
import { Actions } from '../components/Actions'
import { Overlay } from '../components/Overlay'
import { Icon } from '../components/Icon'
import type { Work } from '../../shared/contract'
import type { Run } from '../types'
import './viewer.css'

// The print keeps its own width/height from the work's ratio, so the frame never
// resizes while a lower-resolution layer or a new page arrives.
function PrintLayers({ work, page, image, settle }: { work: Work; page: number; image: BrowseImageDemand; settle: (identity: string, status: 'loaded' | 'error') => void }) {
  const [thumb, setThumb] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const full = image.status
  return <div className="zoom-layers">
    {thumb !== 'error' && <img key={'thumb:' + attempt} className={'zoom-thumb' + (thumb === 'ready' ? ' ready' : '')} src={art(work.id, 'thumb', page)} alt="" draggable={false} decoding="async" onLoad={() => setThumb('ready')} onError={() => setThumb('error')} />}
    {full !== 'error' && <img key={image.identity} className={'zoom-full' + (full === 'loaded' ? ' ready' : '')} src={art(work.id, 'original', page)} alt="" draggable={false} decoding="async" onLoad={() => settle(image.identity, 'loaded')} onError={() => settle(image.identity, 'error')} />}
    {thumb !== 'ready' && full !== 'loaded' && <span className="zoom-pulse" aria-hidden="true" />}
    {thumb === 'error' && full !== 'loaded' && <div className="zoom-missing" role="group" aria-label={work.title + ' unavailable'}>
      <p>Artwork unavailable</p>
      <button onClick={() => { setAttempt(n => n + 1); setThumb('loading') }}>Try again</button>
    </div>}
  </div>
}

export function Viewer({ browse, session, rect, run, close, reduced, low }: { browse: BrowseState; session: BrowseSession; rect: DOMRect; run: Run; close: () => void; reduced: boolean; low: boolean }) {
  const selection = browse.selection!
  const work = selection.work
  const page = selection.page
  const image = browse.image!
  const viewTotal = browse.detailTotal
  const direction = browse.detailDirection
  const navigationError = browse.navigationError
  const [, resized] = useState(0)
  useEffect(() => {
    const listener = () => resized(n => n + 1)
    window.addEventListener('resize', listener)
    return () => window.removeEventListener('resize', listener)
  }, [])
  const [exiting, setExiting] = useState(false)
  // The exit spring keeps running after an interruption, so its completion must
  // read the live flag rather than the render that started it.
  const leaving = useRef(false)
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  const resume = useCallback(() => { leaving.current = false; setExiting(false) }, [])
  const card = useRef<HTMLDivElement>(null)
  const ratio = work.width / Math.max(1, work.height)
  // Fixed print gutters: the plates and the tool row sit in the margin, never on
  // the art, and the print keeps a stable edge for cards to pass through.
  const gutter = Math.min(112, Math.max(64, Math.round(window.innerWidth * .06)))
  // Reserve the tool row, its 14px print gap and a visible focus-ring margin.
  const gutterY = 76
  const width = Math.min(window.innerWidth - gutter * 2, Math.max(160, window.innerHeight - gutterY * 2) * ratio, 1800)
  const height = width / ratio
  const compact = height < 420 || width < 460
  // Labels belong to a print wide enough to hold them; narrower prints keep the
  // same actions as icons rather than letting chrome outgrow the artwork.
  const labelled = width >= 620
  const exit = useCallback(() => { if (leaving.current) return; leaving.current = true; setExiting(true) }, [])
  const navigate = useCallback((delta: number) => {
    leaving.current = false
    setExiting(false)
    session.navigate(delta)
  }, [session])
  const turnPage = useCallback((delta: number) => { resume(); session.detailPage(delta) }, [resume, session])
  useEffect(() => { card.current?.focus() }, [])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || menu || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('.panel, input, textarea, select, [contenteditable="true"]'))) return
      if (['ArrowRight', 'l', 'ArrowLeft', 'h', 'ArrowDown', 'j', 'ArrowUp', 'k', 'Escape'].includes(e.key)) e.preventDefault()
      if (['ArrowRight', 'l'].includes(e.key)) navigate(1)
      if (['ArrowLeft', 'h'].includes(e.key)) navigate(-1)
      if (['ArrowDown', 'j'].includes(e.key)) turnPage(1)
      if (['ArrowUp', 'k'].includes(e.key)) turnPage(-1)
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
  }, [navigate, turnPage, exit, menu])

  // Two rows of tags, then a count. The measurement runs before paint, so the
  // full list never flashes; the counter holds one slot of the second row.
  const tagBox = useRef<HTMLUListElement>(null)
  const [tagFit, setTagFit] = useState<number | null>(null)
  const tagSignature = work.id + ':' + page + ':' + Math.round(width) + 'x' + Math.round(height)
  useLayoutEffect(() => { setTagFit(null) }, [tagSignature])
  useLayoutEffect(() => {
    if (tagFit !== null) return
    const list = tagBox.current
    if (!list || !list.children.length) return
    const items = Array.from(list.children) as HTMLElement[]
    const limit = items[0].offsetTop + items[0].offsetHeight * 1.35
    let firstHidden = items.length
    for (let i = 1; i < items.length; i++) if (items[i].offsetTop > limit) { firstHidden = i; break }
    if (firstHidden >= items.length) return
    setTagFit(Math.max(1, firstHidden - 1))
  }, [tagFit, tagSignature])
  const shownTags = tagFit === null ? work.tags : work.tags.slice(0, tagFit)

  // A lateral pass carries the new work in from the side it arrives from; a page
  // change stays put so the vertical key pair never reads as a sideways move.
  const identity = work.id + ':' + page
  const [pass, setPass] = useState(() => ({ current: { work, page, image }, outgoing: null as { work: Work; page: number; image: BrowseImageDemand } | null, shift: 0 }))
  if (pass.current.work.id + ':' + pass.current.page !== identity) {
    // Replace the outgoing slot on every intent. Even a held navigation key
    // retains at most two prints, rather than accumulating presence exits.
    setPass({ current: { work, page, image }, outgoing: pass.current, shift: pass.current.work.id !== work.id ? direction * 56 : 0 })
  } else if (pass.current.work !== work || pass.current.image !== image) {
    setPass({ ...pass, current: { work, page, image } })
  }
  useEffect(() => {
    if (!pass.outgoing) return
    const outgoing = pass.outgoing
    const timer = setTimeout(() => setPass(value => value.outgoing === outgoing ? { ...value, outgoing: null } : value), reduced ? 120 : 220)
    return () => clearTimeout(timer)
  }, [identity, pass.outgoing, reduced])
  const shift = reduced ? 0 : pass.shift

  const original = rect
  const anchor = document.querySelector<HTMLElement>(`.art-open[data-work="${work.id}"]`)?.getBoundingClientRect()
  const destination = anchor && anchor.top > -anchor.height && anchor.top < window.innerHeight ? anchor : null
  const from = { x: original.x + original.width / 2 - window.innerWidth / 2, y: original.y + original.height / 2 - window.innerHeight / 2, scale: original.width / width }
  const to = destination ? { x: destination.x + destination.width / 2 - window.innerWidth / 2, y: destination.y + destination.height / 2 - window.innerHeight / 2, scale: destination.width / width, opacity: 1 } : { x: 0, y: 0, scale: .98, opacity: 0 }
  return <motion.div className={'viewer' + (exiting ? ' exiting' : '')} data-frame="print" role="dialog" aria-modal="true" aria-label={work.title} initial={{ backgroundColor: 'rgba(0,0,0,0)' }} animate={{ backgroundColor: exiting ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,.83)' }} onMouseDown={e => { if (e.target === e.currentTarget) exit() }}>
    {!low && !reduced && <>
      {pass.outgoing && pass.outgoing.work.id !== work.id && <motion.div key={pass.outgoing.work.id} className="zoom-ambient" aria-hidden="true" style={{ backgroundImage: `url("${art(pass.outgoing.work.id)}")` }} initial={false} animate={{ opacity: 0 }} transition={{ duration: .18 }} />}
      <motion.div key={work.id} className="zoom-ambient" aria-hidden="true" style={{ backgroundImage: `url("${art(work.id)}")` }} initial={{ opacity: 0 }} animate={{ opacity: .42 }} transition={{ duration: .22 }} />
    </>}
    <div ref={card} tabIndex={-1} className="viewer-controls">
      <button className="icon viewer-close" aria-label="Close artwork" onClick={exit}><Icon name="close" /></button>
      <button className="viewer-prev icon" aria-label="Previous artwork" disabled={selection.index === 0} onClick={() => navigate(-1)}><Icon name="back" /></button>
      <button className="viewer-next icon" aria-label="Next artwork" disabled={viewTotal !== null && selection.index >= viewTotal - 1} onClick={() => navigate(1)}><span className="reverse"><Icon name="back" /></span></button>
      <motion.div className={'zoom-card' + (compact ? ' compact' : '')} onContextMenu={e => { e.preventDefault(); setMenu(true) }} style={{ width, height }} initial={reduced ? { x: 0, y: 0, scale: 1, opacity: 0 } : from}
        animate={exiting ? (reduced ? { x: 0, y: 0, scale: 1, opacity: 0 } : to) : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={reduced ? { duration: .12 } : { type: 'spring', stiffness: exiting ? 390 : 330, damping: 31 }}
        onAnimationComplete={() => { if (leaving.current) close() }}>
        {pass.outgoing && <motion.div key={pass.outgoing.work.id + ':' + pass.outgoing.page} className="zoom-image zoom-outgoing" aria-hidden="true" inert
          initial={false} animate={{ x: -shift, opacity: 0 }} transition={{ duration: reduced ? .12 : .18, ease: 'easeOut' }}>
          <PrintLayers key={pass.outgoing.work.id + ':' + pass.outgoing.page} work={pass.outgoing.work} page={pass.outgoing.page} image={pass.outgoing.image} settle={(id, status) => session.imageSettled(id, status)} />
        </motion.div>}
          <motion.div key={identity} className="zoom-image"
            initial={pass.outgoing ? { x: shift, opacity: reduced ? 0 : .45 } : false}
            animate={{ x: 0, opacity: 1 }}
            transition={{ duration: reduced ? .12 : .22, ease: [0.22, 1, 0.36, 1] }}>
            <PrintLayers key={work.id + ':' + page} work={work} page={page} image={image} settle={(identity, status) => session.imageSettled(identity, status)} />
          </motion.div>
        <div className="zoom-scrim">
          <h1>{work.title}</h1>
          <p className="zoom-artist">{work.artist}</p>
          {!compact && <ul className="zoom-tags" ref={tagBox} aria-label="Tags">
            {shownTags.map((tag, index) => <li key={index + ':' + tag} className="zoom-tag" title={tag}>{tag}</li>)}
            {tagFit !== null && work.tags.length > tagFit && <li className="zoom-more" title={work.tags.length - tagFit + ' more tags'} aria-label={work.tags.length - tagFit + ' more tags'}>+{work.tags.length - tagFit}</li>}
          </ul>}
          {image.status === 'error' && <p className="zoom-note" role="status">Original artwork could not load. <button onClick={() => session.retryImage()}>Retry</button></p>}
        </div>
      </motion.div>
      <div className="zoom-tools" style={{ top: Math.round((window.innerHeight + height) / 2 + 14) }}>
        <Actions work={work} page={page} run={run} labelled={labelled} />
        {work.pages > 1 && <div className="page-controls" role="group" aria-label="Pages">
          <button className="page-step" aria-label="Previous page" disabled={page === 0} onClick={() => turnPage(-1)}><span className="up"><Icon name="forward" /></span></button>
          <span className="page-count" aria-live="polite" aria-label={'Page ' + (page + 1) + ' of ' + work.pages}>{page + 1} / {work.pages}</span>
          <button className="page-step" aria-label="Next page" disabled={page === work.pages - 1} onClick={() => turnPage(1)}><span className="down"><Icon name="forward" /></span></button>
        </div>}
      </div>
    </div>
    {navigationError && <div className="error-banner" role="alert"><span>{navigationError}</span><button onClick={() => session.clearNavigationError()} aria-label="Dismiss navigation error">Dismiss</button></div>}
    {menu && <Overlay title="Artwork actions" close={closeMenu}><Actions work={work} page={page} run={run} labelled /></Overlay>}
  </motion.div>
}
