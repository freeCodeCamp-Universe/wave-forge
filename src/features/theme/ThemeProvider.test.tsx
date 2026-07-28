import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from './ThemeProvider'
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from './theme'
import { useTheme } from './useTheme'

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

function ThemeConsumer() {
  const { theme, setTheme, toggleTheme } = useTheme()

  return (
    <div>
      <span data-testid="theme-value">{theme}</span>
      <button type="button" onClick={() => setTheme('light')}>
        Set light
      </button>
      <button type="button" onClick={() => setTheme('dark')}>
        Set dark
      </button>
      <button type="button" onClick={toggleTheme}>
        Toggle theme
      </button>
    </div>
  )
}

describe('ThemeProvider', () => {
  beforeEach(() => {
    installMockLocalStorage()
    document.documentElement.removeAttribute(THEME_ATTRIBUTE)
    setMatchMediaPreference(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initializes from browser preference on first launch', () => {
    setMatchMediaPreference(true)

    render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>
    )

    expect(screen.getByTestId('theme-value')).toHaveTextContent('dark')
    expect(document.documentElement).toHaveAttribute(THEME_ATTRIBUTE, 'dark')
  })

  it('initializes from saved preference when one exists', () => {
    setMatchMediaPreference(true)
    localStorage.setItem(THEME_STORAGE_KEY, 'light')

    render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>
    )

    expect(screen.getByTestId('theme-value')).toHaveTextContent('light')
    expect(document.documentElement).toHaveAttribute(THEME_ATTRIBUTE, 'light')
  })

  it('persists explicit theme changes', () => {
    render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Set dark' }))

    expect(screen.getByTestId('theme-value')).toHaveTextContent('dark')
    expect(document.documentElement).toHaveAttribute(THEME_ATTRIBUTE, 'dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })

  it('toggles between exactly light and dark themes', () => {
    render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>
    )

    expect(screen.getByTestId('theme-value')).toHaveTextContent('light')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(screen.getByTestId('theme-value')).toHaveTextContent('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(screen.getByTestId('theme-value')).toHaveTextContent('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })
})
