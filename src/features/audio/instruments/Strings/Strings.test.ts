import { describe, expect, it, vi } from 'vitest'
import {
  midiPitchToFrequency,
  normalizeVelocity,
  normalizeVelocityRatio,
} from '../../synth/SimpleSynth'
import { StringsInstrument, stringsDefinition } from '.'

class FakeAudioParam {
  value = 0
  cancelScheduledValues = vi.fn()
  setValueAtTime = vi.fn((value: number, _time: number) => {
    this.value = value
  })
  linearRampToValueAtTime = vi.fn((value: number, _time: number) => {
    this.value = value
  })
}

class FakeAudioNode {
  connect = vi.fn()
  disconnect = vi.fn()
}

class FakeGainNode extends FakeAudioNode {
  gain = new FakeAudioParam()
}

class FakeStereoPannerNode extends FakeAudioNode {
  pan = new FakeAudioParam()
}

class FakeBiquadFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass'
  frequency = new FakeAudioParam()
  Q = new FakeAudioParam()
}

class FakeOscillatorNode extends FakeAudioNode {
  type: OscillatorType = 'sine'
  frequency = new FakeAudioParam()
  start = vi.fn()
  stop = vi.fn()
  onended: (() => void) | null = null
}

class FakeAudioContext {
  currentTime = 0
  destination = new FakeAudioNode()
  oscillators: FakeOscillatorNode[] = []
  gains: FakeGainNode[] = []
  filters: FakeBiquadFilterNode[] = []
  panners: FakeStereoPannerNode[] = []

  createOscillator(): OscillatorNode {
    const oscillator = new FakeOscillatorNode()
    this.oscillators.push(oscillator)
    return oscillator as unknown as OscillatorNode
  }

  createGain(): GainNode {
    const gain = new FakeGainNode()
    this.gains.push(gain)
    return gain as unknown as GainNode
  }

  createBiquadFilter(): BiquadFilterNode {
    const filter = new FakeBiquadFilterNode()
    this.filters.push(filter)
    return filter as unknown as BiquadFilterNode
  }

  createStereoPanner(): StereoPannerNode {
    const panner = new FakeStereoPannerNode()
    this.panners.push(panner)
    return panner as unknown as StereoPannerNode
  }
}

describe('StringsInstrument', () => {
  it('exposes chamber string ensemble presets and ADSR defaults', () => {
    expect(stringsDefinition.metadata.presets.map((preset) => preset.name)).toEqual([
      'Warm Strings',
      'Studio Strings',
      'Soft Ensemble',
    ])
    expect(stringsDefinition.metadata.description).toContain('chamber string ensemble')
    expect(stringsDefinition.metadata.description).toContain('bowed attacks')
    expect(stringsDefinition.metadata.description).toContain('subtle vibrato')
    expect(stringsDefinition.metadata.description).toContain('humanized detune')
    expect(stringsDefinition.metadata.adsr).toEqual({
      attackSeconds: 0.48,
      decaySeconds: 0.42,
      sustainLevel: 0.86,
      releaseSeconds: 1.35,
    })
  })

  it('creates layered filtered oscillators with subtle vibrato and chamber stereo spread', () => {
    const context = new FakeAudioContext()
    const output = context.createGain()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: output as unknown as GainNode,
      presetId: 'warm-strings',
    })

    strings.noteOn(60, 1, 100)

    const frequency = midiPitchToFrequency(60)
    const voiceOscillators = context.oscillators.slice(0, 4)
    const vibratoOscillators = context.oscillators.slice(4)
    const vibratoDepths = context.gains.slice(1, 5)
    const voiceGains = context.gains.slice(5)

    expect(context.oscillators).toHaveLength(8)
    expect(voiceOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sawtooth',
      'triangle',
      'sawtooth',
      'triangle',
    ])
    expect(voiceOscillators[0].frequency.value).toBeGreaterThan(frequency * 2 ** (-8 / 1200))
    expect(voiceOscillators[0].frequency.value).toBeLessThan(frequency * 2 ** (-4 / 1200))
    expect(voiceOscillators[3].frequency.value).toBeGreaterThan(frequency * 2 ** (5 / 1200))
    expect(voiceOscillators[3].frequency.value).toBeLessThan(frequency * 2 ** (8 / 1200))
    expect(vibratoOscillators.map((oscillator) => oscillator.type)).toEqual([
      'sine',
      'sine',
      'sine',
      'sine',
    ])
    expect(vibratoOscillators[0].frequency.value).toBeGreaterThan(4.4)
    expect(vibratoOscillators[0].frequency.value).toBeLessThan(4.95)
    expect(vibratoDepths[0].gain.value).toBeGreaterThan((frequency * 2) / 1200)
    expect(vibratoDepths[0].gain.value).toBeLessThan((frequency * 4) / 1200)
    expect(context.filters).toHaveLength(4)
    expect(context.filters.map((filter) => filter.type)).toEqual([
      'lowpass',
      'lowpass',
      'lowpass',
      'lowpass',
    ])
    expect(context.filters[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(5200 * (0.9 + normalizeVelocityRatio(100) * 0.2), 5),
      1
    )
    expect(context.filters[0].frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      2850,
      expect.closeTo(1.669, 3)
    )
    expect(context.panners).toHaveLength(4)
    expect(context.panners[0].pan.value).toBeGreaterThan(-0.37)
    expect(context.panners[0].pan.value).toBeLessThan(-0.27)
    expect(context.panners[3].pan.value).toBeGreaterThan(0.27)
    expect(context.panners[3].pan.value).toBeLessThan(0.37)
    expect(vibratoOscillators[0].connect).toHaveBeenCalledWith(vibratoDepths[0])
    expect(vibratoDepths[0].connect).toHaveBeenCalledWith(voiceOscillators[0].frequency)
    expect(voiceGains[0].connect).toHaveBeenCalledWith(context.filters[0])
    expect(context.filters[0].connect).toHaveBeenCalledWith(context.panners[0])
    expect(context.panners[0].connect).toHaveBeenCalledWith(output)
    expect(voiceOscillators[1].start).toHaveBeenCalledWith(1.003)
  })

  it('uses bowed ADSR timing, mellow sustain, long release, and velocity response', () => {
    const context = new FakeAudioContext()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'warm-strings',
    })

    strings.triggerNote(60, 2, 0.5, 90)

    const firstVoiceGain = context.gains[5]
    const velocityGain = normalizeVelocity(90)
    const velocityRatio = normalizeVelocityRatio(90)

    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.2 * (0.86 + velocityRatio * 0.16), 1),
      expect.closeTo(2.48, 1)
    )
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(velocityGain * 0.2 * 0.86, 5),
      expect.closeTo(2.9, 1)
    )
    expect(firstVoiceGain.gain.cancelScheduledValues).toHaveBeenCalledWith(2.5)
    expect(firstVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.85)
  })

  it('loads Studio Strings and Soft Ensemble preset character', () => {
    const studioContext = new FakeAudioContext()
    const studioStrings = new StringsInstrument({
      context: studioContext as unknown as AudioContext,
      output: studioContext.createGain() as unknown as GainNode,
      presetId: 'studio-strings',
    })

    studioStrings.triggerNote(60, 1, 0.5, 127)

    const studioVoiceGain = studioContext.gains[5]
    expect(studioContext.filters[0].frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      3400,
      expect.closeTo(1.536, 1)
    )
    expect(studioVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 2.5)

    const softContext = new FakeAudioContext()
    const softStrings = new StringsInstrument({
      context: softContext as unknown as AudioContext,
      output: softContext.createGain() as unknown as GainNode,
      presetId: 'soft-ensemble',
    })

    softStrings.triggerNote(60, 1, 0.5, 127)

    const softVoiceGain = softContext.gains[5]
    expect(softContext.oscillators.slice(0, 4).map((oscillator) => oscillator.type)).toEqual([
      'triangle',
      'sawtooth',
      'triangle',
      'sawtooth',
    ])
    expect(softContext.filters[0].frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      2350,
      expect.closeTo(1.924, 3)
    )
    expect(softVoiceGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.25)
  })

  it('keeps modulation humanization stable for repeatable renders', () => {
    const context = new FakeAudioContext()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'warm-strings',
    })

    strings.noteOn(64, 1.25, 100)

    const firstFrequencies = context.oscillators
      .slice(0, 4)
      .map((oscillator) => oscillator.frequency.value)
    const firstPans = context.panners.map((panner) => panner.pan.value)
    const firstVibratoRates = context.oscillators
      .slice(4, 8)
      .map((oscillator) => oscillator.frequency.value)

    const matchingContext = new FakeAudioContext()
    const matchingStrings = new StringsInstrument({
      context: matchingContext as unknown as AudioContext,
      output: matchingContext.createGain() as unknown as GainNode,
      presetId: 'warm-strings',
    })

    matchingStrings.noteOn(64, 1.25, 100)

    expect(
      matchingContext.oscillators.slice(0, 4).map((oscillator) => oscillator.frequency.value)
    ).toEqual(firstFrequencies)
    expect(matchingContext.panners.map((panner) => panner.pan.value)).toEqual(firstPans)
    expect(
      matchingContext.oscillators.slice(4, 8).map((oscillator) => oscillator.frequency.value)
    ).toEqual(firstVibratoRates)
  })

  it('supports polyphonic playback with independent ensemble voices', () => {
    const context = new FakeAudioContext()
    const strings = new StringsInstrument({
      context: context as unknown as AudioContext,
      output: context.createGain() as unknown as GainNode,
      presetId: 'warm-strings',
    })

    strings.noteOn(60, 1, 100)
    strings.noteOn(64, 1.1, 96)

    expect(strings.getActiveVoiceCount()).toBe(2)
    expect(context.oscillators).toHaveLength(16)
    expect(context.filters).toHaveLength(8)
    expect(context.panners).toHaveLength(8)

    strings.noteOff(60, 2)

    expect(strings.getActiveVoiceCount()).toBe(2)
    expect(context.gains[5].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.35)
  })
})
