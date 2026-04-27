import type { TimelineState } from '../../timeline/types'
import type { RenderConfig, RenderProgress, RenderResult, RenderPhase, RenderError } from './types'
import { audioBufferLoader } from './AudioBufferLoader'
import { encodeWAV } from './wav-encoder'

export class OfflineRenderer {
  private onProgress: ((progress: RenderProgress) => void) | null = null

  setProgressCallback(callback: (progress: RenderProgress) => void): void {
    this.onProgress = callback
  }

  private reportProgress(phase: RenderPhase, progress: number): void {
    if (this.onProgress) {
      this.onProgress({ phase, progress })
    }
  }

  async render(
    timeline: TimelineState,
    audioBuffers: Map<string, Blob>,
    config: RenderConfig
  ): Promise<RenderResult> {
    this.reportProgress('loading', 0)

    const trackBuffers = await this.loadAudioBuffers(timeline, audioBuffers, config)
    this.reportProgress('loading', 1)
    this.reportProgress('rendering', 0)

    const offlineContext = new OfflineAudioContext(
      config.sampleRate,
      config.duration * config.sampleRate,
      config.sampleRate
    )

    await this.scheduleClips(offlineContext, timeline, trackBuffers, config)
    this.reportProgress('rendering', 1)

    this.reportProgress('encoding', 0)
    const renderedBuffer = await offlineContext.startRendering()
    this.reportProgress('encoding', 1)

    const blob = encodeWAV(renderedBuffer, config)
    this.reportProgress('complete', 1)

    return { audioBuffer: renderedBuffer, blob }
  }

  private async loadAudioBuffers(
    timeline: TimelineState,
    audioBuffers: Map<string, Blob>,
    _config: RenderConfig
  ): Promise<Map<string, AudioBuffer>> {
    const loaded = new Map<string, AudioBuffer>()
    const usedIds = new Set<string>()

    for (const track of timeline.tracks) {
      for (const clip of track.clips) {
        if (clip.audioBufferId) {
          usedIds.add(clip.audioBufferId)
        }
      }
    }

    let loadedCount = 0
    const total = usedIds.size

    for (const id of usedIds) {
      const blob = audioBuffers.get(id)
      if (blob) {
        const buffer = await audioBufferLoader.loadFromBlob(id, blob)
        loaded.set(id, buffer)
      }
      loadedCount++
      this.reportProgress('loading', loadedCount / total)
    }

    return loaded
  }

  private async scheduleClips(
    context: OfflineAudioContext,
    timeline: TimelineState,
    trackBuffers: Map<string, AudioBuffer>,
    config: RenderConfig
  ): Promise<void> {
    const beatsPerSecond = timeline.bpm / 60
    const sixteenthsPerBeat = 4
    const sixteenthsPerSecond = beatsPerSecond * sixteenthsPerBeat

    for (let trackIndex = 0; trackIndex < timeline.tracks.length; trackIndex++) {
      const track = timeline.tracks[trackIndex]

      if (track.muted) continue

      const trackGain = context.createGain()
      trackGain.gain.value = this.dbToLinear(track.volume)
      trackGain.connect(context.destination)

      for (let clipIndex = 0; clipIndex < track.clips.length; clipIndex++) {
        const clip = track.clips[clipIndex]
        const audioBuffer = clip.audioBufferId
          ? trackBuffers.get(clip.audioBufferId)
          : undefined

        if (!audioBuffer) continue

        const startSeconds = this.timeToSeconds(clip.startTime, timeline.bpm) - config.startTime
        const durationSeconds = this.timeToSeconds(clip.duration, timeline.bpm)
        const clipSource = context.createBufferSource()
        clipSource.buffer = audioBuffer
        clipSource.connect(trackGain)
        clipSource.start(startSeconds, 0, durationSeconds)
      }
    }
  }

  private timeToSeconds(
    time: { bars: number; beats: number; sixteenths: number },
    bpm: number
  ): number {
    const beatsPerSecond = bpm / 60
    const totalBeats = (time.bars - 1) * 4 + time.beats + time.sixteenths / 4
    return totalBeats / beatsPerSecond
  }

  private dbToLinear(db: number): number {
    return Math.pow(10, db / 20)
  }
}

export const offlineRenderer = new OfflineRenderer()