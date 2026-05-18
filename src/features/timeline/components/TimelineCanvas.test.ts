import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  TRACK_HEADER_WIDTH,
  clampTimelineScrollLeft,
  getClampedPlayheadX,
  getDefaultViewport,
  getFitTimelineViewport,
  getMidiNotePreviewRects,
  gridXToTime,
  pixelsToTimePosition,
  timeToGridX,
  useTimelineScroll,
} from './TimelineCanvas'
import type { Clip } from '../types'
import { createTimelineState, createTrack } from '../types'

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

describe('timeline grid coordinates', () => {
  it('clamps scrollLeft to 0', () => {
    expect(clampTimelineScrollLeft(-24)).toBe(0)
    expect(clampTimelineScrollLeft(Number.NaN)).toBe(0)
    expect(clampTimelineScrollLeft(96)).toBe(96)
  })

  it('keeps playhead at time 0 aligned with the grid start', () => {
    expect(getClampedPlayheadX(0, getDefaultViewport())).toBe(TRACK_HEADER_WIDTH)
  })

  it('keeps playhead out of the track header when scrolled past time 0', () => {
    const viewport = { ...getDefaultViewport(), scrollX: 240 }

    expect(timeToGridX(0, viewport)).toBeLessThan(TRACK_HEADER_WIDTH)
    expect(getClampedPlayheadX(0, viewport)).toBe(TRACK_HEADER_WIDTH)
  })

  it('clamps x-to-time before the grid start to 0', () => {
    expect(gridXToTime(TRACK_HEADER_WIDTH - 40, getDefaultViewport())).toBe(0)
    expect(pixelsToTimePosition(-40, getDefaultViewport())).toEqual({
      bars: 1,
      beats: 0,
      sixteenths: 0,
    })
  })

  it('uses scrollLeft as pixels when converting grid x to time', () => {
    const viewport = { ...getDefaultViewport(), scrollX: 50 }

    expect(gridXToTime(TRACK_HEADER_WIDTH, viewport)).toBe(1)
    expect(timeToGridX(2, viewport)).toBe(TRACK_HEADER_WIDTH + 50)
  })

  it('keeps wheel scrolling left clamped at timeline start', () => {
    const { result } = renderHook(() => useTimelineScroll(getDefaultViewport()))
    const preventDefault = vi.fn()

    act(() => {
      result.current.handleWheel({
        ctrlKey: false,
        metaKey: false,
        deltaX: -120,
        deltaY: 0,
        preventDefault,
      } as unknown as Parameters<typeof result.current.handleWheel>[0])
    })

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(result.current.viewport.scrollX).toBe(0)
  })
})

describe('getFitTimelineViewport', () => {
  it('zooms and scrolls so all clips fit in the visible timeline area', () => {
    const timeline = createTimelineState()
    timeline.tracks = [
      {
        ...createTrack('track-1', 'Track 1'),
        clips: [
          {
            id: 'clip-1',
            name: 'Clip 1',
            startTime: { bars: 3, beats: 0, sixteenths: 0 },
            duration: { bars: 2, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            type: 'audio',
          },
        ],
      },
    ]

    const viewport = getFitTimelineViewport(timeline, getDefaultViewport(), 580)

    expect(viewport.scrollX).toBeGreaterThan(0)
    expect(timeToGridX(8, viewport)).toBe(TRACK_HEADER_WIDTH)
    expect(timeToGridX(12, viewport)).toBeLessThanOrEqual(580)
  })

  it('resets zoom and scroll when there are no clips to fit', () => {
    const timeline = createTimelineState()
    timeline.tracks = [createTrack('track-1', 'Track 1')]

    expect(
      getFitTimelineViewport(timeline, { ...getDefaultViewport(), zoom: 4, scrollX: 200 }, 580)
    ).toEqual(expect.objectContaining({ zoom: 1, scrollX: 0 }))
  })
})
