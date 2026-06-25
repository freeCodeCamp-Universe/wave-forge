import type { Instrument, InstrumentId } from './types'

interface LegacyInstrument {
  triggerNote(pitch: number, startTime: number, duration: number, velocity?: number): void
  noteOff?(pitch: number, time?: number): void
  releaseAll?(time?: number): void
  dispose?(): void
  auditionNote?(pitch: number, velocity?: number, durationSeconds?: number): void
  noteOn?(pitch: number, time?: number, velocity?: number): void
  getActiveVoiceCount?(): number
}

export class InstrumentAdapter implements Instrument {
  constructor(
    readonly id: InstrumentId,
    readonly name: string,
    readonly supportsSustainPedal: boolean,
    readonly supportsVelocity: boolean,
    private readonly instrument: LegacyInstrument
  ) {}

  triggerNote(pitch: number, startTime: number, duration: number, velocity?: number): void {
    this.instrument.triggerNote(pitch, startTime, duration, velocity)
  }

  releaseNote(pitch: number, time?: number): void {
    this.instrument.noteOff?.(pitch, time)
  }

  stopAll(time?: number): void {
    this.instrument.releaseAll?.(time)
  }

  getDisplayName(): string {
    return this.name
  }

  noteOn(pitch: number, time?: number, velocity?: number): void {
    this.instrument.noteOn?.(pitch, time, velocity)
  }

  noteOff(pitch: number, time?: number): void {
    this.releaseNote(pitch, time)
  }

  releaseAll(time?: number): void {
    this.stopAll(time)
  }

  auditionNote(pitch: number, velocity?: number, durationSeconds?: number): void {
    this.instrument.auditionNote?.(pitch, velocity, durationSeconds)
  }

  getActiveVoiceCount(): number {
    return this.instrument.getActiveVoiceCount?.() ?? 0
  }

  dispose(): void {
    this.instrument.dispose?.()
  }
}

export type ManagedInstrument = InstrumentAdapter & {
  noteOn(pitch: number, time?: number, velocity?: number): void
  noteOff(pitch: number, time?: number): void
  releaseAll(time?: number): void
  auditionNote(pitch: number, velocity?: number, durationSeconds?: number): void
  dispose(): void
}
