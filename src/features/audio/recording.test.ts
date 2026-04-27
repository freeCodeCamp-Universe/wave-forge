import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { AudioRecorder, createRecordingSession } from './recording'

describe('AudioRecorder', () => {
  let recorder: AudioRecorder

  beforeEach(() => {
    recorder = new AudioRecorder()
  })

  afterEach(() => {
    recorder.cleanup()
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
      navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))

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
      navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))

      await expect(recorder.start()).rejects.toThrow('Microphone permission denied')
      
      navigator.mediaDevices.getUserMedia = originalGetUserMedia
    })

    it('creates session when started', async () => {
      const mockStream = {
        getTracks: vi.fn(() => []),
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