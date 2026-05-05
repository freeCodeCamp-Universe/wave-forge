import * as Tone from 'tone'
import type { Effect, EffectId, EffectType } from './types'
import { createEffectId } from './types'

export interface ReverbEffectParams {
  decay: number
  wet: number
  preDelay?: number
}

export interface ReverbEffectConfig {
  id?: EffectId
  decay?: number
  wet?: number
  preDelay?: number
}

export class ReverbEffect implements Effect<ReverbEffectParams> {
  readonly id: EffectId
  readonly type: EffectType = 'reverb'
  readonly node: Tone.Reverb

  private _params: ReverbEffectParams
  private _wetNode: Tone.CrossFade
  private _inputNode: Tone.ToneAudioNode
  private _initialized = false

  constructor(config: ReverbEffectConfig = {}) {
    this.id = config.id ?? createEffectId()
    this._params = {
      decay: config.decay ?? 1.5,
      wet: config.wet ?? 0.5,
      preDelay: config.preDelay,
    }
    this._wetNode = new Tone.CrossFade(this._params.wet)
    this._inputNode = new Tone.Gain()
    this.node = new Tone.Reverb({
      decay: this._params.decay,
      preDelay: this._params.preDelay,
    })
    this._inputNode.connect(this.node)
    this.node.connect(this._wetNode.a)
    this._inputNode.connect(this._wetNode.b)
  }

  get params(): ReverbEffectParams {
    return { ...this._params }
  }

  get inputNode(): Tone.ToneAudioNode {
    return this._inputNode
  }

  async initialize(): Promise<void> {
    if (this._initialized) return
    await this.node.generate()
    this._initialized = true
  }

  setDecay(value: number): void {
    const clamped = Math.max(0.1, Math.min(10, value))
    this._params.decay = clamped
    this.node.decay = clamped
  }

  setWet(value: number): void {
    const clamped = Math.max(0, Math.min(1, value))
    this._params.wet = clamped
    this._wetNode.fade.value = clamped
  }

  connect(destination: Tone.ToneAudioNode): void {
    this._wetNode.connect(destination)
  }

  disconnect(): void {
    this._wetNode.disconnect()
  }

  dispose(): void {
    this._wetNode.dispose()
    this._inputNode.dispose()
    this.node.dispose()
  }

  toJSON(): ReverbEffectConfig {
    return {
      id: this.id,
      decay: this._params.decay,
      wet: this._params.wet,
      preDelay: this._params.preDelay,
    }
  }

  static fromJSON(config: ReverbEffectConfig): ReverbEffect {
    return new ReverbEffect(config)
  }
}
