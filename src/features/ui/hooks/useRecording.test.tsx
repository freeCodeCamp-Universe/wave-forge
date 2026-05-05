import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

const createMockStream = () => ({
  getTracks: vi.fn(() => [{ readyState: 'live', stop: vi.fn() }]),
})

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
  let mediaRecorderInstances: MockMediaRecorderInstance[]
  let getUserMedia: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    mediaRecorderInstances = []
    getUserMedia = vi.fn().mockResolvedValue(createMockStream())
    navigator.mediaDevices.getUserMedia = getUserMedia
    window.MediaRecorder = vi.fn(() => {
      const recorder = createMockMediaRecorder()
      mediaRecorderInstances.push(recorder)
      return recorder
    }) as unknown as typeof MediaRecorder
  })

  afterEach(() => {
    vi.useRealTimers()
    window.MediaRecorder = originalMediaRecorder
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

  it('does not request permission again after a live stream has already been granted', async () => {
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

    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(result.current.recordingState).toBe('countdown')
    expect(result.current.countdownValue).toBe(3)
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
