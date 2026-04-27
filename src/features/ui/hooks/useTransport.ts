import { useState, useCallback, useEffect, useRef } from 'react'
import { AudioEngine } from '../../audio/engine'
import type { RecordedClipPlayback } from '../../audio/engine/AudioEngine'
import { scheduleTimeline, type AudioEngineLike } from '../../audio/scheduler'
import type { TimelineState, TimePosition } from '../../timeline/types'

interface UseTransportReturn {
  isPlaying: boolean
  currentTime: number
  bpm: number
  loopEnabled: boolean
  isInitialized: boolean
  initialize: () => Promise<void>
  ensureAudioReady: (source: 'play' | 'record') => Promise<void>
  play: () => void
  pause: () => void
  stop: () => void
  setBpm: (bpm: number) => void
  toggleLoop: () => void
  seekTo: (time: TimePosition) => void
}

interface UseTransportOptions {
  timeline: TimelineState
  recordedClips?: RecordedClipPlayback[]
  initialBpm?: number
}

export const useTransport = (options: UseTransportOptions): UseTransportReturn => {
  const { timeline, recordedClips = [], initialBpm = 120 } = options

  const engineRef = useRef<AudioEngine | null>(null)
  const initializePromiseRef = useRef<Promise<void> | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [bpm, setBpmState] = useState(initialBpm)
  const [loopEnabled, setLoopEnabled] = useState(false)
  const [isInitialized, setIsInitialized] = useState(false)

  const initialize = useCallback(async () => {
    if (engineRef.current || isInitialized) return

    if (initializePromiseRef.current) {
      await initializePromiseRef.current
      return
    }

    initializePromiseRef.current = (async () => {
      const engine = new AudioEngine({ bpm: initialBpm })
      await engine.initialize()
      engineRef.current = engine
      setBpmState(initialBpm)
      setIsInitialized(true)
    })()

    try {
      await initializePromiseRef.current
    } finally {
      initializePromiseRef.current = null
    }
  }, [initialBpm, isInitialized])

  const ensureAudioReady = useCallback(
    async (source: 'play' | 'record') => {
      if (!engineRef.current) {
        await initialize()
      }

      await engineRef.current!.startAudioContext(source)
    },
    [initialize]
  )

  const syncPlayhead = useCallback(() => {
    if (!engineRef.current) return
    const state = engineRef.current.getTransportState()
    const newTime = state.position
    setCurrentTime(newTime)
  }, [])

  useEffect(() => {
    let animationId: number

    const updatePlayhead = () => {
      if (isPlaying) {
        syncPlayhead()
      }
      animationId = requestAnimationFrame(updatePlayhead)
    }

    if (isPlaying) {
      animationId = requestAnimationFrame(updatePlayhead)
    }

    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
    }
  }, [isPlaying, syncPlayhead])

  const play = useCallback(async () => {
    await ensureAudioReady('play')
    const engine = engineRef.current!

    try {
      if (recordedClips.length > 0) {
        await engine.prepareRecordedClips(recordedClips)
        // eslint-disable-next-line no-console
        console.log('[useTransport] playback start with recorded clips', {
          clipCount: recordedClips.length,
        })
      } else {
        await scheduleTimeline(engine as unknown as AudioEngineLike, timeline, timeline.currentTime)
        engine.scheduleTestTone()
        // eslint-disable-next-line no-console
        console.log('[useTransport] playback start with test tone', {
          transportState: engine.getTransportState(),
        })
      }

      engine.play()
      setIsPlaying(true)
    } catch (error) {
      console.error('Failed to start playback:', error)
    }
  }, [ensureAudioReady, recordedClips, timeline])

  const pause = useCallback(() => {
    if (!engineRef.current) return
    engineRef.current.pause()
    setIsPlaying(false)
    syncPlayhead()
  }, [syncPlayhead])

  const stop = useCallback(() => {
    if (!engineRef.current) return
    engineRef.current.stop()
    setIsPlaying(false)
    setCurrentTime(0)
  }, [])

  const setBpm = useCallback((newBpm: number) => {
    if (!engineRef.current) return
    try {
      engineRef.current.setBpm(newBpm)
      setBpmState(newBpm)
    } catch (error) {
      console.error('Failed to set BPM:', error)
    }
  }, [])

  const toggleLoop = useCallback(() => {
    setLoopEnabled((prev) => !prev)
  }, [])

  const seekTo = useCallback((_time: TimePosition) => {
    if (!engineRef.current) return

    const transport = engineRef.current
    transport.stop()

    setCurrentTime(0)
    setIsPlaying(false)
  }, [])

  useEffect(() => {
    return () => {
      if (engineRef.current) {
        engineRef.current.dispose()
        engineRef.current = null
      }
      initializePromiseRef.current = null
    }
  }, [])

  return {
    isPlaying,
    currentTime,
    bpm,
    loopEnabled,
    isInitialized,
    initialize,
    ensureAudioReady,
    play,
    pause,
    stop,
    setBpm,
    toggleLoop,
    seekTo,
  }
}

export default useTransport
