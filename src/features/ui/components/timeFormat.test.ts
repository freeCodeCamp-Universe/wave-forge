import { describe, expect, it } from 'vitest'
import { formatTransportControlTime, formatTransportTime } from './timeFormat'

describe('transport time formatting', () => {
  it('clamps negative transport time to zero', () => {
    expect(formatTransportTime(-1)).toBe('00:00:00')
    expect(formatTransportControlTime(-1)).toBe('00:00.00')
  })

  it('formats NaN as zero', () => {
    expect(formatTransportTime(Number.NaN)).toBe('00:00:00')
    expect(formatTransportControlTime(Number.NaN)).toBe('00:00.00')
  })

  it('formats infinity as zero', () => {
    expect(formatTransportTime(Number.POSITIVE_INFINITY)).toBe('00:00:00')
    expect(formatTransportControlTime(Number.NEGATIVE_INFINITY)).toBe('00:00.00')
  })
})
