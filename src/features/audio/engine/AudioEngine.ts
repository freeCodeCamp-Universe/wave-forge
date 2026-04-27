import * as Tone from 'tone'
import type { AudioEngineConfig, ScheduledEvent, TransportState, NoteEvent, ControlEvent } from '../types'

export class AudioEngine {
  private synth: Tone.PolySynth | null = null
  private bpm: number
  private scheduledEvents: Map<string, ScheduledEvent> = new Map()
  private isInitialized = false

  constructor(config: AudioEngineConfig = {}) {
    this.bpm = config.bpm ?? 120
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return

    await Tone.start()

    this.synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.8 },
    }).toDestination()

    Tone.getTransport().bpm.value = this.bpm
    this.isInitialized = true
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
    Tone.getTransport().start()
  }

  pause(): void {
    Tone.getTransport().pause()
  }

  stop(): void {
    Tone.getTransport().stop()
    Tone.getTransport().position = 0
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
        `+${event.time}`,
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

  cancelScheduledEvents(): void {
    this.synth?.releaseAll()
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

  dispose(): void {
    this.synth?.dispose()
    this.synth = null
    this.scheduledEvents.clear()
    Tone.getTransport().stop()
    this.isInitialized = false
  }
}