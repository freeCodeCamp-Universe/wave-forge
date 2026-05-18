import { useCallback, useEffect, useRef, useState } from 'react'
import { MidiManager, type MidiAccessStatus, type MidiDevice } from './MidiManager'

export interface UseMidiDevicesReturn {
  availableMidiInputs: MidiDevice[]
  availableMidiOutputs: MidiDevice[]
  selectedMidiInputId: string | null
  connectionStatus: MidiAccessStatus
  message: string | null
  isSupported: boolean
  selectMidiInput: (inputId: string | null) => void
}

const SELECTED_MIDI_INPUT_STORAGE_KEY = 'waveforge.selectedMidiInputId'

const getConnectedInput = (inputs: MidiDevice[]): MidiDevice | undefined => {
  return inputs.find((input) => input.connectionState === 'connected')
}

const getStoredSelectedMidiInputId = (): string | null => {
  try {
    return window.localStorage.getItem(SELECTED_MIDI_INPUT_STORAGE_KEY)
  } catch {
    return null
  }
}

const storeSelectedMidiInputId = (inputId: string | null): void => {
  try {
    if (inputId) {
      window.localStorage.setItem(SELECTED_MIDI_INPUT_STORAGE_KEY, inputId)
      return
    }

    window.localStorage.removeItem(SELECTED_MIDI_INPUT_STORAGE_KEY)
  } catch {
    // Device persistence is optional; MIDI access can continue without storage.
  }
}

export const useMidiDevices = (): UseMidiDevicesReturn => {
  const managerRef = useRef<MidiManager | null>(null)
  const selectedMidiInputIdRef = useRef<string | null>(getStoredSelectedMidiInputId())
  const [availableMidiInputs, setAvailableMidiInputs] = useState<MidiDevice[]>([])
  const [availableMidiOutputs, setAvailableMidiOutputs] = useState<MidiDevice[]>([])
  const [selectedMidiInputId, setSelectedMidiInputId] = useState<string | null>(
    selectedMidiInputIdRef.current
  )
  const [connectionStatus, setConnectionStatus] = useState<MidiAccessStatus>('idle')
  const [message, setMessage] = useState<string | null>(null)
  const [isSupported, setIsSupported] = useState(false)

  useEffect(() => {
    const manager = new MidiManager()
    managerRef.current = manager
    setIsSupported(manager.isSupported())

    const unsubscribe = manager.subscribe((state) => {
      setAvailableMidiInputs(state.inputs)
      setAvailableMidiOutputs(state.outputs)
      setConnectionStatus(state.status)
      setMessage(state.message)

      const currentSelectedInputId = selectedMidiInputIdRef.current
      const selectedInput = state.inputs.find((input) => input.id === currentSelectedInputId)

      if (selectedInput?.connectionState === 'connected') {
        return
      }

      if (currentSelectedInputId) {
        setSelectedMidiInputId(currentSelectedInputId)
        return
      }

      const nextSelectedInputId = getConnectedInput(state.inputs)?.id ?? null
      selectedMidiInputIdRef.current = nextSelectedInputId
      setSelectedMidiInputId(nextSelectedInputId)
      storeSelectedMidiInputId(nextSelectedInputId)
    })

    void manager.requestAccess()

    return () => {
      unsubscribe()
      manager.cleanup()
      managerRef.current = null
    }
  }, [])

  const selectMidiInput = useCallback((inputId: string | null) => {
    selectedMidiInputIdRef.current = inputId
    setSelectedMidiInputId(inputId)
    storeSelectedMidiInputId(inputId)
  }, [])

  return {
    availableMidiInputs,
    availableMidiOutputs,
    selectedMidiInputId,
    connectionStatus,
    message,
    isSupported,
    selectMidiInput,
  }
}
