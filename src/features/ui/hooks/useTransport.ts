import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import * as Tone from 'tone'
import { MultiTrackPlaybackEngine } from '../../audio/engine/MultiTrackPlaybackEngine'
import type { TrackSignalChain } from '../../audio/engine/MultiTrackPlaybackEngine'
import { createMetronomeSchedule, LightweightMetronome } from '../../audio/metronome'
import {
  getLoopRegion,
  getTimelineEndSeconds,
  wrapTransportSecondsForLoop,
} from '../../audio/scheduler'
import { timePositionToBeats } from '../../timeline/operations'
import type { TimelineState, TimePosition } from '../../timeline/types'
import type { MixerState } from '../../mixer/types'
import { debug, error as logError } from '../../logging/logger'

const PLAYHEAD_UI_UPDATE_INTERVAL_SECONDS = 1 / 30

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
  auditionMidiNote: (
    trackId: string,
    pitch: number,
    velocity?: number,
    durationSeconds?: number
  ) => Promise<boolean>
  releaseAuditionNotes: (trackId?: string) => void
}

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
  const [isInitialized, setIsInitialized] = useState(false)
  const currentTimeRef = useRef(0)
  const lastPlayheadUiUpdateRef = useRef(0)
  const projectEndSeconds = useMemo(() => getTimelineEndSeconds(timeline), [timeline])
  const loopRegion = useMemo(() => getLoopRegion(timeline), [timeline])
  const playbackLoopRegion = useMemo(() => {
    if (!loopRegion) return null
    if (projectEndSeconds <= loopRegion.startSeconds) return loopRegion
    if (projectEndSeconds >= loopRegion.endSeconds) return loopRegion

    return {
      ...loopRegion,
      endSeconds: projectEndSeconds,
      endBeat: (projectEndSeconds * timeline.bpm) / 60,
    }
  }, [loopRegion, projectEndSeconds, timeline.bpm])

  const initialize = useCallback(async () => {
    if (engineRef.current || isInitialized) return

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)
    engine.setBpm(timeline.bpm)
    engineRef.current = engine
    setBpmState(timeline.bpm)
    setIsInitialized(true)

    debug('[useTransport] initialized', {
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

  const setPlayheadTime = useCallback((time: number, options: { force?: boolean } = {}) => {
    currentTimeRef.current = time

    if (
      options.force ||
      Math.abs(time - lastPlayheadUiUpdateRef.current) >= PLAYHEAD_UI_UPDATE_INTERVAL_SECONDS
    ) {
      lastPlayheadUiUpdateRef.current = time
      setCurrentTime(time)
    }
  }, [])

  const syncPlayhead = useCallback(() => {
    const transportSeconds = Tone.getTransport().seconds
    const newTime = Number.isFinite(transportSeconds) ? Math.max(0, transportSeconds) : 0
    setPlayheadTime(newTime, { force: true })
  }, [setPlayheadTime])

  useEffect(() => {
    if (!isPlaying) return

    let animationId: number

    const updatePlayhead = () => {
      const transportSeconds = Tone.getTransport().seconds
      const nextTime = Number.isFinite(transportSeconds) ? Math.max(0, transportSeconds) : 0

      if (playbackLoopRegion && nextTime >= playbackLoopRegion.endSeconds) {
        Tone.getTransport().seconds = playbackLoopRegion.startSeconds
        setPlayheadTime(playbackLoopRegion.startSeconds, { force: true })
        animationId = requestAnimationFrame(updatePlayhead)
        return
      }

      if (!playbackLoopRegion && projectEndSeconds > 0 && nextTime >= projectEndSeconds) {
        engineRef.current?.stop()
        metronomeRef.current?.clearTransportClicks()
        Tone.getTransport().seconds = projectEndSeconds
        setPlayheadTime(projectEndSeconds, { force: true })
        setIsPlaying(false)
        return
      }

      setPlayheadTime(nextTime)
      animationId = requestAnimationFrame(updatePlayhead)
    }

    animationId = requestAnimationFrame(updatePlayhead)

    return () => {
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
    }
  }, [isPlaying, mixerState, playbackLoopRegion, projectEndSeconds, setPlayheadTime, timeline])

  const play = useCallback(async () => {
    if (projectEndSeconds <= 0) {
      setIsPlaying(false)
      setPlayheadTime(0, { force: true })
      Tone.getTransport().seconds = 0
      Tone.getTransport().position = 0
      return
    }

    await ensureAudioReady('play')

    const engine = engineRef.current!
    engine.initializeTracks(timeline.tracks, mixerState)
    const baseStartSeconds =
      Number.isFinite(currentTimeRef.current) && currentTimeRef.current < projectEndSeconds
        ? Math.max(0, currentTimeRef.current)
        : 0
    const startSeconds = playbackLoopRegion
      ? wrapTransportSecondsForLoop(baseStartSeconds, timeline)
      : baseStartSeconds
    Tone.getTransport().seconds = startSeconds
    setPlayheadTime(startSeconds, { force: true })
    engine.applyAutomation(timeline, (startSeconds * timeline.bpm) / 60)
    engine.configureTransportLoop(playbackLoopRegion)

    debug('[useTransport] scheduling clips...', {
      trackCount: timeline.tracks.length,
      clipCount: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
    })

    await engine.scheduleClips(timeline, mixerState, {
      playheadSeconds: startSeconds,
      loopEndSeconds: playbackLoopRegion?.endSeconds,
    })
    engine.scheduleAutomation(timeline, {
      playheadSeconds: startSeconds,
      loopEndSeconds: playbackLoopRegion?.endSeconds,
    })
    metronomeRef.current?.clearTransportClicks()
    if (metronomeEnabled) {
      if (!metronomeRef.current) {
        metronomeRef.current = new LightweightMetronome()
      }
      const startBeat = (startSeconds * timeline.bpm) / 60
      const endBeat = ((playbackLoopRegion?.endSeconds ?? projectEndSeconds) * timeline.bpm) / 60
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

    debug('[useTransport] playback started', {
      trackCount: timeline.tracks.length,
      clipCount: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
      transportState: Tone.getTransport().state,
    })
  }, [
    ensureAudioReady,
    timeline,
    mixerState,
    projectEndSeconds,
    playbackLoopRegion,
    metronomeEnabled,
    setPlayheadTime,
  ])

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
    setPlayheadTime(0, { force: true })
  }, [setPlayheadTime])

  const rewind = useCallback(() => {
    engineRef.current?.stop()
    metronomeRef.current?.clearTransportClicks()
    Tone.getTransport().seconds = 0
    Tone.getTransport().position = 0
    setIsPlaying(false)
    setPlayheadTime(0, { force: true })
  }, [setPlayheadTime])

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
      logError('Failed to set BPM:', error)
    }
  }, [])

  const toggleLoop = useCallback(() => undefined, [])

  const seekTo = useCallback(
    (time: TimePosition) => {
      if (!engineRef.current) return

      const totalBeats = timePositionToBeats(time, timeline.timeSignature)
      const seconds = Math.max(0, (totalBeats / timeline.bpm) * 60)

      Tone.getTransport().seconds = seconds
      setPlayheadTime(seconds, { force: true })
    },
    [setPlayheadTime, timeline]
  )

  const seekToSeconds = useCallback(
    (seconds: number) => {
      const nextSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
      Tone.getTransport().seconds = nextSeconds
      setPlayheadTime(nextSeconds, { force: true })
    },
    [setPlayheadTime]
  )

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

  const auditionMidiNote = useCallback(
    async (trackId: string, pitch: number, velocity?: number, durationSeconds?: number) => {
      await ensureAudioReady('play')
      const engine = engineRef.current
      if (!engine) return false

      if (!engine.getTrackChain(trackId) || !isPlaying) {
        engine.initializeTracks(timeline.tracks, mixerState)
      } else {
        const track = timeline.tracks.find((item) => item.id === trackId)
        if (track) {
          engine.updateTrack(track)
        }
      }

      return engine.auditionNote(trackId, pitch, velocity, durationSeconds)
    },
    [ensureAudioReady, isPlaying, mixerState, timeline.tracks]
  )

  const releaseAuditionNotes = useCallback((trackId?: string) => {
    engineRef.current?.releaseAuditionNotes(trackId)
  }, [])

  return {
    isPlaying,
    currentTime,
    bpm,
    loopEnabled: timeline.loopEnabled,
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
    auditionMidiNote,
    releaseAuditionNotes,
  }
}

export default useTransport
