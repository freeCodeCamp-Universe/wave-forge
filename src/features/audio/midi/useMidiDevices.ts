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

const getConnectedInput = (inputs: MidiDevice[]): MidiDevice | undefined => {
  return inputs.find((input) => input.connectionState === 'connected')
}

export const useMidiDevices = (): UseMidiDevicesReturn => {
  const managerRef = useRef<MidiManager | null>(null)
  const selectedMidiInputIdRef = useRef<string | null>(null)
  const [availableMidiInputs, setAvailableMidiInputs] = useState<MidiDevice[]>([])
  const [availableMidiOutputs, setAvailableMidiOutputs] = useState<MidiDevice[]>([])
  const [selectedMidiInputId, setSelectedMidiInputId] = useState<string | null>(null)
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

      const selectedInput = state.inputs.find((input) => input.id === selectedMidiInputIdRef.current)

      if (selectedInput?.connectionState === 'connected') {
        return
      }

      const nextSelectedInputId = getConnectedInput(state.inputs)?.id ?? null
      selectedMidiInputIdRef.current = nextSelectedInputId
      setSelectedMidiInputId(nextSelectedInputId)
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
