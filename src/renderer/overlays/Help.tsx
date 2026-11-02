export const COMMAND_KEYS = { search: '/', palette: 'Ctrl / ⌘ K', home: 'Shift H', help: '?' }

const sections = [
  { title: 'App shortcuts', rows: [
    [COMMAND_KEYS.palette, 'Open command palette (also in text fields)'],
    [COMMAND_KEYS.search, 'Search tags · signed in, outside dialogs'],
    [COMMAND_KEYS.help, 'Open this shortcut guide · outside dialogs'],
    [COMMAND_KEYS.home, 'Go Home · outside dialogs and artwork detail'],
    ['Escape', 'Close dialog or artwork detail; otherwise go Home']
  ] },
  { title: 'Command palette', rows: [
    ['↑ / ↓', 'Select previous / next available command'],
    ['Enter', 'Run selected command'],
    ['Tab / Shift Tab', 'Cycle between search and Close']
  ] },
  { title: 'Deck and Home', rows: [
    ['Arrows / h j k l', 'Navigate cards'], ['Enter', 'Open focused card'],
    ['g / Shift G', 'First / last card'],
    ['Alt ← / →', 'Move card in Custom order · Deck grid'],
    ['Shift F10 / Menu', 'Manage focused Home Deck']
  ] },
  { title: 'Artwork detail', rows: [
    ['← / → or h / l', 'Previous / next work'], ['↑ / ↓ or k / j', 'Previous / next page']
  ] },
  { title: 'Dialogs', rows: [
    ['Tab / Shift Tab', 'Cycle focus inside the dialog'],
    ['Arrows / h j k l', 'Move between controls outside text fields'],
    ['Escape', 'Close and return focus']
  ] }
]

export function Help() {
  return <div className="shortcut-guide">
    <p className="shortcut-note">Letter shortcuts leave text fields alone. Commands without a direct shortcut are available through the palette. Availability follows your sign-in and focused artwork.</p>
    {sections.map(section => <section className="shortcut-section" key={section.title}><h2>{section.title}</h2><div className="shortcuts">{section.rows.map(([key, action]) => <div key={key}><kbd>{key}</kbd><span>{action}</span></div>)}</div></section>)}
  </div>
}
