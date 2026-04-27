import { useState, useCallback, useRef, useEffect } from 'react'
import { AudioRecorder, type RecordingSession } from '../../audio/recording'

interface UseRecordingReturn {
  isRecording: boolean
  isPaused: boolean
  duration: number
  startRecording: () => Promise<boolean>
  stopRecording: () => Promise<RecordingSession | null>
  pauseRecording: () => void
  resumeRecording: () => void
  cancelRecording: () => void
  isSupported: boolean
  cleanup: () => void
}

export const useRecording = (): UseRecordingReturn => {
  const recorderRef = useRef<AudioRecorder | null>(null)
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [duration, setDuration] = useState(0)

  const durationIntervalRef = useRef<number | null>(null)

  useEffect(() => {
    recorderRef.current = new AudioRecorder()
    return () => {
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

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (!recorderRef.current) return false

    try {
      await recorderRef.current.start()
      setIsRecording(true)
      setIsPaused(false)
      setDuration(0)

      durationIntervalRef.current = window.setInterval(updateDuration, 100)

      return true
    } catch (error) {
      console.error('Failed to start recording:', error)
      return false
    }
  }, [updateDuration])

  const stopRecording = useCallback(async (): Promise<RecordingSession | null> => {
    if (!recorderRef.current || !isRecording) return null

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }

    try {
      const session = await recorderRef.current.stop()
      setIsRecording(false)
      setIsPaused(false)
      setDuration(0)

      return session
    } catch (error) {
      console.error('Failed to stop recording:', error)
      setIsRecording(false)
      setIsPaused(false)
      return null
    }
  }, [isRecording])

  const pauseRecording = useCallback(() => {
    if (!recorderRef.current || !isRecording) return

    recorderRef.current.pause()
    setIsPaused(true)

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }
  }, [isRecording])

  const resumeRecording = useCallback(() => {
    if (!recorderRef.current || !isRecording || !isPaused) return

    recorderRef.current.resume()
    setIsPaused(false)

    durationIntervalRef.current = window.setInterval(updateDuration, 100)
  }, [isRecording, isPaused, updateDuration])

  const cancelRecording = useCallback(() => {
    if (!recorderRef.current) return

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }

    recorderRef.current.cancel()
    setIsRecording(false)
    setIsPaused(false)
    setDuration(0)
  }, [])

  const cleanup = useCallback(() => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
    }
    if (recorderRef.current) {
      recorderRef.current.cleanup()
    }
  }, [])

  return {
    isRecording,
    isPaused,
    duration,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
    isSupported: recorderRef.current?.isSupported() ?? false,
    cleanup,
  }
}