import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyTheme,
  getBrowserPreferredTheme,
  getInitialTheme,
  getSavedTheme,
  isWaveForgeTheme,
  saveThemePreference,
  THEME_ATTRIBUTE,
  THEME_STORAGE_KEY,
} from './theme'

const setMatchMediaPreference = (prefersDark: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? prefersDark : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

const installMockLocalStorage = () => {
  let storage: Record<string, string> = {}

  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage[key] = value
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key]
      }),
      clear: vi.fn(() => {
        storage = {}
      }),
    },
  })
}

describe('theme utilities', () => {
  beforeEach(() => {
    installMockLocalStorage()
    document.documentElement.removeAttribute(THEME_ATTRIBUTE)
    setMatchMediaPreference(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('recognizes only officially supported WaveForge themes', () => {
    expect(isWaveForgeTheme('light')).toBe(true)
    expect(isWaveForgeTheme('dark')).toBe(true)
    expect(isWaveForgeTheme('system')).toBe(false)
    expect(isWaveForgeTheme(null)).toBe(false)
  })

  it('uses the browser dark preference when no saved preference exists', () => {
    setMatchMediaPreference(true)

    expect(getBrowserPreferredTheme()).toBe('dark')
    expect(getInitialTheme()).toBe('dark')
  })

  it('uses the browser light preference when no saved preference exists', () => {
    setMatchMediaPreference(false)

    expect(getBrowserPreferredTheme()).toBe('light')
    expect(getInitialTheme()).toBe('light')
  })

  it('falls back to the dark-first default when browser preference is unavailable', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: undefined,
    })

    expect(getBrowserPreferredTheme()).toBe('dark')
    expect(getInitialTheme()).toBe('dark')
  })

  it('lets a saved user preference win over the browser preference', () => {
    setMatchMediaPreference(true)
    localStorage.setItem(THEME_STORAGE_KEY, 'light')

    expect(getSavedTheme()).toBe('light')
    expect(getInitialTheme()).toBe('light')
  })

  it('uses an existing html theme attribute to avoid React hydration drift', () => {
    setMatchMediaPreference(false)
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    document.documentElement.setAttribute(THEME_ATTRIBUTE, 'dark')

    expect(getInitialTheme()).toBe('dark')
  })

  it('applies and persists user theme preferences', () => {
    applyTheme('dark')
    saveThemePreference('dark')

    expect(document.documentElement).toHaveAttribute(THEME_ATTRIBUTE, 'dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })
})
