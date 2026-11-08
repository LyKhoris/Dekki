import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Deck } from '../../shared/contract'
import { sorts } from '../../shared/contract'
import { EdgeGroup } from '../chrome/EdgeGroup'
import { Icon } from '../components/Icon'
import { labels } from '../types'

export function DeckTools({ deck, visible, reduced, filter }: { deck: Deck; visible: boolean; reduced: boolean; filter: (value: Partial<Pick<Deck, 'sort' | 'adult' | 'kept'>>) => void }) {
  const [panel, setPanel] = useState<'sort' | 'filters' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const close = () => { setPanel(null); trigger.current?.focus() }
  useEffect(() => {
    if (!panel) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setPanel(null) }
    document.addEventListener('pointerdown', outside)
    root.current?.querySelector<HTMLElement>('.browse-popover button, .browse-popover input')?.focus()
    return () => document.removeEventListener('pointerdown', outside)
  }, [panel])
  const toggle = (next: 'sort' | 'filters', button: HTMLButtonElement) => { trigger.current = button; setPanel(p => p === next ? null : next) }
  const item = { shown: { y: 0, opacity: 1 }, hidden: { y: reduced ? 0 : 10, opacity: 0 } }
  return <EdgeGroup edge="browse" visible={visible} hold={!!panel} reduced={reduced}>
    <div ref={root} className="browse-tools" onKeyDown={e => {
      if (!panel) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return }
      const directions: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
      if (e.key in directions) {
        const items = Array.from(root.current!.querySelectorAll<HTMLElement>('.browse-popover button, .browse-popover input'))
        const index = items.indexOf(document.activeElement as HTMLElement)
        e.preventDefault(); e.stopPropagation()
        items[(index + directions[e.key] + items.length) % items.length]?.focus()
      }
    }}>
      <AnimatePresence>{panel && <motion.div key="options" id="browse-options" role="dialog" aria-label={panel === 'sort' ? 'Sort artwork' : 'Filter artwork'} className="browse-popover"
        initial={{ opacity: 0, y: reduced ? 0 : 12, scale: reduced ? 1 : .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reduced ? 0 : 8, pointerEvents: 'none' }}
        onBlur={e => { if (!root.current?.contains(e.relatedTarget)) setPanel(null) }}>
        {panel === 'sort' ? <div className="sort-options" role="group" aria-label="Sort order">{sorts.map(sort => <button key={sort} aria-pressed={deck.sort === sort} onClick={() => { filter({ sort }); close() }}><span className="sort-label">{labels[sort]}</span>{deck.sort === sort && <Icon name="check" />}</button>)}<p className="sort-note">Drag artwork to reorder in Custom.</p></div>
          : <div className="filter-options"><label><span>Include R-18</span><input type="checkbox" checked={deck.adult} onChange={e => filter({ adult: e.target.checked })} /></label><label><span>Show kept</span><input type="checkbox" checked={deck.kept} onChange={e => filter({ kept: e.target.checked })} /></label></div>}
      </motion.div>}</AnimatePresence>
      <div className="browse-triggers">
        <motion.button variants={item} className="edge-button" aria-label={'Sort artwork: ' + labels[deck.sort]} aria-haspopup="dialog" aria-expanded={panel === 'sort'} aria-controls={panel === 'sort' ? 'browse-options' : undefined} onClick={e => toggle('sort', e.currentTarget)}><Icon name="sort" /><span>{labels[deck.sort]}</span></motion.button>
        <motion.button variants={item} className="edge-button" aria-label="Filters" aria-haspopup="dialog" aria-expanded={panel === 'filters'} aria-controls={panel === 'filters' ? 'browse-options' : undefined} onClick={e => toggle('filters', e.currentTarget)}><Icon name="filters" /><span>Filters</span>{(deck.adult || deck.kept) && <span className="filter-dot" aria-label="Filters active" />}</motion.button>
      </div>
    </div>
  </EdgeGroup>
}
