import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react'

type Landing = () => HTMLElement | null
interface ModalOptions {
  active?: boolean
  initialFocus?: Landing
  // BrowseSession owns the Viewer→grid return, so Viewer opts out. Other
  // dialogs restore their captured trigger, or resolve a surviving replacement.
  restoreFocus?: false | Landing
  onEscape: () => void
  navigation?: 'cycle' | 'menu'
  onKeyDown?: (event: KeyboardEvent) => void
}
interface Owner {
  node: HTMLElement
  options: () => ModalOptions
  prior: HTMLElement | null
}

const owners: Owner[] = []
const surfaceListeners = new Set<() => void>()
const isolated = new Map<HTMLElement, boolean>()
let observer: MutationObserver | null = null

const usable = (element: HTMLElement) => element.isConnected && !element.matches(':disabled') && !element.closest('[inert], [hidden], [aria-hidden="true"]') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'
const focusables = (node: HTMLElement, menu = false) => Array.from(node.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]')).filter(element => (menu ? element.matches('[role="menuitem"]') : element.tabIndex >= 0) && usable(element))
const activeOwner = () => {
  // Descendants win even when React mounts their layout effects before their
  // parent. Unrelated surfaces retain most-recent-activation precedence.
  return owners.filter(owner => owner.node.isConnected).reduce<Owner | undefined>((top, owner) => top && owner.node.contains(top.node) ? top : owner, undefined)
}
const surface = () => activeOwner()?.node ?? null
const subscribeSurface = (listener: () => void) => {
  surfaceListeners.add(listener)
  return () => { surfaceListeners.delete(listener) }
}
// Status announcements must follow the same active modal as focus/isolation,
// including nested surfaces and replacements; callers need no ownership policy.
export const useModalSurface = () => useSyncExternalStore(subscribeSurface, surface)
const focus = (element: HTMLElement | null | undefined) => {
  if (!element || !usable(element)) return false
  element.focus({ preventScroll: true })
  return document.activeElement === element
}
const enter = (owner: Owner) => {
  const options = owner.options()
  const initial = options.initialFocus?.() ?? owner.node.querySelector<HTMLElement>('[data-initial-focus]') ?? (options.navigation === 'menu' ? focusables(owner.node, true)[0] : null)
  if (!initial || !owner.node.contains(initial) || !focus(initial)) focus(owner.node)
}
const recover = () => {
  const owner = activeOwner()
  if (!owner) return
  const current = document.activeElement
  if (!(current instanceof HTMLElement) || !owner.node.contains(current) || !usable(current)) enter(owner)
}
function isolate() {
  for (const [element, inert] of isolated) element.inert = inert
  isolated.clear()
  const owner = activeOwner()
  if (!owner) return
  let branch = owner.node
  while (branch.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling === branch || !(sibling instanceof HTMLElement)) continue
      isolated.set(sibling, sibling.inert)
      sibling.inert = true
    }
    branch = branch.parentElement
  }
}
function keydown(event: KeyboardEvent) {
  const owner = activeOwner()
  if (!owner || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  const options = owner.options()
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    options.onEscape()
    return
  }
  if (event.key === 'Tab') {
    // Context menus dismiss on Tab, including while an operation's busy guard
    // declines dismissal. Dialogs instead contain forward/reverse traversal.
    if (options.navigation === 'menu') {
      event.preventDefault()
      event.stopPropagation()
      options.onEscape()
      return
    }
    const items = focusables(owner.node), index = items.indexOf(document.activeElement as HTMLElement)
    if (!items.length) { event.preventDefault(); focus(owner.node) }
    else if (index < 0 || event.shiftKey && index === 0 || !event.shiftKey && index === items.length - 1) {
      event.preventDefault()
      focus(event.shiftKey ? items.at(-1) : items[0])
    }
    return
  }
  const typing = event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable)
  if (typing || event.ctrlKey || event.metaKey || event.altKey) return
  if (options.navigation === 'menu') {
    const direction = ['ArrowDown', 'j'].includes(event.key) ? 1 : ['ArrowUp', 'k'].includes(event.key) ? -1 : 0
    if (direction || ['Home', 'End', 'g', 'G'].includes(event.key)) {
      const items = focusables(owner.node, true), index = items.indexOf(document.activeElement as HTMLElement)
      const next = ['Home', 'g'].includes(event.key) ? 0 : ['End', 'G'].includes(event.key) ? items.length - 1 : (index + direction + items.length) % items.length
      event.preventDefault()
      event.stopPropagation()
      focus(items[next])
    }
    return
  }
  if (options.navigation === 'cycle') {
    const direction: Record<string, number> = { ArrowDown: 1, j: 1, ArrowRight: 1, l: 1, ArrowUp: -1, k: -1, ArrowLeft: -1, h: -1 }
    if (event.key in direction) {
      const items = focusables(owner.node), index = items.indexOf(document.activeElement as HTMLElement)
      event.preventDefault()
      event.stopPropagation()
      focus(items[(index + direction[event.key] + items.length) % items.length])
      return
    }
  }
  options.onKeyDown?.(event)
}
function observe() {
  document.addEventListener('keydown', keydown)
  document.addEventListener('focusin', recover)
  observer = new MutationObserver(records => {
    // New sibling branches must be isolated too. Attribute changes may remove
    // or disable a focused control without emitting another focus event.
    if (records.some(record => record.type === 'childList')) isolate()
    recover()
  })
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'aria-hidden', 'tabindex', 'class', 'style'] })
}
function stopObserving() {
  observer?.disconnect()
  observer = null
  document.removeEventListener('keydown', keydown)
  document.removeEventListener('focusin', recover)
}

// The caller supplies its surface and policy; DOM precedence, isolation, entry,
// containment and restoration stay together for every modal consumer.
export function useModalFocus(ref: RefObject<HTMLElement | null>, options: ModalOptions) {
  const latest = useRef(options)
  latest.current = options
  const active = options.active ?? true
  const menu = options.navigation === 'menu'
  // Child autoFocus runs during commit before this surface's layout effect.
  // Capture the trigger during activation render so it cannot become a field
  // inside the dialog that is about to mount.
  const activation = useRef<{ active: boolean; prior: HTMLElement | null }>({ active: false, prior: null })
  if (active && !activation.current.active) activation.current.prior = document.activeElement instanceof HTMLElement ? document.activeElement : null
  activation.current.active = active
  useLayoutEffect(() => {
    const node = ref.current
    if (!active || !node) return
    const owner: Owner = { node, options: () => latest.current, prior: activation.current.prior }
    if (!owners.length) observe()
    owners.push(owner)
    isolate()
    surfaceListeners.forEach(listener => listener())
    if (activeOwner() === owner) enter(owner)
    return () => {
      const wasActive = activeOwner() === owner
      owners.splice(owners.indexOf(owner), 1)
      isolate()
      surfaceListeners.forEach(listener => listener())
      if (!owners.length) stopObserving()
      if (wasActive) {
        const restoration = latest.current.restoreFocus
        const next = activeOwner()
        // Finish React's removal commit before restoring. Focus dispatched from
        // a layout cleanup can miss the trigger's React focus/reveal handlers.
        queueMicrotask(() => {
          if (activeOwner() !== next) return
          if (restoration !== false) focus(restoration ? restoration() : owner.prior)
          if (next) recover()
        })
      }
    }
  }, [active, ref, menu])
}
