import * as Tone from 'tone'
import type { Effect, EffectId, EffectType, FilterEffectType } from './types'
import { createEffectId } from './types'

export interface FilterEffectParams {
  filterType: FilterEffectType
  cutoff: number
  resonance: number
}

export interface FilterEffectConfig {
  id?: EffectId
  filterType?: FilterEffectType
  cutoff?: number
  resonance?: number
}

const FILTER_TYPES: FilterEffectType[] = ['lowpass', 'highpass', 'bandpass', 'notch']

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const getSafeFilterType = (value: unknown): FilterEffectType =>
  FILTER_TYPES.includes(value as FilterEffectType) ? (value as FilterEffectType) : 'lowpass'

export class FilterEffect implements Effect<FilterEffectParams> {
  readonly id: EffectId
  readonly type: EffectType = 'filter'
  readonly node: Tone.Filter

  private _params: FilterEffectParams

  constructor(config: FilterEffectConfig = {}) {
    this.id = config.id ?? createEffectId()
    this._params = {
      filterType: getSafeFilterType(config.filterType),
      cutoff: clamp(config.cutoff ?? 1200, 20, 20000),
      resonance: clamp(config.resonance ?? 1, 0.1, 20),
    }
    this.node = new Tone.Filter(this._params.cutoff, this._params.filterType)
    this.node.Q.value = this._params.resonance
  }

  get params(): FilterEffectParams {
    return { ...this._params }
  }

  setFilterType(value: string): void {
    const safeType = getSafeFilterType(value)
    this._params.filterType = safeType
    this.node.type = safeType
  }

  setCutoff(value: number): void {
    const clamped = clamp(value, 20, 20000)
    this._params.cutoff = clamped
    this.node.frequency.value = clamped
  }

  setResonance(value: number): void {
    const clamped = clamp(value, 0.1, 20)
    this._params.resonance = clamped
    this.node.Q.value = clamped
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

  toJSON(): FilterEffectConfig {
    return {
      id: this.id,
      filterType: this._params.filterType,
      cutoff: this._params.cutoff,
      resonance: this._params.resonance,
    }
  }

  static fromJSON(config: FilterEffectConfig): FilterEffect {
    return new FilterEffect(config)
  }
}
