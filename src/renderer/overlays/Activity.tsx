import type { Deck } from '../../shared/contract'
import { Icon } from '../components/Icon'
import { coverageOf, recoveryOf, statusOf } from '../status'
import { deckActive, type Run } from '../types'

function timeOf(value: number) {
  const date = new Date(value)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function checkedAt(value: number | null) {
  return value ? 'Checked ' + timeOf(value) : 'Not checked yet'
}

export function Activity({ decks, run, open, signIn }: { decks: Deck[]; run: Run; open: (id: string) => void; signIn: () => void }) {
  const signInNeeded = decks.filter(deck => deck.state === 'needs-login').length
  const fresh = decks.reduce((total, deck) => total + deck.newCount, 0)
  const summary = (['Collecting', 'Paused', 'Finished'] as const).map(status => {
    const count = decks.filter(deck => statusOf(deck) === status).length
    return count ? `${count} ${status.toLowerCase()}` : ''
  }).filter(Boolean).join(' · ')
  if (!decks.length) return <div className="activity-empty">
    <h2>No Decks yet</h2>
    <p>Search a tag to build your first Deck. Its collection progress appears here while it indexes.</p>
  </div>
  return <>
    {signInNeeded > 0 && <p className="activity-summary"><button onClick={signIn}>Sign in to resume collecting</button></p>}
    {(summary || fresh > 0) && <p className="activity-summary" role="status">{summary}{summary && fresh > 0 ? ' · ' : ''}{fresh > 0 ? `${fresh.toLocaleString()} new` : ''}</p>}
    <div className="activity-list">{decks.map(d => {
      const status = statusOf(d)
      const resumable = d.state === 'paused' || d.state === 'error' || (d.state === 'idle' && statusOf(d) !== 'Finished')
      const recovery = recoveryOf(d)
      return <section key={d.id} className={'activity-item status-' + status.toLowerCase()}>
        <div className="activity-copy">
          <button className="activity-deck" onClick={() => open(d.id)} aria-label={'Open ' + d.name}><span>{d.name}</span><Icon name="forward" /></button>
          <p className="activity-meta">{d.count.toLocaleString()} {d.count === 1 ? 'work' : 'works'}{d.newCount > 0 && <><span aria-hidden="true"> · </span><span className="activity-new">{d.newCount.toLocaleString()} new</span></>}</p>
          <p className="activity-time">{coverageOf(d)}</p>
          <p className="activity-time">{checkedAt(d.lastChecked)}{d.freshness === 'stale' ? ' · latest check did not finish' : d.freshness === 'checking' ? ' · checking for arrivals' : ''}</p>
        </div>
        <div className="activity-side">
          <span className="activity-status"><span className="activity-dot" aria-hidden="true" />{status}</span>
          <div className="activity-actions">
            {deckActive[d.state] && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'pause' })}>{status === 'Collecting' ? 'Pause' : 'Keep paused'}</button>}
            {resumable && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'resume' })}>{d.state === 'error' ? 'Retry' : 'Resume'}</button>}
          </div>
        </div>
        {recovery && <p className="activity-reason">{recovery}</p>}
        {d.state === 'backoff' && d.retryAt !== null && <p className="activity-retry">Next attempt no earlier than {timeOf(d.retryAt)}</p>}
      </section>
    })}</div>
  </>
}
