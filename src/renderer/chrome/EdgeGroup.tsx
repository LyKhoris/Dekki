import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'

export function EdgeGroup({ visible, hold = false, edge, reduced, children }: { visible: boolean; hold?: boolean; edge: 'back' | 'window' | 'browse' | 'activity' | 'status'; reduced: boolean; children: ReactNode }) {
  const [focused, setFocused] = useState(false)
  const shown = visible || hold || focused
  const offset = edge === 'browse' || edge === 'activity' || edge === 'status' ? 36 : -36
  return <motion.div className={'edge-group edge-' + edge} initial={false} animate={shown ? 'shown' : 'hidden'}
    variants={{
      shown: { opacity: 1, y: 0, scale: 1, transition: reduced ? { duration: .12 } : { type: 'spring', stiffness: 420, damping: 24 } },
      hidden: { opacity: 0, y: reduced ? 0 : offset, scale: reduced ? 1 : .94, transition: reduced ? { duration: .1 } : { type: 'spring', stiffness: 460, damping: 32 } }
    }}
    style={{ pointerEvents: shown ? 'auto' : 'none' }}
    onFocusCapture={() => setFocused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}>
    {children}
  </motion.div>
}
