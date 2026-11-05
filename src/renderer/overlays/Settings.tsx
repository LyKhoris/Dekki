import { useEffect, useRef, useState } from 'react'
import type { Preferences, Snapshot, Sort } from '../../shared/contract'
import { sorts } from '../../shared/contract'
import type { Run } from '../types'
import { labels } from '../types'

export function Settings({ state, run }: { state: Snapshot; run: Run }) {
  const [code, setCode] = useState('')
  const [fallback, setFallback] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [cacheInput, setCacheInput] = useState(String(state.preferences.cacheGiB))
  const p = state.preferences
  const connected = state.session === 'Signed in'
  // A preference write reaches the library in about a second. The controls keep
  // the chosen value meanwhile instead of snapping back to the stored one.
  const [shown, setShown] = useState(p)
  const pending = useRef(0)
  const preference = (value: Partial<Preferences>) => {
    const next = { ...shown, ...value }
    setShown(next)
    pending.current++
    void run({ op: 'preferences', value: next }).then(result => {
      pending.current--
      if (!result) { setShown(p); setCacheInput(String(p.cacheGiB)) }
    })
  }
  useEffect(() => {
    if (!pending.current) setShown(prev => prev.cacheGiB === p.cacheGiB && prev.effects === p.effects && prev.reducedMotion === p.reducedMotion && prev.defaultSort === p.defaultSort ? prev : p)
  }, [p.cacheGiB, p.effects, p.reducedMotion, p.defaultSort])
  useEffect(() => setCacheInput(String(p.cacheGiB)), [p.cacheGiB])
  const signIn = async (browser = false) => {
    setSigningIn(true)
    try { await run({ op: 'login', browser }) } finally { setSigningIn(false) }
  }
  const commitCache = () => {
    const value = Number(cacheInput)
    if (Number.isFinite(value) && value >= .1 && value <= 1024) { setCacheInput(String(value)); preference({ cacheGiB: value }) }
    else setCacheInput(String(p.cacheGiB))
  }
  return <div className="settings">
    <section className="settings-section account-section" aria-labelledby="account-heading">
      <h2 id="account-heading">Account</h2>
      <div className="setting-row account-row">
        <div className="setting-copy">
          <span className="setting-label">Pixiv</span>
          <p>{connected ? 'Signed in' : state.session}</p>
        </div>
        <div className="setting-control">{connected ? <button className="setting-action" onClick={() => void run({ op: 'logout' })}>Sign out</button>
          : <button className="setting-action primary" disabled={signingIn} onClick={() => void signIn()}>{signingIn ? 'Opening Pixiv…' : 'Sign in to Pixiv'}</button>}</div>
        {!connected && <button type="button" className="quiet-link" aria-expanded={fallback} aria-controls="signin-fallback" onClick={() => setFallback(!fallback)}>{fallback ? 'Hide sign-in help' : 'Trouble signing in?'}</button>}
      </div>
      {fallback && !connected && <div className="fallback" id="signin-fallback">
        <p>If the sign-in window isn’t working, sign in through your browser instead.</p>
        <div className="fallback-actions">
          <button disabled={signingIn} onClick={() => void signIn(true)}>{signingIn ? 'Opening browser…' : 'Sign in with your browser'}</button>
        </div>
        <details><summary>Finish browser sign-in</summary><p>Open your browser’s Developer Tools and select Network before signing in. Find the Pixiv callback request after login, then paste its URL or code here within 30 seconds.</p>
          <form onSubmit={e => { e.preventDefault(); void run({ op: 'login-code', code }).then(() => setCode('')) }}><input aria-label="Pixiv callback URL or code" value={code} onChange={e => setCode(e.target.value)} placeholder="Paste the sign-in code" autoComplete="off" /><button disabled={!code.trim()}>Finish sign-in</button></form>
        </details>
      </div>}
    </section>
    <section className="settings-section" aria-labelledby="browsing-heading">
      <h2 id="browsing-heading">Browsing</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="default-sort">Default sort</label><p>How new Decks arrange their artwork.</p></div>
        <div className="setting-control"><select id="default-sort" value={shown.defaultSort} onChange={e => preference({ defaultSort: e.target.value as Sort })}>{sorts.map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></div>
      </div>
    </section>
    <section className="settings-section" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading">Motion & effects</h2>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="visual-effects">Visual effects</label><p>Automatic balances effects and performance.</p></div>
        <div className="setting-control"><select id="visual-effects" value={shown.effects} onChange={e => preference({ effects: e.target.value as Preferences['effects'] })}><option value="auto">Automatic</option><option value="low">Low effects</option><option value="full">Full effects</option></select></div>
      </div>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="reduced-motion">Reduce motion</label><p>Less movement when opening and browsing artwork.</p></div>
        <div className="setting-control"><input id="reduced-motion" className="setting-switch" type="checkbox" role="switch" checked={shown.reducedMotion} onChange={e => preference({ reducedMotion: e.target.checked })} /></div>
      </div>
    </section>
    <details className="settings-section advanced-settings">
      <summary>Advanced settings</summary>
      <div className="setting-row">
        <div className="setting-copy"><label htmlFor="cache-size">Image cache</label><p>How much space to use for saved images. Older images are cleared automatically.</p></div>
        <div className="setting-control"><div className="unit-input"><input id="cache-size" type="number" inputMode="decimal" min=".1" max="1024" step=".1" value={cacheInput} onChange={e => setCacheInput(e.target.value)} onBlur={commitCache} onKeyDown={e => { if (!e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && e.key === 'Enter') e.currentTarget.blur() }} /><span>GiB</span></div></div>
      </div>
      <p className="storage-note">Available cached images can be browsed offline. Kept artwork is protected from cache eviction, even above this limit. Uncached images still need a connection.</p>
    </details>
  </div>
}
