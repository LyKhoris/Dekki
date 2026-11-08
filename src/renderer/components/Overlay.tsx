import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { Icon } from './Icon'
import { useModalFocus } from './modalFocus'

export function Overlay({ title, close, children, wide = false, variant = '' }: { title: string; close: () => void; children: ReactNode; wide?: boolean; variant?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const present = useIsPresent()
  const portrait = variant === 'new-deck-panel'
  const [ratio, setRatio] = useState(210 / 310)
  useLayoutEffect(() => {
    if (!portrait) return
    const source = document.querySelector<HTMLElement>('.add-tile')
    if (!source) return
    const measure = () => { if (source.offsetHeight) setRatio(source.offsetWidth / source.offsetHeight) }
    const observer = new ResizeObserver(measure)
    observer.observe(source)
    measure()
    return () => observer.disconnect()
  }, [portrait])
  useModalFocus(ref, { active: present, onEscape: close, navigation: 'cycle' })
  return <motion.div className="overlay" inert={!present} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={['panel', wide ? 'wide' : '', variant].filter(Boolean).join(' ')} style={portrait ? { '--new-deck-ratio': ratio } as CSSProperties : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .16 }}>
      <header>{!portrait && <h1>{title}</h1>}<button className="icon" onClick={close} aria-label={'Close ' + title}><Icon name="close" /></button></header>
      {children}
    </motion.div>
  </motion.div>
}
