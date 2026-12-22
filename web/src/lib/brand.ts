// Account brand colors. Each preset (or a custom color) overrides the accent tokens from
// index.css for light and dark, so every component using primary/accent follows automatically.

export type Preset = 'teal' | 'blue' | 'violet' | 'rose' | 'amber' | 'slate'
export type Brand = Preset | 'custom'

export interface BrandTheme {
  brand: Brand
  custom_color: string | null
}

interface Accent {
  accent: string
  hover: string
  soft: string
  on: string
}

export const BRANDS: Record<Preset, { label: string; light: Accent; dark: Accent }> = {
  teal: { label: 'Teal', light: { accent: '#0b7a6e', hover: '#096459', soft: '#e3f3f0', on: '#ffffff' }, dark: { accent: '#3cc3b1', hover: '#6ad7c8', soft: '#10302c', on: '#041614' } },
  blue: { label: 'Blue', light: { accent: '#1d5fd1', hover: '#174cab', soft: '#e5eefc', on: '#ffffff' }, dark: { accent: '#6ea8fe', hover: '#9bc2ff', soft: '#11233f', on: '#04101f' } },
  violet: { label: 'Violet', light: { accent: '#6d3fd1', hover: '#5a32b0', soft: '#efe9fc', on: '#ffffff' }, dark: { accent: '#a98bfa', hover: '#c4b0fc', soft: '#251b42', on: '#120a26' } },
  rose: { label: 'Rose', light: { accent: '#c2255c', hover: '#a11e4c', soft: '#fbe8ef', on: '#ffffff' }, dark: { accent: '#f47a9f', hover: '#f8a3bd', soft: '#3b1622', on: '#21070f' } },
  amber: { label: 'Amber', light: { accent: '#a5520b', hover: '#86430a', soft: '#fdf1e2', on: '#ffffff' }, dark: { accent: '#f5b04b', hover: '#f8c77c', soft: '#36260c', on: '#1b1103' } },
  slate: { label: 'Slate', light: { accent: '#334155', hover: '#1e293b', soft: '#e9edf2', on: '#ffffff' }, dark: { accent: '#a5b4c8', hover: '#c3cede', soft: '#1e2733', on: '#0b1018' } },
}

export const DEFAULT_CUSTOM = '#e4572e'
const INK = '#10181b'
const DARK_PANEL = '#111111'

// --- Color math (sRGB, WCAG relative luminance and contrast).

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
}

/** Blend a toward b by t (0 = a, 1 = b). */
function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)]
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

export function isHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

/** Text color on top of an accent: whichever of white or near-black reads better. */
function onColor(accent: string): string {
  return contrast(accent, '#ffffff') >= contrast(accent, INK) ? '#ffffff' : INK
}

/** Light and dark accent sets derived from one custom color. */
export function derive(hex: string): { light: Accent; dark: Accent } {
  const base = hex.toLowerCase()
  // Dark mode needs a lighter accent to stand out on near-black panels.
  let darkAccent = base
  for (let t = 0.1; contrast(darkAccent, DARK_PANEL) < 4.5 && t <= 0.8; t += 0.1) darkAccent = mix(base, '#ffffff', t)
  return {
    light: { accent: base, hover: mix(base, '#000000', 0.15), soft: mix(base, '#ffffff', 0.88), on: onColor(base) },
    dark: { accent: darkAccent, hover: mix(darkAccent, '#ffffff', 0.2), soft: mix(base, DARK_PANEL, 0.8), on: onColor(darkAccent) },
  }
}

export function palette(theme: BrandTheme): { light: Accent; dark: Accent } {
  if (theme.brand === 'custom' && theme.custom_color && isHex(theme.custom_color)) return derive(theme.custom_color)
  return BRANDS[theme.brand as Preset] ?? BRANDS.violet
}

/** Plain-language readability check for a custom color in light mode (WCAG AA for text is 4.5). */
export function readability(hex: string): { ratio: number; ok: boolean } {
  const { light } = derive(hex)
  const ratio = Math.min(contrast(light.accent, '#ffffff'), contrast(light.accent, light.on))
  return { ratio: Math.round(ratio * 10) / 10, ok: ratio >= 3 }
}

const STYLE_ID = 'invoice-maker-brand'

function vars(a: Accent): string {
  return `--dw-accent:${a.accent};--dw-accent-h:${a.hover};--dw-accent-soft:${a.soft};--dw-on-accent:${a.on};`
}

/** Brand CSS as text, so the pop-out window can receive the same rules. */
export function brandCss(theme: BrandTheme): string {
  const set = palette(theme)
  return `:root{${vars(set.light)}}.dark{${vars(set.dark)}}`
}

export function applyBrand(theme: BrandTheme, doc: Document = document): void {
  let style = doc.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!style) {
    style = doc.createElement('style')
    style.id = STYLE_ID
    doc.head.appendChild(style)
  }
  style.textContent = brandCss(theme)
}
