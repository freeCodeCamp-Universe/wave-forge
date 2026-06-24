import * as Tone from 'tone'
import type { AutomationTarget, TimelineState, Track } from '../../timeline/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../../timeline/operations'
import { getEffectiveTrackControls, isFolderTrack } from '../../timeline/trackFolders'
import {
  beatsToSeconds,
  getLoopRegion,
  getPlayheadPosition,
  midiClipToScheduledNotes,
} from '../scheduler'
import {
  findAutomationLane,
  interpolateAutomationValue,
  sampleAutomationPoints,
} from '../../timeline/automation'
import type { AutomationPoint } from '../../timeline/types'
import { EffectsChain } from '../effects/EffectsChain'
import { DrumKitInstrument, SamplerInstrument, SimpleSynth } from '../synth'
import { error as logError } from '../../logging/logger'
import type {
  MixerAuxBusChannel,
  MixerInsertSlot,
  MixerSend,
  MixerState,
  MixerTrackChannel,
} from '../../mixer/types'
import {
  applyClipGainEnvelope,
  getClipEnvelopeSeconds,
  type SchedulableAudioParam,
} from '../clipEnvelope'

export interface TrackSignalChain {
  input: Tone.Gain
  gain: Tone.Gain
  panner: Tone.Panner
  output: Tone.Gain
  analyser: Tone.Analyser
  effectsChain: EffectsChain
  sendGains: Map<string, Tone.Gain>
  sendModes: Map<string, MixerSend['mode']>
  track: Track
}

export interface AuxBusSignalChain {
  input: Tone.Gain
  gain: Tone.Gain
  analyser: Tone.Analyser
  effectsChain: EffectsChain
  outputChannelId: string
}

export interface ScheduleClipsOptions {
  playheadSeconds?: number
  loopEndSeconds?: number
}

export interface PlaybackScheduleStats {
  audioClipCount: number
  midiNoteCount: number
  automationEventCount: number
  skippedClipCount: number
  loadPromiseCount: number
  scheduleDurationMs: number
}

const createEmptyScheduleStats = (): PlaybackScheduleStats => ({
  audioClipCount: 0,
  midiNoteCount: 0,
  automationEventCount: 0,
  skippedClipCount: 0,
  loadPromiseCount: 0,
  scheduleDurationMs: 0,
})

const getPerformanceNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()

export class MultiTrackPlaybackEngine {
  private trackChains: Map<string, TrackSignalChain> = new Map()
  private auxBusChains: Map<string, AuxBusSignalChain> = new Map()
  private players: Map<string, Tone.Player> = new Map()
  private clipGainNodes: Map<string, Tone.Gain> = new Map()
  private midiSynths: Map<string, SimpleSynth | SamplerInstrument | DrumKitInstrument> = new Map()
  private midiSynthSignatures: Map<string, string> = new Map()
  private midiAuditionSynths: Map<string, SimpleSynth | SamplerInstrument | DrumKitInstrument> =
    new Map()
  private midiAuditionSynthSignatures: Map<string, string> = new Map()
  private midiEventIds: number[] = []
  private automationEventIds: number[] = []
  private isPlaying = false
  private masterGain: Tone.Gain | null = null
  private masterAnalyser: Tone.Analyser | null = null
  private masterEffectsChain: EffectsChain | null = null
  private mixerState: MixerState | null = null
  private timelineTracks: Track[] = []
  private insertSignatures: Map<string, string> = new Map()
  private lastScheduleStats: PlaybackScheduleStats = createEmptyScheduleStats()

  initializeTracks(tracks: Track[], mixerState?: MixerState): void {
    this.disposeMidiAudition()
    this.disposeTrackChains()
    this.disposeAuxBusChains()
    this.disposeMasterBus()
    this.mixerState = mixerState ?? null
    this.timelineTracks = tracks

    // Create master bus
    this.masterGain = new Tone.Gain(this.getMasterGainValue())
    this.masterAnalyser = new Tone.Analyser('waveform', 256)
    this.masterEffectsChain = new EffectsChain()
    this.syncMasterInserts()
    this.masterEffectsChain.connect(this.masterGain)
    this.masterGain.connect(this.masterAnalyser)
    this.masterAnalyser.toDestination()

    for (const auxBus of this.mixerState?.auxBusChannels ?? []) {
      this.createAuxBusChain(auxBus)
    }

    for (const track of tracks) {
      if (isFolderTrack(track)) continue
      const mixerChannel = this.getMixerChannelForTrack(track.id)
      const input = new Tone.Gain(1)
      const gain = new Tone.Gain(this.getTrackGainValue(track, mixerChannel))
      const panner = new Tone.Panner(mixerChannel?.pan ?? track.pan)
      const output = new Tone.Gain(1)
      const analyser = new Tone.Analyser('waveform', 256)
      const effectsChain = new EffectsChain()

      // Initialize EQ from track values
      effectsChain.setEqLow(track.eqLow)
      effectsChain.setEqMid(track.eqMid)
      effectsChain.setEqHigh(track.eqHigh)
      this.syncTrackInserts(track.id, effectsChain)

      input.connect(gain)
      gain.connect(effectsChain.inputNode)
      effectsChain.connect(analyser)
      analyser.connect(panner)
      panner.connect(output)
      this.connectAudioOutput(output, mixerChannel?.outputChannelId)
      const { sendGains, sendModes } = this.createTrackSendGains(mixerChannel?.sends ?? [], {
        pre: input,
        post: panner,
      })

      this.trackChains.set(track.id, {
        input,
        gain,
        panner,
        output,
        analyser,
        effectsChain,
        sendGains,
        sendModes,
        track,
      })
    }
  }

  updateTrack(track: Track): void {
    const chain = this.trackChains.get(track.id)
    if (!chain) return

    const mixerChannel = this.getMixerChannelForTrack(track.id)
    chain.gain.gain.rampTo(this.getTrackGainValue(track, mixerChannel), 0.05)
    chain.panner.pan.rampTo(mixerChannel?.pan ?? track.pan, 0.05)
    chain.effectsChain.setEqLow(track.eqLow)
    chain.effectsChain.setEqMid(track.eqMid)
    chain.effectsChain.setEqHigh(track.eqHigh)
    this.syncTrackInserts(track.id, chain.effectsChain)
    chain.track = track
  }

  updateTrackVolume(trackId: string, volume: number): void {
    const chain = this.trackChains.get(trackId)
    if (!chain) return
    const mixerChannel = this.getMixerChannelForTrack(trackId)
    chain.gain.gain.rampTo(this.getTrackGainValue({ ...chain.track, volume }, mixerChannel), 0.05)
    if (chain.track) {
      chain.track.volume = volume
    }
  }

  updateTrackPan(trackId: string, pan: number): void {
    const chain = this.trackChains.get(trackId)
    if (!chain) return
    const mixerChannel = this.getMixerChannelForTrack(trackId)
    chain.panner.pan.rampTo(mixerChannel?.pan ?? pan, 0.05)
    if (chain.track) {
      chain.track.pan = pan
    }
  }

  updateMixerState(mixerState: MixerState): void {
    this.mixerState = mixerState

    if (this.masterGain) {
      this.masterGain.gain.rampTo(this.getMasterGainValue(), 0.05)
    }
    this.syncAuxBuses()
    this.syncMasterInserts()

    for (const [trackId, chain] of this.trackChains) {
      const mixerChannel = this.getMixerChannelForTrack(trackId)
      chain.gain.gain.rampTo(this.getTrackGainValue(chain.track, mixerChannel), 0.05)
      chain.panner.pan.rampTo(mixerChannel?.pan ?? chain.track.pan, 0.05)
      this.syncTrackInserts(trackId, chain.effectsChain)
      this.syncTrackSends(chain, mixerChannel?.sends ?? [])
      this.connectAudioOutput(chain.output, mixerChannel?.outputChannelId)
    }
  }

  applyAutomation(timeline: TimelineState, beat: number): void {
    const safeBeat = Number.isFinite(beat) ? Math.max(0, beat) : 0

    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) continue

      const mixerChannel = this.getMixerChannelForTrack(track.id)
      const volumeLane = findAutomationLane(timeline, { type: 'track-volume', trackId: track.id })
      const panLane = findAutomationLane(timeline, { type: 'track-pan', trackId: track.id })

      if (volumeLane?.points.length) {
        const automationValue = Math.max(
          0,
          Math.min(1, interpolateAutomationValue(volumeLane.points, safeBeat, track.volume))
        )
        const baseGain = this.getTrackGainValue(track, mixerChannel)
        chain.gain.gain.rampTo(baseGain * automationValue, 0.03)
      }

      if (panLane?.points.length) {
        const pan = Math.max(
          -1,
          Math.min(
            1,
            interpolateAutomationValue(panLane.points, safeBeat, mixerChannel?.pan ?? track.pan)
          )
        )
        chain.panner.pan.rampTo(pan, 0.03)
      }

      for (const send of mixerChannel?.sends ?? []) {
        const sendLane = findAutomationLane(timeline, {
          type: 'send-level',
          trackId: track.id,
          sendId: send.id,
        })
        if (!sendLane?.points.length) continue

        const sendGain = chain.sendGains.get(send.id)
        if (!sendGain) continue

        const level = Math.max(
          0,
          Math.min(1, interpolateAutomationValue(sendLane.points, safeBeat, send.level))
        )
        sendGain.gain.rampTo(send.muted ? 0 : level, 0.03)
      }

      for (const lane of track.automationLanes ?? []) {
        if (lane.target.type !== 'eq-band' && lane.target.type !== 'effect-param') continue
        if (!lane.points.length) continue

        const value = interpolateAutomationValue(
          lane.points,
          safeBeat,
          this.getAutomationTargetDefaultValue(track, lane.target)
        )
        this.applyTrackAutomationTarget(chain, lane.target, value)
      }
    }
  }

  scheduleAutomation(timeline: TimelineState, options: ScheduleClipsOptions = {}): number {
    this.disposeScheduledAutomation()
    const transport = Tone.getTransport()
    const playheadSeconds = Math.max(0, options.playheadSeconds ?? transport.seconds ?? 0)
    const playheadBeat = (playheadSeconds * timeline.bpm) / 60
    const loopRegion = getLoopRegion(timeline)
    const endBeat =
      options.loopEndSeconds !== undefined
        ? (options.loopEndSeconds * timeline.bpm) / 60
        : loopRegion?.endBeat
    let scheduledCount = 0

    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) continue

      const mixerChannel = this.getMixerChannelForTrack(track.id)
      const volumeLane = findAutomationLane(timeline, { type: 'track-volume', trackId: track.id })
      const panLane = findAutomationLane(timeline, { type: 'track-pan', trackId: track.id })

      scheduledCount += this.scheduleAutomationLane(
        volumeLane?.points ?? [],
        playheadBeat,
        endBeat,
        timeline.bpm,
        track.volume,
        (value, audioTime, rampDuration) => {
          const baseGain = this.getTrackGainValue(track, mixerChannel)
          this.rampParamAtTime(
            chain.gain.gain,
            baseGain * Math.max(0, Math.min(1, value)),
            audioTime,
            rampDuration
          )
        }
      )

      scheduledCount += this.scheduleAutomationLane(
        panLane?.points ?? [],
        playheadBeat,
        endBeat,
        timeline.bpm,
        mixerChannel?.pan ?? track.pan,
        (value, audioTime, rampDuration) => {
          this.rampParamAtTime(
            chain.panner.pan,
            Math.max(-1, Math.min(1, value)),
            audioTime,
            rampDuration
          )
        }
      )

      for (const send of mixerChannel?.sends ?? []) {
        const sendGain = chain.sendGains.get(send.id)
        if (!sendGain) continue

        const sendLane = findAutomationLane(timeline, {
          type: 'send-level',
          trackId: track.id,
          sendId: send.id,
        })
        scheduledCount += this.scheduleAutomationLane(
          sendLane?.points ?? [],
          playheadBeat,
          endBeat,
          timeline.bpm,
          send.level,
          (value, audioTime, rampDuration) => {
            this.rampParamAtTime(
              sendGain.gain,
              send.muted ? 0 : Math.max(0, Math.min(1, value)),
              audioTime,
              rampDuration
            )
          }
        )
      }

      for (const lane of track.automationLanes ?? []) {
        if (lane.target.type !== 'eq-band' && lane.target.type !== 'effect-param') continue
        scheduledCount += this.scheduleAutomationLane(
          lane.points ?? [],
          playheadBeat,
          endBeat,
          timeline.bpm,
          this.getAutomationTargetDefaultValue(track, lane.target),
          (value) => {
            this.applyTrackAutomationTarget(chain, lane.target, value)
          }
        )
      }
    }

    this.lastScheduleStats = {
      ...this.lastScheduleStats,
      automationEventCount: scheduledCount,
    }
    return scheduledCount
  }

  getTrackChain(trackId: string): TrackSignalChain | undefined {
    return this.trackChains.get(trackId)
  }

  getMasterEffectsChain(): EffectsChain | null {
    return this.masterEffectsChain
  }

  getLastScheduleStats(): PlaybackScheduleStats {
    return { ...this.lastScheduleStats }
  }

  async auditionNote(
    trackId: string,
    pitch: number,
    velocity = 100,
    durationSeconds = 0.75
  ): Promise<boolean> {
    const chain = this.trackChains.get(trackId)
    if (!chain || chain.track.type !== 'midi' || !this.shouldAuditionTrack(chain.track)) {
      return false
    }

    const synth = await this.getOrCreateMidiInstrument(
      trackId,
      chain,
      this.midiAuditionSynths,
      this.midiAuditionSynthSignatures
    )
    if (!synth) {
      return false
    }

    synth.auditionNote(pitch, velocity, durationSeconds)
    return true
  }

  releaseAuditionNotes(trackId?: string): void {
    const time = this.getAudioContextTime()
    const synths = trackId
      ? [this.midiAuditionSynths.get(trackId)].filter(
          (synth): synth is SimpleSynth | SamplerInstrument | DrumKitInstrument => Boolean(synth)
        )
      : Array.from(this.midiAuditionSynths.values())

    for (const synth of synths) {
      synth.releaseAll(time)
    }

    if (trackId) {
      return
    }
  }

  configureTransportLoop(loopRegion: { startSeconds: number; endSeconds: number } | null): void {
    const transport = Tone.getTransport() as unknown as {
      loop?: boolean
      loopStart?: number
      loopEnd?: number
    }

    if (!loopRegion) {
      transport.loop = false
      return
    }

    transport.loopStart = loopRegion.startSeconds
    transport.loopEnd = loopRegion.endSeconds
    transport.loop = true
  }

  getAuxBusChain(auxBusId: string): AuxBusSignalChain | undefined {
    return this.auxBusChains.get(auxBusId)
  }

  async scheduleClips(
    timeline: TimelineState,
    mixerState?: MixerState,
    options: ScheduleClipsOptions = {}
  ): Promise<void> {
    const scheduleStart = getPerformanceNow()
    const stats = createEmptyScheduleStats()
    this.disposePlayers()
    this.disposeMidiPlayback()
    if (mixerState) {
      this.updateMixerState(mixerState)
    }

    const hasSolo = this.hasSoloedTrack(timeline)
    const loopRegion = getLoopRegion(timeline)
    const loadPromises: Promise<void>[] = []
    const playheadSeconds = Math.max(0, options.playheadSeconds ?? Tone.getTransport().seconds ?? 0)
    const scheduleEndSeconds = options.loopEndSeconds ?? loopRegion?.endSeconds

    // First pass: create players and start loading audio
    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) {
        stats.skippedClipCount += track.clips.length
        continue
      }

      const shouldPlay = this.shouldPlayTrack(track, hasSolo)
      if (!shouldPlay) {
        stats.skippedClipCount += track.clips.length
        continue
      }

      for (const clip of track.clips) {
        if (clip.hidden || clip.muted) {
          stats.skippedClipCount++
          continue
        }

        if (clip.type === 'midi') {
          const synth = await this.getOrCreateMidiInstrument(track.id, chain)
          if (!synth || !clip.notes || clip.notes.length === 0) {
            stats.skippedClipCount++
            continue
          }

          const playheadPosition = getPlayheadPosition(
            playheadSeconds,
            timeline.bpm,
            timeline.timeSignature
          )
          const scheduledNotes = midiClipToScheduledNotes(
            clip,
            playheadPosition,
            timeline.bpm,
            timeline.timeSignature,
            loopRegion
              ? {
                  loopStartBeat: loopRegion.startBeat,
                  loopEndBeat: loopRegion.endBeat,
                  probabilityRandom: () => Math.random(),
                }
              : { probabilityRandom: () => Math.random() }
          )

          for (const note of scheduledNotes) {
            const eventId = Tone.getTransport().scheduleOnce((audioTime: number) => {
              synth.triggerNote(note.pitch, audioTime, note.durationSeconds, note.velocity)
            }, note.transportTimeSeconds)
            this.midiEventIds.push(Number(eventId))
            stats.midiNoteCount++
          }

          continue
        }

        if (!clip.audioBufferId) {
          stats.skippedClipCount++
          continue
        }

        const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
        const durationBeats = durationTimePositionToBeats(clip.duration, timeline.timeSignature)
        const startTime = beatsToSeconds(startBeat, timeline.bpm)
        const duration = beatsToSeconds(durationBeats, timeline.bpm)
        const endTime = startTime + duration
        const clippedEndTime =
          scheduleEndSeconds === undefined ? endTime : Math.min(endTime, scheduleEndSeconds)
        const scheduledStartTime = Math.max(startTime, playheadSeconds)
        const offset = Math.max(0, scheduledStartTime - startTime)
        const scheduledDuration = Math.max(0, clippedEndTime - scheduledStartTime)
        if (scheduledDuration <= 0 || endTime <= playheadSeconds) {
          stats.skippedClipCount++
          continue
        }

        const envelope = getClipEnvelopeSeconds({
          clip,
          track,
          timeSignature: timeline.timeSignature,
          bpm: timeline.bpm,
        })
        const player = new Tone.Player()
        const clipGain = new Tone.Gain(envelope.gain)
        const loadPromise = new Promise<void>((resolve) => {
          player
            .load(clip.audioBufferId!)
            .then(() => resolve())
            .catch((err) => {
              logError('[MultiTrackPlaybackEngine] failed to load clip', {
                clipId: clip.id,
                error: err,
              })
              resolve() // Resolve anyway to not block other clips
            })
        })

        loadPromises.push(loadPromise)

        player.connect(clipGain)
        clipGain.connect(chain.gain)
        player.sync().start(scheduledStartTime, offset, scheduledDuration)

        const envelopeEventId = Tone.getTransport().scheduleOnce((audioTime: number) => {
          applyClipGainEnvelope(
            clipGain.gain as unknown as SchedulableAudioParam,
            envelope,
            audioTime,
            scheduledDuration,
            offset
          )
        }, scheduledStartTime)
        this.automationEventIds.push(Number(envelopeEventId))

        this.players.set(clip.id, player)
        this.clipGainNodes.set(clip.id, clipGain)
        stats.audioClipCount++
      }
    }

    // Wait for all audio to load before returning
    await Promise.all(loadPromises)
    stats.loadPromiseCount = loadPromises.length
    stats.scheduleDurationMs = getPerformanceNow() - scheduleStart
    this.lastScheduleStats = {
      ...stats,
      automationEventCount: this.lastScheduleStats.automationEventCount,
    }
  }

  play(): void {
    if (this.isPlaying) return
    Tone.getTransport().start('+0.02')
    this.isPlaying = true
  }

  stop(): void {
    Tone.getTransport().stop()
    Tone.getTransport().position = 0
    this.configureTransportLoop(null)
    this.disposePlayers()
    this.disposeMidiPlayback()
    this.disposeScheduledAutomation()
    this.isPlaying = false
  }

  pause(): void {
    Tone.getTransport().pause()
    this.releaseMidiVoices()
    this.isPlaying = false
  }

  setBpm(bpm: number): void {
    Tone.getTransport().bpm.value = bpm
  }

  getActiveTrackNames(timeline: TimelineState): string[] {
    const hasSolo = this.hasSoloedTrack(timeline)
    return timeline.tracks.filter((t) => this.shouldPlayTrack(t, hasSolo)).map((t) => t.name)
  }

  getTrackLevel(trackId: string): number {
    const chain = this.trackChains.get(trackId)
    if (!chain) {
      return this.getAuxBusLevel(trackId)
    }

    const waveform = chain.analyser.getValue() as Float32Array
    return this.getScaledRmsLevel(waveform)
  }

  getAuxBusLevel(auxBusId: string): number {
    const chain = this.auxBusChains.get(auxBusId)
    if (!chain) return 0

    const waveform = chain.analyser.getValue() as Float32Array
    return this.getScaledRmsLevel(waveform)
  }

  private getScaledRmsLevel(waveform: Float32Array): number {
    if (waveform.length === 0) {
      return 0
    }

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
    return this.getScaledRmsLevel(waveform)
  }

  setMasterVolume(volume: number): void {
    if (this.masterGain) {
      this.masterGain.gain.rampTo(volume, 0.05)
    }
  }

  private getMixerChannelForTrack(trackId: string): MixerTrackChannel | undefined {
    return this.mixerState?.trackChannels.find((channel) => channel.trackId === trackId)
  }

  private getMixerAuxBus(auxBusId: string): MixerAuxBusChannel | undefined {
    return this.mixerState?.auxBusChannels.find((channel) => channel.id === auxBusId)
  }

  private getTrackGainValue(track: Track, mixerChannel?: MixerTrackChannel): number {
    const effective = getEffectiveTrackControls(this.timelineTracks, track)
    if (!mixerChannel) {
      return effective.muted ? 0 : effective.volume
    }

    const hasSolo = this.hasSoloedMixerChannel()
    const folderVolume = track.volume > 0 ? effective.volume / track.volume : effective.volume
    const playsThroughSoloedBus = this.isTrackRoutedToSoloedBus(mixerChannel)
    if (
      effective.muted ||
      mixerChannel.muted ||
      (hasSolo && !effective.solo && !mixerChannel.soloed && !playsThroughSoloedBus)
    ) {
      return 0
    }

    return this.dbToGain(mixerChannel.volumeDb) * folderVolume
  }

  private getMasterGainValue(): number {
    if (!this.mixerState) {
      return 1
    }

    if (this.mixerState.masterChannel.muted) {
      return 0
    }

    return this.dbToGain(this.mixerState.masterChannel.volumeDb)
  }

  private getAuxBusGainValue(auxBus: MixerAuxBusChannel): number {
    if (auxBus.muted) {
      return 0
    }

    if (this.hasSoloedAuxBus() && !auxBus.soloed && !this.isAuxBusRoutingToSoloedBus(auxBus)) {
      return 0
    }

    return this.dbToGain(auxBus.volumeDb)
  }

  private hasSoloedTrack(timeline: TimelineState): boolean {
    if (this.mixerState) {
      return (
        this.hasSoloedMixerChannel() ||
        timeline.tracks.some((track) => getEffectiveTrackControls(timeline.tracks, track).solo)
      )
    }

    return timeline.tracks.some((track) => getEffectiveTrackControls(timeline.tracks, track).solo)
  }

  private shouldPlayTrack(track: Track, hasSolo: boolean): boolean {
    if (isFolderTrack(track)) return false
    const effective = getEffectiveTrackControls(this.timelineTracks, track)
    const mixerChannel = this.getMixerChannelForTrack(track.id)
    if (!mixerChannel) {
      return hasSolo ? effective.solo : !effective.muted
    }

    if (effective.muted || mixerChannel.muted) {
      return false
    }

    return hasSolo
      ? effective.solo || mixerChannel.soloed || this.isTrackRoutedToSoloedBus(mixerChannel)
      : true
  }

  private shouldAuditionTrack(track: Track): boolean {
    if (this.mixerState?.masterChannel.muted) {
      return false
    }

    if (this.mixerState) {
      const mixerChannel = this.getMixerChannelForTrack(track.id)
      const hasSolo = this.hasSoloedMixerChannel()
      if (!mixerChannel || mixerChannel.muted) return false
      return hasSolo
        ? mixerChannel.soloed || this.isTrackRoutedToSoloedBus(mixerChannel)
        : !mixerChannel.muted
    }

    const hasSolo = Array.from(this.trackChains.values()).some((chain) => chain.track.solo)
    return hasSolo ? track.solo : !track.muted
  }

  private hasSoloedMixerChannel(): boolean {
    return Boolean(
      this.mixerState &&
      (this.mixerState.trackChannels.some((channel) => channel.soloed) || this.hasSoloedAuxBus())
    )
  }

  private hasSoloedAuxBus(): boolean {
    return this.mixerState?.auxBusChannels.some((channel) => channel.soloed) ?? false
  }

  private isTrackRoutedToSoloedBus(mixerChannel: MixerTrackChannel): boolean {
    return this.isChannelRoutingToSoloedBus(mixerChannel.outputChannelId)
  }

  private isAuxBusRoutingToSoloedBus(auxBus: MixerAuxBusChannel): boolean {
    return this.isChannelRoutingToSoloedBus(auxBus.outputChannelId)
  }

  private isChannelRoutingToSoloedBus(outputChannelId: string): boolean {
    if (!this.mixerState) return false

    const visited = new Set<string>()
    let nextChannelId: string | undefined = outputChannelId

    while (nextChannelId && nextChannelId !== this.mixerState.masterChannel.id) {
      if (visited.has(nextChannelId)) return false
      visited.add(nextChannelId)

      const auxBus = this.getMixerAuxBus(nextChannelId)
      if (!auxBus) return false
      if (auxBus.soloed) return true
      nextChannelId = auxBus.outputChannelId
    }

    return false
  }

  private dbToGain(volumeDb: number): number {
    if (volumeDb <= -60) {
      return 0
    }

    return 10 ** (volumeDb / 20)
  }

  private syncTrackInserts(trackId: string, effectsChain: EffectsChain): void {
    const mixerChannel = this.getMixerChannelForTrack(trackId)
    this.syncInsertSlots(`track:${trackId}`, effectsChain, mixerChannel?.inserts ?? [])
  }

  private syncMasterInserts(): void {
    if (!this.masterEffectsChain) return
    this.syncInsertSlots(
      'master',
      this.masterEffectsChain,
      this.mixerState?.masterChannel.inserts ?? []
    )
  }

  private syncAuxBuses(): void {
    for (const auxBus of this.mixerState?.auxBusChannels ?? []) {
      const chain = this.auxBusChains.get(auxBus.id) ?? this.createAuxBusChain(auxBus)
      chain.gain.gain.rampTo(this.getAuxBusGainValue(auxBus), 0.05)
      this.syncInsertSlots(`aux:${auxBus.id}`, chain.effectsChain, auxBus.inserts)
      if (chain.outputChannelId !== auxBus.outputChannelId) {
        this.connectAudioOutput(chain.analyser, auxBus.outputChannelId)
        chain.outputChannelId = auxBus.outputChannelId
      }
    }

    for (const [auxBusId, chain] of this.auxBusChains) {
      if (this.getMixerAuxBus(auxBusId)) continue
      this.disposeAuxBusChain(auxBusId, chain)
    }
  }

  private createAuxBusChain(auxBus: MixerAuxBusChannel): AuxBusSignalChain {
    const input = new Tone.Gain(1)
    const gain = new Tone.Gain(this.getAuxBusGainValue(auxBus))
    const analyser = new Tone.Analyser('waveform', 256)
    const effectsChain = new EffectsChain()

    this.syncInsertSlots(`aux:${auxBus.id}`, effectsChain, auxBus.inserts)
    input.connect(effectsChain.inputNode)
    effectsChain.connect(gain)
    gain.connect(analyser)
    this.connectAudioOutput(analyser, auxBus.outputChannelId)

    const chain = { input, gain, analyser, effectsChain, outputChannelId: auxBus.outputChannelId }
    this.auxBusChains.set(auxBus.id, chain)
    return chain
  }

  private createTrackSendGains(
    sends: MixerSend[],
    sources: { pre: Tone.ToneAudioNode; post: Tone.ToneAudioNode }
  ): { sendGains: Map<string, Tone.Gain>; sendModes: Map<string, MixerSend['mode']> } {
    const sendGains = new Map<string, Tone.Gain>()
    const sendModes = new Map<string, MixerSend['mode']>()
    for (const send of sends) {
      const destination = this.auxBusChains.get(send.destinationChannelId)
      if (!destination) continue
      const sendGain = new Tone.Gain(send.muted ? 0 : send.level)
      sources[send.mode ?? 'post'].connect(sendGain)
      sendGain.connect(destination.input)
      sendGains.set(send.id, sendGain)
      sendModes.set(send.id, send.mode ?? 'post')
    }

    return { sendGains, sendModes }
  }

  private syncTrackSends(chain: TrackSignalChain, sends: MixerSend[]): void {
    const activeSendIds = new Set<string>()

    for (const send of sends) {
      const destination = this.auxBusChains.get(send.destinationChannelId)
      if (!destination) continue

      activeSendIds.add(send.id)
      let sendGain = chain.sendGains.get(send.id)
      const mode = send.mode ?? 'post'
      const existingMode = chain.sendModes.get(send.id)
      if (sendGain && existingMode !== mode) {
        sendGain.disconnect()
        sendGain.dispose()
        chain.sendGains.delete(send.id)
        chain.sendModes.delete(send.id)
        sendGain = undefined
      }

      if (!sendGain) {
        sendGain = new Tone.Gain(0)
        const source = mode === 'pre' ? chain.input : chain.panner
        source.connect(sendGain)
        sendGain.connect(destination.input)
        chain.sendGains.set(send.id, sendGain)
        chain.sendModes.set(send.id, mode)
      }
      sendGain.gain.rampTo(send.muted ? 0 : send.level, 0.05)
    }

    for (const [sendId, sendGain] of chain.sendGains) {
      if (activeSendIds.has(sendId)) continue
      sendGain.disconnect()
      sendGain.dispose()
      chain.sendGains.delete(sendId)
      chain.sendModes.delete(sendId)
    }
  }

  private connectAudioOutput(source: Tone.ToneAudioNode, outputChannelId?: string): void {
    source.disconnect()
    const destination = this.getOutputDestination(outputChannelId)
    if (destination) {
      source.connect(destination)
    }
  }

  private getOutputDestination(outputChannelId?: string): Tone.ToneAudioNode | null {
    if (outputChannelId && outputChannelId !== this.mixerState?.masterChannel.id) {
      const auxDestination = this.auxBusChains.get(outputChannelId)
      if (auxDestination) return auxDestination.input
    }

    return this.masterEffectsChain?.inputNode ?? null
  }

  private getInstrumentSignature(track: Track): string {
    const instrument = track.instrument
    return JSON.stringify({
      kind: instrument?.kind ?? 'simple-synth',
      waveform: instrument?.waveform ?? 'triangle',
      volume: instrument?.volume ?? 0.8,
      sampleBufferId: instrument?.sampleBufferId ?? '',
      rootPitch: instrument?.rootPitch ?? 60,
      attackSeconds: instrument?.attackSeconds ?? null,
      decaySeconds: instrument?.decaySeconds ?? null,
      sustainLevel: instrument?.sustainLevel ?? null,
      releaseSeconds: instrument?.releaseSeconds ?? null,
      trimStartSeconds: instrument?.trimStartSeconds ?? null,
      trimEndSeconds: instrument?.trimEndSeconds ?? null,
    })
  }

  private async getOrCreateMidiInstrument(
    trackId: string,
    chain: TrackSignalChain,
    synthCache = this.midiSynths,
    signatureCache = this.midiSynthSignatures
  ): Promise<SimpleSynth | SamplerInstrument | DrumKitInstrument | null> {
    const signature = this.getInstrumentSignature(chain.track)
    const existing = synthCache.get(trackId)
    if (existing && signatureCache.get(trackId) === signature) return existing
    if (existing) {
      existing.dispose()
      synthCache.delete(trackId)
      signatureCache.delete(trackId)
    }

    const toneContext = Tone.getContext() as unknown as {
      rawContext?: AudioContext
      context?: AudioContext
    }
    const audioContext = toneContext.rawContext ?? toneContext.context
    if (!audioContext?.createGain) return null

    const output = audioContext.createGain()
    output.gain.value = chain.track.instrument?.volume ?? 0.8
    const destination = chain.input.input as unknown as AudioNode | undefined
    if (destination?.connect) {
      output.connect(destination)
    } else {
      output.connect(audioContext.destination)
    }

    if (chain.track.instrument?.kind === 'sampler') {
      const sampleBuffer = await this.loadSampleBuffer(
        audioContext,
        chain.track.instrument.sampleBufferId
      )
      if (!sampleBuffer) return null

      const sampler = new SamplerInstrument({
        context: audioContext,
        output,
        sampleBuffer,
        rootPitch: chain.track.instrument.rootPitch,
        attackSeconds: chain.track.instrument.attackSeconds,
        decaySeconds: chain.track.instrument.decaySeconds,
        sustainLevel: chain.track.instrument.sustainLevel,
        releaseSeconds: chain.track.instrument.releaseSeconds,
        trimStartSeconds: chain.track.instrument.trimStartSeconds,
        trimEndSeconds: chain.track.instrument.trimEndSeconds,
      })
      synthCache.set(trackId, sampler)
      signatureCache.set(trackId, signature)
      return sampler
    }

    if (chain.track.instrument?.kind === 'drumKit') {
      const drumKit = new DrumKitInstrument({
        context: audioContext,
        output,
      })
      synthCache.set(trackId, drumKit)
      signatureCache.set(trackId, signature)
      return drumKit
    }

    const simpleSynth = new SimpleSynth({
      context: audioContext,
      output,
      waveform: chain.track.instrument?.waveform ?? 'triangle',
    })
    synthCache.set(trackId, simpleSynth)
    signatureCache.set(trackId, signature)
    return simpleSynth
  }

  private async loadSampleBuffer(
    audioContext: AudioContext,
    sampleBufferId: string | undefined
  ): Promise<AudioBuffer | null> {
    if (!sampleBufferId || typeof audioContext.decodeAudioData !== 'function') return null

    try {
      const response = await fetch(sampleBufferId)
      const arrayBuffer = await response.arrayBuffer()
      return await audioContext.decodeAudioData(arrayBuffer.slice(0))
    } catch (error) {
      logError('[MultiTrackPlaybackEngine] failed to load sampler sample', error)
      return null
    }
  }

  private releaseMidiVoices(): void {
    const time = this.getAudioContextTime()

    for (const synth of this.midiSynths.values()) {
      synth.releaseAll(time)
    }
  }

  private getAudioContextTime(): number {
    const toneContext = Tone.getContext() as unknown as {
      rawContext?: AudioContext
      context?: AudioContext
    }
    const audioContext = toneContext.rawContext ?? toneContext.context
    return audioContext?.currentTime ?? 0
  }

  private disposeMidiPlayback(): void {
    this.releaseMidiVoices()
    for (const eventId of this.midiEventIds) {
      ;(Tone.getTransport() as { clear?: (...args: [number]) => void }).clear?.(eventId)
    }
    this.midiEventIds = []
    for (const synth of this.midiSynths.values()) {
      synth.dispose()
    }
    this.midiSynths.clear()
    this.midiSynthSignatures.clear()
  }

  private disposeMidiAudition(): void {
    this.releaseAuditionNotes()
    for (const synth of this.midiAuditionSynths.values()) {
      synth.dispose()
    }
    this.midiAuditionSynths.clear()
    this.midiAuditionSynthSignatures.clear()
  }

  private disposeScheduledAutomation(): void {
    for (const eventId of this.automationEventIds) {
      ;(Tone.getTransport() as { clear?: (...args: [number]) => void }).clear?.(eventId)
    }
    this.automationEventIds = []
  }

  private scheduleAutomationLane(
    points: AutomationPoint[],
    playheadBeat: number,
    endBeat: number | undefined,
    bpm: number,
    defaultValue: number,
    applyValue: (value: number, audioTime: number, rampDuration: number) => void
  ): number {
    let scheduledCount = 0
    const sortedPoints = sampleAutomationPoints(points, playheadBeat, endBeat, defaultValue)

    for (const [index, point] of sortedPoints.entries()) {
      if (point.beat < playheadBeat) continue
      if (endBeat !== undefined && point.beat >= endBeat) continue
      const nextPoint = sortedPoints[index + 1]
      const rampEndBeat =
        nextPoint && (endBeat === undefined || nextPoint.beat <= endBeat)
          ? nextPoint.beat
          : point.beat
      const rampDuration = Math.max(0.01, beatsToSeconds(rampEndBeat - point.beat, bpm))

      const eventId = Tone.getTransport().scheduleOnce(
        (audioTime: number) => {
          applyValue(point.value, audioTime, rampDuration)
        },
        beatsToSeconds(point.beat, bpm)
      )
      this.automationEventIds.push(Number(eventId))
      scheduledCount++
    }

    return scheduledCount
  }

  private rampParamAtTime(
    param: { rampTo?: (...args: [number, number, number?]) => void; value?: number },
    value: number,
    audioTime: number,
    rampDuration = 0.01
  ): void {
    if (param.rampTo) {
      param.rampTo(value, rampDuration, audioTime)
      return
    }

    param.value = value
  }

  private getAutomationTargetDefaultValue(track: Track, target: AutomationTarget): number {
    if (target.type === 'eq-band') {
      if (target.band === 'low') return track.eqLow
      if (target.band === 'mid') return track.eqMid
      return track.eqHigh
    }

    if (target.type === 'effect-param' && target.effectId && target.parameterId) {
      const effect = this.trackChains
        .get(target.trackId ?? '')
        ?.effectsChain.getEffect(target.effectId)
      const value = (effect?.params as Record<string, unknown> | undefined)?.[target.parameterId]
      return typeof value === 'number' ? value : 0
    }

    return 0
  }

  private applyTrackAutomationTarget(
    chain: TrackSignalChain,
    target: AutomationTarget,
    value: number
  ): void {
    if (target.type === 'eq-band') {
      chain.effectsChain.setEqBand(target.band, value)
      return
    }

    if (target.type !== 'effect-param' || !target.effectId || !target.parameterId) return
    chain.effectsChain.updateEffectParams(target.effectId, { [target.parameterId]: value })
  }

  private syncInsertSlots(
    signatureKey: string,
    effectsChain: EffectsChain,
    inserts: MixerInsertSlot[]
  ): void {
    const signature = inserts
      .map((insert) => `${insert.id}:${insert.effectType ?? 'empty'}:${insert.enabled}`)
      .join('|')

    if (this.insertSignatures.get(signatureKey) === signature) {
      for (const insert of inserts) {
        if (insert.effectType && insert.enabled) {
          effectsChain.updateEffectParams(insert.id, insert.params ?? {})
        }
      }
      return
    }

    effectsChain.clear()
    for (const insert of inserts) {
      if (insert.effectType && insert.enabled) {
        effectsChain.addEffect(insert.effectType, { id: insert.id, ...(insert.params ?? {}) })
      }
    }
    this.insertSignatures.set(signatureKey, signature)
  }

  private disposePlayers(): void {
    for (const player of this.players.values()) {
      player.unsync()
      try {
        player.stop(0)
      } catch (error) {
        if (!(error instanceof RangeError)) {
          throw error
        }
      }
      player.disconnect?.()
      player.dispose()
    }
    this.players.clear()
    for (const clipGain of this.clipGainNodes.values()) {
      clipGain.disconnect()
      clipGain.dispose()
    }
    this.clipGainNodes.clear()
  }

  private disposeTrackChains(): void {
    this.disposeMidiPlayback()
    this.disposeScheduledAutomation()
    for (const chain of this.trackChains.values()) {
      for (const sendGain of chain.sendGains.values()) {
        sendGain.disconnect()
        sendGain.dispose()
      }
      chain.input.disconnect()
      chain.gain.disconnect()
      chain.analyser.disconnect()
      chain.panner.disconnect()
      chain.output.disconnect()
      chain.effectsChain.disconnect()
      chain.input.dispose()
      chain.gain.dispose()
      chain.analyser.dispose()
      chain.panner.dispose()
      chain.output.dispose()
      chain.effectsChain.dispose()
    }
    this.trackChains.clear()
    this.insertSignatures.clear()
  }

  private disposeAuxBusChain(auxBusId: string, chain: AuxBusSignalChain): void {
    chain.input.disconnect()
    chain.gain.disconnect()
    chain.analyser.disconnect()
    chain.effectsChain.disconnect()
    chain.input.dispose()
    chain.gain.dispose()
    chain.analyser.dispose()
    chain.effectsChain.dispose()
    this.auxBusChains.delete(auxBusId)
    this.insertSignatures.delete(`aux:${auxBusId}`)
  }

  private disposeAuxBusChains(): void {
    for (const [auxBusId, chain] of this.auxBusChains) {
      this.disposeAuxBusChain(auxBusId, chain)
    }
  }

  private disposeMasterBus(): void {
    if (this.masterGain) {
      this.masterGain.disconnect()
      this.masterGain.dispose()
      this.masterGain = null
    }
    if (this.masterAnalyser) {
      this.masterAnalyser.disconnect()
      this.masterAnalyser.dispose()
      this.masterAnalyser = null
    }
    if (this.masterEffectsChain) {
      this.masterEffectsChain.disconnect()
      this.masterEffectsChain.dispose()
      this.masterEffectsChain = null
    }
    this.insertSignatures.delete('master')
  }

  dispose(): void {
    this.stop()
    this.disposeMidiAudition()
    this.disposePlayers()
    this.disposeTrackChains()
    this.disposeAuxBusChains()
    this.disposeMasterBus()
  }
}
