export type MidiConnectionState = 'connected' | 'disconnected'
export type MidiDeviceType = 'input' | 'output'
export type MidiAccessStatus = 'idle' | 'requesting' | 'ready' | 'unsupported' | 'error'

export interface MidiDevice {
  id: string
  name: string
  connectionState: MidiConnectionState
  type: MidiDeviceType
  input?: MIDIInput
}

export interface MidiManagerState {
  inputs: MidiDevice[]
  outputs: MidiDevice[]
  status: MidiAccessStatus
  message: string | null
}

export type MidiStateListener = (state: MidiManagerState) => void

const UNSUPPORTED_MESSAGE = 'Web MIDI is not available in this browser.'
const ERROR_MESSAGE = 'Unable to access MIDI devices.'

const createInitialState = (): MidiManagerState => ({
  inputs: [],
  outputs: [],
  status: 'idle',
  message: null,
})

const toMidiDevice = (port: MIDIPort): MidiDevice => {
  const device: MidiDevice = {
    id: port.id,
    name: port.name ?? 'Unnamed MIDI device',
    connectionState: port.state,
    type: port.type,
  }

  if (port.type === 'input') {
    Object.defineProperty(device, 'input', {
      value: port as MIDIInput,
      enumerable: false,
    })
  }

  return device
}

export class MidiManager {
  private access: MIDIAccess | null = null
  private listeners = new Set<MidiStateListener>()
  private state: MidiManagerState = createInitialState()

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
  }

  getState(): MidiManagerState {
    return this.state
  }

  subscribe(listener: MidiStateListener): () => void {
    this.listeners.add(listener)
    listener(this.state)

    return () => {
      this.listeners.delete(listener)
    }
  }

  async requestAccess(): Promise<MidiManagerState> {
    if (!this.isSupported()) {
      this.updateState({
        inputs: [],
        outputs: [],
        status: 'unsupported',
        message: UNSUPPORTED_MESSAGE,
      })
      return this.state
    }

    this.updateState({ ...this.state, status: 'requesting', message: null })

    try {
      const access = await navigator.requestMIDIAccess!()
      this.access = access
      access.onstatechange = () => {
        this.refreshDevices()
      }
      this.refreshDevices()
    } catch {
      this.access = null
      this.updateState({
        inputs: [],
        outputs: [],
        status: 'error',
        message: ERROR_MESSAGE,
      })
    }

    return this.state
  }

  cleanup(): void {
    if (this.access) {
      this.access.onstatechange = null
    }
    this.listeners.clear()
  }

  private refreshDevices(): void {
    if (!this.access) return

    this.updateState({
      inputs: Array.from(this.access.inputs.values()).map(toMidiDevice),
      outputs: Array.from(this.access.outputs.values()).map(toMidiDevice),
      status: 'ready',
      message: null,
    })
  }

  private updateState(state: MidiManagerState): void {
    this.state = state
    this.listeners.forEach((listener) => listener(this.state))
  }
}
