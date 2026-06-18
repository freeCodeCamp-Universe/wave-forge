import { describe, expect, it, vi } from 'vitest'
import {
  createCountInSchedule,
  createMetronomeSchedule,
  isAccentBeat,
  LightweightMetronome,
} from './metronome'

describe('metronome scheduling', () => {
  it('schedules clicks on time-signature beat units', () => {
    const schedule = createMetronomeSchedule({
      bpm: 120,
      timeSignature: [6, 8],
      durationBeats: 3,
    })

    expect(schedule.map((click) => click.beat)).toEqual([0, 0.5, 1, 1.5, 2, 2.5])
    expect(schedule.map((click) => click.transportTimeSeconds)).toEqual([
      0, 0.25, 0.5, 0.75, 1, 1.25,
    ])
  })

  it('schedules clicks at fractional BPM', () => {
    const schedule = createMetronomeSchedule({
      bpm: 120.5,
      timeSignature: [4, 4],
      durationBeats: 2,
    })

    expect(schedule.map((click) => click.beat)).toEqual([0, 1])
    expect(schedule[0].transportTimeSeconds).toBe(0)
    expect(schedule[1].transportTimeSeconds).toBeCloseTo(60 / 120.5)
  })

  it('accents beat 1 of each bar', () => {
    expect(isAccentBeat(0, [3, 4])).toBe(true)
    expect(isAccentBeat(1, [3, 4])).toBe(false)
    expect(isAccentBeat(3, [3, 4])).toBe(true)
  })

  it('creates count-in clicks for the selected bar count', () => {
    expect(createCountInSchedule({ bpm: 120, timeSignature: [4, 4], mode: 'off' })).toEqual([])
    expect(createCountInSchedule({ bpm: 120, timeSignature: [3, 4], mode: '2-bars' })).toHaveLength(
      6
    )
  })
})

describe('LightweightMetronome', () => {
  it('uses a higher frequency and gain for accented clicks', () => {
    const normalOscillator = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    }
    const accentOscillator = {
      ...normalOscillator,
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }
    const normalGain = {
      gain: {
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    const accentGain = {
      gain: {
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    const context = {
      currentTime: 0,
      destination: {},
      createOscillator: vi
        .fn()
        .mockReturnValueOnce(normalOscillator)
        .mockReturnValueOnce(accentOscillator),
      createGain: vi.fn().mockReturnValueOnce(normalGain).mockReturnValueOnce(accentGain),
    } as unknown as AudioContext
    const metronome = new LightweightMetronome(() => context)

    metronome.triggerClick(0, false)
    metronome.triggerClick(0, true)

    expect(normalOscillator.frequency.setValueAtTime).toHaveBeenCalledWith(1100, 0)
    expect(accentOscillator.frequency.setValueAtTime).toHaveBeenCalledWith(1760, 0)
    expect(normalGain.gain.setValueAtTime).toHaveBeenCalledWith(0.12, 0)
    expect(accentGain.gain.setValueAtTime).toHaveBeenCalledWith(0.22, 0)
  })
})
