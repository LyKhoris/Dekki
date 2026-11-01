import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Deck } from '../../shared/contract'
import { statusOf } from '../status'
import type { VisitAnnouncement } from '../types'

export function StatusChip({ deck, announcement, reduced, hidden, showActivity }: { deck: Deck; announcement: VisitAnnouncement | null; reduced: boolean; hidden: boolean; showActivity: () => void }) {
  const [announce, setAnnounce] = useState(false)
  const status = statusOf(deck)
  useEffect(() => {
    setAnnounce(!!announcement?.count)
    if (!announcement?.count) return
    const timer = setTimeout(() => setAnnounce(false), 2800)
    return () => clearTimeout(timer)
  }, [announcement])
  const label = announce && announcement ? `${announcement.count.toLocaleString()} new` : status
  return <motion.button type="button" hidden={hidden || (!announce && status === 'Finished')} className={'status-chip status-' + status.toLowerCase().replace(' ', '-')} aria-label={label + ' · Open Activity'} aria-live="polite" aria-atomic="true" onClick={showActivity}
    initial={{ opacity: 0, y: reduced ? 0 : -24, scale: reduced ? 1 : .9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
    <span className="state-dot" aria-hidden="true" /><AnimatePresence mode="wait" initial={false}><motion.span key={label} initial={{ opacity: 0, y: reduced ? 0 : -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : 5 }} transition={{ duration: .18 }}>{label}</motion.span></AnimatePresence>
  </motion.button>
}
