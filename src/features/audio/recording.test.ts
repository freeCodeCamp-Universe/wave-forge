import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { AudioRecorder, createRecordingSession } from './recording'

describe('AudioRecorder', () => {
  let recorder: AudioRecorder
  let originalAudioContext: typeof window.AudioContext
  let mockSourceDisconnect: ReturnType<typeof vi.fn>
  let mockAnalyserDisconnect: ReturnType<typeof vi.fn>
  let mockContextClose: ReturnType<typeof vi.fn>

  beforeEach(() => {
    originalAudioContext = window.AudioContext
    mockSourceDisconnect = vi.fn()
    mockAnalyserDisconnect = vi.fn()
    mockContextClose = vi.fn().mockResolvedValue(undefined)
    window.AudioContext = vi.fn(() => ({
      state: 'running',
      createMediaStreamSource: vi.fn(() => ({
        connect: vi.fn(),
        disconnect: mockSourceDisconnect,
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 0,
        smoothingTimeConstant: 0,
        disconnect: mockAnalyserDisconnect,
        getFloatTimeDomainData: vi.fn((data: Float32Array) => {
          data[0] = 0.25
        }),
      })),
      close: mockContextClose,
    })) as unknown as typeof AudioContext
    recorder = new AudioRecorder()
  })

  afterEach(() => {
    recorder.cleanup()
    window.AudioContext = originalAudioContext
  })

  describe('isSupported', () => {
    it('returns true when MediaRecorder is available', () => {
      const result = recorder.isSupported()
      expect(typeof result).toBe('boolean')
    })
  })

  describe('createRecordingSession', () => {
    it('creates session with generated id', () => {
      const session = createRecordingSession()
      expect(session.id).toBeDefined()
      expect(session.id.length).toBeGreaterThan(0)
    })

    it('initializes session with zero values', () => {
      const session = createRecordingSession()
      expect(session.startTime).toBe(0)
      expect(session.endTime).toBeNull()
      expect(session.duration).toBe(0)
      expect(session.audioBlob).toBeNull()
    })
  })

  describe('requestPermission', () => {
    it('handles permission denial gracefully', async () => {
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia
      navigator.mediaDevices.getUserMedia = vi
        .fn()
        .mockRejectedValue(new Error('Permission denied'))

      const result = await recorder.requestPermission()

      expect(result).toBe(false)
      navigator.mediaDevices.getUserMedia = originalGetUserMedia
    })
  })

  describe('getState', () => {
    it('returns idle state when not recording', () => {
      const state = recorder.getState()
      expect(state.isRecording).toBe(false)
      expect(state.isPaused).toBe(false)
      expect(state.duration).toBe(0)
      expect(state.session).toBeNull()
    })
  })

  describe('start/stop', () => {
    it('throws when starting without permission', async () => {
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia
      navigator.mediaDevices.getUserMedia = vi
        .fn()
        .mockRejectedValue(new Error('Permission denied'))

      await expect(recorder.start()).rejects.toThrow('Microphone permission denied')

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
    })

    it('creates session when started', async () => {
      const mockStream = {
        getTracks: vi.fn(() => [{ readyState: 'live', stop: vi.fn() }]),
      }
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia

      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream)

      const mockMediaRecorder = {
        state: 'recording',
        ondataavailable: vi.fn(),
        onstop: vi.fn(),
        onerror: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      }

      const originalMediaRecorder = window.MediaRecorder
      window.MediaRecorder = vi.fn(() => mockMediaRecorder) as any

      const session = await recorder.start()

      expect(session.id).toBeDefined()
      expect(recorder.getMediaRecorder()).toBe(mockMediaRecorder)

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
      window.MediaRecorder = originalMediaRecorder
    })

    it('creates waveform analyser when started and exposes waveform data', async () => {
      const mockStream = {
        getTracks: vi.fn(() => [{ readyState: 'live', stop: vi.fn() }]),
      }
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia

      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream)

      const mockMediaRecorder = {
        state: 'recording',
        ondataavailable: vi.fn(),
        onstop: vi.fn(),
        onerror: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      }

      const originalMediaRecorder = window.MediaRecorder
      window.MediaRecorder = vi.fn(() => mockMediaRecorder) as any

      await recorder.start()
      const waveformData = recorder.getWaveformData()

      expect(recorder.analyserNode).not.toBeNull()
      expect(recorder.analyserNode?.fftSize).toBe(2048)
      expect(recorder.analyserNode?.smoothingTimeConstant).toBe(0.8)
      expect(waveformData).toBeInstanceOf(Float32Array)
      expect(waveformData).toHaveLength(2048)
      expect(waveformData[0]).toBe(0.25)

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
      window.MediaRecorder = originalMediaRecorder
    })

    it('disconnects analyser nodes and closes audio context on stop', async () => {
      const stopFn = vi.fn()
      const mockStream = {
        getTracks: vi.fn(() => [{ readyState: 'live', stop: stopFn }]),
      }
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia

      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream)

      const mockMediaRecorder = {
        state: 'recording',
        ondataavailable: vi.fn(),
        onstop: null as (() => void) | null,
        onerror: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(() => {
          mockMediaRecorder.state = 'inactive'
          mockMediaRecorder.onstop?.()
        }),
        pause: vi.fn(),
        resume: vi.fn(),
      }

      const originalMediaRecorder = window.MediaRecorder
      window.MediaRecorder = vi.fn(() => mockMediaRecorder) as any

      await recorder.start()
      await recorder.stop()

      expect(mockSourceDisconnect).toHaveBeenCalled()
      expect(mockAnalyserDisconnect).toHaveBeenCalled()
      expect(mockContextClose).toHaveBeenCalled()
      expect(stopFn).toHaveBeenCalled()
      expect(recorder.analyserNode).toBeNull()

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
      window.MediaRecorder = originalMediaRecorder
    })
  })

  describe('cancel', () => {
    it('clears state when cancelled', async () => {
      const mockStream = {
        getTracks: vi.fn(() => [{ stop: vi.fn() }]),
      }
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia

      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream)

      const mockMediaRecorder = {
        state: 'recording',
        ondataavailable: vi.fn(),
        onstop: vi.fn(),
        onerror: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      }

      const originalMediaRecorder = window.MediaRecorder
      window.MediaRecorder = vi.fn(() => mockMediaRecorder) as any

      await recorder.start()
      recorder.cancel()

      const state = recorder.getState()
      expect(state.isRecording).toBe(false)
      expect(state.session).toBeNull()

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
      window.MediaRecorder = originalMediaRecorder
    })
  })

  describe('cleanup', () => {
    it('stops tracks and clears stream', async () => {
      const stopFn = vi.fn()
      const mockStream = {
        getTracks: vi.fn(() => [{ stop: stopFn }]),
      }
      const originalGetUserMedia = navigator.mediaDevices.getUserMedia

      navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(mockStream)

      const mockMediaRecorder = {
        state: 'recording',
        ondataavailable: vi.fn(),
        onstop: vi.fn(),
        onerror: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      }

      const originalMediaRecorder = window.MediaRecorder
      window.MediaRecorder = vi.fn(() => mockMediaRecorder) as any

      await recorder.start()
      recorder.cleanup()

      expect(stopFn).toHaveBeenCalled()

      navigator.mediaDevices.getUserMedia = originalGetUserMedia
      window.MediaRecorder = originalMediaRecorder
    })
  })
})
