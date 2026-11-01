import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Icon } from './Icon'

export function Overlay({ title, close, children, wide = false, variant = '' }: { title: string; close: () => void; children: ReactNode; wide?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const prior = useRef(document.activeElement as HTMLElement | null)
  useLayoutEffect(() => {
    const node = ref.current!
    const focusables = () => Array.from(node.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex="0"]')).filter(e => !e.matches(':disabled') && e.getClientRects().length > 0)
    const initialField = node.querySelector<HTMLElement>('[data-initial-focus]')
    if (initialField) initialField.focus({ preventScroll: true })
    else if (variant === 'settings-panel' || variant === 'activity-panel' || variant === 'auth-panel') node.focus({ preventScroll: true })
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
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .16 }}>
      <header><h1>{title}</h1><button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
