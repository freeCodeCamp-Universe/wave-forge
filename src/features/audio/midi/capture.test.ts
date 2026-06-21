import { describe, expect, it } from 'vitest'
import { MidiCaptureBuffer, createMidiCaptureResult } from './capture'

describe('MIDI capture buffer', () => {
  it('stores incoming MIDI note-on and note-off events', () => {
    const buffer = new MidiCaptureBuffer(1)

    buffer.addEvent({ type: 'note-on', pitch: 60, velocity: 96, timestampMs: 1000 })
    buffer.addEvent({ type: 'note-off', pitch: 60, velocity: 0, timestampMs: 1250 })

    expect(buffer.getEvents()).toEqual([
      { type: 'note-on', pitch: 60, velocity: 96, timestampMs: 1000 },
      { type: 'note-off', pitch: 60, velocity: 0, timestampMs: 1250 },
    ])
  })

  it('trims buffered events to the configured 1 to 5 minute range', () => {
    const buffer = new MidiCaptureBuffer(10)

    expect(buffer.getBufferLengthMinutes()).toBe(5)

    buffer.setBufferLengthMinutes(0)
    expect(buffer.getBufferLengthMinutes()).toBe(1)

    buffer.addEvent({ type: 'note-on', pitch: 60, velocity: 96, timestampMs: 0 })
    buffer.addEvent({ type: 'note-on', pitch: 64, velocity: 96, timestampMs: 60_001 })

    expect(buffer.getEvents()).toEqual([
      { type: 'note-on', pitch: 64, velocity: 96, timestampMs: 60_001 },
    ])
  })

  it('creates MIDI notes from recent note-on and note-off pairs', () => {
    const result = createMidiCaptureResult(
      [
        { type: 'note-on', pitch: 60, velocity: 96, timestampMs: 1000 },
        { type: 'note-on', pitch: 64, velocity: 80, timestampMs: 1500 },
        { type: 'note-off', pitch: 60, velocity: 0, timestampMs: 2000 },
        { type: 'note-off', pitch: 64, velocity: 0, timestampMs: 2500 },
      ],
      120,
      3000,
      (() => {
        let id = 0
        return () => `note-${++id}`
      })()
    )

    expect(result.notes).toEqual([
      { id: 'note-1', pitch: 60, velocity: 96, startBeat: 0, durationBeats: 2 },
      { id: 'note-2', pitch: 64, velocity: 80, startBeat: 1, durationBeats: 2 },
    ])
    expect(result.durationBeats).toBe(3)
  })

  it('closes active notes at capture time', () => {
    const result = createMidiCaptureResult(
      [{ type: 'note-on', pitch: 72, velocity: 100, timestampMs: 1000 }],
      60,
      1750,
      () => 'note-1'
    )

    expect(result.notes).toEqual([
      { id: 'note-1', pitch: 72, velocity: 100, startBeat: 0, durationBeats: 0.75 },
    ])
  })
})
