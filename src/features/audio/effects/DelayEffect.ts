import * as Tone from 'tone'
import type { Effect, EffectId, EffectType } from './types'
import { createEffectId } from './types'

export interface DelayEffectParams {
  delayTime: number
  wet: number
  feedback: number
}

export interface DelayEffectConfig {
  id?: EffectId
  delayTime?: number
  wet?: number
  feedback?: number
}

export class DelayEffect implements Effect<DelayEffectParams> {
  readonly id: EffectId
  readonly type: EffectType = 'delay'
  readonly node: Tone.FeedbackDelay

  private _params: DelayEffectParams
  private _wetNode: Tone.CrossFade
  private _inputNode: Tone.ToneAudioNode

  constructor(config: DelayEffectConfig = {}) {
    this.id = config.id ?? createEffectId()
    this._params = {
      delayTime: config.delayTime ?? 0.25,
      wet: config.wet ?? 0.5,
      feedback: config.feedback ?? 0.3,
    }
    this._wetNode = new Tone.CrossFade(this._params.wet)
    this._inputNode = new Tone.Gain()
    this.node = new Tone.FeedbackDelay({
      delayTime: this._params.delayTime,
      feedback: this._params.feedback,
    })
    this._inputNode.connect(this.node)
    this.node.connect(this._wetNode.a)
    this._inputNode.connect(this._wetNode.b)
  }

  get params(): DelayEffectParams {
    return { ...this._params }
  }

  get inputNode(): Tone.ToneAudioNode {
    return this._inputNode
  }

  setDelayTime(value: number): void {
    const clamped = Math.max(0, Math.min(1, value))
    this._params.delayTime = clamped
    this.node.delayTime.value = clamped
  }

  setWet(value: number): void {
    const clamped = Math.max(0, Math.min(1, value))
    this._params.wet = clamped
    this._wetNode.fade.value = clamped
  }

  setFeedback(value: number): void {
    const clamped = Math.max(0, Math.min(0.95, value))
    this._params.feedback = clamped
    this.node.feedback.value = clamped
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

  toJSON(): DelayEffectConfig {
    return {
      id: this.id,
      delayTime: this._params.delayTime,
      wet: this._params.wet,
      feedback: this._params.feedback,
    }
  }

  static fromJSON(config: DelayEffectConfig): DelayEffect {
    return new DelayEffect(config)
  }
}
