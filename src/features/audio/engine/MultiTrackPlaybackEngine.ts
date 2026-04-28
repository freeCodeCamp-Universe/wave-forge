import * as Tone from 'tone'
import type { TimelineState, Track } from '../../timeline/types'
import { timePositionToBeats } from '../../timeline/operations'
import { beatsToSeconds } from '../scheduler'

interface TrackSignalChain {
  gain: Tone.Gain
  panner: Tone.Panner
  track: Track
}

export class MultiTrackPlaybackEngine {
  private trackChains: Map<string, TrackSignalChain> = new Map()
  private players: Map<string, Tone.Player> = new Map()
  private isPlaying = false

  initializeTracks(tracks: Track[]): void {
    this.disposeTrackChains()

    for (const track of tracks) {
      const gain = new Tone.Gain(track.volume)
      const panner = new Tone.Panner(track.pan)

      panner.connect(gain)
      gain.toDestination()

      this.trackChains.set(track.id, {
        gain,
        panner,
        track,
      })
    }
  }

  updateTrack(track: Track): void {
    const chain = this.trackChains.get(track.id)
    if (!chain) return

    // volume is stored as 0-1 linear, convert to dB for display but use linear for Gain node
    chain.gain.gain.rampTo(track.volume, 0.05)
    chain.panner.pan.value = track.pan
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

        player.connect(chain.panner)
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
      chain.panner.dispose()
    }
    this.trackChains.clear()
  }

  dispose(): void {
    this.stop()
    this.disposePlayers()
    this.disposeTrackChains()
  }
}
