export type Theme = 'system' | 'light' | 'dark'

const THEME_KEY = 'invoice-maker.theme'

/** The account's saved default, used until the user picks a theme on this device. */
let accountDefault: Theme = 'system'

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' || value === 'system' ? value : null
  } catch {
    return null
  }
}

/** The user's own choice, or null when they follow the account default. */
export function getThemeChoice(): Theme | null {
  return stored()
}

export function getTheme(): Theme {
  return stored() ?? accountDefault
}

export function isDark(theme: Theme = getTheme()): boolean {
  return theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

export function applyTheme(theme: Theme = getTheme()): void {
  const dark = isDark(theme)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111111' : '#ffffff')
  window.dispatchEvent(new Event('invoice-maker:theme'))
}

/** null clears the user's choice so the account default applies again. */
export function setTheme(theme: Theme | null): void {
  try {
    if (theme === null) localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Applies for this visit only.
  }
  applyTheme()
}

export function setDefaultTheme(theme: Theme): void {
  accountDefault = theme
  applyTheme()
}

export function watchSystemTheme(): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const listener = () => getTheme() === 'system' && applyTheme()
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}
