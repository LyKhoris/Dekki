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

function visiblePalettes(selector: string): Palette[] {
  const result: Palette[] = []
  for (const node of document.querySelectorAll<HTMLElement>(selector)) {
    const rect = node.getBoundingClientRect()
    if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
    const swatches = palette(node.dataset.palette || null)
    if (swatches) result.push(swatches)
    if (result.length === 12) break
  }
  return result
}

export function useArtworkTheme(deck: Deck | null, work: Work | null, decks: Deck[], content: object, low: boolean) {
  const [style, setStyle] = useState<CSSProperties>({})
  const [scrolling, setScrolling] = useState(false)
  const previousView = useRef<string | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const scroll = () => { setScrolling(true); clearTimeout(timer); timer = setTimeout(() => setScrolling(false), 250) }
    document.addEventListener('scroll', scroll, true)
    return () => { clearTimeout(timer); document.removeEventListener('scroll', scroll, true) }
  }, [])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const paint = () => {
      const anchor = palette(work?.palette || deck?.palette || (low ? decks.find(d => d.palette)?.palette : null) || null)
      const visible = work ? [] : visiblePalettes(deck ? '.art-card[data-palette]' : '.deck-tile[data-palette]')
      const samples = low ? (anchor ? [anchor] : visible.slice(0, 1)) : visible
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
    const view = work ? `work:${work.id}` : deck ? `deck:${deck.id}` : 'home'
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
    return () => { clearTimeout(timer); document.removeEventListener('scroll', settle, true); window.removeEventListener('resize', settle) }
  }, [deck?.id, deck?.palette, work?.id, work?.palette, decks, content, low])
  return { style, scrolling }
}
