export type WaveForgeTheme = 'light' | 'dark'

export interface ThemeContextValue {
  theme: WaveForgeTheme
  setTheme(theme: WaveForgeTheme): void
  toggleTheme(): void
}

export const DEFAULT_THEME: WaveForgeTheme = 'dark'
export const THEME_STORAGE_KEY = 'waveforge-theme'
export const THEME_ATTRIBUTE = 'data-theme'

export const isWaveForgeTheme = (theme: string | null): theme is WaveForgeTheme =>
  theme === 'light' || theme === 'dark'

export const getBrowserPreferredTheme = (): WaveForgeTheme => {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return DEFAULT_THEME
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export const getSavedTheme = (): WaveForgeTheme | null => {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isWaveForgeTheme(savedTheme) ? savedTheme : null
  } catch {
    return null
  }
}

export const getInitialTheme = (): WaveForgeTheme => {
  const currentTheme = document.documentElement.getAttribute(THEME_ATTRIBUTE)

  if (isWaveForgeTheme(currentTheme)) {
    return currentTheme
  }

  return getSavedTheme() ?? getBrowserPreferredTheme()
}

export const applyTheme = (theme: WaveForgeTheme) => {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme)
}

export const saveThemePreference = (theme: WaveForgeTheme) => {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Keep theme switching usable when storage is unavailable.
  }
}
