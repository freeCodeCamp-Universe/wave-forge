import { describe, expect, it } from 'vitest'
import { getMidiNotePreviewRects } from './TimelineCanvas'
import type { Clip } from '../types'

describe('getMidiNotePreviewRects', () => {
  const midiClip: Clip = {
    id: 'clip-1',
    name: 'MIDI Clip',
    startTime: { bars: 1, beats: 0, sixteenths: 0 },
    duration: { bars: 2, beats: 0, sixteenths: 0 },
    color: '#dbb8ff',
    type: 'midi',
    notes: [
      {
        id: 'note-low',
        pitch: 60,
        startBeat: 0,
        durationBeats: 1,
        velocity: 0.8,
      },
      {
        id: 'note-high',
        pitch: 72,
        startBeat: 2,
        durationBeats: 2,
        velocity: 0.9,
      },
    ],
  }

  it('maps MIDI notes to horizontal preview blocks inside the clip', () => {
    const rects = getMidiNotePreviewRects(midiClip, 100, 40, 240, 60, 4)

    expect(rects).toHaveLength(2)
    expect(rects[0]).toEqual(
      expect.objectContaining({
        id: 'note-low',
        x: 108,
      })
    )
    expect(rects[1].x).toBeGreaterThan(rects[0].x)
    expect(rects[1].y).toBeLessThan(rects[0].y)
    expect(rects.every((rect) => rect.width > 0)).toBe(true)
  })

  it('returns no preview blocks for an empty MIDI clip', () => {
    const rects = getMidiNotePreviewRects({ ...midiClip, notes: [] }, 100, 40, 240, 60, 4)

    expect(rects).toEqual([])
  })
})
