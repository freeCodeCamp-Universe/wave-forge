import * as Tone from 'tone'
import type {
  AudioEngineConfig,
  ScheduledEvent,
  TransportState,
  NoteEvent,
  ControlEvent,
} from '../types'

export interface RecordedClipPlayback {
  id: string
  url: string
  startTime: number
  duration: number
}

export class AudioEngine {
  private static audioStartPromise: Promise<void> | null = null
  private synth: Tone.PolySynth | null = null
  private players: Map<string, Tone.Player> = new Map()
  private bpm: number
  private scheduledEvents: Map<string, ScheduledEvent> = new Map()
  private isInitialized = false

  constructor(config: AudioEngineConfig = {}) {
    this.bpm = config.bpm ?? 120
  }

  private getAudioContextState(): string {
    const toneModule = Tone as unknown as {
      getContext?: () => { rawContext?: { state?: string }; state?: string }
      context?: { state?: string }
    }

    return (
      toneModule.getContext?.().rawContext?.state ??
      toneModule.getContext?.().state ??
      toneModule.context?.state ??
      'unknown'
    )
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return

    this.synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.8 },
    }).toDestination()

    Tone.getTransport().bpm.value = this.bpm
    // eslint-disable-next-line no-console
    console.log('[AudioEngine] initialized', {
      bpm: this.bpm,
      audioContextState: this.getAudioContextState(),
    })
    this.isInitialized = true
  }

  async startAudioContext(source: 'play' | 'record'): Promise<void> {
    if (!AudioEngine.audioStartPromise) {
      AudioEngine.audioStartPromise = Tone.start().finally(() => {
        AudioEngine.audioStartPromise = null
      })
    }

    await AudioEngine.audioStartPromise

    // eslint-disable-next-line no-console
    console.log('[AudioEngine] audio context started', {
      source,
      audioContextState: this.getAudioContextState(),
      transportState: Tone.getTransport().state,
    })
  }

  getTransportState(): TransportState {
    const transport = Tone.getTransport()
    return {
      isPlaying: transport.state === 'started',
      position: Tone.Time(transport.position).toSeconds(),
      bpm: transport.bpm.value,
    }
  }

  setBpm(bpm: number): void {
    if (bpm < 20 || bpm > 300) {
      throw new Error('BPM must be between 20 and 300')
    }
    this.bpm = bpm
    Tone.getTransport().bpm.value = bpm
  }

  getBpm(): number {
    return this.bpm
  }

  play(): void {
    if (!this.isInitialized) {
      throw new Error('AudioEngine must be initialized before playback')
    }
    // eslint-disable-next-line no-console
    console.log('[AudioEngine] transport start requested', {
      transportState: Tone.getTransport().state,
      audioContextState: this.getAudioContextState(),
    })
    Tone.getTransport().start()
    // eslint-disable-next-line no-console
    console.log('[AudioEngine] transport started', {
      transportState: Tone.getTransport().state,
      audioContextState: this.getAudioContextState(),
    })
  }

  pause(): void {
    Tone.getTransport().pause()
    // eslint-disable-next-line no-console
    console.log('[AudioEngine] transport paused', {
      transportState: Tone.getTransport().state,
    })
  }

  stop(): void {
    this.cancelScheduledEvents()
    Tone.getTransport().stop()
    Tone.getTransport().position = 0
    // eslint-disable-next-line no-console
    console.log('[AudioEngine] transport stopped', {
      transportState: Tone.getTransport().state,
      position: Tone.getTransport().position,
    })
  }

  seekTo(timeInSeconds: number): void {
    if (timeInSeconds < 0) {
      throw new Error('Seek time must be non-negative')
    }
    Tone.getTransport().seconds = timeInSeconds
  }

  scheduleEvent(event: Omit<ScheduledEvent, 'id'>): string {
    const id = crypto.randomUUID()
    const fullEvent: ScheduledEvent = { ...event, id }

    this.scheduledEvents.set(id, fullEvent)

    if (event.type === 'note') {
      const notePayload = event.payload as NoteEvent
      this.synth?.triggerAttackRelease(
        Tone.Frequency(notePayload.frequency).toNote(),
        notePayload.duration,
        `+${event.time}`
      )
    } else if (event.type === 'control') {
      const controlPayload = event.payload as ControlEvent
      Tone.Draw.schedule(() => {
        // eslint-disable-next-line no-console
        console.log(`Control: ${controlPayload.parameter} = ${controlPayload.value}`)
      }, `+${event.time}`)
    }

    return id
  }

  scheduleTestTone(): void {
    if (!this.synth) {
      throw new Error('AudioEngine must be initialized before scheduling a test tone')
    }

    const transport = Tone.getTransport() as {
      scheduleOnce?: (callback: (time: number) => void, time: number) => unknown
    }

    transport.scheduleOnce?.((time: number) => {
      this.synth?.triggerAttackRelease('C4', '8n', time)
      // eslint-disable-next-line no-console
      console.log('[AudioEngine] test tone triggered', { time })
    }, 0)
  }

  async prepareRecordedClips(clips: RecordedClipPlayback[]): Promise<void> {
    this.disposePlayers()

    for (const clip of clips) {
      const player = new Tone.Player({ url: clip.url }).toDestination()
      const maybeLoadable = player as Tone.Player & {
        load?: (url?: string) => Promise<unknown>
        sync: () => Tone.Player
        start: (time?: number, offset?: number, duration?: number) => Tone.Player
        unsync?: () => Tone.Player
        stop?: () => Tone.Player
      }

      if (maybeLoadable.load) {
        await maybeLoadable.load(clip.url)
      }

      maybeLoadable.sync().start(clip.startTime, 0, clip.duration)
      this.players.set(clip.id, player)

      // eslint-disable-next-line no-console
      console.log('[AudioEngine] prepared recorded clip', {
        clipId: clip.id,
        startTime: clip.startTime,
        duration: clip.duration,
      })
    }
  }

  cancelScheduledEvents(): void {
    this.synth?.releaseAll()
    ;(Tone.getTransport() as { cancel?: (after?: number) => void }).cancel?.(0)
    this.disposePlayers()
    this.scheduledEvents.clear()
  }

  removeEvent(id: string): boolean {
    return this.scheduledEvents.delete(id)
  }

  getScheduledEvents(): ScheduledEvent[] {
    return Array.from(this.scheduledEvents.values())
  }

  getCurrentTime(): number {
    return Tone.getTransport().seconds
  }

  private disposePlayers(): void {
    for (const player of this.players.values()) {
      const managedPlayer = player as Tone.Player & {
        unsync?: () => Tone.Player
        stop?: () => Tone.Player
      }
      managedPlayer.stop?.()
      managedPlayer.unsync?.()
      player.dispose()
    }
    this.players.clear()
  }

  dispose(): void {
    this.cancelScheduledEvents()
    this.synth?.dispose()
    this.synth = null
    this.scheduledEvents.clear()
    Tone.getTransport().stop()
    this.isInitialized = false
  }
}
