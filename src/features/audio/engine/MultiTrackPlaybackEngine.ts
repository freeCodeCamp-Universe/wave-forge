import * as Tone from 'tone'
import type { TimelineState, Track } from '../../timeline/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../../timeline/operations'
import {
  beatsToSeconds,
  getLoopRegion,
  getPlayheadPosition,
  midiClipToScheduledNotes,
} from '../scheduler'
import { findAutomationLane, interpolateAutomationValue } from '../../timeline/automation'
import { EffectsChain } from '../effects/EffectsChain'
import { SamplerInstrument, SimpleSynth } from '../synth'
import type {
  MixerAuxBusChannel,
  MixerInsertSlot,
  MixerSend,
  MixerState,
  MixerTrackChannel,
} from '../../mixer/types'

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
}

export class MultiTrackPlaybackEngine {
  private trackChains: Map<string, TrackSignalChain> = new Map()
  private auxBusChains: Map<string, AuxBusSignalChain> = new Map()
  private players: Map<string, Tone.Player> = new Map()
  private midiSynths: Map<string, SimpleSynth | SamplerInstrument> = new Map()
  private midiEventIds: number[] = []
  private isPlaying = false
  private masterGain: Tone.Gain | null = null
  private masterAnalyser: Tone.Analyser | null = null
  private masterEffectsChain: EffectsChain | null = null
  private mixerState: MixerState | null = null
  private insertSignatures: Map<string, string> = new Map()

  initializeTracks(tracks: Track[], mixerState?: MixerState): void {
    this.disposeTrackChains()
    this.disposeAuxBusChains()
    this.disposeMasterBus()
    this.mixerState = mixerState ?? null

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
    }
  }

  getTrackChain(trackId: string): TrackSignalChain | undefined {
    return this.trackChains.get(trackId)
  }

  getMasterEffectsChain(): EffectsChain | null {
    return this.masterEffectsChain
  }

  getAuxBusChain(auxBusId: string): AuxBusSignalChain | undefined {
    return this.auxBusChains.get(auxBusId)
  }

  async scheduleClips(
    timeline: TimelineState,
    mixerState?: MixerState,
    options: ScheduleClipsOptions = {}
  ): Promise<void> {
    this.disposePlayers()
    this.disposeMidiPlayback()
    if (mixerState) {
      this.updateMixerState(mixerState)
    }

    const hasSolo = this.hasSoloedTrack(timeline)
    const loopRegion = getLoopRegion(timeline)
    let scheduledCount = 0
    const loadPromises: Promise<void>[] = []

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] scheduleClips called', {
      trackCount: timeline.tracks.length,
      hasSolo,
      soloTracks: timeline.tracks.filter((t) => t.solo).map((t) => t.name),
      nonMutedTracks: timeline.tracks.filter((t) => !t.muted).map((t) => t.name),
    })

    // First pass: create players and start loading audio
    for (const track of timeline.tracks) {
      const chain = this.trackChains.get(track.id)
      if (!chain) {
        // eslint-disable-next-line no-console
        console.log('[MultiTrackPlaybackEngine] no chain for track', track.id)
        continue
      }

      const shouldPlay = this.shouldPlayTrack(track, hasSolo)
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
        if (clip.hidden || clip.muted) {
          continue
        }

        if (clip.type === 'midi') {
          const synth = await this.getOrCreateMidiInstrument(track.id, chain)
          if (!synth || !clip.notes || clip.notes.length === 0) {
            continue
          }

          const transportSeconds = options.playheadSeconds ?? Tone.getTransport().seconds
          const playheadPosition = getPlayheadPosition(
            transportSeconds,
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
                }
              : undefined
          )

          for (const note of scheduledNotes) {
            const eventId = Tone.getTransport().scheduleOnce((audioTime: number) => {
              synth.triggerNote(note.pitch, audioTime, note.durationSeconds, note.velocity)
            }, note.transportTimeSeconds)
            this.midiEventIds.push(Number(eventId))
            scheduledCount++
          }

          continue
        }

        if (!clip.audioBufferId) {
          // eslint-disable-next-line no-console
          console.log('[MultiTrackPlaybackEngine] clip has no audioBufferId', clip.id)
          continue
        }

        const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
        const durationBeats = durationTimePositionToBeats(clip.duration, timeline.timeSignature)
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
          player
            .load(clip.audioBufferId!)
            .then(() => {
              // eslint-disable-next-line no-console
              console.log('[MultiTrackPlaybackEngine] clip loaded', {
                clipId: clip.id,
                trackId: track.id,
              })
              resolve()
            })
            .catch((err) => {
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
    this.disposeMidiPlayback()
    this.isPlaying = false

    // eslint-disable-next-line no-console
    console.log('[MultiTrackPlaybackEngine] playback stopped')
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
    if (!mixerChannel) {
      return track.volume
    }

    const hasSolo = this.mixerState?.trackChannels.some((channel) => channel.soloed) ?? false
    if (mixerChannel.muted || (hasSolo && !mixerChannel.soloed)) {
      return 0
    }

    return this.dbToGain(mixerChannel.volumeDb)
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

    return this.dbToGain(auxBus.volumeDb)
  }

  private hasSoloedTrack(timeline: TimelineState): boolean {
    if (this.mixerState) {
      return this.mixerState.trackChannels.some((channel) => channel.soloed)
    }

    return timeline.tracks.some((track) => track.solo)
  }

  private shouldPlayTrack(track: Track, hasSolo: boolean): boolean {
    const mixerChannel = this.getMixerChannelForTrack(track.id)
    if (!mixerChannel) {
      return hasSolo ? track.solo : !track.muted
    }

    return hasSolo ? mixerChannel.soloed : !mixerChannel.muted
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

  private async getOrCreateMidiInstrument(
    trackId: string,
    chain: TrackSignalChain
  ): Promise<SimpleSynth | SamplerInstrument | null> {
    const existing = this.midiSynths.get(trackId)
    if (existing) return existing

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
      this.midiSynths.set(trackId, sampler)
      return sampler
    }

    const simpleSynth = new SimpleSynth({
      context: audioContext,
      output,
      waveform: chain.track.instrument?.waveform ?? 'triangle',
    })
    this.midiSynths.set(trackId, simpleSynth)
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
      console.error('[MultiTrackPlaybackEngine] failed to load sampler sample', error)
      return null
    }
  }

  private releaseMidiVoices(): void {
    const toneContext = Tone.getContext() as unknown as {
      rawContext?: AudioContext
      context?: AudioContext
    }
    const audioContext = toneContext.rawContext ?? toneContext.context
    const time = audioContext?.currentTime ?? 0

    for (const synth of this.midiSynths.values()) {
      synth.releaseAll(time)
    }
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
  }

  private disposeTrackChains(): void {
    this.disposeMidiPlayback()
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
    this.disposePlayers()
    this.disposeTrackChains()
    this.disposeAuxBusChains()
    this.disposeMasterBus()
  }
}
