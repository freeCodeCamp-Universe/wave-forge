import { describe, expect, it, vi } from 'vitest'
import type { Clip, Track } from '../timeline/types'
import { createClip, createTimePosition } from '../timeline/types'
import {
  applyClipGainEnvelope,
  createEqualPowerFadeCurve,
  getClipCrossfadeBeats,
  getClipEnvelopeSeconds,
  getClipManualFadeBeats,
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
      fadeInSeconds: 0.5,
      fadeOutSeconds: 0,
      crossfadeInSeconds: 0,
      crossfadeOutSeconds: 0.5,
    })
  })

  it('applies gain, linear fades, and equal-power crossfades to an audio param', () => {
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
        fadeInSeconds: 0.25,
        fadeOutSeconds: 0,
        crossfadeInSeconds: 0,
        crossfadeOutSeconds: 0.5,
      },
      1,
      2
    )

    expect(param.cancelScheduledValues).toHaveBeenCalledWith(1)
    expect(param.setValueAtTime).toHaveBeenCalledWith(0, 1)
    expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0.8, 1.25)
    expect(param.setValueCurveAtTime).toHaveBeenCalledWith(expect.any(Float32Array), 2.5, 0.5)
  })
})
