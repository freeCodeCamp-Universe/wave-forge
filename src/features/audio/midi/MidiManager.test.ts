import { describe, expect, it, vi, afterEach } from 'vitest'
import { MidiManager, type MidiManagerState } from './MidiManager'

interface MockMidiPort {
  id: string
  name: string | null
  state: 'connected' | 'disconnected'
  type: 'input' | 'output'
}

interface MockMidiAccess {
  inputs: Map<string, MockMidiPort>
  outputs: Map<string, MockMidiPort>
  onstatechange: ((event: { port: MockMidiPort }) => void) | null
}

const createPort = (
  id: string,
  name: string,
  type: 'input' | 'output',
  state: 'connected' | 'disconnected' = 'connected'
): MockMidiPort => ({
  id,
  name,
  type,
  state,
})

const setRequestMidiAccess = (requestMIDIAccess: (() => Promise<MockMidiAccess>) | undefined) => {
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    value: requestMIDIAccess,
    configurable: true,
  })
}

describe('MidiManager', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    setRequestMidiAccess(undefined)
  })

  it('requests MIDI access and reports available inputs and outputs', async () => {
    const access: MockMidiAccess = {
      inputs: new Map([['keyboard-1', createPort('keyboard-1', 'KeyLab', 'input')]]),
      outputs: new Map([['synth-1', createPort('synth-1', 'External Synth', 'output')]]),
      onstatechange: null,
    }
    setRequestMidiAccess(vi.fn().mockResolvedValue(access))

    const manager = new MidiManager()
    const state = await manager.requestAccess()

    expect(state.status).toBe('ready')
    expect(state.message).toBeNull()
    expect(state.inputs).toEqual([
      {
        id: 'keyboard-1',
        name: 'KeyLab',
        type: 'input',
        connectionState: 'connected',
      },
    ])
    expect(state.outputs).toEqual([
      {
        id: 'synth-1',
        name: 'External Synth',
        type: 'output',
        connectionState: 'connected',
      },
    ])
  })

  it('reports a clear unsupported status when Web MIDI is unavailable', async () => {
    setRequestMidiAccess(undefined)

    const manager = new MidiManager()
    const state = await manager.requestAccess()

    expect(state).toEqual({
      inputs: [],
      outputs: [],
      status: 'unsupported',
      message: 'Web MIDI is not available in this browser.',
    })
  })

  it('updates subscribers when MIDI devices connect and disconnect', async () => {
    const keyboard = createPort('keyboard-1', 'KeyLab', 'input')
    const access: MockMidiAccess = {
      inputs: new Map([['keyboard-1', keyboard]]),
      outputs: new Map(),
      onstatechange: null,
    }
    setRequestMidiAccess(vi.fn().mockResolvedValue(access))
    const states: MidiManagerState[] = []

    const manager = new MidiManager()
    manager.subscribe((state) => {
      states.push(state)
    })

    await manager.requestAccess()

    const padController = createPort('pads-1', 'Pad Controller', 'input')
    access.inputs.set(padController.id, padController)
    access.onstatechange?.({ port: padController })

    keyboard.state = 'disconnected'
    access.onstatechange?.({ port: keyboard })

    expect(states[states.length - 2]?.inputs).toEqual([
      {
        id: 'keyboard-1',
        name: 'KeyLab',
        type: 'input',
        connectionState: 'connected',
      },
      {
        id: 'pads-1',
        name: 'Pad Controller',
        type: 'input',
        connectionState: 'connected',
      },
    ])
    expect(states[states.length - 1]?.inputs[0]).toEqual({
      id: 'keyboard-1',
      name: 'KeyLab',
      type: 'input',
      connectionState: 'disconnected',
    })
  })
})
