import { useState, useCallback, useRef, useEffect } from 'react'
import { AudioRecorder, type RecordingSession } from '../../audio/recording'
import { error as logError } from '../../logging/logger'

export type RecordingStateName =
  | 'idle'
  | 'requesting-permission'
  | 'countdown'
  | 'recording'
  | 'stopping'
  | 'error'

interface UseRecordingReturn {
  recordingState: RecordingStateName
  isRecording: boolean
  isPaused: boolean
  duration: number
  countdownValue: number | null
  analyserNode: AnalyserNode | null
  mediaRecorder: MediaRecorder | null
  getWaveformData: () => Float32Array
  startRecording: (options?: StartRecordingOptions) => Promise<boolean>
  stopRecording: () => Promise<RecordingSession | null>
  pauseRecording: () => void
  resumeRecording: () => void
  cancelRecording: () => void
  isSupported: boolean
  cleanup: () => void
}

const COUNTDOWN_SECONDS = 3

interface StartRecordingOptions {
  countdownTicks?: number
  countdownIntervalMs?: number
  onCountdownStart?: () => void
  onCountdownTick?: (remainingTicks: number) => void
}

export const useRecording = (): UseRecordingReturn => {
  const recorderRef = useRef<AudioRecorder | null>(null)
  const isMountedRef = useRef(false)
  const stopInProgressRef = useRef(false)
  const [recordingState, setRecordingState] = useState<RecordingStateName>('idle')
  const [isPaused, setIsPaused] = useState(false)
  const [duration, setDuration] = useState(0)
  const [countdownValue, setCountdownValue] = useState<number | null>(null)
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null)

  const durationIntervalRef = useRef<number | null>(null)
  const countdownIntervalRef = useRef<number | null>(null)

  useEffect(() => {
    isMountedRef.current = true
    recorderRef.current = new AudioRecorder()
    return () => {
      isMountedRef.current = false
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current)
      }
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current)
      }
      if (recorderRef.current) {
        recorderRef.current.cleanup()
      }
    }
  }, [])

  const updateDuration = useCallback(() => {
    if (recorderRef.current) {
      const state = recorderRef.current.getState()
      setDuration(state.duration)
    }
  }, [])

  const getWaveformData = useCallback((): Float32Array => {
    return recorderRef.current?.getWaveformData() ?? new Float32Array(0)
  }, [])

  const clearCountdown = useCallback(() => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current)
      countdownIntervalRef.current = null
    }
    setCountdownValue(null)
  }, [])

  const clearDurationTimer = useCallback(() => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }
  }, [])

  const beginRecording = useCallback(async (): Promise<void> => {
    if (!recorderRef.current) return

    try {
      await recorderRef.current.start()
      if (!isMountedRef.current) return
      setMediaRecorder(recorderRef.current.getMediaRecorder())
      setRecordingState('recording')
      setIsPaused(false)
      setDuration(0)
      durationIntervalRef.current = window.setInterval(updateDuration, 100)
    } catch (error) {
      if (!isMountedRef.current) return
      logError('Failed to start recording:', error)
      setMediaRecorder(null)
      setRecordingState('error')
      setIsPaused(false)
      setDuration(0)
    }
  }, [updateDuration])

  const startRecording = useCallback(
    async (options: StartRecordingOptions = {}): Promise<boolean> => {
      if (!recorderRef.current) return false
      if (recordingState !== 'idle' && recordingState !== 'error') return false

      try {
        const needsPermission = !recorderRef.current.hasPermission()
        if (needsPermission) {
          setRecordingState('requesting-permission')
        }

        const hasPermission = needsPermission
          ? await recorderRef.current.requestPermission()
          : await recorderRef.current.ensureStream()
        if (!isMountedRef.current) return false
        if (!hasPermission) {
          setRecordingState('error')
          return false
        }

        setIsPaused(false)
        setDuration(0)
        const countdownTicks = options.countdownTicks ?? COUNTDOWN_SECONDS
        const countdownIntervalMs = options.countdownIntervalMs ?? 1000

        if (countdownTicks <= 0) {
          await beginRecording()
          return true
        }

        setRecordingState('countdown')
        setCountdownValue(countdownTicks)
        options.onCountdownStart?.()

        let nextValue = countdownTicks
        countdownIntervalRef.current = window.setInterval(() => {
          if (!isMountedRef.current) return
          nextValue -= 1

          if (nextValue <= 0) {
            clearCountdown()
            void beginRecording()
            return
          }

          setCountdownValue(nextValue)
          options.onCountdownTick?.(nextValue)
        }, countdownIntervalMs)

        return true
      } catch (error) {
        logError('Failed to start recording:', error)
        clearCountdown()
        setRecordingState('error')
        return false
      }
    },
    [beginRecording, clearCountdown, recordingState]
  )

  const stopRecording = useCallback(async (): Promise<RecordingSession | null> => {
    if (!recorderRef.current) return null
    if (stopInProgressRef.current) return null

    if (recordingState === 'countdown') {
      clearCountdown()
      setRecordingState('idle')
      setIsPaused(false)
      setDuration(0)
      setMediaRecorder(null)
      return null
    }

    if (recordingState !== 'recording') return null

    clearDurationTimer()
    setRecordingState('stopping')
    stopInProgressRef.current = true

    try {
      const session = await recorderRef.current.stop()
      stopInProgressRef.current = false
      if (!isMountedRef.current) return session
      setMediaRecorder(null)
      setRecordingState('idle')
      setIsPaused(false)
      setDuration(0)

      return session
    } catch (error) {
      stopInProgressRef.current = false
      if (!isMountedRef.current) return null
      logError('Failed to stop recording:', error)
      setMediaRecorder(null)
      setRecordingState('error')
      setIsPaused(false)
      return null
    }
  }, [clearCountdown, clearDurationTimer, recordingState])

  const pauseRecording = useCallback(() => {
    if (!recorderRef.current || recordingState !== 'recording') return

    recorderRef.current.pause()
    setIsPaused(true)

    clearDurationTimer()
  }, [clearDurationTimer, recordingState])

  const resumeRecording = useCallback(() => {
    if (!recorderRef.current || recordingState !== 'recording' || !isPaused) return

    recorderRef.current.resume()
    setIsPaused(false)

    durationIntervalRef.current = window.setInterval(updateDuration, 100)
  }, [recordingState, isPaused, updateDuration])

  const cancelRecording = useCallback(() => {
    if (!recorderRef.current) return

    clearCountdown()
    clearDurationTimer()

    recorderRef.current.cancel()
    stopInProgressRef.current = false
    setMediaRecorder(null)
    setRecordingState('idle')
    setIsPaused(false)
    setDuration(0)
  }, [clearCountdown, clearDurationTimer])

  const cleanup = useCallback(() => {
    clearCountdown()
    clearDurationTimer()
    if (recorderRef.current) {
      recorderRef.current.cleanup()
    }
    setMediaRecorder(null)
  }, [clearCountdown, clearDurationTimer])

  const isRecording = recordingState === 'recording' || recordingState === 'stopping'

  return {
    recordingState,
    isRecording,
    isPaused,
    duration,
    countdownValue,
    analyserNode: recorderRef.current?.analyserNode ?? null,
    mediaRecorder,
    getWaveformData,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
    isSupported: recorderRef.current?.isSupported() ?? false,
    cleanup,
  }
}
