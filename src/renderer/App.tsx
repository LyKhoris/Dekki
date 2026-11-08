import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, MotionConfig } from 'motion/react'
import type { Deck } from '../shared/contract'
import { DeckManagement, type DeckMenuTarget } from './DeckManagement'
import { createBrowseSession } from './browse'
import { createLibrarySynchronization } from './library'
import { useArtworkTheme } from './theme'
import { statusOf } from './status'
import { ArtworkImage } from './components/ArtworkImage'
import { Icon } from './components/Icon'
import { Overlay } from './components/Overlay'
import { Toast } from './components/Toast'
import { EdgeGroup } from './chrome/EdgeGroup'
import { DeckLibrary, SignedOut } from './home/Home'
import { Grid } from './deck/Grid'
import { DeckTools } from './deck/DeckTools'
import { StatusChip } from './deck/StatusChip'
import { Viewer } from './viewer/Viewer'
import { Search } from './overlays/Search'
import { NewDeck } from './overlays/NewDeck'
import { Settings } from './overlays/Settings'
import { Activity } from './overlays/Activity'
import { Help, COMMAND_KEYS } from './overlays/Help'
import { Palette, type Command } from './overlays/Palette'
import { AuthPrompt, LoginErrorPrompt, SearchSignedOut } from './overlays/Prompts'
import type { Run } from './types'

type OverlayName = 'search' | 'settings' | 'help' | 'palette' | 'activity' | 'login-error' | 'auth'

function App() {
  const session = useMemo(() => createBrowseSession({
    page: request => window.dekki.command({ op: 'works', ...request })
  }), [])
  const library = useMemo(() => createLibrarySynchronization(window.dekki, session), [session])
  const { snapshot: state, loaded, status: libraryStatus, error: libraryError, visitAnnouncement } = useSyncExternalStore(library.subscribe, library.getState, library.getState)
  const refresh = library.refresh
  const browse = useSyncExternalStore(session.subscribe, session.getState, session.getState)
  const selected = browse.selection
  const [detailRect, setDetailRect] = useState<DOMRect | null>(null)
  const [presentation, setPresentation] = useState<{ kind: OverlayName; key: number; returnToAdd: boolean } | null>(null)
  const currentPresentation = useRef(presentation)
  const activeApplication = useRef(true)
  const presentationSequence = useRef(0)
  const overlay = presentation?.kind ?? null
  const setOverlay = useCallback((kind: OverlayName | null) => {
    const previous = currentPresentation.current
    // Generic replacements normally retain their original trigger. A chain
    // replacing New Deck must land on its surviving source, not a retired input.
    // Rights may already be revoked while focus still belongs to its return.
    const returningFromAdd = !previous && document.activeElement?.closest('[role="dialog"][aria-label="New Deck"]')
    const next = kind ? { kind, key: ++presentationSequence.current, returnToAdd: kind !== 'search' && (previous?.kind === 'search' || !!previous?.returnToAdd || !!returningFromAdd) } : null
    // Revoke ownership in the dismiss/replace action, before presence retains
    // the old editor for exit (or React commits the new presentation).
    currentPresentation.current = next
    setPresentation(next)
  }, [])
  useEffect(() => {
    activeApplication.current = true
    return () => { currentPresentation.current = null; activeApplication.current = false }
  }, [])
  const [management, setManagement] = useState<DeckMenuTarget | null>(null)
  const closeManagement = useCallback(() => setManagement(null), [])
  const manage = (trigger: HTMLButtonElement, id: string, x?: number, y?: number) => {
    trigger.focus({ preventScroll: true })
    const rect = trigger.getBoundingClientRect()
    setManagement({ id, trigger, x: x ?? rect.left + 16, y: y ?? rect.top + 16 })
  }
  const [loginError, setLoginError] = useState('')
  const [error, setError] = useState('')
  const [dismissedDeckFailure, setDismissedDeckFailure] = useState('')
  const [toast, setToast] = useState('')
  const [entryRect, setEntryRect] = useState<DOMRect | null>(null)
  const [completion, setCompletion] = useState(false)
  const previousStatus = useRef<{ id: string; status: string } | null>(null)
  const authEpisode = useRef(false)
  const [edges, setEdges] = useState({ back: false, window: false, browse: false, activity: false, status: false })
  const [peek, setPeek] = useState(false)
  const [paletteText, setPaletteText] = useState('')
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setSystemReduced(preference.matches)
    preference.addEventListener('change', update)
    update()
    return () => preference.removeEventListener('change', update)
  }, [])
  const reduced = !!systemReduced || state.preferences.reducedMotion
  const low = state.preferences.effects === 'low' || (state.preferences.effects === 'auto' && navigator.hardwareConcurrency <= 4)
  const deck = browse.deck
  const signedIn = state.session === 'Signed in'
  const canBrowse = signedIn || browse.decks.length > 0
  const theme = useArtworkTheme(deck, selected?.work || null, browse.decks, browse.pages, low)
  const authRequired = browse.decks.some(d => d.failure === 'auth')
  const deckFailure = deck?.reason && (deck.failure || deck.state === 'error' || deck.state === 'needs-login') ? JSON.stringify([deck.id, deck.state, deck.reason]) : ''
  const deckError = deckFailure && deckFailure !== dismissedDeckFailure ? deck!.reason : ''
  const visibleError = error || libraryError || deckError
  const dismissError = () => { if (error) setError(''); else if (libraryError) library.dismissError(); else setDismissedDeckFailure(deckFailure) }
  const run = useCallback<Run>(async command => {
    try {
      const result = await library.command(command)
      if (command.op === 'copy') setToast('Link copied')
      return result
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); return null }
  }, [library])
  const [signingIn, setSigningIn] = useState(false)
  const loginPending = useRef(false)
  const signIn = useCallback(async (browser = false) => {
    if (loginPending.current) return
    loginPending.current = true
    setSigningIn(true)
    try { await run({ op: 'login', browser }) } finally { loginPending.current = false; setSigningIn(false) }
  }, [run])
  const closeOverlay = useCallback(() => setOverlay(null), [])
  const closeViewer = useCallback(() => { session.closeDetail(); setDetailRect(null) }, [session])
  const open = useCallback((id: string) => {
    setEntryRect(document.querySelector<HTMLElement>(`[data-deck="${id}"]`)?.getBoundingClientRect() || null)
    setOverlay(null); setDetailRect(null); setPeek(false)
    void library.open(id).catch(e => setError(String(e instanceof Error ? e.message : e)))
  }, [library])
  const openSearch = useCallback(() => {
    library.home()
    setDetailRect(null)
    setPeek(false)
    setOverlay('search')
  }, [library, setOverlay])
  const submitSearch = async (tags: string[]): Promise<string | null> => {
    const origin = presentation
    if (!origin || origin.kind !== 'search' || currentPresentation.current !== origin) return null
    try {
      // This command owns successful library synchronization even if the
      // originating editor is dismissed. It is never canceled or replayed.
      const result = await library.command({ op: 'search', tags })
      if (currentPresentation.current === origin) open(result.deck)
    } catch (error) {
      if (!activeApplication.current) return null
      if (currentPresentation.current === origin) return error instanceof Error ? error.message : String(error)
      setToast('Could not create Deck. Try again.')
    }
    return null
  }
  useEffect(() => {
    const disconnect = library.connect({ error: setError, loginError: message => { setLoginError(message); setOverlay('login-error') } })
    let peekTimer: ReturnType<typeof setTimeout> | undefined
    const reveal = () => { clearTimeout(peekTimer); setPeek(true); peekTimer = setTimeout(() => setPeek(false), 2200) }
    const hide = () => { clearTimeout(peekTimer); setPeek(false); setEdges({ back: false, window: false, browse: false, activity: false, status: false }) }
    document.addEventListener('dekki-hide', hide)
    document.addEventListener('dekki-reveal', reveal)
    return () => { disconnect(); clearTimeout(peekTimer); document.removeEventListener('dekki-reveal', reveal); document.removeEventListener('dekki-hide', hide) }
  }, [library])
  // Deck failures belong to the affected view and disappear on recovery. Keep
  // operation failures separate so a snapshot cannot erase a failed native save.
  useEffect(() => { setDismissedDeckFailure('') }, [deckFailure])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2400); return () => clearTimeout(t) }, [toast])
  useEffect(() => { document.title = deck ? `${deck.name} — Dekki` : 'Dekki' }, [deck?.name])
  useEffect(() => {
    if (!authRequired) { authEpisode.current = false; return }
    if (!authEpisode.current) { authEpisode.current = true; setOverlay('auth') }
  }, [authRequired])
  useEffect(() => {
    const status = deck ? statusOf(deck) : ''
    const previous = previousStatus.current
    previousStatus.current = deck ? { id: deck.id, status } : null
    setCompletion(false)
    if (!deck || previous?.id !== deck.id || previous.status === 'Finished' || status !== 'Finished') return
    setCompletion(true)
    const timer = setTimeout(() => setCompletion(false), 1400)
    return () => clearTimeout(timer)
  }, [deck?.id, deck?.state, deck?.completeness, deck?.freshness])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || management) return
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || (e.target as HTMLElement)?.isContentEditable
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.isComposing && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (overlay !== 'palette') { setPaletteText(''); setOverlay('palette') }
        return
      }
      if (typing || overlay || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') { e.preventDefault(); if (signedIn) openSearch(); return }
      if (e.key === '?') { e.preventDefault(); setOverlay('help'); return }
      if (selected) return
      if (e.key === 'Escape' || e.key === 'H') library.home()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [overlay, selected, library, signedIn, management, openSearch])
  const filter = (value: Partial<Pick<Deck, 'sort' | 'adult' | 'kept'>>) => { if (deck) void run({ op: 'filters', deck: deck.id, sort: deck.sort, adult: deck.adult, kept: deck.kept, ...value }) }
  const actionWork = selected?.work || browse.focusedWork
  const commands: Command[] = [
    { id: 'new', group: 'Navigation', label: 'Build a new Deck', keywords: 'search tags create add', shortcut: COMMAND_KEYS.search, unavailable: signedIn ? undefined : 'Sign in through Settings first', action: openSearch },
    { id: 'home', group: 'Navigation', label: 'Go Home', keywords: 'library back', shortcut: COMMAND_KEYS.home, action: () => { setOverlay(null); library.home() } },
    { id: 'settings', group: 'Navigation', label: 'Settings & Pixiv sign-in', keywords: 'preferences account login cache effects', action: () => setOverlay('settings') },
    { id: 'activity', group: 'Navigation', label: 'Activity', keywords: 'indexing progress pause resume retry status', action: () => setOverlay('activity') },
    { id: 'help', group: 'Navigation', label: 'Keyboard shortcuts', keywords: 'help keys guide', shortcut: COMMAND_KEYS.help, action: () => setOverlay('help') },
    ...browse.decks.map(d => ({ id: 'deck-' + d.id, group: 'Decks' as const, label: 'Open ' + d.name, keywords: d.tags.join(' '), action: () => open(d.id) })),
    { id: 'keep', group: 'Artwork', label: actionWork?.kept ? 'Unkeep artwork' : 'Keep artwork', keywords: 'favorite star', unavailable: actionWork ? undefined : 'Focus a card or open artwork first', action: () => { if (actionWork) void run({ op: 'keep', work: actionWork.id, value: !actionWork.kept }); setOverlay(null) } },
    ...(['external', 'copy', 'save'] as const).map((op, i) => ({
      id: op, group: 'Artwork' as const,
      label: ['Open artwork on Pixiv', 'Copy artwork link', 'Save original artwork'][i],
      keywords: ['browser website', 'clipboard url', 'download file'][i],
      unavailable: actionWork ? undefined : 'Focus a card or open artwork first',
      action: () => { if (actionWork) void (op === 'save' ? run({ op: 'save', work: actionWork.id, page: selected?.page || 0 }) : run({ op, work: actionWork.id })); setOverlay(null) }
    }))
  ]
  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'} transition={{ type: 'spring', stiffness: 350, damping: 28 }}>
    <main className={[low ? 'low-effects' : '', reduced ? 'reduced-motion' : '', theme.scrolling ? 'scrolling' : '', completion ? 'completion-bloom' : ''].filter(Boolean).join(' ')} style={theme.style} onPointerMove={e => {
      const next = { status: e.clientY > window.innerHeight - 110 && e.clientX > window.innerWidth - 230, back: e.clientY < 100 && e.clientX < 140, window: e.clientY < 80 && e.clientX > window.innerWidth - 190, browse: e.clientY > window.innerHeight - 110 && e.clientX < 300, activity: !deck && e.clientY > window.innerHeight - 110 && Math.abs(e.clientX - window.innerWidth / 2) < 170 }
      setEdges(old => Object.keys(next).every(k => next[k as keyof typeof next] === old[k as keyof typeof old]) ? old : next)
    }} onPointerLeave={() => setEdges({ back: false, window: false, browse: false, activity: false, status: false })}>
      <div className="ambient" aria-hidden="true" />
      <div className="window-drag" />
      <EdgeGroup edge="window" visible={edges.window} reduced={reduced}>
        <div className="window-controls">{(['minimize', 'maximize', 'close'] as const).map(action => <button key={action} className="icon" aria-label={action + ' window'} onClick={() => void run({ op: 'window', action })}><Icon name={action} /></button>)}</div>
      </EdgeGroup>
      {!selected && <EdgeGroup edge={deck ? 'back' : 'browse'} visible={deck ? edges.back || peek : edges.browse} reduced={reduced}>
        {deck ? <button className="icon edge-button" aria-label="Go Home" onClick={() => { library.home(); setPeek(false) }}><Icon name="back" /></button>
          : <button className="icon edge-button" aria-label="Settings" onClick={() => setOverlay('settings')}><Icon name="settings" /></button>}
      </EdgeGroup>}
      {!selected && !deck && browse.decks.length > 0 && <EdgeGroup edge="activity" visible={edges.activity} reduced={reduced}>
        <button className="edge-button" onClick={() => setOverlay('activity')}><span className="state-dot" aria-hidden="true" />Activity</button>
      </EdgeGroup>}
      {!loaded ? <div className="empty" role="status"><p>{libraryStatus === 'loading' ? 'Starting library…' : 'Could not load your library.'}</p>{libraryStatus === 'error' && <><p>Your saved data has not been changed.</p><button onClick={() => { void refresh() }}>Try again</button></>}</div> : deck ? <>
        <Grid key={deck.id} deck={deck} browse={browse} session={session} run={run} reduced={reduced} completion={completion} entryRect={entryRect} open={(work, index, rect) => { setDetailRect(rect); session.openDetail(work, index) }} />
        {!selected && <DeckTools key={'tools-' + deck.id} deck={deck} visible={edges.browse || peek} reduced={reduced} filter={filter} />}
      </> : canBrowse ? <DeckLibrary decks={browse.decks} managementId={management?.id ?? null} manage={manage} open={open} openAdd={() => signedIn ? openSearch() : void signIn()} addLabel={signedIn ? 'Build a new Deck' : 'Sign in to build a Deck'} reduced={reduced} adding={overlay === 'search'} />
        : <SignedOut signingIn={signingIn} signIn={() => void signIn()} openSettings={() => setOverlay('settings')} />}
      {deck && <EdgeGroup edge="status" visible={!selected && (edges.status || peek)} reduced={reduced}><StatusChip key={deck.id} deck={deck} announcement={visitAnnouncement} reduced={reduced} hidden={!!selected} showActivity={() => setOverlay('activity')} /></EdgeGroup>}

      <AnimatePresence>{selected && detailRect && <Viewer key={selected.instance} browse={browse} session={session} rect={detailRect} run={run} close={closeViewer} reduced={reduced} low={low} />}</AnimatePresence>
      <NewDeck open={overlay === 'search' && signedIn} returning={!overlay && !deck} reduced={reduced} close={closeOverlay}>
        {overlay === 'search' && signedIn && <Search key={presentation!.key} submit={submitSearch} />}
      </NewDeck>
      <AnimatePresence>{overlay && !(overlay === 'search' && signedIn) && <Overlay title={{ search: 'New Deck', settings: 'Settings', help: 'Keyboard shortcuts', palette: 'Jump to…', activity: 'Activity', 'login-error': 'Couldn’t open Pixiv', auth: 'Sign in to continue' }[overlay]} close={closeOverlay} returnFocus={presentation?.returnToAdd ? () => document.querySelector<HTMLElement>('.add-tile') : undefined} variant={overlay === 'settings' ? 'settings-panel' : overlay === 'activity' ? 'activity-panel' : overlay === 'auth' ? 'auth-panel' : ''}>
        {overlay === 'auth' && <AuthPrompt signIn={() => { setOverlay(null); void signIn() }} browseOffline={closeOverlay} />}
        {overlay === 'login-error' && <LoginErrorPrompt message={loginError} retry={() => { setOverlay(null); void signIn() }} close={closeOverlay} />}
        {overlay === 'search' && <SearchSignedOut signIn={() => { setOverlay(null); void signIn() }} />}
        {overlay === 'activity' && <Activity decks={browse.decks} run={run} open={open} signIn={() => void signIn()} />}
        {overlay === 'settings' && <Settings state={state} run={run} />}
        {overlay === 'help' && <Help />}
        {overlay === 'palette' && <Palette text={paletteText} setText={setPaletteText} commands={commands} />}
      </Overlay>}</AnimatePresence>
      {management && !deck && browse.decks.some(d => d.id === management.id) && <DeckManagement key={management.id} deck={browse.decks.find(d => d.id === management.id)!} target={management} close={closeManagement} command={library.command} report={setError} image={id => <ArtworkImage id={id} retry={false} />} />}
      {authRequired && overlay !== 'auth' && overlay !== 'activity' && <div className="auth-banner" role="status"><span>Sign in to resume collecting. Indexed works and available cached images remain browsable.</span><button disabled={signingIn} onClick={() => void signIn()}>{signingIn ? 'Opening Pixiv…' : 'Sign in'}</button><button onClick={() => setOverlay('activity')}>Activity</button></div>}
      {visibleError && !(authRequired && !error && !libraryError) && <div className="error-banner" role="alert"><span>{visibleError.replace(/^Error invoking remote method '[^']+': Error: /, '')}</span>{libraryStatus === 'error' && loaded && <button onClick={() => { void refresh() }}>Retry library</button>}{!error && !libraryError && deckError && <button onClick={() => { dismissError(); setOverlay('activity') }}>Activity</button>}<button onClick={dismissError} aria-label="Dismiss error"><Icon name="close" /></button></div>}
      <Toast message={toast} />
    </main>
  </MotionConfig>
}
export default App
