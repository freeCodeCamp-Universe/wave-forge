import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import * as Tone from 'tone'
import { MultiTrackPlaybackEngine } from '../../audio/engine/MultiTrackPlaybackEngine'
import type { TrackSignalChain } from '../../audio/engine/MultiTrackPlaybackEngine'
import { createMetronomeSchedule, LightweightMetronome } from '../../audio/metronome'
import { getTimelineEndSeconds } from '../../audio/scheduler'
import { timePositionToBeats } from '../../timeline/operations'
import type { TimelineState, TimePosition } from '../../timeline/types'
import type { MixerState } from '../../mixer/types'

/* eslint-disable no-unused-vars */
interface UseTransportReturn {
  isPlaying: boolean
  currentTime: number
  bpm: number
  loopEnabled: boolean
  isInitialized: boolean
  engine: MultiTrackPlaybackEngine | null
  initialize: () => Promise<void>
  ensureAudioReady: (source: 'play' | 'record') => Promise<void>
  play: () => Promise<void>
  pause: () => void
  stop: () => void
  rewind: () => void
  setBpm: (bpm: number) => void
  toggleLoop: () => void
  seekTo: (time: TimePosition) => void
  seekToSeconds: (seconds: number) => void
  updateTrackVolume: (trackId: string, volume: number) => void
  updateTrackPan: (trackId: string, pan: number) => void
  updateMixerState: (mixerState: MixerState) => void
  getTrackChain: (trackId: string) => TrackSignalChain | undefined
}
/* eslint-enable no-unused-vars */

interface UseTransportOptions {
  timeline: TimelineState
  mixerState?: MixerState
  initialBpm?: number
  metronomeEnabled?: boolean
}

export const useTransport = (options: UseTransportOptions): UseTransportReturn => {
  const { timeline, mixerState, initialBpm = 120, metronomeEnabled = false } = options

  const engineRef = useRef<MultiTrackPlaybackEngine | null>(null)
  const metronomeRef = useRef<LightweightMetronome | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [bpm, setBpmState] = useState(initialBpm)
  const [loopEnabled, setLoopEnabled] = useState(false)
  const [isInitialized, setIsInitialized] = useState(false)
  const projectEndSeconds = useMemo(() => getTimelineEndSeconds(timeline), [timeline])

  const initialize = useCallback(async () => {
    if (engineRef.current || isInitialized) return

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)
    engine.setBpm(timeline.bpm)
    engineRef.current = engine
    setBpmState(timeline.bpm)
    setIsInitialized(true)

    // eslint-disable-next-line no-console
    console.log('[useTransport] initialized', {
      trackCount: timeline.tracks.length,
    })
  }, [timeline, mixerState, isInitialized])

  useEffect(() => {
    if (!engineRef.current || !mixerState) return
    engineRef.current.updateMixerState(mixerState)
  }, [mixerState])

  useEffect(() => {
    const safeBpm = Math.max(20, Math.min(300, timeline.bpm))
    setBpmState(safeBpm)
    engineRef.current?.setBpm(safeBpm)
  }, [timeline.bpm])

  const ensureAudioReady = useCallback(
    async (source: 'play' | 'record') => {
      void source
      if (!engineRef.current) {
        await initialize()
      }

      await Tone.start()
    },
    [initialize]
  )

  const syncPlayhead = useCallback(() => {
    const transportSeconds = Tone.getTransport().seconds
    const newTime = Number.isFinite(transportSeconds) ? Math.max(0, transportSeconds) : 0
    setCurrentTime(newTime)
  }, [])

  useEffect(() => {
    if (!isPlaying) return

    let animationId: number

    const updatePlayhead = () => {
      const transportSeconds = Tone.getTransport().seconds
      const nextTime = Number.isFinite(transportSeconds) ? Math.max(0, transportSeconds) : 0

      if (projectEndSeconds > 0 && nextTime >= projectEndSeconds) {
        engineRef.current?.stop()
        metronomeRef.current?.clearTransportClicks()
        Tone.getTransport().seconds = projectEndSeconds
        setCurrentTime(projectEndSeconds)
        setIsPlaying(false)
        return
      }

      setCurrentTime(nextTime)
      animationId = requestAnimationFrame(updatePlayhead)
    }

    animationId = requestAnimationFrame(updatePlayhead)

    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
    }
  }, [isPlaying, projectEndSeconds])

  const play = useCallback(async () => {
    if (projectEndSeconds <= 0) {
      setIsPlaying(false)
      setCurrentTime(0)
      Tone.getTransport().seconds = 0
      Tone.getTransport().position = 0
      return
    }

    await ensureAudioReady('play')

    const engine = engineRef.current!
    engine.initializeTracks(timeline.tracks, mixerState)
    const startSeconds =
      Number.isFinite(currentTime) && currentTime < projectEndSeconds ? Math.max(0, currentTime) : 0
    Tone.getTransport().seconds = startSeconds
    setCurrentTime(startSeconds)

    // eslint-disable-next-line no-console
    console.log('[useTransport] scheduling clips...', {
      trackCount: timeline.tracks.length,
      clipCount: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
    })

    await engine.scheduleClips(timeline, mixerState)
    metronomeRef.current?.clearTransportClicks()
    if (metronomeEnabled) {
      if (!metronomeRef.current) {
        metronomeRef.current = new LightweightMetronome()
      }
      const startBeat = (startSeconds * timeline.bpm) / 60
      const endBeat = (projectEndSeconds * timeline.bpm) / 60
      metronomeRef.current.scheduleTransportClicks(
        createMetronomeSchedule({
          bpm: timeline.bpm,
          timeSignature: timeline.timeSignature,
          startBeat,
          durationBeats: Math.max(0, endBeat - startBeat),
        })
      )
    }
    engine.play()
    setIsPlaying(true)

    // eslint-disable-next-line no-console
    console.log('[useTransport] playback started', {
      trackCount: timeline.tracks.length,
      clipCount: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
      transportState: Tone.getTransport().state,
    })
  }, [ensureAudioReady, timeline, mixerState, currentTime, projectEndSeconds, metronomeEnabled])

  const pause = useCallback(() => {
    if (!engineRef.current) return
    engineRef.current.pause()
    metronomeRef.current?.clearTransportClicks()
    setIsPlaying(false)
    syncPlayhead()
  }, [syncPlayhead])

  const stop = useCallback(() => {
    engineRef.current?.stop()
    metronomeRef.current?.clearTransportClicks()
    Tone.getTransport().seconds = 0
    Tone.getTransport().position = 0
    setIsPlaying(false)
    setCurrentTime(0)
  }, [])

  const rewind = useCallback(() => {
    engineRef.current?.stop()
    metronomeRef.current?.clearTransportClicks()
    Tone.getTransport().seconds = 0
    Tone.getTransport().position = 0
    setIsPlaying(false)
    setCurrentTime(0)
  }, [])

  const setBpm = useCallback((newBpm: number) => {
    const safeBpm = Math.max(20, Math.min(300, newBpm))
    if (!engineRef.current) {
      setBpmState(safeBpm)
      return
    }
    try {
      engineRef.current.setBpm(safeBpm)
      setBpmState(safeBpm)
    } catch (error) {
      console.error('Failed to set BPM:', error)
    }
  }, [])

  const toggleLoop = useCallback(() => {
    setLoopEnabled((prev) => !prev)
  }, [])

  const seekTo = useCallback(
    (time: TimePosition) => {
      if (!engineRef.current) return

      const totalBeats = timePositionToBeats(time, timeline.timeSignature)
      const seconds = Math.max(0, (totalBeats / timeline.bpm) * 60)

      Tone.getTransport().seconds = seconds
      setCurrentTime(seconds)
    },
    [timeline]
  )

  const seekToSeconds = useCallback((seconds: number) => {
    const nextSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    Tone.getTransport().seconds = nextSeconds
    setCurrentTime(nextSeconds)
  }, [])

  const updateTrackVolume = useCallback((trackId: string, volume: number) => {
    if (!engineRef.current) return
    engineRef.current?.updateTrackVolume(trackId, volume)
  }, [])

  const updateTrackPan = useCallback((trackId: string, pan: number) => {
    if (!engineRef.current) return
    engineRef.current?.updateTrackPan(trackId, pan)
  }, [])

  const updateMixerState = useCallback((nextMixerState: MixerState) => {
    if (!engineRef.current) return
    engineRef.current.updateMixerState(nextMixerState)
  }, [])

  const getTrackChain = useCallback((trackId: string) => {
    return engineRef.current?.getTrackChain(trackId)
  }, [])

  return {
    isPlaying,
    currentTime,
    bpm,
    loopEnabled,
    isInitialized,
    engine: engineRef.current,
    initialize,
    ensureAudioReady,
    play,
    pause,
    stop,
    rewind,
    setBpm,
    toggleLoop,
    seekTo,
    seekToSeconds,
    updateTrackVolume,
    updateTrackPan,
    updateMixerState,
    getTrackChain,
  }
}

export default useTransport
