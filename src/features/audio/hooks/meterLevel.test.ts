import { describe, expect, it } from 'vitest'
import { METER_ATTACK, METER_RELEASE, PEAK_HOLD_MS, smoothMeterLevel } from './meterLevel'

describe('meter level smoothing', () => {
  it('responds quickly to rising levels with a fast attack', () => {
    expect(METER_ATTACK).toBeGreaterThan(0.8)
    expect(smoothMeterLevel(0, 1)).toBeGreaterThan(0.8)
  })

  it('decays falling levels smoothly with a slower release', () => {
    expect(METER_RELEASE).toBeLessThan(METER_ATTACK)

    const decayed = smoothMeterLevel(1, 0)

    expect(decayed).toBeGreaterThan(0.7)
    expect(decayed).toBeLessThan(1)
  })

  it('applies attack and release per stereo channel', () => {
    const smoothed = smoothMeterLevel({ left: 0.1, right: 0.9 }, { left: 0.9, right: 0.1 })

    expect(typeof smoothed).toBe('object')
    expect(smoothed).toMatchObject({
      left: expect.any(Number),
      right: expect.any(Number),
    })

    if (typeof smoothed === 'object') {
      expect(smoothed.left).toBeGreaterThan(0.75)
      expect(smoothed.right).toBeGreaterThan(0.7)
      expect(smoothed.right).toBeLessThan(0.9)
    }
  })

  it('keeps a short peak hold before peak decay starts', () => {
    expect(PEAK_HOLD_MS).toBeGreaterThanOrEqual(300)
    expect(PEAK_HOLD_MS).toBeLessThanOrEqual(600)
  })
})
