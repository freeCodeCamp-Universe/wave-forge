import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import * as Tone from 'tone'
import {
  CompressorEffect,
  DelayEffect,
  EffectsChain,
  FilterEffect,
  GainEffect,
  ReverbEffect,
} from './index'

describe('GainEffect', () => {
  let effect: GainEffect

  beforeEach(async () => {
    await Tone.start()
    effect = new GainEffect()
  })

  afterEach(() => {
    effect.dispose()
  })

  it('creates with default params', () => {
    expect(effect.type).toBe('gain')
    expect(effect.node).toBeDefined()
    expect(effect.params.gain).toBe(1)
  })

  it('creates with custom params', () => {
    const effect = new GainEffect({ gain: 0.5 })
    expect(effect.params.gain).toBe(0.5)
    effect.dispose()
  })

  it('sets gain with clamping', () => {
    effect.setGain(0.5)
    expect(effect.params.gain).toBe(0.5)

    effect.setGain(1.5)
    expect(effect.params.gain).toBe(1)

    effect.setGain(-0.5)
    expect(effect.params.gain).toBe(0)
  })

  it('serializes to JSON', () => {
    const json = effect.toJSON()
    expect(json.id).toBeDefined()
    expect(json.gain).toBe(1)
  })

  it('deserializes from JSON', () => {
    const effect = GainEffect.fromJSON({ id: 'test-id', gain: 0.7 })
    expect(effect.id).toBe('test-id')
    expect(effect.params.gain).toBe(0.7)
    effect.dispose()
  })
})

describe('ReverbEffect', () => {
  let effect: ReverbEffect

  beforeEach(async () => {
    await Tone.start()
    effect = new ReverbEffect()
    await effect.initialize()
  })

  afterEach(() => {
    effect.dispose()
  })

  it('creates with default params', () => {
    expect(effect.type).toBe('reverb')
    expect(effect.params.decay).toBe(1.5)
    expect(effect.params.wet).toBe(0.5)
  })

  it('sets decay', () => {
    effect.setDecay(3)
    expect(effect.params.decay).toBe(3)

    effect.setDecay(15)
    expect(effect.params.decay).toBe(10)
  })

  it('sets wet', () => {
    effect.setWet(0.8)
    expect(effect.params.wet).toBe(0.8)
  })

  it('serializes to JSON', () => {
    const json = effect.toJSON()
    expect(json.id).toBeDefined()
    expect(json.decay).toBeDefined()
  })
})

describe('DelayEffect', () => {
  let effect: DelayEffect

  beforeEach(async () => {
    await Tone.start()
    effect = new DelayEffect()
  })

  afterEach(() => {
    effect.dispose()
  })

  it('creates with default params', () => {
    expect(effect.type).toBe('delay')
    expect(effect.params.delayTime).toBe(0.25)
    expect(effect.params.wet).toBe(0.5)
    expect(effect.params.feedback).toBe(0.3)
  })

  it('sets delay time', () => {
    effect.setDelayTime(0.5)
    expect(effect.params.delayTime).toBe(0.5)
  })

  it('sets wet', () => {
    effect.setWet(0.3)
    expect(effect.params.wet).toBe(0.3)
  })

  it('sets feedback with clamping', () => {
    effect.setFeedback(0.8)
    expect(effect.params.feedback).toBe(0.8)

    effect.setFeedback(1)
    expect(effect.params.feedback).toBe(0.95)
  })
})

describe('CompressorEffect', () => {
  let effect: CompressorEffect

  beforeEach(async () => {
    await Tone.start()
    effect = new CompressorEffect()
  })

  afterEach(() => {
    effect.dispose()
  })

  it('creates with default params', () => {
    expect(effect.type).toBe('compressor')
    expect(effect.node).toBeDefined()
    expect(effect.params).toEqual({
      threshold: -24,
      ratio: 4,
      attack: 0.003,
      release: 0.25,
    })
  })

  it('updates and clamps compressor parameters', () => {
    effect.setThreshold(-72)
    effect.setRatio(30)
    effect.setAttack(0)
    effect.setRelease(4)

    expect(effect.params).toEqual({
      threshold: -60,
      ratio: 20,
      attack: 0.001,
      release: 2,
    })

    effect.setThreshold(-18)
    effect.setRatio(8)
    effect.setAttack(0.02)
    effect.setRelease(0.4)

    expect(effect.params).toEqual({
      threshold: -18,
      ratio: 8,
      attack: 0.02,
      release: 0.4,
    })
  })

  it('serializes and deserializes compressor params', () => {
    const restored = CompressorEffect.fromJSON({
      id: 'compressor-1',
      threshold: -30,
      ratio: 6,
      attack: 0.01,
      release: 0.5,
    })

    expect(restored.toJSON()).toEqual({
      id: 'compressor-1',
      threshold: -30,
      ratio: 6,
      attack: 0.01,
      release: 0.5,
    })
    restored.dispose()
  })
})

describe('FilterEffect', () => {
  let effect: FilterEffect

  beforeEach(async () => {
    await Tone.start()
    effect = new FilterEffect()
  })

  afterEach(() => {
    effect.dispose()
  })

  it('creates with default params', () => {
    expect(effect.type).toBe('filter')
    expect(effect.node).toBeDefined()
    expect(effect.params).toEqual({
      filterType: 'lowpass',
      cutoff: 1200,
      resonance: 1,
    })
  })

  it('updates and clamps filter parameters', () => {
    effect.setFilterType('highpass')
    effect.setCutoff(30000)
    effect.setResonance(0)

    expect(effect.params).toEqual({
      filterType: 'highpass',
      cutoff: 20000,
      resonance: 0.1,
    })

    effect.setFilterType('invalid')
    effect.setCutoff(640)
    effect.setResonance(2.5)

    expect(effect.params).toEqual({
      filterType: 'lowpass',
      cutoff: 640,
      resonance: 2.5,
    })
  })

  it('serializes and deserializes filter params', () => {
    const restored = FilterEffect.fromJSON({
      id: 'filter-1',
      filterType: 'bandpass',
      cutoff: 2200,
      resonance: 4,
    })

    expect(restored.toJSON()).toEqual({
      id: 'filter-1',
      filterType: 'bandpass',
      cutoff: 2200,
      resonance: 4,
    })
    restored.dispose()
  })
})

describe('EffectsChain', () => {
  let chain: EffectsChain

  beforeEach(async () => {
    await Tone.start()
    chain = new EffectsChain()
  })

  afterEach(() => {
    chain.dispose()
  })

  it('creates empty chain', () => {
    expect(chain.length).toBe(0)
    expect(chain.getEffects()).toEqual([])
  })

  it('adds gain effect', () => {
    const effect = chain.addEffect('gain')
    expect(effect.type).toBe('gain')
    expect(chain.length).toBe(1)
  })

  it('adds reverb effect', async () => {
    const effect = chain.addEffect('reverb')
    expect(effect.type).toBe('reverb')
    expect(chain.length).toBe(1)
  })

  it('adds delay effect', () => {
    const effect = chain.addEffect('delay')
    expect(effect.type).toBe('delay')
    expect(chain.length).toBe(1)
  })

  it('adds and updates compressor and filter effects', () => {
    const compressor = chain.addEffect('compressor', {
      threshold: -32,
      ratio: 6,
      attack: 0.02,
      release: 0.5,
    })
    const filter = chain.addEffect('filter', {
      filterType: 'notch',
      cutoff: 900,
      resonance: 3,
    })

    expect(chain.getEffects().map((effect) => effect.type)).toEqual(['compressor', 'filter'])
    expect(compressor.params).toMatchObject({ threshold: -32, ratio: 6 })
    expect(filter.params).toMatchObject({ filterType: 'notch', cutoff: 900, resonance: 3 })

    chain.updateEffectParams(compressor.id, { threshold: -12, ratio: 10 })
    chain.updateEffectParams(filter.id, { filterType: 'highpass', cutoff: 440, resonance: 6 })

    expect(chain.getEffect(compressor.id)?.params).toMatchObject({ threshold: -12, ratio: 10 })
    expect(chain.getEffect(filter.id)?.params).toMatchObject({
      filterType: 'highpass',
      cutoff: 440,
      resonance: 6,
    })
  })

  it('removes effect by id', () => {
    const effect = chain.addEffect('gain')
    const removed = chain.removeEffect(effect.id)
    expect(removed).toBe(true)
    expect(chain.length).toBe(0)
  })

  it('returns false for invalid id', () => {
    const removed = chain.removeEffect('invalid')
    expect(removed).toBe(false)
  })

  it('gets effect by id', () => {
    const effect = chain.addEffect('gain')
    const found = chain.getEffect(effect.id)
    expect(found?.id).toBe(effect.id)
  })

  it('reorders effects', () => {
    const gain = chain.addEffect('gain')
    const delay = chain.addEffect('delay')

    chain.reorderEffects(0, 1)
    const effects = chain.getEffects()
    expect(effects[0].id).toBe(delay.id)
    expect(effects[1].id).toBe(gain.id)
  })

  it('keeps effects in insertion order', () => {
    const gain = chain.addEffect('gain', { id: 'insert-1' })
    const delay = chain.addEffect('delay', { id: 'insert-2' })
    const reverb = chain.addEffect('reverb', { id: 'insert-3' })

    expect(chain.getEffects().map((effect) => effect.id)).toEqual([gain.id, delay.id, reverb.id])
  })

  it('clears all effects', () => {
    chain.addEffect('gain')
    chain.addEffect('delay')
    chain.clear()
    expect(chain.length).toBe(0)
  })

  it('serializes and deserializes', () => {
    chain.addEffect('gain', { gain: 0.8 })
    chain.addEffect('delay', { delayTime: 0.5 })
    chain.addEffect('compressor', { threshold: -18, ratio: 3 })
    chain.addEffect('filter', { filterType: 'bandpass', cutoff: 1600, resonance: 2 })

    const data = chain.serialize()
    expect(data).toHaveLength(4)

    chain.dispose()
    const restored = EffectsChain.deserialize(data)
    expect(restored.length).toBe(4)
    expect(restored.getEffects().map((effect) => effect.type)).toEqual([
      'gain',
      'delay',
      'compressor',
      'filter',
    ])
    restored.dispose()
  })
})
