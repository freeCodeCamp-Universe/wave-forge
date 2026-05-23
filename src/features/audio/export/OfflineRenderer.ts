import type { TimelineState } from '../../timeline/types'
import { createTimePosition } from '../../timeline/types'
import { findAutomationLane, interpolateAutomationValue, sortAutomationPoints } from '../../timeline/automation'
import { midiClipToScheduledNotes } from '../scheduler'
import { SamplerInstrument } from '../synth/SamplerInstrument'
import { SimpleSynth } from '../synth/SimpleSynth'
import type { RenderConfig, RenderProgress, RenderResult, RenderPhase } from './types'
import { audioBufferLoader } from './AudioBufferLoader'
import { encodeWAV } from './wav-encoder'

/* eslint-disable no-unused-vars */
type ProgressCallback = (progress: RenderProgress) => void
/* eslint-enable no-unused-vars */

export class OfflineRenderer {
  private onProgress: ProgressCallback | null = null

  setProgressCallback(callback: ProgressCallback): void {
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

    const trackBuffers = await this.loadAudioBuffers(timeline, audioBuffers)
    this.reportProgress('loading', 1)
    this.reportProgress('rendering', 0)

    const offlineContext = new OfflineAudioContext(
      2,
      Math.ceil(config.duration * config.sampleRate),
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
    audioBuffers: Map<string, Blob>
  ): Promise<Map<string, AudioBuffer>> {
    const loaded = new Map<string, AudioBuffer>()
    const usedIds = new Set<string>()

    for (const track of timeline.tracks) {
      for (const clip of track.clips) {
        if (clip.audioBufferId) {
          usedIds.add(clip.audioBufferId)
        }
      }

      if (track.instrument?.kind === 'sampler' && track.instrument.sampleBufferId) {
        usedIds.add(track.instrument.sampleBufferId)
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
    const hasSoloTracks = timeline.tracks.some((track) => track.solo)
    const activeTracks = timeline.tracks.filter(
      (track) => !track.muted && (!hasSoloTracks || track.solo)
    )

    for (const track of activeTracks) {
      const trackGain = context.createGain()
      trackGain.gain.value = this.resolveTrackGain(track.volume)
      this.applyVolumeAutomation(trackGain.gain, timeline, track, config)
      trackGain.connect(context.destination)

      for (let clipIndex = 0; clipIndex < track.clips.length; clipIndex++) {
        const clip = track.clips[clipIndex]
        if (clip.hidden || clip.muted) continue

        if (clip.type === 'midi') {
          this.scheduleMidiClip(
            context,
            trackGain,
            clip,
            timeline,
            config,
            track.instrument,
            trackBuffers
          )
          continue
        }

        const audioBuffer = clip.audioBufferId ? trackBuffers.get(clip.audioBufferId) : undefined

        if (!audioBuffer) continue

        const startSeconds = this.timeToSeconds(clip.startTime, timeline.bpm) - config.startTime
        const durationSeconds = this.timeToSeconds(clip.duration, timeline.bpm)
        const offsetSeconds = Math.max(0, -startSeconds)
        const scheduledStartSeconds = Math.max(0, startSeconds)
        const availableDurationSeconds = Math.max(0, audioBuffer.duration - offsetSeconds)
        const scheduledDurationSeconds = Math.min(
          durationSeconds - offsetSeconds,
          availableDurationSeconds
        )

        if (scheduledDurationSeconds <= 0 || scheduledStartSeconds >= config.duration) continue

        const clipSource = context.createBufferSource()
        clipSource.buffer = audioBuffer
        clipSource.connect(trackGain)
        clipSource.start(scheduledStartSeconds, offsetSeconds, scheduledDurationSeconds)
      }
    }
  }

  private scheduleMidiClip(
    context: OfflineAudioContext,
    trackGain: GainNode,
    clip: TimelineState['tracks'][number]['clips'][number],
    timeline: TimelineState,
    config: RenderConfig,
    instrument: TimelineState['tracks'][number]['instrument'],
    trackBuffers: Map<string, AudioBuffer>
  ): void {
    const scheduledNotes = midiClipToScheduledNotes(
      clip,
      createTimePosition(),
      timeline.bpm,
      timeline.timeSignature
    )

    if (scheduledNotes.length === 0) return

    const synth =
      instrument?.kind === 'sampler' && instrument.sampleBufferId
          ? new SamplerInstrument({
            context,
            output: trackGain,
            sampleBuffer: trackBuffers.get(instrument.sampleBufferId),
            rootPitch: instrument.rootPitch,
            attackSeconds: instrument.attackSeconds,
            decaySeconds: instrument.decaySeconds,
            sustainLevel: instrument.sustainLevel,
            releaseSeconds: instrument.releaseSeconds,
            trimStartSeconds: instrument.trimStartSeconds,
            trimEndSeconds: instrument.trimEndSeconds,
          })
        : new SimpleSynth({
            context,
            output: trackGain,
            waveform: instrument?.waveform ?? 'triangle',
          })

    for (const scheduledNote of scheduledNotes) {
      const startSeconds = scheduledNote.transportTimeSeconds - config.startTime
      const endSeconds = startSeconds + scheduledNote.durationSeconds

      if (endSeconds <= 0 || startSeconds >= config.duration) continue

      const clippedStartSeconds = Math.max(0, startSeconds)
      const clippedDurationSeconds = scheduledNote.durationSeconds - Math.max(0, -startSeconds)

      synth.triggerNote(
        scheduledNote.pitch,
        clippedStartSeconds,
        Math.max(0, clippedDurationSeconds),
        scheduledNote.velocity
      )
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

  private resolveTrackGain(volume: number): number {
    if (volume >= 0 && volume <= 1) {
      return volume
    }

    return Math.pow(10, volume / 20)
  }

  private applyVolumeAutomation(
    audioParam: AudioParam,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig
  ): void {
    const lane = findAutomationLane(timeline, { type: 'track-volume', trackId: track.id })
    const points = sortAutomationPoints(lane?.points ?? [])
    if (points.length === 0) return

    const baseGain = this.resolveTrackGain(track.volume)
    const startBeat = (config.startTime * timeline.bpm) / 60
    const endBeat = ((config.startTime + config.duration) * timeline.bpm) / 60
    const startValue = baseGain * interpolateAutomationValue(points, startBeat, track.volume)

    audioParam.setValueAtTime(startValue, 0)

    points
      .filter((point) => point.beat >= startBeat && point.beat <= endBeat)
      .forEach((point) => {
        const time = Math.max(0, ((point.beat - startBeat) * 60) / timeline.bpm)
        audioParam.linearRampToValueAtTime(baseGain * point.value, time)
      })
  }
}

export const offlineRenderer = new OfflineRenderer()
