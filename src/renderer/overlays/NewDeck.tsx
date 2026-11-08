import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { useModalFocus } from '../components/modalFocus'

// One retained surface owns the travel, source slot and modal lifetime. The
// application owns submission rights; the keyed editor owns only its draft.
export function NewDeck({ open, returning, reduced, close, children }: {
  open: boolean; returning: boolean; reduced: boolean; close: () => void; children: ReactNode
}) {
  const [retained, retain] = useState(false)
  useLayoutEffect(() => { if (open) retain(true) }, [open])
  return open || retained ? <NewDeckSurface open={open} returning={returning} reduced={reduced} close={close} finish={() => retain(false)}>{children}</NewDeckSurface> : null
}

function NewDeckSurface({ open, returning, reduced, close, finish, children }: {
  open: boolean; returning: boolean; reduced: boolean; close: () => void; finish: () => void; children: ReactNode
}) {
  const [ratio, setRatio] = useState(210 / 310)
  const panel = useRef<HTMLDivElement>(null)
  const content = useRef(children)
  const flight = useRef<Animation | null>(null)
  const started = useRef(false)
  const complete = useRef(finish)
  complete.current = finish
  if (open) content.current = children
  useModalFocus(panel, {
    onEscape: close,
    navigation: 'cycle',
    restoreFocus: returning ? () => document.querySelector<HTMLElement>('.add-tile') : false
  })
  useLayoutEffect(() => {
    const node = panel.current
    const source = document.querySelector<HTMLElement>('.add-tile')
    if (!node || !source) { if (!open) complete.current(); return }
    if (open) source.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    let stopped = false
    const move = () => {
      const current = node.getBoundingClientRect()
      flight.current?.cancel()
      flight.current = null
      const slot = source.getBoundingClientRect()
      const proportion = source.offsetWidth / source.offsetHeight
      setRatio(proportion)
      node.style.setProperty('--new-deck-ratio', String(proportion))
      node.style.transform = 'none'
      const center = node.getBoundingClientRect()
      const at = (rect: DOMRect) => `translate(${rect.x - center.x}px, ${rect.y - center.y}px) scale(${rect.width / center.width})`
      const start = started.current ? current : slot
      started.current = true
      const target = open ? 'none' : at(slot)
      const done = () => {
        flight.current = null
        if (!stopped && !open) complete.current()
      }
      node.style.transform = target
      if (reduced || !open && !returning) { done(); return }
      const animation = node.animate([
        { transform: at(start), borderRadius: `${16 * center.width / start.width}px` },
        { transform: target, borderRadius: `${open ? 16 : 16 * center.width / slot.width}px` }
      ], { duration: 330, easing: 'cubic-bezier(.22,.68,0,1)' })
      flight.current = animation
      animation.onfinish = done
    }
    move()
    source.style.visibility = 'hidden'
    const resize = new ResizeObserver(move)
    resize.observe(source)
    window.addEventListener('resize', move)
    return () => {
      stopped = true
      resize.disconnect()
      window.removeEventListener('resize', move)
      // Keep the current painted geometry for interruption/reversal.
      if (flight.current) {
        node.style.transform = getComputedStyle(node).transform
        flight.current.cancel()
        flight.current = null
      }
      source.style.visibility = ''
    }
  }, [open, returning, reduced])
  return <div className="overlay new-deck-overlay" onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="New Deck" className="panel new-deck-panel" style={{ '--new-deck-ratio': ratio } as CSSProperties}>
      <header inert={!open}><button className="icon" onClick={close} aria-label="Close New Deck"><Icon name="close" /></button></header>
      <div className="new-deck-content" inert={!open}>{content.current}</div>
    </div>
  </div>
}
