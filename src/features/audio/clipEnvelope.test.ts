import { describe, expect, it, vi } from 'vitest'
import type { Clip, Track } from '../timeline/types'
import { createClip, createTimePosition } from '../timeline/types'
import {
  applyClipGainEnvelope,
  applyClipEnvelopeToBuffer,
  createClipEnvelopeCurve,
  createEqualPowerFadeCurve,
  getClipCrossfadeBeats,
  getClipEnvelopeSeconds,
  getClipEnvelopeGainAtTime,
  getClipGainAmplitude,
  getFadeCurveValue,
  getClipManualFadeBeats,
  getFadeInGainAtTime,
  getFadeOutGainAtTime,
  getEqualPowerFadeInValue,
  getEqualPowerFadeOutValue,
  normalizeClipGain,
} from './clipEnvelope'

const createAudioClip = (patch: Partial<Clip> = {}): Clip => ({
  ...createClip(
    patch.id ?? 'clip-1',
    patch.name ?? 'Clip',
    patch.startTime ?? createTimePosition(1, 0, 0),
    patch.duration ?? createTimePosition(1, 4, 0),
    '#99c9ff',
    patch.audioBufferId ?? 'audio-1'
  ),
  ...patch,
})

describe('clip envelope calculations', () => {
  it('normalizes clip gain for playback and export', () => {
    expect(normalizeClipGain({ clipGain: undefined })).toBe(1)
    expect(getClipGainAmplitude({ clipGain: 1.5 })).toBe(1.5)
    expect(normalizeClipGain({ clipGain: 0.5 })).toBe(0.5)
    expect(normalizeClipGain({ clipGain: -1 })).toBe(0)
    expect(normalizeClipGain({ clipGain: 8 })).toBe(2)
  })

  it('scales manual fades so they never exceed clip duration', () => {
    expect(getClipManualFadeBeats({ fadeInBeats: 3, fadeOutBeats: 3 }, 4)).toEqual({
      fadeInBeats: 2,
      fadeOutBeats: 2,
    })
  })

  it('detects crossfades for overlapping audio clips', () => {
    const first = createAudioClip({
      id: 'first',
      startTime: createTimePosition(1, 0, 0),
      duration: createTimePosition(1, 4, 0),
    })
    const second = createAudioClip({
      id: 'second',
      startTime: createTimePosition(1, 3, 0),
      duration: createTimePosition(1, 4, 0),
    })
    const track: Pick<Track, 'clips'> = { clips: [first, second] }

    expect(getClipCrossfadeBeats(track, first, [4, 4])).toEqual({
      fadeInBeats: 0,
      fadeOutBeats: 1,
    })
    expect(getClipCrossfadeBeats(track, second, [4, 4])).toEqual({
      fadeInBeats: 1,
      fadeOutBeats: 0,
    })
  })

  it('uses equal-power curves for crossfade shape', () => {
    expect(getEqualPowerFadeInValue(0)).toBeCloseTo(0)
    expect(getEqualPowerFadeInValue(1)).toBeCloseTo(1)
    expect(getEqualPowerFadeOutValue(0)).toBeCloseTo(1)
    expect(getEqualPowerFadeOutValue(1)).toBeCloseTo(0)

    const midpointPower = getEqualPowerFadeInValue(0.5) ** 2 + getEqualPowerFadeOutValue(0.5) ** 2
    expect(midpointPower).toBeCloseTo(1)
  })

  it('creates equal-power render curves scaled by clip gain', () => {
    const curve = createEqualPowerFadeCurve('in', 0.5, 5)

    expect(curve[0]).toBeCloseTo(0)
    expect(curve[curve.length - 1]).toBeCloseTo(0.5)
    expect(curve[2]).toBeGreaterThan(0.25)
  })

  it('converts beat-based clip edits to seconds for render parity', () => {
    const first = createAudioClip({
      id: 'first',
      fadeInBeats: 1,
      clipGain: 0.75,
      startTime: createTimePosition(1, 0, 0),
      duration: createTimePosition(1, 4, 0),
    })
    const second = createAudioClip({
      id: 'second',
      startTime: createTimePosition(1, 3, 0),
      duration: createTimePosition(1, 4, 0),
    })
    const envelope = getClipEnvelopeSeconds({
      clip: first,
      track: { clips: [first, second] },
      timeSignature: [4, 4],
      bpm: 120,
    })

    expect(envelope).toEqual({
      gain: 0.75,
      clipDurationSeconds: 2,
      fadeInSeconds: 0.5,
      fadeOutSeconds: 0,
      crossfadeInSeconds: 0,
      crossfadeOutSeconds: 0.5,
      fadeInCurve: 'linear',
      fadeOutCurve: 'linear',
    })
  })

  it('supports inspector-selected manual fade curve types for playback and export math', () => {
    expect(getFadeCurveValue('linear', 'in', 0.5)).toBeCloseTo(0.5)
    expect(getFadeCurveValue('slow', 'in', 0.5)).toBeCloseTo(0.25)
    expect(getFadeCurveValue('fast', 'in', 0.5)).toBeCloseTo(0.75)
    expect(getFadeCurveValue('equal-power', 'in', 0.5)).toBeCloseTo(Math.SQRT1_2)
    expect(getFadeCurveValue('slow', 'out', 0.5)).toBeCloseTo(0.25)
    expect(getFadeCurveValue('fast', 'out', 0.5)).toBeCloseTo(0.75)
  })

  it('samples clip gain, linear fades, and equal-power crossfades at clip-local time', () => {
    const envelope = {
      gain: 0.8,
      clipDurationSeconds: 2,
      fadeInSeconds: 0.5,
      fadeOutSeconds: 0.5,
      crossfadeInSeconds: 0,
      crossfadeOutSeconds: 0,
      fadeInCurve: 'linear' as const,
      fadeOutCurve: 'linear' as const,
    }

    expect(getFadeInGainAtTime(envelope, 0)).toBeCloseTo(0)
    expect(getFadeInGainAtTime(envelope, 0.5)).toBeCloseTo(1)
    expect(getFadeOutGainAtTime(envelope, 1.5)).toBeCloseTo(1)
    expect(getFadeOutGainAtTime(envelope, 2)).toBeCloseTo(0)
    expect(getClipEnvelopeGainAtTime(envelope, 1)).toBeCloseTo(0.8)
    expect(getClipEnvelopeGainAtTime(envelope, 2)).toBeCloseTo(0)
  })

  it('creates render curves from the same clip-local envelope math', () => {
    const curve = createClipEnvelopeCurve(
      {
        gain: 0.5,
        clipDurationSeconds: 2,
        fadeInSeconds: 0.5,
        fadeOutSeconds: 0.5,
        crossfadeInSeconds: 0,
        crossfadeOutSeconds: 0,
        fadeInCurve: 'linear',
        fadeOutCurve: 'linear',
      },
      0,
      2,
      5
    )

    expect(curve[0]).toBeCloseTo(0)
    expect(curve[2]).toBeCloseTo(0.5)
    expect(curve[4]).toBeCloseTo(0)
  })

  it('applies the sampled envelope to rendered buffers', () => {
    const channelData = new Float32Array([1, 1, 1, 1])
    const buffer = {
      sampleRate: 2,
      numberOfChannels: 1,
      getChannelData: () => channelData,
    } as unknown as AudioBuffer

    applyClipEnvelopeToBuffer(buffer, {
      gain: 0.5,
      clipDurationSeconds: 2,
      fadeInSeconds: 0,
      fadeOutSeconds: 0,
      crossfadeInSeconds: 0,
      crossfadeOutSeconds: 0,
      fadeInCurve: 'linear',
      fadeOutCurve: 'linear',
    })

    expect([...channelData]).toEqual([0.5, 0.5, 0.5, 0.5])
  })

  it('applies the same sampled envelope curve to an audio param', () => {
    const param = {
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      setValueCurveAtTime: vi.fn(),
    }

    applyClipGainEnvelope(
      param,
      {
        gain: 0.8,
        clipDurationSeconds: 2,
        fadeInSeconds: 0.25,
        fadeOutSeconds: 0.25,
        crossfadeInSeconds: 0,
        crossfadeOutSeconds: 0,
        fadeInCurve: 'linear',
        fadeOutCurve: 'linear',
      },
      1,
      2
    )

    expect(param.cancelScheduledValues).toHaveBeenCalledWith(1)
    expect(param.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(param.linearRampToValueAtTime).not.toHaveBeenCalled()
    expect(param.setValueCurveAtTime).toHaveBeenCalledWith(expect.any(Float32Array), 1, 2)
  })

  it('falls back to scheduled sampled values when native curves are unavailable', () => {
    const param = {
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
    }

    applyClipGainEnvelope(
      param,
      {
        gain: 0.8,
        clipDurationSeconds: 2,
        fadeInSeconds: 0.25,
        fadeOutSeconds: 0.25,
        crossfadeInSeconds: 0,
        crossfadeOutSeconds: 0,
        fadeInCurve: 'linear',
        fadeOutCurve: 'linear',
      },
      1,
      2
    )

    expect(param.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(param.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(0, 5), 3)
    expect(param.setValueAtTime.mock.calls.some(([value]) => value > 0.79)).toBe(true)
  })
})
