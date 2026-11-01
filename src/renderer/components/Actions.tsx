import type { Work } from '../../shared/contract'
import type { Run } from '../types'
import { Icon } from './Icon'

export function Actions({ work, page = 0, run, labelled = false }: { work: Work; page?: number; run: Run; labelled?: boolean }) {
  return <div className={labelled ? "actions labelled-actions" : "actions"}>
    <button className={'icon ' + (work.kept ? 'selected' : '')} onClick={e => { e.stopPropagation(); void run({ op: 'keep', work: work.id, value: !work.kept }) }} aria-label={work.kept ? 'Unkeep artwork' : 'Keep artwork'} title="Keep"><Icon name="star" />{labelled && <span>{work.kept ? 'Kept' : 'Keep'}</span>}</button>
    {(['external', 'copy', 'save'] as const).map((op, index) => <button className="icon" key={op} aria-label={['Open on Pixiv', 'Copy link', 'Save original'][index]} title={['Open on Pixiv', 'Copy link', 'Save original'][index]} onClick={e => { e.stopPropagation(); void (op === 'save' ? run({ op: 'save', work: work.id, page }) : run({ op, work: work.id })) }}><Icon name={['external', 'link', 'download'][index]} />{labelled && <span>{['Open on Pixiv', 'Copy link', 'Save original'][index]}</span>}</button>)}
  </div>
}
