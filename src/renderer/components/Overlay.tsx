import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { Icon } from './Icon'

// Only the most recently opened panel owns keyboard and focus containment.
const panels: HTMLElement[] = []

export function Overlay({ title, close, children, wide = false, variant = '' }: { title: string; close: () => void; children: ReactNode; wide?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const present = useIsPresent()
  const onClose = useRef(close)
  onClose.current = close
  const prior = useRef(document.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    const node = ref.current!
    if (!present) return
    panels.push(node)
    // Isolate sibling branches, never an ancestor of the active dialog. This
    // also covers an Artwork actions panel mounted inside the viewer.
    const isolated: { element: HTMLElement; inert: boolean }[] = []
    let branch: HTMLElement = node
    while (branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling !== branch && sibling instanceof HTMLElement) {
          isolated.push({ element: sibling, inert: sibling.inert })
          sibling.inert = true
        }
      }
      branch = branch.parentElement
    }
    const top = () => panels.at(-1) === node
    const focusables = () => Array.from(node.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]')).filter(e => e.tabIndex >= 0 && !e.matches(':disabled') && !e.closest('[inert], [hidden], [aria-hidden="true"]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')
    const focusInitial = () => {
      const field = node.querySelector<HTMLElement>('[data-initial-focus]')
      if (field && focusables().includes(field)) field.focus({ preventScroll: true })
      else node.focus({ preventScroll: true })
    }
    focusInitial()
    const contain = (e: FocusEvent) => { if (top() && !node.contains(e.target as Node)) focusInitial() }
    document.addEventListener('focusin', contain)
    const trap = (e: KeyboardEvent) => {
      if (!top() || e.defaultPrevented || e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose.current(); return }
      const typing = e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)
      const direction: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key in direction) {
        const items = focusables(), index = items.indexOf(document.activeElement as HTMLElement)
        e.preventDefault(); e.stopPropagation(); items[(index + direction[e.key] + items.length) % items.length]?.focus()
      }
      if (e.key === 'Tab') {
        const items = focusables(), index = items.indexOf(document.activeElement as HTMLElement)
        if (!items.length) { e.preventDefault(); node.focus(); return }
        if (e.shiftKey && index <= 0) { e.preventDefault(); items.at(-1)?.focus() }
        else if (!e.shiftKey && (index < 0 || index === items.length - 1)) { e.preventDefault(); items[0]?.focus() }
      }
    }
    node.addEventListener('keydown', trap)
    return () => {
      node.removeEventListener('keydown', trap)
      document.removeEventListener('focusin', contain)
      panels.splice(panels.indexOf(node), 1)
      for (const { element, inert } of isolated) element.inert = inert
      if (prior.current?.isConnected && !prior.current.closest('[inert], [hidden]')) prior.current.focus({ preventScroll: true })
    }
  }, [present, title, variant])
  return <motion.div className="overlay" inert={!present} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .16 }}>
      <header><h1>{title}</h1><button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
