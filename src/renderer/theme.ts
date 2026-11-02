import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Deck, Work } from '../shared/contract'

type Color = [number, number, number]
type Palette = [Color, Color, Color]
const rgb = (color: Color) => `rgb(${color.map(Math.round).join(' ')})`
const mix = (a: Color, b: Color, weight: number): Color => a.map((n, i) => n * (1 - weight) + b[i] * weight) as Color

// Palette bytes are produced once by the thumbnail worker. Older libraries have
// one swatch; tonal companions keep those libraries useful without re-decoding.
function palette(value: string | null): Palette | null {
  const colors = [...(value || '').matchAll(/rgb\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\)/g)]
    .map(match => match.slice(1).map(n => Math.max(0, Math.min(255, Number(n)))) as Color)
  if (!colors.length) return null
  if (colors.length >= 3) return [colors[0], colors[1], colors[2]]
  return [mix(colors[0], [0, 0, 0], .65), colors[0], mix(colors[0], [255, 255, 255], .18)]
}

function visiblePalettes(selector: string, limit = 12): Palette[] {
  const result: Palette[] = []
  for (const node of document.querySelectorAll<HTMLElement>(selector)) {
    // Mounted virtual rows and failed/loading covers are not visible artwork.
    const image = node.querySelector<HTMLImageElement>('img')
    if (!image?.complete || !image.naturalWidth) continue
    const rect = node.getBoundingClientRect()
    const clip = node.closest('.grid-scroll,.deck-row')?.getBoundingClientRect()
    if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
    if (clip && (rect.bottom <= clip.top || rect.top >= clip.bottom || rect.right <= clip.left || rect.left >= clip.right)) continue
    const swatches = palette(node.dataset.palette || null)
    if (swatches) result.push(swatches)
    if (result.length === limit) break
  }
  return result
}

export function useArtworkTheme(deck: Deck | null, work: Work | null, decks: Deck[], content: object, low: boolean) {
  const [style, setStyle] = useState<CSSProperties>({})
  const [scrolling, setScrolling] = useState(false)
  const previousView = useRef<string | null>(null)
  const view = work ? `work:${work.id}` : deck ? `deck:${deck.id}` : 'home'
  useEffect(() => {
    setScrolling(false)
    let timer: ReturnType<typeof setTimeout> | undefined
    const scroll = () => { setScrolling(true); clearTimeout(timer); timer = setTimeout(() => setScrolling(false), 250) }
    document.addEventListener('scroll', scroll, true)
    return () => { clearTimeout(timer); document.removeEventListener('scroll', scroll, true) }
  }, [view])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const paint = () => {
      const visible = work ? [] : visiblePalettes(deck ? '.art-card[data-palette]' : '.deck-tile[data-palette]', low ? 1 : 12)
      // Cover anchoring belongs to an art-bearing Deck. Home must never borrow
      // an offscreen cover, and empty/failed grids return to the neutral base.
      const anchor = palette(work?.palette || (visible.length ? deck?.palette : null) || null)
      const samples = low && anchor ? [anchor] : visible
      let blended: Palette | null = samples.length ? [0, 1, 2].map(i =>
        [0, 1, 2].map(channel => samples.reduce((sum, sample) => sum + sample[i][channel], 0) / samples.length) as Color
      ) as Palette : anchor
      if (!low && anchor && samples.length) blended = blended!.map((color, i) => mix(color, anchor[i], .55)) as Palette
      setStyle({
        '--art-deep': blended ? rgb(blended[0]) : 'transparent',
        '--art-mid': blended ? rgb(blended[1]) : 'transparent',
        '--art-accent': blended ? rgb(blended[2]) : 'transparent',
        '--art-glow': blended ? rgb(mix(blended[1], blended[2], .4)) : 'transparent'
      } as CSSProperties)
    }
    const settle = () => {
      clearTimeout(timer)
      timer = setTimeout(paint, 250)
    }
    const enteringView = previousView.current !== view
    previousView.current = view
    // Only a change of view needs an immediate anchor. Paging, palette arrivals
    // and snapshot updates share the same settle debounce as scrolling.
    if (enteringView) paint()
    else settle()
    // Scroll capture includes the Home row and the virtualized Deck container.
    // Low effects deliberately keeps its cover tint static while scrolling.
    document.addEventListener('scroll', settle, true)
    window.addEventListener('resize', settle)
    // Image readiness does not change Deck/page identity. Capture these
    // non-bubbling events so newly loaded or failed art is sampled on settle.
    const imageChanged = (event: Event) => {
      if (event.target instanceof HTMLImageElement && event.target.closest('.art-card,.deck-tile')) settle()
    }
    document.addEventListener('load', imageChanged, true)
    document.addEventListener('error', imageChanged, true)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('scroll', settle, true)
      window.removeEventListener('resize', settle)
      document.removeEventListener('load', imageChanged, true)
      document.removeEventListener('error', imageChanged, true)
    }
  }, [deck?.id, deck?.palette, work?.id, work?.palette, decks, content, low, view])
  return { style, scrolling }
}
