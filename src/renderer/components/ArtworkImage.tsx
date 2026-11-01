import { useState } from 'react'

export const art = (id: string, kind = 'thumb', page = 0) => `artwork://image/${id}/${kind}/${page}`

export type ImageProps = { id: string; kind?: string; page?: number; title?: string; className?: string; retry?: boolean }

export function Image(props: ImageProps) {
  return <ArtworkImage key={props.id + ':' + (props.kind || 'thumb') + ':' + (props.page || 0)} {...props} />
}

export function ArtworkImage({ id, kind = 'thumb', page = 0, title = '', className = '', retry = true }: ImageProps) {
  // Resource identity owns its failure state; an effect must not erase a fast error.
  const [failed, setFailed] = useState(false)
  if (failed && !retry) return <span className={'unavailable ' + className} role="img" aria-label="Image unavailable">Image unavailable</span>
  return failed ? <button className={'unavailable ' + className} onClick={() => setFailed(false)} aria-label={'Retry image: ' + title}>Image unavailable<span>Connect and retry</span></button>
    : <img className={className} src={art(id, kind, page)} alt={title} loading="lazy" decoding="async" onError={() => setFailed(true)} />
}
