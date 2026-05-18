import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMidiDevices } from './useMidiDevices'

interface MockMidiPort {
  id: string
  name: string
  state: 'connected' | 'disconnected'
  type: 'input' | 'output'
}

interface MockMidiAccess {
  inputs: Map<string, MockMidiPort>
  outputs: Map<string, MockMidiPort>
  onstatechange: ((event: { port: MockMidiPort }) => void) | null
}

const setRequestMidiAccess = (requestMIDIAccess: (() => Promise<MockMidiAccess>) | undefined) => {
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: requestMIDIAccess,
    configurable: true,
  })
}

describe('useMidiDevices', () => {
  let storage: Record<string, string>

  beforeEach(() => {
    storage = {}
    Object.defineProperty(window, 'localStorage', {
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
      configurable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setRequestMidiAccess(undefined)
    window.localStorage.clear()
  })

  it('exposes available inputs, status, and the selected MIDI input id', async () => {
    const access: MockMidiAccess = {
      inputs: new Map([
        [
          'keyboard-1',
          {
            id: 'keyboard-1',
            name: 'KeyLab',
            state: 'connected',
            type: 'input',
          },
        ],
      ]),
      outputs: new Map(),
      onstatechange: null,
    }
    setRequestMidiAccess(vi.fn().mockResolvedValue(access))

    const { result } = renderHook(() => useMidiDevices())

    await waitFor(() => {
      expect(result.current.connectionStatus).toBe('ready')
    })

    expect(result.current.isSupported).toBe(true)
    expect(result.current.availableMidiInputs).toHaveLength(1)
    expect(result.current.selectedMidiInputId).toBe('keyboard-1')
    expect(result.current.message).toBeNull()
  })

  it('persists the selected MIDI input id', async () => {
    const access: MockMidiAccess = {
      inputs: new Map([
        [
          'launchkey-mini',
          {
            id: 'launchkey-mini',
            name: 'Launchkey Mini MK3',
            state: 'connected',
            type: 'input',
          },
        ],
      ]),
      outputs: new Map(),
      onstatechange: null,
    }
    setRequestMidiAccess(vi.fn().mockResolvedValue(access))

    const { result } = renderHook(() => useMidiDevices())

    await waitFor(() => {
      expect(result.current.connectionStatus).toBe('ready')
    })

    act(() => {
      result.current.selectMidiInput('launchkey-mini')
    })

    expect(window.localStorage.getItem('waveforge.selectedMidiInputId')).toBe('launchkey-mini')
  })

  it('keeps a persisted selected input while waiting for it to reconnect', async () => {
    window.localStorage.setItem('waveforge.selectedMidiInputId', 'launchkey-mini')
    const access: MockMidiAccess = {
      inputs: new Map([
        [
          'keyboard-1',
          {
            id: 'keyboard-1',
            name: 'KeyLab',
            state: 'connected',
            type: 'input',
          },
        ],
      ]),
      outputs: new Map(),
      onstatechange: null,
    }
    setRequestMidiAccess(vi.fn().mockResolvedValue(access))

    const { result } = renderHook(() => useMidiDevices())

    await waitFor(() => {
      expect(result.current.connectionStatus).toBe('ready')
    })

    expect(result.current.selectedMidiInputId).toBe('launchkey-mini')
  })
})
