import * as Tone from 'tone'
import { CompressorEffect, FilterEffect, GainEffect, ReverbEffect, DelayEffect } from './index'
import type { EffectType, EffectInstance, FilterEffectType } from './types'
import { debug } from '../../logging/logger'

export interface TrackEffects {
  gain: number
  eqLow: number
  eqMid: number
  eqHigh: number
}

export class EffectsChain {
  private input: Tone.Gain
  private output: Tone.Gain
  private effects: Map<string, EffectInstance> = new Map()
  private eqLow: Tone.Filter
  private eqMid: Tone.Filter
  private eqHigh: Tone.Filter

  constructor() {
    this.input = new Tone.Gain(1)
    this.output = new Tone.Gain(1)
    this.eqLow = new Tone.Filter(200, 'lowshelf')
    this.eqMid = new Tone.Filter(1000, 'peaking')
    this.eqHigh = new Tone.Filter(5000, 'highshelf')

    // Base routing: input -> eqLow -> eqMid -> eqHigh -> output
    this.input.connect(this.eqLow)
    this.eqLow.connect(this.eqMid)
    this.eqMid.connect(this.eqHigh)
    this.eqHigh.connect(this.output)
  }

  get inputNode(): Tone.Gain {
    return this.input
  }

  connect(destination: Tone.ToneAudioNode): void {
    this.output.connect(destination)
  }

  disconnect(): void {
    this.output.disconnect()
  }

  get length(): number {
    return this.effects.size
  }

  getEffects(): EffectInstance[] {
    return Array.from(this.effects.values())
  }

  getEffect(id: string): EffectInstance | undefined {
    return this.effects.get(id)
  }

  updateEffectParams(id: string, params: object): void {
    const effect = this.effects.get(id)
    if (!effect) return
    const values = params as Record<string, unknown>

    if (effect instanceof GainEffect && 'gain' in values) {
      effect.setGain(Number(values.gain))
    }

    if (effect instanceof DelayEffect) {
      if ('delayTime' in values) {
        effect.setDelayTime(Number(values.delayTime))
      }
      if ('feedback' in values) {
        effect.setFeedback(Number(values.feedback))
      }
      if ('wet' in values) {
        effect.setWet(Number(values.wet))
      }
    }

    if (effect instanceof ReverbEffect) {
      if ('decay' in values) {
        effect.setDecay(Number(values.decay))
      }
      if ('wet' in values) {
        effect.setWet(Number(values.wet))
      }
    }

    if (effect instanceof CompressorEffect) {
      if ('threshold' in values) {
        effect.setThreshold(Number(values.threshold))
      }
      if ('ratio' in values) {
        effect.setRatio(Number(values.ratio))
      }
      if ('attack' in values) {
        effect.setAttack(Number(values.attack))
      }
      if ('release' in values) {
        effect.setRelease(Number(values.release))
      }
    }

    if (effect instanceof FilterEffect) {
      if ('filterType' in values) {
        effect.setFilterType(String(values.filterType))
      }
      if ('cutoff' in values) {
        effect.setCutoff(Number(values.cutoff))
      }
      if ('resonance' in values) {
        effect.setResonance(Number(values.resonance))
      }
    }
  }

  addEffect(type: EffectType, params?: Record<string, unknown>): EffectInstance {
    let effect: EffectInstance

    switch (type) {
      case 'gain':
        effect = new GainEffect(params as { gain?: number })
        break
      case 'reverb':
        effect = new ReverbEffect(params as { decay?: number; wet?: number })
        break
      case 'delay':
        effect = new DelayEffect(params as { delayTime?: number; wet?: number; feedback?: number })
        break
      case 'compressor':
        effect = new CompressorEffect(
          params as { threshold?: number; ratio?: number; attack?: number; release?: number }
        )
        break
      case 'filter':
        effect = new FilterEffect(
          params as {
            filterType?: FilterEffectType
            cutoff?: number
            resonance?: number
          }
        )
        break
      default:
        throw new Error(`Unknown effect type: ${type}`)
    }

    this.effects.set(effect.id, effect)
    this.reconnectEffects(this.getEffects())
    return effect
  }

  removeEffect(id: string): boolean {
    const effect = this.effects.get(id)
    if (!effect) return false

    this.effects.delete(id)
    this.reconnectEffects(this.getEffects())
    effect.dispose()
    return true
  }

  reorderEffects(fromIndex: number, toIndex: number): void {
    const effects = this.getEffects()
    if (fromIndex < 0 || fromIndex >= effects.length || toIndex < 0 || toIndex >= effects.length) {
      return
    }

    const [moved] = effects.splice(fromIndex, 1)
    effects.splice(toIndex, 0, moved)

    this.effects = new Map(effects.map((effect) => [effect.id, effect]))

    // Reconnect all effects in new order
    this.reconnectEffects(effects)
  }

  clear(): void {
    for (const effect of this.effects.values()) {
      effect.dispose()
    }
    this.effects.clear()

    // Reconnect eqHigh to output
    this.eqHigh.disconnect()
    this.eqHigh.connect(this.output)
  }

  setGain(value: number): void {
    // This is the overall gain, not an effect
    this.output.gain.rampTo(value, 0.05)
  }

  setEqLow(value: number): void {
    debug('[EffectsChain] setEqLow', { value })
    this.eqLow.gain.value = value
  }

  setEqMid(value: number): void {
    debug('[EffectsChain] setEqMid', { value })
    this.eqMid.gain.value = value
  }

  setEqHigh(value: number): void {
    debug('[EffectsChain] setEqHigh', { value })
    this.eqHigh.gain.value = value
  }

  setEqBand(band: 'low' | 'mid' | 'high', value: number): void {
    if (band === 'low') {
      this.setEqLow(value)
      return
    }
    if (band === 'mid') {
      this.setEqMid(value)
      return
    }
    this.setEqHigh(value)
  }

  serialize(): Array<Record<string, unknown>> {
    return this.getEffects().map((e) => {
      // Each effect has a toJSON method that returns its config
      if ('toJSON' in e) {
        return {
          type: e.type,
          ...(e as { toJSON(): Record<string, unknown> }).toJSON(),
        }
      }
      return { type: e.type, id: e.id }
    })
  }

  static deserialize(data: Array<Record<string, unknown>>): EffectsChain {
    const chain = new EffectsChain()
    for (const item of data) {
      const type = item.type as EffectType
      chain.addEffect(type, item)
    }
    return chain
  }

  private reconnectEffects(effects: EffectInstance[]): void {
    // Disconnect everything
    this.eqHigh.disconnect()
    for (const effect of effects) {
      effect.disconnect()
    }

    // Reconnect in order: eqHigh -> enabled inserts -> output
    let prevNode: Tone.ToneAudioNode | EffectInstance = this.eqHigh
    for (const effect of effects) {
      prevNode.connect(this.getEffectInputNode(effect))
      prevNode = effect
    }

    prevNode.connect(this.output)
  }

  private getEffectInputNode(effect: EffectInstance): Tone.ToneAudioNode {
    return 'inputNode' in effect ? (effect.inputNode as Tone.ToneAudioNode) : effect.node
  }

  dispose(): void {
    this.clear()
    this.input.dispose()
    this.output.dispose()
    this.eqLow.dispose()
    this.eqMid.dispose()
    this.eqHigh.dispose()
  }
}
