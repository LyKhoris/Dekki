export type Command = { label: string; action: () => void }

export function Palette({ text, setText, commands }: { text: string; setText: (value: string) => void; commands: Command[] }) {
  return <><input autoFocus data-initial-focus aria-label="Search commands" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {
    if (e.key === 'Enter') { e.preventDefault(); commands.find(c => c.label.toLocaleLowerCase().includes(text.toLocaleLowerCase()))?.action() }
    if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.closest('.panel')?.querySelector<HTMLButtonElement>('.suggestions button')?.focus() }
  }} placeholder="Search commands and Decks…" /><div className="suggestions">{commands.filter(c => c.label.toLocaleLowerCase().includes(text.toLocaleLowerCase())).map(c => <button key={c.label} onClick={c.action}>{c.label}</button>)}</div></>
}
