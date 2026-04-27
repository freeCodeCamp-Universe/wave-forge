import * as Tone from 'tone'

export type EffectId = string

export type EffectType = 'gain' | 'reverb' | 'delay'

export interface EffectParams {
  gain?: { gain: number }
  reverb?: { decay: number; wet: number; preDelay?: number }
  delay?: { delayTime: number; wet: number; feedback?: number }
}

export interface Effect<T extends EffectParams[keyof EffectParams]> {
  id: EffectId
  type: EffectType
  node: T extends unknown ? Tone.ToneAudioNode : T
  params: T
  connect(...args: unknown[]): void
  disconnect(): void
  dispose(): void
}

export interface EffectConfig<T extends EffectParams[keyof EffectParams]> {
  id: EffectId
  type: EffectType
  params: Partial<T>
}

export const createEffectId = (): EffectId => crypto.randomUUID()

export type EffectInstance = Effect<EffectParams[keyof EffectParams]>