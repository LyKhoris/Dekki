import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { BrowseState, BrowseSession } from '../browse'
import { art, Image } from '../components/ArtworkImage'
import { Actions } from '../components/Actions'
import { Overlay } from '../components/Overlay'
import { Icon } from '../components/Icon'
import type { Run } from '../types'

export function Viewer({ browse, session, rect, run, close, reduced, low }: { browse: BrowseState; session: BrowseSession; rect: DOMRect; run: Run; close: () => void; reduced: boolean; low: boolean }) {
  const selection = browse.selection!
  const work = selection.work
  const page = selection.page
  const image = browse.image!
  const loaded = image.status === 'loaded'
  const fullError = image.status === 'error'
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
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  const card = useRef<HTMLDivElement>(null)
  const ratio = work.width / work.height
  const width = Math.min(window.innerWidth - 96, window.innerHeight * .93 * ratio, 1800)
  const height = width / ratio
  const exit = useCallback(() => { if (!exiting) setExiting(true) }, [exiting])
  const navigate = useCallback((delta: number) => {
    if (exiting) setExiting(false)
    session.navigate(delta)
  }, [exiting, session])
  useEffect(() => { card.current?.focus() }, [])
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('.panel, input, textarea, select, [contenteditable="true"]'))) return
      if (['ArrowRight', 'l', 'ArrowLeft', 'h', 'ArrowDown', 'j', 'ArrowUp', 'k', 'Escape'].includes(e.key)) e.preventDefault()
      if (['ArrowRight', 'l'].includes(e.key)) navigate(1)
      if (['ArrowLeft', 'h'].includes(e.key)) navigate(-1)
      if (['ArrowDown', 'j'].includes(e.key)) session.detailPage(1)
      if (['ArrowUp', 'k'].includes(e.key)) session.detailPage(-1)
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
  }, [navigate, session, exit])
  const original = rect
  const anchor = document.querySelector<HTMLElement>(`[data-work="${work.id}"]`)?.getBoundingClientRect()
  const destination = anchor && anchor.top > -anchor.height && anchor.top < window.innerHeight ? anchor : null
  const from = { x: original.x + original.width / 2 - window.innerWidth / 2, y: original.y + original.height / 2 - window.innerHeight / 2, scale: original.width / width }
  const to = destination ? { x: destination.x + destination.width / 2 - window.innerWidth / 2, y: destination.y + destination.height / 2 - window.innerHeight / 2, scale: destination.width / width, opacity: 1 } : { x: 0, y: 0, scale: .98, opacity: 0 }
  return <motion.div className={'viewer' + (exiting ? ' exiting' : '')} role="dialog" aria-modal="true" aria-label={work.title} initial={{ backgroundColor: 'rgba(0,0,0,0)' }} animate={{ backgroundColor: exiting ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,.83)' }} onMouseDown={e => { if (e.target === e.currentTarget) exit() }}>
    {!low && !reduced && <div className="zoom-ambient" style={{ backgroundImage: `url("${art(work.id)}")` }} />}
    <div ref={card} tabIndex={-1} className="viewer-controls">
      <button className="icon viewer-close" aria-label="Close artwork" onClick={exit}><Icon name="close" /></button>
      <button className="viewer-prev icon" aria-label="Previous artwork" disabled={selection.index === 0} onClick={() => navigate(-1)}><Icon name="back" /></button>
      <button className="viewer-next icon" aria-label="Next artwork" disabled={viewTotal !== null && selection.index >= viewTotal - 1} onClick={() => navigate(1)}><span className="reverse"><Icon name="back" /></span></button>
      <motion.div className="zoom-card" onContextMenu={e => { e.preventDefault(); setMenu(true) }} style={{ width, height }} initial={reduced ? { opacity: 0 } : from}
        animate={exiting ? (reduced ? { opacity: 0 } : to) : { x: 0, y: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 330, damping: 31 }}
        onAnimationComplete={() => { if (exiting) close() }}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={work.id + ':' + page} className="zoom-image" initial={{ x: reduced ? 0 : direction * 70, opacity: .5 }} animate={{ x: 0, opacity: 1 }} exit={{ x: reduced ? 0 : direction * -70, opacity: 0 }} transition={{ duration: .18 }}>
            <Image id={work.id} page={page} title={work.title} />
            {!fullError && <img key={image.identity} className={'full-image ' + (loaded ? 'loaded' : '')} src={art(work.id, 'full', page)} alt="" onLoad={() => session.imageSettled(image.identity, 'loaded')} onError={() => session.imageSettled(image.identity, 'error')} />}
          </motion.div>
        </AnimatePresence>
        <div className="zoom-scrim"><h1>{work.title}</h1><p>{work.artist}</p><div className="zoom-tags">{work.tags.map(t => <span key={t}>{t}</span>)}</div></div>
      </motion.div>
      <div className="zoom-tools">{fullError && <button onClick={() => session.retryImage()}>Retry detail image</button>}<Actions work={work} page={page} run={run} labelled />
        {work.pages > 1 && <div className="page-controls"><button disabled={page === 0} onClick={() => session.detailPage(-1)}>Previous page</button><span>{page + 1} / {work.pages}</span><button disabled={page === work.pages - 1} onClick={() => session.detailPage(1)}>Next page</button></div>}
      </div>
    </div>
    {navigationError && <div className="error-banner" role="alert"><span>{navigationError}</span><button onClick={() => session.clearNavigationError()} aria-label="Dismiss navigation error">Dismiss</button></div>}
    {menu && <Overlay title="Artwork actions" close={closeMenu}><Actions work={work} page={page} run={run} labelled /></Overlay>}
  </motion.div>
}
