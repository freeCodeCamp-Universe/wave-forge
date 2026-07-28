import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from './ThemeProvider'
import { ThemeToggle } from './ThemeToggle'
import { THEME_ATTRIBUTE, THEME_STORAGE_KEY } from './theme'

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

describe('ThemeToggle', () => {
  beforeEach(() => {
    installMockLocalStorage()
    document.documentElement.removeAttribute(THEME_ATTRIBUTE)
    setMatchMediaPreference(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders exactly two theme choices', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    )

    expect(screen.getByText('Light')).toBeInTheDocument()
    expect(screen.getByText('Dark')).toBeInTheDocument()
    expect(screen.queryByText('System')).not.toBeInTheDocument()
  })

  it('switches from light to dark and persists the user choice', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    )

    const toggle = screen.getByRole('switch', { name: 'Switch to dark theme' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(toggle)

    expect(screen.getByRole('switch', { name: 'Switch to light theme' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    expect(document.documentElement).toHaveAttribute(THEME_ATTRIBUTE, 'dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })

  it('is keyboard focusable with switch semantics', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    )

    const toggle = screen.getByRole('switch', { name: 'Switch to dark theme' })
    toggle.focus()

    expect(toggle).toHaveFocus()
    expect(toggle.tagName).toBe('BUTTON')
    expect(toggle).toHaveAttribute('aria-checked', 'false')
  })
})
