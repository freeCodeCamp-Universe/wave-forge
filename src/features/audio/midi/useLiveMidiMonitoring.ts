import { useEffect, useMemo, useRef, useState } from 'react'
import type { TimelineState, Track } from '../../timeline/types'
import { SimpleSynth, type SimpleSynthWaveform } from '../synth'
import type { MidiDevice } from './MidiManager'

export interface LiveMidiSynth {
  noteOn(pitch: number, time?: number, velocity?: number): void
  noteOff(pitch: number, time?: number): void
  releaseAll?(time?: number): void
  dispose?(): void
}

export interface LiveMidiMonitoringOptions {
  availableMidiInputs: MidiDevice[]
  selectedMidiInputId: string | null
  timeline: TimelineState
  isInitialized?: boolean
  synthFactory?: (track: Track) => LiveMidiSynth | null
  onActiveNotesChange?: (activeNotes: number[]) => void
}

export interface LiveMidiMonitoringState {
  activeMidiNotes: number[]
}

interface MidiNoteMessage {
  type: 'note-on' | 'note-off'
  pitch: number
  velocity: number
}

const getAudibleArmedMidiTrack = (timeline: TimelineState): Track | null => {
  const armedMidiTrack = timeline.tracks.find((track) => track.type === 'midi' && track.isArmed)
  if (!armedMidiTrack) return null

  const hasSolo = timeline.tracks.some((track) => track.solo)
  if (armedMidiTrack.muted || (hasSolo && !armedMidiTrack.solo)) {
    return null
  }

  return armedMidiTrack
}

const parseMidiNoteMessage = (data: ArrayLike<number>): MidiNoteMessage | null => {
  if (data.length < 3) return null

  const status = data[0] & 0xf0
  const pitch = data[1]
  const velocity = data[2]

  if (!Number.isFinite(pitch) || pitch < 0 || pitch > 127) return null
  if (!Number.isFinite(velocity) || velocity < 0 || velocity > 127) return null

  if (status === 0x90 && velocity > 0) {
    return { type: 'note-on', pitch, velocity }
  }

  if (status === 0x80 || (status === 0x90 && velocity === 0)) {
    return { type: 'note-off', pitch, velocity: 0 }
  }

  return null
}

const createSimpleSynthForTrack = (track: Track): LiveMidiSynth | null => {
  const AudioContextConstructor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextConstructor) return null

  const context = new AudioContextConstructor()
  const output = context.createGain()
  output.gain.value = (track.instrument?.volume ?? 0.8) * track.volume
  output.connect(context.destination)

  const synth = new SimpleSynth({
    context,
    output,
    waveform: (track.instrument?.waveform ?? 'triangle') as SimpleSynthWaveform,
  })

  return {
    noteOn: (pitch, time, velocity) => {
      if (context.state === 'suspended') {
        void context.resume()
      }
      synth.noteOn(pitch, time, velocity)
    },
    noteOff: (pitch, time) => synth.noteOff(pitch, time),
    releaseAll: (time) => synth.releaseAll(time),
    dispose: () => {
      synth.dispose()
      if (context.state !== 'closed') {
        void context.close()
      }
    },
  }
}

export const useLiveMidiMonitoring = ({
  availableMidiInputs,
  selectedMidiInputId,
  timeline,
  isInitialized = true,
  synthFactory = createSimpleSynthForTrack,
  onActiveNotesChange,
}: LiveMidiMonitoringOptions): LiveMidiMonitoringState => {
  const [activeMidiNotes, setActiveMidiNotes] = useState<number[]>([])
  const synthRef = useRef<LiveMidiSynth | null>(null)

  const selectedInput = useMemo(
    () => availableMidiInputs.find((input) => input.id === selectedMidiInputId)?.input ?? null,
    [availableMidiInputs, selectedMidiInputId]
  )
  const armedMidiTrack = useMemo(() => getAudibleArmedMidiTrack(timeline), [timeline])

  useEffect(() => {
    onActiveNotesChange?.(activeMidiNotes)
  }, [activeMidiNotes, onActiveNotesChange])

  useEffect(() => {
    const previousSynth = synthRef.current
    previousSynth?.releaseAll?.()
    previousSynth?.dispose?.()
    synthRef.current = null
    setActiveMidiNotes((current) => (current.length === 0 ? current : []))

    if (!isInitialized || !selectedInput || !armedMidiTrack) {
      return
    }

    const synth = synthFactory(armedMidiTrack)
    if (!synth) return

    synthRef.current = synth

    selectedInput.onmidimessage = (event) => {
      if (!event.data) return

      const message = parseMidiNoteMessage(event.data)
      if (!message || synthRef.current !== synth) return

      if (message.type === 'note-on') {
        synth.noteOn(message.pitch, undefined, message.velocity)
        setActiveMidiNotes((current) =>
          current.includes(message.pitch) ? current : [...current, message.pitch]
        )
        return
      }

      synth.noteOff(message.pitch)
      setActiveMidiNotes((current) => current.filter((pitch) => pitch !== message.pitch))
    }

    return () => {
      if (selectedInput.onmidimessage) {
        selectedInput.onmidimessage = null
      }
      synth.releaseAll?.()
      synth.dispose?.()
      if (synthRef.current === synth) {
        synthRef.current = null
      }
    }
  }, [armedMidiTrack, isInitialized, selectedInput, synthFactory])

  return { activeMidiNotes }
}
