import { afterEach, describe, expect, it, vi } from 'vitest'
import { debug, error, warn } from './logger'

const setDebugStorageValue = (value: string | null) => {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: vi.fn((key: string) => (key === 'waveforge:debug' ? value : null)),
    },
  })
}

describe('logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setDebugStorageValue(null)
    window.history.replaceState(null, '', '/')
  })

  it('suppresses debug logs in tests by default', () => {
    const consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {})

    debug('quiet')

    expect(consoleDebug).not.toHaveBeenCalled()
  })

  it('supports a runtime debug flag', () => {
    const consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    setDebugStorageValue('true')

    debug('visible')

    expect(consoleDebug).toHaveBeenCalledWith('visible')
  })

  it('keeps warnings and errors visible', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    warn('warning')
    error('error')

    expect(consoleWarn).toHaveBeenCalledWith('warning')
    expect(consoleError).toHaveBeenCalledWith('error')
  })
})
