import type { TimelineState } from '../../timeline/types'
import { createTimePosition } from '../../timeline/types'
import {
  findAutomationLane,
  interpolateAutomationValue,
  sampleAutomationPoints,
  sortAutomationPoints,
} from '../../timeline/automation'
import type { AutomationPoint } from '../../timeline/types'
import { durationTimePositionToBeats, timePositionToSeconds } from '../../timeline/operations'
import { getEffectiveTrackControls, isFolderTrack } from '../../timeline/trackFolders'
import type { MixerInsertSlot } from '../../mixer/types'
import type {
  MixerAuxBusChannel,
  MixerSend,
  MixerState,
  MixerTrackChannel,
} from '../../mixer/types'
import { midiClipToScheduledNotes } from '../scheduler'
import { DrumKitInstrument } from '../synth/DrumKitInstrument'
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

interface OfflineTrackChain {
  input: GainNode
  gain: GainNode
  panner: AudioNode & { pan?: AudioParam }
  output: AudioNode
  sendGains: Map<string, GainNode>
}

interface OfflineAuxBusChain {
  input: GainNode
  gain: GainNode
  output: AudioNode
}

interface OfflineMixerGraph {
  masterInput: AudioNode
  masterGain: GainNode
  auxBuses: Map<string, OfflineAuxBusChain>
  tracks: Map<string, OfflineTrackChain>
}

interface OfflineInsertChainNode {
  input: AudioNode
  output: AudioNode
  automationTarget: Record<string, AudioParam>
}

export const OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE =
  'Offline audio rendering is not supported in this browser.'
export const OFFLINE_EFFECT_TAIL_FLOOR_GAIN = 0.001
export const MAX_OFFLINE_EFFECT_TAIL_SECONDS = 15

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

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const getDelayTailSeconds = (insert: MixerInsertSlot): number => {
  const wet = clamp(Number(insert.params.wet ?? 0.5), 0, 1)
  const delayTime = clamp(Number(insert.params.delayTime ?? 0.25), 0, 1)
  const feedback = clamp(Number(insert.params.feedback ?? 0.3), 0, 0.95)

  if (wet <= 0 || delayTime <= 0) return 0
  if (feedback <= 0) return delayTime

  const repeatsToFloor = Math.ceil(Math.log(OFFLINE_EFFECT_TAIL_FLOOR_GAIN) / Math.log(feedback))
  return clamp(delayTime * Math.max(1, repeatsToFloor), 0, MAX_OFFLINE_EFFECT_TAIL_SECONDS)
}

const getReverbTailSeconds = (insert: MixerInsertSlot): number => {
  const wet = clamp(Number(insert.params.wet ?? 0.5), 0, 1)
  if (wet <= 0) return 0

  const decay = clamp(Number(insert.params.decay ?? 1.5), 0.1, 10)
  const preDelay = clamp(Number(insert.params.preDelay ?? 0), 0, 1)
  return clamp(preDelay + decay, 0, MAX_OFFLINE_EFFECT_TAIL_SECONDS)
}

const getInsertTailSeconds = (insert: MixerInsertSlot): number => {
  if (!insert.enabled || !insert.effectType) return 0
  if (insert.effectType === 'delay') return getDelayTailSeconds(insert)
  if (insert.effectType === 'reverb') return getReverbTailSeconds(insert)
  return 0
}

export const getOfflineRenderTailSeconds = (mixerState?: MixerState): number => {
  if (!mixerState) return 0

  const inserts = [
    ...mixerState.masterChannel.inserts,
    ...mixerState.auxBusChannels.flatMap((channel) => channel.inserts),
    ...mixerState.trackChannels.flatMap((channel) => channel.inserts),
  ]

  return inserts.reduce(
    (tailSeconds, insert) => Math.max(tailSeconds, getInsertTailSeconds(insert)),
    0
  )
}

export class OfflineRenderer {
  private onProgress: ProgressCallback | null = null
  private renderTimelineTracks: TimelineState['tracks'] = []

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
    this.renderTimelineTracks = timeline.tracks

    const OfflineAudioContextCtor = getOfflineAudioContextConstructor()
    if (!OfflineAudioContextCtor) {
      throw new Error(OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE)
    }

    const effectTailSeconds =
      config.includeEffectTails === false ? 0 : getOfflineRenderTailSeconds(config.mixerState)
    const renderDuration = config.duration + effectTailSeconds
    const offlineContext = new OfflineAudioContextCtor(
      2,
      Math.ceil(renderDuration * config.sampleRate),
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
    const graph = this.createOfflineMixerGraph(context, timeline, config)
    const hasSoloTracks = this.hasSoloedTrack(timeline, config.mixerState)
    const activeTracks = timeline.tracks.filter((track) =>
      this.shouldRenderTrack(timeline, track, hasSoloTracks, config.mixerState)
    )

    for (const track of activeTracks) {
      const trackChain = graph.tracks.get(track.id)
      if (!trackChain) continue

      for (let clipIndex = 0; clipIndex < track.clips.length; clipIndex++) {
        const clip = track.clips[clipIndex]
        if (clip.hidden || clip.muted) continue

        if (clip.type === 'midi') {
          this.scheduleMidiClip(
            context,
            trackChain.input,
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

        const startSeconds =
          this.timeToSeconds(clip.startTime, timeline.bpm, timeline.timeSignature) -
          config.startTime
        const durationSeconds =
          durationTimePositionToBeats(clip.duration, timeline.timeSignature) / (timeline.bpm / 60)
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
        clipGain.connect(trackChain.input)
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

  private createOfflineMixerGraph(
    context: OfflineAudioContext,
    timeline: TimelineState,
    config: RenderConfig
  ): OfflineMixerGraph {
    const mixerState = config.mixerState
    const masterGain = context.createGain()
    masterGain.gain.value = this.getMasterGainValue(mixerState)
    const masterInput = this.createOfflineInsertChain(
      context,
      mixerState?.masterChannel.inserts ?? [],
      masterGain
    )
    masterGain.connect(context.destination)

    const auxBuses = new Map<string, OfflineAuxBusChain>()
    for (const auxBus of mixerState?.auxBusChannels ?? []) {
      const auxInput = context.createGain()
      const auxGain = context.createGain()
      auxGain.gain.value = this.getAuxBusGainValue(auxBus)
      const auxOutput = this.createOfflineInsertChain(context, auxBus.inserts, auxGain)
      auxInput.connect(auxOutput)
      auxBuses.set(auxBus.id, { input: auxInput, gain: auxGain, output: auxGain })
    }

    for (const auxBus of mixerState?.auxBusChannels ?? []) {
      const auxChain = auxBuses.get(auxBus.id)
      if (!auxChain) continue
      auxChain.output.connect(
        this.getOfflineOutputDestination(auxBus.outputChannelId, auxBuses, masterInput, mixerState)
      )
    }

    const tracks = new Map<string, OfflineTrackChain>()
    for (const track of timeline.tracks) {
      if (isFolderTrack(track)) continue
      const mixerChannel = this.getMixerChannelForTrack(track.id, mixerState)
      const input = context.createGain()
      const gain = context.createGain()
      gain.gain.value = this.getTrackGainValue(track, mixerChannel, mixerState)
      this.applyVolumeAutomation(gain.gain, timeline, track, config, mixerChannel)

      const insertNodes = new Map<string, Record<string, AudioParam>>()
      const panner = this.createOfflinePanner(context, mixerChannel?.pan ?? track.pan)
      const trackOutput = this.createOfflineInsertChain(
        context,
        mixerChannel?.inserts ?? [],
        panner,
        insertNodes
      )
      const eqChain = this.createOfflineEqChain(context, track, trackOutput)
      input.connect(gain)
      gain.connect(eqChain.input)
      this.applyEqAutomation(context, timeline, track, config, eqChain)
      this.applyInsertAutomation(context, timeline, track, config, insertNodes)
      this.applyPanAutomation(context, timeline, track, config, panner)

      const outputDestination = this.getOfflineOutputDestination(
        mixerChannel?.outputChannelId,
        auxBuses,
        masterInput,
        mixerState
      )
      panner.connect(outputDestination)

      const sendGains = this.createOfflineTrackSends(context, mixerChannel?.sends ?? [], auxBuses, {
        pre: input,
        post: panner,
      })
      this.applySendAutomation(context, timeline, track, config, mixerChannel, sendGains)

      tracks.set(track.id, { input, gain, panner, output: panner, sendGains })
    }

    return { masterInput, masterGain, auxBuses, tracks }
  }

  private createOfflinePanner(
    context: OfflineAudioContext,
    pan: number
  ): AudioNode & { pan?: AudioParam } {
    if (typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      return panner
    }

    return context.createGain()
  }

  private createOfflineTrackSends(
    context: OfflineAudioContext,
    sends: MixerSend[],
    auxBuses: Map<string, OfflineAuxBusChain>,
    sources: { pre: AudioNode; post: AudioNode }
  ): Map<string, GainNode> {
    const sendGains = new Map<string, GainNode>()
    for (const send of sends) {
      const destination = auxBuses.get(send.destinationChannelId)
      if (!destination) continue

      const sendGain = context.createGain()
      sendGain.gain.value = send.muted ? 0 : Math.max(0, Math.min(1, send.level))
      sources[send.mode ?? 'post'].connect(sendGain)
      sendGain.connect(destination.input)
      sendGains.set(send.id, sendGain)
    }

    return sendGains
  }

  private getOfflineOutputDestination(
    outputChannelId: string | undefined,
    auxBuses: Map<string, OfflineAuxBusChain>,
    masterInput: AudioNode,
    mixerState?: MixerState
  ): AudioNode {
    if (outputChannelId && outputChannelId !== mixerState?.masterChannel.id) {
      return auxBuses.get(outputChannelId)?.input ?? masterInput
    }

    return masterInput
  }

  private createOfflineInsertChain(
    context: OfflineAudioContext,
    inserts: MixerInsertSlot[],
    destination: AudioNode,
    nodeMap: Map<string, Record<string, AudioParam>> = new Map()
  ): AudioNode {
    const nodes = inserts
      .filter((insert) => insert.enabled && insert.effectType)
      .map((insert) => {
        const node = this.createOfflineInsertNode(context, insert)
        if (node) nodeMap.set(insert.id, node.automationTarget)
        return node
      })
      .filter((node): node is OfflineInsertChainNode => Boolean(node))

    if (nodes.length === 0) return destination

    for (let index = 0; index < nodes.length - 1; index++) {
      nodes[index].output.connect(nodes[index + 1].input)
    }
    nodes[nodes.length - 1].output.connect(destination)

    return nodes[0].input
  }

  private createOfflineInsertNode(
    context: OfflineAudioContext,
    insert: MixerInsertSlot
  ): OfflineInsertChainNode | null {
    switch (insert.effectType) {
      case 'gain': {
        const node = context.createGain()
        node.gain.value = Number(insert.params.gain ?? 1)
        return { input: node, output: node, automationTarget: { gain: node.gain } }
      }
      case 'compressor': {
        const node = context.createDynamicsCompressor()
        node.threshold.value = Number(insert.params.threshold ?? -24)
        node.ratio.value = Number(insert.params.ratio ?? 4)
        node.attack.value = Number(insert.params.attack ?? 0.003)
        node.release.value = Number(insert.params.release ?? 0.25)
        return {
          input: node,
          output: node,
          automationTarget: {
            threshold: node.threshold,
            ratio: node.ratio,
            attack: node.attack,
            release: node.release,
          },
        }
      }
      case 'filter': {
        const node = context.createBiquadFilter()
        node.type = insert.params.filterType ?? 'lowpass'
        node.frequency.value = Number(insert.params.cutoff ?? 1200)
        node.Q.value = Number(insert.params.resonance ?? 1)
        return {
          input: node,
          output: node,
          automationTarget: {
            cutoff: node.frequency,
            resonance: node.Q,
          },
        }
      }
      case 'delay': {
        return this.createOfflineDelayNode(context, insert)
      }
      case 'reverb': {
        return this.createOfflineReverbNode(context, insert)
      }
      default:
        return null
    }
  }

  private createOfflineDelayNode(
    context: OfflineAudioContext,
    insert: MixerInsertSlot
  ): OfflineInsertChainNode {
    const input = context.createGain()
    const output = context.createGain()
    const dryGain = context.createGain()
    const wetGain = context.createGain()
    const delayTime = clamp(Number(insert.params.delayTime ?? 0.25), 0, 1)
    const wet = clamp(Number(insert.params.wet ?? 0.5), 0, 1)
    const node = context.createDelay(Math.max(1, delayTime))
    const feedback = context.createGain()

    node.delayTime.value = delayTime
    feedback.gain.value = clamp(Number(insert.params.feedback ?? 0.3), 0, 0.95)
    dryGain.gain.value = 1 - wet
    wetGain.gain.value = wet

    input.connect(dryGain)
    dryGain.connect(output)
    input.connect(node)
    node.connect(wetGain)
    wetGain.connect(output)
    node.connect(feedback)
    feedback.connect(node)

    return {
      input,
      output,
      automationTarget: {
        delayTime: node.delayTime,
        feedback: feedback.gain,
        wet: wetGain.gain,
      },
    }
  }

  private createOfflineReverbNode(
    context: OfflineAudioContext,
    insert: MixerInsertSlot
  ): OfflineInsertChainNode {
    const input = context.createGain()
    const output = context.createGain()
    const dryGain = context.createGain()
    const wetGain = context.createGain()
    const convolver = context.createConvolver()
    const decay = clamp(Number(insert.params.decay ?? 1.5), 0.1, 10)
    const preDelaySeconds = clamp(Number(insert.params.preDelay ?? 0), 0, 1)
    const wet = clamp(Number(insert.params.wet ?? 0.5), 0, 1)

    dryGain.gain.value = 1 - wet
    wetGain.gain.value = wet
    convolver.buffer = this.createReverbImpulseBuffer(context, decay)

    input.connect(dryGain)
    dryGain.connect(output)
    input.connect(
      preDelaySeconds > 0 ? this.createPreDelayNode(context, preDelaySeconds, convolver) : convolver
    )
    convolver.connect(wetGain)
    wetGain.connect(output)

    return {
      input,
      output,
      automationTarget: {
        decay: wetGain.gain,
        wet: wetGain.gain,
      },
    }
  }

  private createPreDelayNode(
    context: OfflineAudioContext,
    preDelaySeconds: number,
    destination: AudioNode
  ): AudioNode {
    const delay = context.createDelay(Math.max(1, preDelaySeconds))
    delay.delayTime.value = preDelaySeconds
    delay.connect(destination)
    return delay
  }

  private createReverbImpulseBuffer(
    context: OfflineAudioContext,
    decaySeconds: number
  ): AudioBuffer {
    const length = Math.max(1, Math.ceil(decaySeconds * context.sampleRate))
    const impulse = context.createBuffer(2, length, context.sampleRate)

    for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
      const data = impulse.getChannelData(channel)
      for (let sample = 0; sample < length; sample++) {
        const progress = sample / length
        const envelope = (1 - progress) ** 2
        const noise = Math.sin((sample + 1) * (channel + 1) * 12.9898) * 43758.5453
        data[sample] = (noise - Math.floor(noise) - 0.5) * 2 * envelope
      }
    }

    return impulse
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
    insertNodes: Map<string, Record<string, AudioParam>>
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
    node: Record<string, AudioParam> | undefined,
    parameterId: string
  ): AudioParam | null {
    if (!node) return null
    return node[parameterId] ?? null
  }

  private applyAutomationToAudioParam(
    context: OfflineAudioContext,
    timeline: TimelineState,
    config: RenderConfig,
    audioParam: AudioParam,
    points: AutomationPoint[] | undefined,
    defaultValue: number
  ): void {
    const sortedPoints = sortAutomationPoints(points ?? [])
    if (sortedPoints.length === 0) return

    const startBeat = (config.startTime * timeline.bpm) / 60
    const endBeat = ((config.startTime + config.duration) * timeline.bpm) / 60
    const sampledPoints = sampleAutomationPoints(sortedPoints, startBeat, endBeat, defaultValue)
    audioParam.setValueAtTime(
      interpolateAutomationValue(sortedPoints, startBeat, defaultValue),
      context.currentTime
    )

    sampledPoints
      .filter((point) => point.beat >= startBeat && point.beat <= endBeat)
      .forEach((point) => {
        const time = Math.max(0, ((point.beat - startBeat) * 60) / timeline.bpm)
        audioParam.linearRampToValueAtTime(point.value, time)
      })
  }

  private scheduleMidiClip(
    context: OfflineAudioContext,
    trackInput: GainNode,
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
    const instrumentGain = context.createGain()
    instrumentGain.gain.value = instrument?.volume ?? 0.8
    instrumentGain.connect(trackInput)
    const synth =
      instrument?.kind === 'drumKit'
        ? new DrumKitInstrument({
            context,
            output: instrumentGain,
          })
        : instrument?.kind === 'sampler' && sampleRenderId
          ? new SamplerInstrument({
              context,
              output: instrumentGain,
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
              output: instrumentGain,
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
    bpm: number,
    timeSignature: TimelineState['timeSignature']
  ): number {
    return timePositionToSeconds(time, bpm, timeSignature)
  }

  private resolveTrackGain(volume: number): number {
    if (volume >= 0 && volume <= 1) {
      return volume
    }

    return Math.pow(10, volume / 20)
  }

  private dbToGain(volumeDb: number): number {
    if (volumeDb <= -60) return 0
    return 10 ** (volumeDb / 20)
  }

  private getMixerChannelForTrack(
    trackId: string,
    mixerState?: MixerState
  ): MixerTrackChannel | undefined {
    return mixerState?.trackChannels.find((channel) => channel.trackId === trackId)
  }

  private hasSoloedTrack(timeline: TimelineState, mixerState?: MixerState): boolean {
    if (mixerState) {
      return (
        mixerState.trackChannels.some((channel) => channel.soloed) ||
        timeline.tracks.some((track) => getEffectiveTrackControls(timeline.tracks, track).solo)
      )
    }

    return timeline.tracks.some((track) => getEffectiveTrackControls(timeline.tracks, track).solo)
  }

  private shouldRenderTrack(
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    hasSolo: boolean,
    mixerState?: MixerState
  ): boolean {
    if (isFolderTrack(track)) return false
    const effective = getEffectiveTrackControls(timeline.tracks, track)
    const mixerChannel = this.getMixerChannelForTrack(track.id, mixerState)
    if (!mixerChannel) {
      return hasSolo ? effective.solo : !effective.muted
    }

    return hasSolo ? effective.solo || mixerChannel.soloed : !effective.muted && !mixerChannel.muted
  }

  private getTrackGainValue(
    track: TimelineState['tracks'][number],
    mixerChannel?: MixerTrackChannel,
    mixerState?: MixerState
  ): number {
    const effective = getEffectiveTrackControls(this.renderTimelineTracks, track)
    if (!mixerChannel) return effective.muted ? 0 : this.resolveTrackGain(effective.volume)

    const hasSolo = mixerState?.trackChannels.some((channel) => channel.soloed) ?? false
    const folderVolume = track.volume > 0 ? effective.volume / track.volume : effective.volume
    if (
      effective.muted ||
      mixerChannel.muted ||
      (hasSolo && !effective.solo && !mixerChannel.soloed)
    )
      return 0

    return this.dbToGain(mixerChannel.volumeDb) * folderVolume
  }

  private getAuxBusGainValue(auxBus: MixerAuxBusChannel): number {
    if (auxBus.muted) return 0
    return this.dbToGain(auxBus.volumeDb)
  }

  private getMasterGainValue(mixerState?: MixerState): number {
    if (!mixerState) return 1
    if (mixerState.masterChannel.muted) return 0
    return this.dbToGain(mixerState.masterChannel.volumeDb)
  }

  private applyVolumeAutomation(
    audioParam: AudioParam,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig,
    mixerChannel?: MixerTrackChannel
  ): void {
    const lane = findAutomationLane(timeline, { type: 'track-volume', trackId: track.id })
    const points = sortAutomationPoints(lane?.points ?? [])
    if (points.length === 0) return

    const baseGain = this.getTrackGainValue(track, mixerChannel, config.mixerState)
    const startBeat = (config.startTime * timeline.bpm) / 60
    const endBeat = ((config.startTime + config.duration) * timeline.bpm) / 60
    const startValue = baseGain * interpolateAutomationValue(points, startBeat, track.volume)
    const sampledPoints = sampleAutomationPoints(points, startBeat, endBeat, track.volume)

    audioParam.setValueAtTime(startValue, 0)

    sampledPoints
      .filter((point) => point.beat >= startBeat && point.beat <= endBeat)
      .forEach((point) => {
        const time = Math.max(0, ((point.beat - startBeat) * 60) / timeline.bpm)
        audioParam.linearRampToValueAtTime(baseGain * point.value, time)
      })
  }

  private applyPanAutomation(
    context: OfflineAudioContext,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig,
    panner: AudioNode & { pan?: AudioParam }
  ): void {
    if (!panner.pan) return

    const lane = findAutomationLane(timeline, { type: 'track-pan', trackId: track.id })
    const defaultPan = this.getMixerChannelForTrack(track.id, config.mixerState)?.pan ?? track.pan
    this.applyAutomationToAudioParam(
      context,
      timeline,
      config,
      panner.pan,
      lane?.points,
      defaultPan
    )
  }

  private applySendAutomation(
    context: OfflineAudioContext,
    timeline: TimelineState,
    track: TimelineState['tracks'][number],
    config: RenderConfig,
    mixerChannel: MixerTrackChannel | undefined,
    sendGains: Map<string, GainNode>
  ): void {
    for (const send of mixerChannel?.sends ?? []) {
      const sendGain = sendGains.get(send.id)
      if (!sendGain) continue

      if (send.muted) {
        sendGain.gain.setValueAtTime(0, 0)
        continue
      }

      const lane = findAutomationLane(timeline, {
        type: 'send-level',
        trackId: track.id,
        sendId: send.id,
      })
      this.applyAutomationToAudioParam(
        context,
        timeline,
        config,
        sendGain.gain,
        lane?.points,
        send.level
      )
    }
  }
}

export const offlineRenderer = new OfflineRenderer()
