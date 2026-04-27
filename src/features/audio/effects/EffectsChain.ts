import * as Tone from 'tone'
import type { EffectId, EffectType } from './types'
import { GainEffect, type GainEffectConfig } from './GainEffect'
import { ReverbEffect, type ReverbEffectConfig } from './ReverbEffect'
import { DelayEffect, type DelayEffectConfig } from './DelayEffect'

export type AnyEffect = GainEffect | ReverbEffect | DelayEffect

export type SerializedEffect = {
  type: 'gain'
  config: GainEffectConfig
} | {
  type: 'reverb'
  config: ReverbEffectConfig
} | {
  type: 'delay'
  config: DelayEffectConfig
}

export class EffectsChain {
  private effects: AnyEffect[] = []
  private _input: Tone.Gain
  private _output: Tone.Gain

  constructor() {
    this._input = new Tone.Gain()
    this._output = new Tone.Gain()
  }

  get input(): Tone.Gain {
    return this._input
  }

  get output(): Tone.Gain {
    return this._output
  }

  get length(): number {
    return this.effects.length
  }

  getEffects(): readonly AnyEffect[] {
    return this.effects
  }

  addEffect(type: EffectType, config?: Partial<GainEffectConfig & ReverbEffectConfig & DelayEffectConfig>): AnyEffect {
    let effect: AnyEffect

    switch (type) {
      case 'gain':
        effect = new GainEffect(config as GainEffectConfig)
        break
      case 'reverb':
        effect = new ReverbEffect(config as ReverbEffectConfig)
        break
      case 'delay':
        effect = new DelayEffect(config as DelayEffectConfig)
        break
      default:
        throw new Error(`Unknown effect type: ${type}`)
    }

    if (type === 'reverb') {
      ;(effect as ReverbEffect).initialize().catch(console.error)
    }

    this.reconnectChain()
    this.effects.push(effect)

    return effect
  }

  removeEffect(effectId: EffectId): boolean {
    const index = this.effects.findIndex(e => e.id === effectId)
    if (index === -1) return false

    const effect = this.effects[index]
    effect.disconnect()
    effect.dispose()

    this.effects.splice(index, 1)
    this.reconnectChain()

    return true
  }

  getEffect(effectId: EffectId): AnyEffect | undefined {
    return this.effects.find(e => e.id === effectId)
  }

  reorderEffects(fromIndex: number, toIndex: number): boolean {
    if (fromIndex < 0 || fromIndex >= this.effects.length) return false
    if (toIndex < 0 || toIndex >= this.effects.length) return false

    const [effect] = this.effects.splice(fromIndex, 1)
    this.effects.splice(toIndex, 0, effect)

    this.reconnectChain()
    return true
  }

  clear(): void {
    for (const effect of this.effects) {
      effect.disconnect()
      effect.dispose()
    }
    this.effects = []
  }

  dispose(): void {
    this.clear()
    this._input.dispose()
    this._output.dispose()
  }

  private reconnectChain(): void {
    this._input.disconnect()
    for (const effect of this.effects) {
      effect.disconnect()
    }
    this._output.disconnect()

    let previousNode: Tone.ToneAudioNode = this._input

    for (const effect of this.effects) {
      previousNode.connect(effect.node)
      previousNode = effect.node
    }

    previousNode.connect(this._output)
  }

  serialize(): SerializedEffect[] {
    return this.effects.map(effect => {
      switch (effect.type) {
        case 'gain':
          return {
            type: 'gain' as const,
            config: (effect as GainEffect).toJSON(),
          }
        case 'reverb':
          return {
            type: 'reverb' as const,
            config: (effect as ReverbEffect).toJSON(),
          }
        case 'delay':
          return {
            type: 'delay' as const,
            config: (effect as DelayEffect).toJSON(),
          }
      }
    })
  }

  static deserialize(data: SerializedEffect[]): EffectsChain {
    const chain = new EffectsChain()

    for (const effect of data) {
      chain.addEffect(effect.type, effect.config)
    }

    return chain
  }
}