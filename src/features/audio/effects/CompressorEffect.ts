import * as Tone from 'tone'
import type { Effect, EffectId, EffectType } from './types'
import { createEffectId } from './types'

export interface CompressorEffectParams {
  threshold: number
  ratio: number
  attack: number
  release: number
}

export interface CompressorEffectConfig {
  id?: EffectId
  threshold?: number
  ratio?: number
  attack?: number
  release?: number
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

export class CompressorEffect implements Effect<CompressorEffectParams> {
  readonly id: EffectId
  readonly type: EffectType = 'compressor'
  readonly node: Tone.Compressor

  private _params: CompressorEffectParams

  constructor(config: CompressorEffectConfig = {}) {
    this.id = config.id ?? createEffectId()
    this._params = {
      threshold: clamp(config.threshold ?? -24, -60, 0),
      ratio: clamp(config.ratio ?? 4, 1, 20),
      attack: clamp(config.attack ?? 0.003, 0.001, 1),
      release: clamp(config.release ?? 0.25, 0.01, 2),
    }
    this.node = new Tone.Compressor({
      threshold: this._params.threshold,
      ratio: this._params.ratio,
      attack: this._params.attack,
      release: this._params.release,
    })
  }

  get params(): CompressorEffectParams {
    return { ...this._params }
  }

  setThreshold(value: number): void {
    const clamped = clamp(value, -60, 0)
    this._params.threshold = clamped
    this.node.threshold.value = clamped
  }

  setRatio(value: number): void {
    const clamped = clamp(value, 1, 20)
    this._params.ratio = clamped
    this.node.ratio.value = clamped
  }

  setAttack(value: number): void {
    const clamped = clamp(value, 0.001, 1)
    this._params.attack = clamped
    this.node.attack.value = clamped
  }

  setRelease(value: number): void {
    const clamped = clamp(value, 0.01, 2)
    this._params.release = clamped
    this.node.release.value = clamped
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

  toJSON(): CompressorEffectConfig {
    return {
      id: this.id,
      threshold: this._params.threshold,
      ratio: this._params.ratio,
      attack: this._params.attack,
      release: this._params.release,
    }
  }

  static fromJSON(config: CompressorEffectConfig): CompressorEffect {
    return new CompressorEffect(config)
  }
}
