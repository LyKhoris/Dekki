import type { Deck } from '../../shared/contract'
import { Icon } from '../components/Icon'
import { statusOf } from '../status'
import { deckActive, type Run } from '../types'

export function Activity({ decks, run, open, signIn }: { decks: Deck[]; run: Run; open: (id: string) => void; signIn: () => void }) {
  return <div className="activity-list">{!decks.length && <p className="muted">Your Decks will appear here as they build.</p>}{decks.map(d => {
    const active = deckActive[d.state]
    const status = statusOf(d)
    return <section key={d.id}>
      <div className="activity-summary"><button className="activity-deck" onClick={() => open(d.id)}>{d.name}<Icon name="forward" /></button><p>{d.count.toLocaleString()} works{d.newCount > 0 && <span>{d.newCount.toLocaleString()} new</span>}</p><p className="activity-checked">{d.lastChecked ? 'Last checked ' + new Date(d.lastChecked).toLocaleString() : 'Not checked yet'}</p></div>
      <div className="activity-state"><span className={'activity-status ' + (active ? 'working' : '')}>{status}</span>
        {active && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'pause' })}>Pause</button>}
        {(d.state === 'paused' || d.state === 'error' || (d.state === 'idle' && status !== 'Finished')) && <button onClick={() => void run({ op: 'job', deck: d.id, action: 'resume' })}>Resume</button>}
        {d.state === 'needs-login' && <button onClick={signIn}>Sign in</button>}
      </div>
      {d.reason && <p className="activity-reason">{d.reason}</p>}
      {d.retryAt && <p className="activity-reason">Retrying after {new Date(d.retryAt).toLocaleTimeString()}</p>}
    </section>
  })}</div>
}
