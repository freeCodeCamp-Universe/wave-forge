import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecordingSession } from '../../audio/recording'
import { useRecording } from './useRecording'

type MockMediaRecorderInstance = {
  state: 'inactive' | 'recording' | 'paused'
  ondataavailable: ((event: { data: Blob }) => void) | null
  onstop: (() => void) | null
  onerror: ((event: Event) => void) | null
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
  resume: ReturnType<typeof vi.fn>
}

type MockTrack = {
  readyState: 'live' | 'ended'
  stop: ReturnType<typeof vi.fn>
}

type MockStream = {
  tracks: MockTrack[]
  getTracks: ReturnType<typeof vi.fn<() => MockTrack[]>>
}

const createMockStream = (): MockStream => {
  const stream: MockStream = {
    tracks: [
      {
        readyState: 'live',
        stop: vi.fn(function (this: MockTrack) {
          this.readyState = 'ended'
        }),
      },
    ],
    getTracks: vi.fn(function (this: MockStream) {
      return this.tracks
    }),
  }

  return stream
}

const createMockMediaRecorder = (): MockMediaRecorderInstance => {
  const recorder: MockMediaRecorderInstance = {
    state: 'inactive',
    ondataavailable: null,
    onstop: null,
    onerror: null,
    start: vi.fn(() => {
      recorder.state = 'recording'
      recorder.ondataavailable?.({ data: new Blob(['audio']) })
    }),
    stop: vi.fn(() => {
      recorder.state = 'inactive'
      recorder.onstop?.()
    }),
    pause: vi.fn(() => {
      recorder.state = 'paused'
    }),
    resume: vi.fn(() => {
      recorder.state = 'recording'
    }),
  }

  return recorder
}

describe('useRecording countdown behavior', () => {
  const originalMediaRecorder = window.MediaRecorder
  const originalAudioContext = window.AudioContext
  let mediaRecorderInstances: MockMediaRecorderInstance[]
  let streamInstances: MockStream[]
  let getUserMedia: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    mediaRecorderInstances = []
    streamInstances = []
    getUserMedia = vi.fn().mockImplementation(() => {
      const stream = createMockStream()
      streamInstances.push(stream)
      return Promise.resolve(stream)
    })
    navigator.mediaDevices.getUserMedia = getUserMedia
    window.AudioContext = vi.fn(() => ({
      state: 'running',
      createMediaStreamSource: vi.fn(() => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 0,
        smoothingTimeConstant: 0,
        disconnect: vi.fn(),
        getFloatTimeDomainData: vi.fn(),
      })),
      close: vi.fn().mockResolvedValue(undefined),
    })) as unknown as typeof AudioContext
    window.MediaRecorder = vi.fn(() => {
      const recorder = createMockMediaRecorder()
      mediaRecorderInstances.push(recorder)
      return recorder
    }) as unknown as typeof MediaRecorder
  })

  afterEach(() => {
    vi.useRealTimers()
    window.MediaRecorder = originalMediaRecorder
    window.AudioContext = originalAudioContext
  })

  it('requests permission before showing 3, 2, 1 and then starts recording', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(result.current.recordingState).toBe('countdown')
    expect(result.current.countdownValue).toBe(3)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current.countdownValue).toBe(2)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(result.current.countdownValue).toBe(1)

    await act(async () => {
      vi.advanceTimersByTime(1000)
      await Promise.resolve()
    })

    expect(result.current.recordingState).toBe('recording')
    expect(result.current.countdownValue).toBeNull()
    expect(result.current.mediaRecorder).toBe(mediaRecorderInstances[0])
    expect(mediaRecorderInstances[0].start).toHaveBeenCalledTimes(1)
  })

  it('cancels countdown before MediaRecorder starts', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    act(() => {
      result.current.cancelRecording()
      vi.advanceTimersByTime(3000)
    })

    expect(result.current.recordingState).toBe('idle')
    expect(result.current.countdownValue).toBeNull()
    expect(mediaRecorderInstances).toHaveLength(0)
  })

  it('uses custom count-in ticks before MediaRecorder starts', async () => {
    const onCountdownStart = vi.fn()
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording({
        countdownTicks: 4,
        countdownIntervalMs: 250,
        onCountdownStart,
      })
    })

    expect(onCountdownStart).toHaveBeenCalledTimes(1)
    expect(result.current.recordingState).toBe('countdown')
    expect(result.current.countdownValue).toBe(4)

    act(() => {
      vi.advanceTimersByTime(750)
    })
    expect(result.current.countdownValue).toBe(1)
    expect(mediaRecorderInstances).toHaveLength(0)

    await act(async () => {
      vi.advanceTimersByTime(250)
      await Promise.resolve()
    })

    expect(result.current.recordingState).toBe('recording')
    expect(mediaRecorderInstances[0].start).toHaveBeenCalledTimes(1)
  })

  it('starts recording immediately when count-in is off', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording({ countdownTicks: 0 })
    })

    expect(result.current.recordingState).toBe('recording')
    expect(result.current.countdownValue).toBeNull()
    expect(mediaRecorderInstances[0].start).toHaveBeenCalledTimes(1)
  })

  it('re-enters countdown without showing permission pending after permission has been granted', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    await act(async () => {
      vi.advanceTimersByTime(3000)
      await Promise.resolve()
    })

    await act(async () => {
      await result.current.stopRecording()
    })

    await act(async () => {
      await result.current.startRecording()
    })

    expect(result.current.recordingState).toBe('countdown')
    expect(result.current.countdownValue).toBe(3)
  })

  it('calls MediaRecorder.stop exactly once and releases mic tracks after recording stops', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    await act(async () => {
      vi.advanceTimersByTime(3000)
      await Promise.resolve()
    })

    const stopPromise = act(async () => {
      await Promise.all([result.current.stopRecording(), result.current.stopRecording()])
    })
    await stopPromise

    expect(mediaRecorderInstances[0].stop).toHaveBeenCalledTimes(1)
    expect(streamInstances[0].tracks[0].stop).toHaveBeenCalledTimes(1)
    expect(streamInstances[0].tracks[0].readyState).toBe('ended')
    expect(result.current.recordingState).toBe('idle')
    expect(result.current.mediaRecorder).toBeNull()
  })

  it('returns the finalized recording session when stopped', async () => {
    const { result } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    await act(async () => {
      vi.advanceTimersByTime(3000)
      await Promise.resolve()
    })

    const sessions: RecordingSession[] = []
    await act(async () => {
      const stoppedSession = await result.current.stopRecording()
      if (stoppedSession) {
        sessions.push(stoppedSession)
      }
    })

    expect(sessions[0]?.audioBlob).toBeInstanceOf(Blob)
    expect(sessions[0]?.audioBlob?.size).toBeGreaterThan(0)
    expect(sessions[0]?.duration).toBeGreaterThanOrEqual(0)
    expect(mediaRecorderInstances[0].stop).toHaveBeenCalledTimes(1)
    expect(result.current.recordingState).toBe('idle')
  })

  it('clears countdown timers on unmount', async () => {
    const { result, unmount } = renderHook(() => useRecording())

    await act(async () => {
      await result.current.startRecording()
    })

    unmount()

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(mediaRecorderInstances).toHaveLength(0)
  })
})
