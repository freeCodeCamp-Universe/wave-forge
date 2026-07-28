export type WaveForgeTheme = 'light' | 'dark'

export interface ThemeContextValue {
  theme: WaveForgeTheme
  setTheme(theme: WaveForgeTheme): void
  toggleTheme(): void
}

export const DEFAULT_THEME: WaveForgeTheme = 'dark'
