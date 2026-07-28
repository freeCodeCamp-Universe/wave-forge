import { Moon, Sun } from 'lucide-react'
import { useCallback, useContext, useState } from 'react'
import { ThemeContext } from './ThemeProvider'
import { applyTheme, getInitialTheme, saveThemePreference, type WaveForgeTheme } from './theme'

export function ThemeToggle() {
  const themeContext = useContext(ThemeContext)
  const [fallbackTheme, setFallbackThemeState] = useState<WaveForgeTheme>(() => getInitialTheme())
  const theme = themeContext?.theme ?? fallbackTheme
  const isDark = theme === 'dark'
  const setTheme = useCallback(
    (nextTheme: WaveForgeTheme) => {
      if (themeContext) {
        themeContext.setTheme(nextTheme)
        return
      }

      saveThemePreference(nextTheme)
      applyTheme(nextTheme)
      setFallbackThemeState(nextTheme)
    },
    [themeContext]
  )

  return (
    <button
      type="button"
      className="theme-toggle"
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      <span className="theme-toggle__option theme-toggle__option--light">
        <Sun size={14} strokeWidth={2} aria-hidden="true" />
        <span>Light</span>
      </span>
      <span className="theme-toggle__option theme-toggle__option--dark">
        <Moon size={14} strokeWidth={2} aria-hidden="true" />
        <span>Dark</span>
      </span>
      <span className="theme-toggle__thumb" aria-hidden="true" />
    </button>
  )
}
