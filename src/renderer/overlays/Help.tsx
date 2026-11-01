export const SHORTCUTS: [string, string][] = [
  ['/', 'Search for tags'], ['Ctrl / ⌘ K', 'Command palette'], ['Arrows / hjkl', 'Navigate cards'], ['Enter', 'Open focused card'], ['Shift F10 / Menu', 'Manage focused Home Deck'], ['↑ ↓ / k j', 'Pages in artwork detail'], ['← → / h l', 'Works in artwork detail'], ['g / G', 'First / last card'], ['Alt ← / →', 'Move card in Custom order'], ['H / Escape', 'Home / close'], ['?', 'This shortcut guide']
]

export function Help() {
  return <div className="shortcuts">{SHORTCUTS.map(([key, action]) => <div key={key}><kbd>{key}</kbd><span>{action}</span></div>)}</div>
}
