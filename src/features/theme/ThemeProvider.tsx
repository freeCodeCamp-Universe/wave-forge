import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  applyTheme,
  getInitialTheme,
  saveThemePreference,
  type ThemeContextValue,
  type WaveForgeTheme,
} from './theme'

export const ThemeContext = createContext<ThemeContextValue | null>(null)

interface ThemeProviderProps {
  children: ReactNode
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [theme, setThemeState] = useState<WaveForgeTheme>(() => getInitialTheme())

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const setTheme = useCallback((nextTheme: WaveForgeTheme) => {
    saveThemePreference(nextTheme)
    applyTheme(nextTheme)
    setThemeState(nextTheme)
  }, [])

  const toggleTheme = useCallback(() => {
    setThemeState((currentTheme) => {
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark'
      saveThemePreference(nextTheme)
      applyTheme(nextTheme)
      return nextTheme
    })
  }, [])

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
