import { motion } from 'motion/react'
import type { Deck } from '../../shared/contract'
import { Image } from '../components/ArtworkImage'
import { Icon } from '../components/Icon'
import { statusOf } from '../status'
import './home.css'

type Manage = (trigger: HTMLButtonElement, id: string, x?: number, y?: number) => void

export function DeckLibrary({ decks, managementId, manage, open, openAdd, addLabel, reduced, adding = false }: {
  decks: Deck[]; managementId: string | null; manage: Manage; open: (id: string) => void; openAdd: () => void; addLabel: string; reduced: boolean; adding?: boolean
}) {
  return <div className={'home' + (decks.length === 0 ? ' home-empty' : '')}>
    <div className="deck-row" onKeyDown={e => {
      const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'))
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (['ArrowLeft', 'h', 'ArrowRight', 'l', 'g', 'G'].includes(e.key)) {
        e.preventDefault()
        const next = e.key === 'g' ? 0 : e.key === 'G' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (['ArrowLeft', 'h'].includes(e.key) ? -1 : 1)))
        buttons[next]?.focus()
      }
    }}>{decks.map((d, index) => {
      const status = statusOf(d)
      return <motion.button key={d.id} data-deck={d.id} data-palette={d.palette || undefined} className="deck-tile" aria-label={'Open ' + d.name} aria-haspopup="menu" aria-keyshortcuts="Shift+F10" aria-expanded={managementId === d.id} onContextMenu={e => { e.preventDefault(); manage(e.currentTarget, d.id, e.clientX, e.clientY) }} onKeyDown={e => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); e.stopPropagation(); manage(e.currentTarget, d.id) }
    }} onClick={() => open(d.id)} whileHover={{ y: reduced ? 0 : -3, scale: reduced ? 1 : 1.025 }} whileTap={{ scale: reduced ? 1 : .98 }} initial={adding ? false : { opacity: 0, y: reduced ? 0 : 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .045, .3) }}>
      {d.cover && <Image id={d.cover} title="" retry={false} />}<span className={'edge-button tile-status status-' + status.toLowerCase()} role="img" aria-label={status}><span className="tile-status-label" aria-hidden="true">{status}</span><span className="state-dot" aria-hidden="true" /></span><span className="tile-name deck-caption"><span className="caption-text">{d.name}</span></span>
    </motion.button>})}<motion.button className="deck-tile add-tile" onClick={openAdd} aria-label={addLabel} whileHover={{ y: reduced ? 0 : -3, scale: reduced ? 1 : 1.025 }} whileTap={{ scale: reduced ? 1 : .98 }} initial={adding ? false : { opacity: 0, y: reduced ? 0 : 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(decks.length * .045, .3) }}>
      <span className="add-slot"><span className="add-glyph" aria-hidden="true"><Icon name="plus" /></span><span className="add-label">New Deck</span></span>
    </motion.button></div>
    {decks.length === 0 && <div className="first-deck"><p>Search a tag to build your first Deck.</p></div>}
  </div>
}

export function SignedOut({ signingIn, signIn, openSettings }: { signingIn: boolean; signIn: () => void; openSettings: () => void }) {
  return <div className="home">
    <div className="signed-out">
      <h1>Sign in to Pixiv</h1>
      <p>Dekki needs your Pixiv account to search tags and build Decks.</p>
      <button className="primary" disabled={signingIn} onClick={signIn}>{signingIn ? 'Opening Pixiv…' : 'Sign in to Pixiv'}</button>
      <button className="text-button" onClick={openSettings}>Trouble signing in?</button>
    </div>
  </div>
}
