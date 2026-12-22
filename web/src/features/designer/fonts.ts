import { useEffect, useState } from 'react'
import { API_BASE } from '@/lib/api'
import type { Layout } from './spec'

const SERIF = new Set(['Source Serif 4', 'Lora', 'Merriweather', 'Playfair Display'])
const MONO = new Set(['Roboto Mono'])
let stylesheet: Promise<void> | null = null

/** A CSS font stack for a curated family, with a generic fallback of the same kind. */
export function fontStack(family: string): string {
  const generic = SERIF.has(family) ? 'Georgia, serif' : MONO.has(family) ? 'ui-monospace, monospace' : 'system-ui, sans-serif'
  return `'${family}', ${generic}`
}

/**
 * The self-hosted font faces (api/public/fonts, the same files the PDF embeds). One stylesheet declares them all;
 * the browser downloads only the faces and character subsets a page uses.
 */
function addStylesheet(): Promise<void> {
  stylesheet ??= new Promise((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = `${API_BASE}/fonts/fonts.css?v=2`
    // Font loading must wait for the @font-face rules; a failed load falls back to system fonts.
    link.onload = () => resolve()
    link.onerror = () => resolve()
    document.head.appendChild(link)
  })
  return stylesheet
}

/** Every family the layout uses. */
export function layoutFonts(layout: Layout): string[] {
  const families = new Set([layout.theme.fontFamily])
  for (const element of [...layout.header.elements, ...layout.body.blocks, ...layout.footer.elements]) {
    if (element.style.fontFamily) families.add(element.style.fontFamily)
  }
  return [...families]
}

/**
 * Load the layout's fonts and report a counter that changes once they are ready, so measurements taken with a
 * fallback font are repeated with the real one.
 */
export function useLayoutFonts(layout: Layout): number {
  const families = layoutFonts(layout).join('|')
  const [ready, setReady] = useState(0)
  useEffect(() => {
    const list = families.split('|')
    let cancelled = false
    void addStylesheet()
      .then(() => Promise.all(list.flatMap((family) => [400, 600, 700].map((weight) => document.fonts.load(`${weight} 12px '${family}'`).catch(() => [])))))
      .then(() => {
        if (!cancelled) setReady((count) => count + 1)
      })
    return () => {
      cancelled = true
    }
  }, [families])
  return ready
}
