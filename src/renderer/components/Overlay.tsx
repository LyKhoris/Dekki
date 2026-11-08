import { useRef, type ReactNode } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { Icon } from './Icon'
import { useModalFocus } from './modalFocus'

export function Overlay({ title, close, children, wide = false, variant = '', returnFocus }: { title: string; close: () => void; children: ReactNode; wide?: boolean; variant?: string; returnFocus?: () => HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const present = useIsPresent()
  useModalFocus(ref, { active: present, onEscape: close, navigation: 'cycle', restoreFocus: returnFocus })
  return <motion.div className="overlay" inert={!present} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .16 }}>
      <header><h1>{title}</h1><button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
