import { act, renderHook } from '@testing-library/react'
import * as Tone from 'tone'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createMidiClip,
  createTimePosition,
  createTimelineState,
  createTrack,
} from '../../timeline/types'
import { MultiTrackPlaybackEngine } from '../../audio/engine/MultiTrackPlaybackEngine'
import { useTransport } from './useTransport'

const createPlayableTimeline = () => {
  const midiClip = createMidiClip(
    'midi-clip',
    'MIDI',
    createTimePosition(1, 0, 0),
    createTimePosition(2, 0, 0),
    '#dbb8ff',
    [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
  )

  return {
    ...createTimelineState(120, [4, 4]),
    tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
  }
}

const createAudioTimeline = () => ({
  ...createTimelineState(120, [4, 4]),
  tracks: [
    {
      ...createTrack('track-audio', 'Audio Track'),
      clips: [
        {
          id: 'audio-clip',
          name: 'Audio',
          startTime: createTimePosition(1, 0, 0),
          duration: createTimePosition(2, 0, 0),
          color: '#99c9ff',
          type: 'audio' as const,
          audioBufferId: 'audio-buffer',
        },
      ],
    },
  ],
})

describe('useTransport', () => {
  let rafCallback: ((time: number) => void) | null = null

  beforeEach(() => {
    rafCallback = null
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: (time: number) => void) => {
        rafCallback = callback
        return 1
      })
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    Tone.getTransport().seconds = 0
    Tone.getTransport().position = 0
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('rewinds from stopped by moving playhead to 0', () => {
    const { result } = renderHook(() => useTransport({ timeline: createPlayableTimeline() }))

    act(() => {
      result.current.seekToSeconds(3)
    })
    expect(result.current.currentTime).toBe(3)

    act(() => {
      result.current.rewind()
    })

    expect(result.current.currentTime).toBe(0)
    expect(Tone.getTransport().seconds).toBe(0)
  })

  it('rewinds while playing by stopping playback and moving playhead to 0', async () => {
    const { result } = renderHook(() => useTransport({ timeline: createPlayableTimeline() }))

    await act(async () => {
      await result.current.play()
    })
    expect(result.current.isPlaying).toBe(true)

    act(() => {
      result.current.rewind()
    })

    expect(result.current.isPlaying).toBe(false)
    expect(result.current.currentTime).toBe(0)
    expect(Tone.getTransport().state).toBe('stopped')
  })

  it('auto-stops playback at the project end', async () => {
    const { result } = renderHook(() => useTransport({ timeline: createPlayableTimeline() }))

    await act(async () => {
      await result.current.play()
    })

    act(() => {
      Tone.getTransport().seconds = 2
      rafCallback?.(0)
    })

    expect(result.current.isPlaying).toBe(false)
    expect(result.current.currentTime).toBe(2)
    expect(Tone.getTransport().state).toBe('stopped')
  })

  it('wraps playback to the loop start at the loop end', async () => {
    const timeline = {
      ...createPlayableTimeline(),
      loopEnabled: true,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(2, 0, 0),
    }
    const { result } = renderHook(() => useTransport({ timeline }))

    await act(async () => {
      await result.current.play()
    })

    await act(async () => {
      Tone.getTransport().seconds = 2
      rafCallback?.(0)
    })

    expect(result.current.isPlaying).toBe(true)
    expect(result.current.currentTime).toBe(0)
    expect(Tone.getTransport().seconds).toBe(0)
  })

  it('wraps at the project end when the loop region extends past recorded audio', async () => {
    const timeline = {
      ...createAudioTimeline(),
      loopEnabled: true,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(5, 0, 0),
    }
    const { result } = renderHook(() => useTransport({ timeline }))

    await act(async () => {
      await result.current.play()
    })

    await act(async () => {
      Tone.getTransport().seconds = 2
      rafCallback?.(0)
    })

    expect(result.current.isPlaying).toBe(true)
    expect(result.current.currentTime).toBe(0)
    expect(Tone.getTransport().seconds).toBe(0)
  })

  it('keeps looping on the Tone transport without rescheduling clips at each wrap', async () => {
    const scheduleSpy = vi.spyOn(MultiTrackPlaybackEngine.prototype, 'scheduleClips')
    const timeline = {
      ...createPlayableTimeline(),
      loopEnabled: true,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(2, 0, 0),
    }
    const { result } = renderHook(() => useTransport({ timeline }))

    await act(async () => {
      await result.current.play()
    })
    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(Tone.getTransport().loop).toBe(true)
    expect(Tone.getTransport().loopStart).toBe(0)
    expect(Tone.getTransport().loopEnd).toBe(2)

    await act(async () => {
      Tone.getTransport().seconds = 2
      rafCallback?.(0)
    })

    expect(scheduleSpy).toHaveBeenCalledTimes(1)
    expect(result.current.currentTime).toBe(0)
  })

  it('schedules metronome clicks during playback when enabled', async () => {
    const { result } = renderHook(() =>
      useTransport({ timeline: createAudioTimeline(), metronomeEnabled: true })
    )

    await act(async () => {
      await result.current.play()
    })

    const scheduleOnceMock = Tone.getTransport().scheduleOnce as unknown as ReturnType<typeof vi.fn>
    const scheduledTimes = scheduleOnceMock.mock.calls.map((call: unknown[]) => call[1])
    expect(scheduledTimes).toEqual(expect.arrayContaining([0, 0.5, 1, 1.5]))
  })
})
