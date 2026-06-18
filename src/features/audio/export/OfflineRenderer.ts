import type { TimelineState } from '../../timeline/types'
import { createTimePosition } from '../../timeline/types'
import {
  findAutomationLane,
  interpolateAutomationValue,
  sortAutomationPoints,
} from '../../timeline/automation'
import type { MixerInsertSlot } from '../../mixer/types'
import { midiClipToScheduledNotes } from '../scheduler'
import { SamplerInstrument } from '../synth/SamplerInstrument'
import { SimpleSynth } from '../synth/SimpleSynth'
import { applyClipGainEnvelope, getClipEnvelopeSeconds } from '../clipEnvelope'
import { getClipAudioRenderId, getInstrumentSampleRenderId } from './audioAssetResolver'
import type { RenderConfig, RenderProgress, RenderResult, RenderPhase } from './types'
import { encodeWAV } from './wav-encoder'

type ProgressCallback = (progress: RenderProgress) => void
type OfflineAudioContextConstructor = new (
  numberOfChannels: number,
  length: number,
  sampleRate: number
) => OfflineAudioContext

export const OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE =
  'Offline audio rendering is not supported in this browser.'

const getBrowserGlobal = (): typeof globalThis & {
  webkitOfflineAudioContext?: OfflineAudioContextConstructor
} =>
  (typeof window !== 'undefined' ? window : globalThis) as typeof globalThis & {
    webkitOfflineAudioContext?: OfflineAudioContextConstructor
  }

export const getOfflineAudioContextConstructor = (): OfflineAudioContextConstructor | null => {
  const browserGlobal = getBrowserGlobal()
  return (
    (globalThis.OfflineAudioContext as OfflineAudioContextConstructor | undefined) ??
    (browserGlobal.OfflineAudioContext as OfflineAudioContextConstructor | undefined) ??
    browserGlobal.webkitOfflineAudioContext ??
    null
  )
}

const blobToArrayBuffer = async (blob: Blob): Promise<ArrayBuffer> =>
  typeof blob.arrayBuffer === 'function' ? blob.arrayBuffer() : new Response(blob).arrayBuffer()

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

    const OfflineAudioContextCtor = getOfflineAudioContextConstructor()
    if (!OfflineAudioContextCtor) {
      throw new Error(OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE)
    }

    const offlineContext = new OfflineAudioContextCtor(
      2,
      Math.ceil(config.duration * config.sampleRate),
      config.sampleRate
    )

    const trackBuffers = await this.loadAudioBuffers(offlineContext, timeline, audioBuffers)
    this.reportProgress('loading', 1)
    this.reportProgress('rendering', 0)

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
    context: OfflineAudioContext,
    timeline: TimelineState,
    audioBuffers: Map<string, Blob>
  ): Promise<Map<string, AudioBuffer>> {
    const loaded = new Map<string, AudioBuffer>()
    const usedIds = new Set<string>()

    for (const track of timeline.tracks) {
      for (const clip of track.clips) {
        const audioRenderId = getClipAudioRenderId(clip)
        if (audioRenderId) {
          usedIds.add(audioRenderId)
        }
      }

      const sampleRenderId = getInstrumentSampleRenderId(track.instrument)
      if (track.instrument?.kind === 'sampler' && sampleRenderId) {
        usedIds.add(sampleRenderId)
      }
    }

    let loadedCount = 0
    const total = usedIds.size

    for (const id of usedIds) {
      const blob = audioBuffers.get(id)
      if (blob) {
        const arrayBuffer = await blobToArrayBuffer(blob)
        const buffer = await context.decodeAudioData(arrayBuffer.slice(0))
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
    const masterInput = this.createOfflineInsertChain(
      context,
      config.mixerState?.masterChannel.inserts ?? [],
      context.destination
    )

    for (const track of activeTracks) {
      const trackGain = context.createGain()
      trackGain.gain.value = this.resolveTrackGain(track.volume)
      this.applyVolumeAutomation(trackGain.gain, timeline, track, config)

      const mixerChannel = config.mixerState?.trackChannels.find(
        (channel) => channel.trackId === track.id
      )
      const insertNodes = new Map<string, AudioNode>()
      const trackOutput = this.createOfflineInsertChain(
        context,
        mixerChannel?.inserts ?? [],
        masterInput,
        insertNodes
      )
      const eqChain = this.createOfflineEqChain(context, track, trackOutput)
      trackGain.connect(eqChain.input)
      this.applyEqAutomation(context, timeline, track, config, eqChain)
      this.applyInsertAutomation(context, timeline, track, config, insertNodes)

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

        const audioRenderId = getClipAudioRenderId(clip)
        const audioBuffer = audioRenderId ? trackBuffers.get(audioRenderId) : undefined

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
        const clipGain = context.createGain()
        const envelope = getClipEnvelopeSeconds({
          clip,
          track,
          timeSignature: timeline.timeSignature,
          bpm: timeline.bpm,
        })

        clipSource.buffer = audioBuffer
        clipSource.connect(clipGain)
        clipGain.connect(trackGain)
        applyClipGainEnvelope(
          clipGain.gain,
          envelope,
          scheduledStartSeconds,
          scheduledDurationSeconds,
          offsetSeconds
        )
        clipSource.start(scheduledStartSeconds, offsetSeconds, scheduledDurationSeconds)
      }
    }
  }

  private createOfflineInsertChain(
    context: OfflineAudioContext,
    inserts: MixerInsertSlot[],
    destination: AudioNode,
    nodeMap: Map<string, AudioNode> = new Map()
  ): AudioNode {
    const nodes = inserts
      .filter((insert) => insert.enabled && insert.effectType)
      .map((insert) => {
        const node = this.createOfflineInsertNode(context, insert)
        if (node) nodeMap.set(insert.id, node)
        return node
      })
      .filter((node): node is AudioNode => Boolean(node))

    if (nodes.length === 0) return destination

    for (let index = 0; index < nodes.length - 1; index++) {
      nodes[index].connect(nodes[index + 1])
    }
    nodes[nodes.length - 1].connect(destination)

    return nodes[0]
  }

  private createOfflineInsertNode(
    context: OfflineAudioContext,
    insert: MixerInsertSlot
  ): AudioNode | null {
    switch (insert.effectType) {
      case 'gain': {
        const node = context.createGain()
        node.gain.value = Number(insert.params.gain ?? 1)
        return node
      }
      case 'compressor': {
        const node = context.createDynamicsCompressor()
        node.threshold.value = Number(insert.params.threshold ?? -24)
        node.ratio.value = Number(insert.params.ratio ?? 4)
        node.attack.value = Number(insert.params.attack ?? 0.003)
        node.release.value = Number(insert.params.release ?? 0.25)
        return node
      }
      case 'filter': {
        const node = context.createBiquadFilter()
        node.type = insert.params.filterType ?? 'lowpass'
        node.frequency.value = Number(insert.params.cutoff ?? 1200)
        node.Q.value = Number(insert.params.resonance ?? 1)
        return node
      }
      case 'delay': {
        const node = context.createDelay(1)
        const feedback = context.createGain()
        node.delayTime.value = Number(insert.params.delayTime ?? 0.25)
        feedback.gain.value = Number(insert.params.feedback ?? 0.3)
        node.connect(feedback)
        feedback.connect(node)
        ;(node as DelayNode & { feedback: AudioParam }).feedback = feedback.gain
        return node
      }
      case 'reverb': {
        const node = context.createGain()
        node.gain.value = Number(insert.params.wet ?? 0.5)
        return node
      }
      default:
        return null
    }
  }

  private createOfflineEqChain(
    context: OfflineAudioContext,
    track: TimelineState['tracks'][number],
    destination: AudioNode
  ): { input: AudioNode; low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode } {
    const low = context.createBiquadFilter()
    low.type = 'lowshelf'
    low.frequency.value = 200
    low.gain.value = track.eqLow

    const mid = context.createBiquadFilter()
    mid.type = 'peaking'
    mid.frequency.value = 1000
    mid.gain.value = track.eqMid

    const high = context.createBiquadFilter()
    high.type = 'highshelf'
    high.frequency.value = 5000
    high.gain.value = track.eqHigh

    low.connect(mid)
    mid.connect(high)
    high.connect(destination)

    return { input: low, low, mid, high }
  }

  private applyEqAutomation(
    context: OfflineAudioContext,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig,
    eqChain: { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode }
  ): void {
    for (const band of ['low', 'mid', 'high'] as const) {
      const lane = findAutomationLane(timeline, { type: 'eq-band', trackId: track.id, band })
      const audioParam = eqChain[band].gain
      const defaultValue =
        band === 'low' ? track.eqLow : band === 'mid' ? track.eqMid : track.eqHigh
      this.applyAutomationToAudioParam(
        context,
        timeline,
        config,
        audioParam,
        lane?.points,
        defaultValue
      )
    }
  }

  private applyInsertAutomation(
    context: OfflineAudioContext,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig,
    insertNodes: Map<string, AudioNode>
  ): void {
    for (const lane of track.automationLanes ?? []) {
      if (
        lane.target.type !== 'effect-param' ||
        !lane.target.effectId ||
        !lane.target.parameterId
      ) {
        continue
      }

      const node = insertNodes.get(lane.target.effectId)
      const audioParam = this.getOfflineInsertAudioParam(node, lane.target.parameterId)
      if (!audioParam) continue

      this.applyAutomationToAudioParam(
        context,
        timeline,
        config,
        audioParam,
        lane.points,
        audioParam.value
      )
    }
  }

  private getOfflineInsertAudioParam(
    node: AudioNode | undefined,
    parameterId: string
  ): AudioParam | null {
    if (!node) return null
    if (parameterId === 'cutoff' && 'frequency' in node) return node.frequency as AudioParam
    if (parameterId === 'feedback' && 'feedback' in node) return node.feedback as AudioParam
    if (parameterId === 'delayTime' && 'delayTime' in node) return node.delayTime as AudioParam
    if (parameterId === 'threshold' && 'threshold' in node) return node.threshold as AudioParam
    if (parameterId === 'wet' && 'gain' in node) return node.gain as AudioParam
    return null
  }

  private applyAutomationToAudioParam(
    context: OfflineAudioContext,
    timeline: TimelineState,
    config: RenderConfig,
    audioParam: AudioParam,
    points: Array<{ beat: number; value: number }> | undefined,
    defaultValue: number
  ): void {
    const sortedPoints = [...(points ?? [])].sort((a, b) => a.beat - b.beat)
    if (sortedPoints.length === 0) return

    const startBeat = (config.startTime * timeline.bpm) / 60
    const endBeat = ((config.startTime + config.duration) * timeline.bpm) / 60
    audioParam.setValueAtTime(
      interpolateAutomationValue(
        sortedPoints as Array<{ id: string; beat: number; value: number }>,
        startBeat,
        defaultValue
      ),
      context.currentTime
    )

    sortedPoints
      .filter((point) => point.beat >= startBeat && point.beat <= endBeat)
      .forEach((point) => {
        const time = Math.max(0, ((point.beat - startBeat) * 60) / timeline.bpm)
        audioParam.linearRampToValueAtTime(point.value, time)
      })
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

    const sampleRenderId = getInstrumentSampleRenderId(instrument)
    const synth =
      instrument?.kind === 'sampler' && sampleRenderId
        ? new SamplerInstrument({
            context,
            output: trackGain,
            sampleBuffer: trackBuffers.get(sampleRenderId),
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
