import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  afterEach(() => {
    vi.restoreAllMocks()
    setRequestMidiAccess(undefined)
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
})
