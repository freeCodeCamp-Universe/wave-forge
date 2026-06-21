import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createTimelineState, createTrack, type TimelineState } from '../../timeline/types'
import type { MidiDevice } from './MidiManager'
import { useLiveMidiMonitoring, type LiveMidiSynth } from './useLiveMidiMonitoring'
import { DrumKitInstrument, SimpleSynth } from '../synth'

interface MockMidiInput {
  onmidimessage: ((event: { data: Uint8Array }) => void) | null
}

const createMidiInputDevice = (input: MockMidiInput): MidiDevice => ({
  id: 'input-1',
  name: 'Launchkey Mini MK3',
  type: 'input',
  connectionState: 'connected',
  input: input as unknown as MIDIInput,
})

const createArmedMidiTimeline = (patch: Partial<ReturnType<typeof createTrack>> = {}) => {
  const track = {
    ...createTrack('track-1', 'Keys', 'midi'),
    isArmed: true,
    instrument: { waveform: 'square' as const, volume: 0.7 },
    ...patch,
  }

  return {
    ...createTimelineState(),
    tracks: [track],
  }
}

const renderLiveMidiMonitoring = (
  timeline: TimelineState,
  input: MockMidiInput,
  synth: LiveMidiSynth
) => {
  const synthFactory = vi.fn(() => synth)

  return {
    synthFactory,
    ...renderHook(() =>
      useLiveMidiMonitoring({
        availableMidiInputs: [createMidiInputDevice(input)],
        selectedMidiInputId: 'input-1',
        timeline,
        synthFactory,
      })
    ),
  }
}

describe('useLiveMidiMonitoring', () => {
  it('triggers synth playback on MIDI note-on', async () => {
    const input: MockMidiInput = { onmidimessage: null }
    const synth: LiveMidiSynth = {
      noteOn: vi.fn(),
      noteOff: vi.fn(),
    }
    const { result } = renderLiveMidiMonitoring(createArmedMidiTimeline(), input, synth)

    await waitFor(() => {
      expect(input.onmidimessage).toBeTypeOf('function')
    })

    act(() => {
      input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 96]) })
    })

    expect(synth.noteOn).toHaveBeenCalledWith(60, undefined, 96)
    expect(result.current.activeMidiNotes).toEqual([60])
  })

  it('releases synth playback on MIDI note-off', async () => {
    const input: MockMidiInput = { onmidimessage: null }
    const synth: LiveMidiSynth = {
      noteOn: vi.fn(),
      noteOff: vi.fn(),
    }
    const { result } = renderLiveMidiMonitoring(createArmedMidiTimeline(), input, synth)

    await waitFor(() => {
      expect(input.onmidimessage).toBeTypeOf('function')
    })

    act(() => {
      input.onmidimessage?.({ data: new Uint8Array([0x90, 64, 100]) })
      input.onmidimessage?.({ data: new Uint8Array([0x80, 64, 0]) })
    })

    expect(synth.noteOff).toHaveBeenCalledWith(64)
    expect(result.current.activeMidiNotes).toEqual([])
  })

  it('passes MIDI note velocity to synth playback', async () => {
    const input: MockMidiInput = { onmidimessage: null }
    const synth: LiveMidiSynth = {
      noteOn: vi.fn(),
      noteOff: vi.fn(),
    }
    renderLiveMidiMonitoring(createArmedMidiTimeline(), input, synth)

    await waitFor(() => {
      expect(input.onmidimessage).toBeTypeOf('function')
    })

    act(() => {
      input.onmidimessage?.({ data: new Uint8Array([0x90, 67, 32]) })
    })

    expect(synth.noteOn).toHaveBeenCalledWith(67, undefined, 32)
  })

  it('triggers DrumKitInstrument for armed Drum Kit tracks from MIDI input', async () => {
    const drumNoteOnSpy = vi.spyOn(DrumKitInstrument.prototype, 'noteOn')
    const synthNoteOnSpy = vi.spyOn(SimpleSynth.prototype, 'noteOn')
    const input: MockMidiInput = { onmidimessage: null }
    const createAudioParam = () => ({
      value: 0,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    })
    class FakeAudioContext {
      currentTime = 0
      sampleRate = 44100
      state = 'running'
      destination = { connect: vi.fn(), disconnect: vi.fn() }
      resume = vi.fn()
      close = vi.fn()
      createGain = vi.fn(() => ({
        gain: createAudioParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      }))
      createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: createAudioParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      }))
      createBufferSource = vi.fn(() => ({
        buffer: null,
        playbackRate: createAudioParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      }))
      createBiquadFilter = vi.fn(() => ({
        type: 'lowpass',
        frequency: createAudioParam(),
        Q: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }))
      createBuffer = vi.fn((channels: number, length: number, sampleRate: number) => ({
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: vi.fn(() => new Float32Array(length)),
      }))
    }
    const originalAudioContext = window.AudioContext

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: FakeAudioContext,
    })

    try {
      renderHook(() =>
        useLiveMidiMonitoring({
          availableMidiInputs: [createMidiInputDevice(input)],
          selectedMidiInputId: 'input-1',
          timeline: createArmedMidiTimeline({
            instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
          }),
        })
      )

      await waitFor(() => {
        expect(input.onmidimessage).toBeTypeOf('function')
      })

      act(() => {
        input.onmidimessage?.({ data: new Uint8Array([0x90, 36, 110]) })
      })

      expect(drumNoteOnSpy).toHaveBeenCalledWith(36, undefined, 110)
      expect(synthNoteOnSpy).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'AudioContext', {
        configurable: true,
        value: originalAudioContext,
      })
      drumNoteOnSpy.mockRestore()
      synthNoteOnSpy.mockRestore()
    }
  })

  it('buffers MIDI messages without synth playback when no MIDI track is armed', async () => {
    const input: MockMidiInput = { onmidimessage: null }
    const synth: LiveMidiSynth = {
      noteOn: vi.fn(),
      noteOff: vi.fn(),
    }
    const onMidiNoteMessage = vi.fn()
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Keys', 'midi')],
    }
    const synthFactory = vi.fn(() => synth)

    renderHook(() =>
      useLiveMidiMonitoring({
        availableMidiInputs: [createMidiInputDevice(input)],
        selectedMidiInputId: 'input-1',
        timeline,
        synthFactory,
        onMidiNoteMessage,
      })
    )

    await waitFor(() => {
      expect(input.onmidimessage).toBeTypeOf('function')
    })

    act(() => {
      input.onmidimessage?.({ data: new Uint8Array([0x90, 60, 96]) })
    })

    expect(synthFactory).not.toHaveBeenCalled()
    expect(synth.noteOn).not.toHaveBeenCalled()
    expect(onMidiNoteMessage).toHaveBeenCalledWith({ type: 'note-on', pitch: 60, velocity: 96 })
  })

  it('ignores MIDI before the app is initialized', () => {
    const input: MockMidiInput = { onmidimessage: null }
    const synth: LiveMidiSynth = {
      noteOn: vi.fn(),
      noteOff: vi.fn(),
    }
    const synthFactory = vi.fn(() => synth)

    renderHook(() =>
      useLiveMidiMonitoring({
        availableMidiInputs: [createMidiInputDevice(input)],
        selectedMidiInputId: 'input-1',
        timeline: createArmedMidiTimeline(),
        isInitialized: false,
        synthFactory,
      })
    )

    expect(synthFactory).not.toHaveBeenCalled()
    expect(input.onmidimessage).toBeNull()
  })
})
