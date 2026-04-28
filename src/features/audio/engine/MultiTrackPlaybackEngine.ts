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
      const gain = new Tone.Gain(this.dbToGain(track.volume))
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

    chain.gain.gain.value = this.dbToGain(track.volume)
    chain.panner.pan.value = track.pan
    chain.track = track
  }

  scheduleClips(timeline: TimelineState): void {
    this.disposePlayers()

    const hasSolo = timeline.tracks.some(t => t.solo)
    let scheduledCount = 0

    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) continue

      const shouldPlay = hasSolo ? track.solo : !track.muted
      if (!shouldPlay) continue

      for (const clip of track.clips) {
        if (!clip.audioBufferId) continue

        const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
        const durationBeats = timePositionToBeats(clip.duration, timeline.timeSignature)
        const startTime = beatsToSeconds(startBeat, timeline.bpm)
        const duration = beatsToSeconds(durationBeats, timeline.bpm)

        const player = new Tone.Player({
          url: clip.audioBufferId,
          onload: () => {
            // eslint-disable-next-line no-console
            console.log('[MultiTrackPlaybackEngine] clip loaded', {
              clipId: clip.id,
              trackId: track.id,
            })
          },
        })

        player.connect(chain.panner)

        Tone.getTransport().scheduleOnce((time) => {
          player.start(time, 0, duration)
        }, startTime)

        this.players.set(clip.id, player)
        scheduledCount++
      }
    }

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

  private dbToGain(db: number): number {
    return Math.pow(10, db / 20)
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
