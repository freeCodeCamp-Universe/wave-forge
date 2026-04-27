import * as Tone from 'tone'
import type { Effect, EffectId, EffectType } from './types'
import { createEffectId } from './types'

export interface GainEffectParams {
  gain: number
}

export interface GainEffectConfig {
  id?: EffectId
  gain?: number
}

export class GainEffect implements Effect<GainEffectParams> {
  readonly id: EffectId
  readonly type: EffectType = 'gain'
  readonly node: Tone.Gain

  private _params: GainEffectParams

  constructor(config: GainEffectConfig = {}) {
    this.id = config.id ?? createEffectId()
    this._params = { gain: config.gain ?? 1 }
    this.node = new Tone.Gain(this._params.gain)
  }

  get params(): GainEffectParams {
    return { ...this._params }
  }

  setGain(value: number): void {
    const clamped = Math.max(0, Math.min(1, value))
    this._params.gain = clamped
    this.node.gain.value = clamped
  }

  connect(destination: Tone.ToneAudioNode): void {
    this.node.connect(destination)
  }

  disconnect(): void {
    this.node.disconnect()
  }

  dispose(): void {
    this.node.dispose()
  }

  toJSON(): GainEffectConfig {
    return {
      id: this.id,
      gain: this._params.gain,
    }
  }

  static fromJSON(config: GainEffectConfig): GainEffect {
    return new GainEffect(config)
  }
}