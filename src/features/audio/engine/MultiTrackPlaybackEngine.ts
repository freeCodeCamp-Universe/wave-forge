import * as Tone from 'tone'
import type { TimelineState, Track } from '../../timeline/types'
import { timePositionToBeats } from '../../timeline/operations'
import { beatsToSeconds } from '../scheduler'
import { EffectsChain } from '../effects/EffectsChain'

export interface TrackSignalChain {
  gain: Tone.Gain
  panner: Tone.Panner
  analyser: Tone.Analyser
  effectsChain: EffectsChain
  track: Track
}

export class MultiTrackPlaybackEngine {
  private trackChains: Map<string, TrackSignalChain> = new Map()
  private players: Map<string, Tone.Player> = new Map()
  private isPlaying = false
  private masterGain: Tone.Gain | null = null
  private masterAnalyser: Tone.Analyser | null = null

  initializeTracks(tracks: Track[]): void {
    this.disposeTrackChains()

    // Create master bus
    this.masterGain = new Tone.Gain(1)
    this.masterAnalyser = new Tone.Analyser('waveform', 256)
    this.masterGain.connect(this.masterAnalyser)
    this.masterAnalyser.toDestination()

    for (const track of tracks) {
      const gain = new Tone.Gain(track.volume)
      const panner = new Tone.Panner(track.pan)
      const analyser = new Tone.Analyser('waveform', 256)
      const effectsChain = new EffectsChain()

      // Initialize EQ from track values
      effectsChain.setEqLow(track.eqLow)
      effectsChain.setEqMid(track.eqMid)
      effectsChain.setEqHigh(track.eqHigh)

      gain.connect(effectsChain.inputNode)
      effectsChain.connect(analyser)
      analyser.connect(panner)
      panner.connect(this.masterGain!)

      this.trackChains.set(track.id, {
        gain,
        panner,
        analyser,
        effectsChain,
        track,
      })
    }
  }

  updateTrack(track: Track): void {
    const chain = this.trackChains.get(track.id)
    if (!chain) return

    chain.gain.gain.rampTo(track.volume, 0.05)
    chain.panner.pan.rampTo(track.pan, 0.05)
    chain.effectsChain.setEqLow(track.eqLow)
    chain.effectsChain.setEqMid(track.eqMid)
    chain.effectsChain.setEqHigh(track.eqHigh)
    chain.track = track
  }

  updateTrackVolume(trackId: string, volume: number): void {
    const chain = this.trackChains.get(trackId)
    if (!chain) return
    chain.gain.gain.rampTo(volume, 0.05)
    if (chain.track) {
      chain.track.volume = volume
    }
  }

  updateTrackPan(trackId: string, pan: number): void {
    const chain = this.trackChains.get(trackId)
    if (!chain) return
    chain.panner.pan.rampTo(pan, 0.05)
    if (chain.track) {
      chain.track.pan = pan
    }
  }

  getTrackChain(trackId: string): TrackSignalChain | undefined {
    return this.trackChains.get(trackId)
  }

  async scheduleClips(timeline: TimelineState): Promise<void> {
    this.disposePlayers()

    const hasSolo = timeline.tracks.some(t => t.solo)
    let scheduledCount = 0
    const loadPromises: Promise<void>[] = []

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] scheduleClips called', {
      trackCount: timeline.tracks.length,
      hasSolo,
      soloTracks: timeline.tracks.filter(t => t.solo).map(t => t.name),
      nonMutedTracks: timeline.tracks.filter(t => !t.muted).map(t => t.name),
    })

    // First pass: create players and start loading audio
    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) {
        // eslint-disable-next-line no-console
        console.log('[MultiTrackPlaybackEngine] no chain for track', track.id)
        continue
      }

      const shouldPlay = hasSolo ? track.solo : !track.muted
      if (!shouldPlay) {
        // eslint-disable-next-line no-console
        console.log('[MultiTrackPlaybackEngine] skipping track', {
          trackId: track.id,
          name: track.name,
          solo: track.solo,
          muted: track.muted,
        })
        continue
      }

      // eslint-disable-next-line no-console
      console.log('[MultiTrackPlaybackEngine] processing track', {
        trackId: track.id,
        name: track.name,
        clipCount: track.clips.length,
      })

      for (const clip of track.clips) {
        if (!clip.audioBufferId) {
          // eslint-disable-next-line no-console
          console.log('[MultiTrackPlaybackEngine] clip has no audioBufferId', clip.id)
          continue
        }

        const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
        const durationBeats = timePositionToBeats(clip.duration, timeline.timeSignature)
        const startTime = beatsToSeconds(startBeat, timeline.bpm)
        const duration = beatsToSeconds(durationBeats, timeline.bpm)

        // eslint-disable-next-line no-console
        console.log('[MultiTrackPlaybackEngine] creating player for clip', {
          clipId: clip.id,
          startTime,
          duration,
          audioBufferId: clip.audioBufferId,
        })

        const player = new Tone.Player()
        const loadPromise = new Promise<void>((resolve) => {
          player.load(clip.audioBufferId!).then(() => {
            // eslint-disable-next-line no-console
            console.log('[MultiTrackPlaybackEngine] clip loaded', {
              clipId: clip.id,
              trackId: track.id,
            })
            resolve()
          }).catch((err) => {
            console.error('[MultiTrackPlaybackEngine] failed to load clip', {
              clipId: clip.id,
              error: err,
            })
            resolve() // Resolve anyway to not block other clips
          })
        })

        loadPromises.push(loadPromise)

        player.connect(chain.gain)
        player.sync().start(startTime, 0, duration)

        this.players.set(clip.id, player)
        scheduledCount++
      }
    }

    // Wait for all audio to load before returning
    await Promise.all(loadPromises)

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] clips scheduled', {
      count: scheduledCount,
      transportState: Tone.getTransport().state,
      activeTracks: this.getActiveTrackNames(timeline),
    })
  }

  play(): void {
    if (this.isPlaying) return

    Tone.getTransport().start()
    this.isPlaying = true

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] playback started', {
      transportState: Tone.getTransport().state,
    })
  }

  stop(): void {
    Tone.getTransport().stop()
    Tone.getTransport().position = 0
    this.disposePlayers()
    this.isPlaying = false

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] playback stopped')
  }

  pause(): void {
    Tone.getTransport().pause()
    this.isPlaying = false
  }

  setBpm(bpm: number): void {
    Tone.getTransport().bpm.value = bpm
  }

  getActiveTrackNames(timeline: TimelineState): string[] {
    const hasSolo = timeline.tracks.some(t => t.solo)
    return timeline.tracks
      .filter(t => hasSolo ? t.solo : !t.muted)
      .map(t => t.name)
  }

  getTrackLevel(trackId: string): number {
    const chain = this.trackChains.get(trackId)
    if (!chain) return 0

    const waveform = chain.analyser.getValue() as Float32Array
    let sum = 0
    for (let i = 0; i < waveform.length; i++) {
      sum += waveform[i] * waveform[i]
    }
    const rms = Math.sqrt(sum / waveform.length)
    return Math.min(1, rms * 3) // Scale for visibility
  }

  getMasterLevel(): number {
    if (!this.masterAnalyser) return 0

    const waveform = this.masterAnalyser.getValue() as Float32Array
    let sum = 0
    for (let i = 0; i < waveform.length; i++) {
      sum += waveform[i] * waveform[i]
    }
    const rms = Math.sqrt(sum / waveform.length)
    return Math.min(1, rms * 3) // Scale for visibility
  }

  setMasterVolume(volume: number): void {
    if (this.masterGain) {
      this.masterGain.gain.rampTo(volume, 0.05)
    }
  }

  private disposePlayers(): void {
    for (const player of this.players.values()) {
      player.stop()
      player.dispose()
    }
    this.players.clear()
    Tone.getTransport().cancel(0)
  }

  private disposeTrackChains(): void {
    for (const chain of this.trackChains.values()) {
      chain.gain.dispose()
      chain.analyser.dispose()
      chain.panner.dispose()
      chain.effectsChain.dispose()
    }
    this.trackChains.clear()
  }

  dispose(): void {
    this.stop()
    this.disposePlayers()
    this.disposeTrackChains()
    if (this.masterGain) {
      this.masterGain.dispose()
      this.masterGain = null
    }
    if (this.masterAnalyser) {
      this.masterAnalyser.dispose()
      this.masterAnalyser = null
    }
  }
}
