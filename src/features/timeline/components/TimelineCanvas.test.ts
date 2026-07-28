import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  TRACK_HEADER_WIDTH,
  getAutomationLaneRects,
  getAutomationLaneColor,
  getAutomationLaneLabel,
  getAutomationLaneTargetKey,
  getAutomationOverlayRects,
  getAutomationLaneValueRange,
  getAutomationPreviewSamples,
  getAutomationTargetsForTrack,
  formatAutomationValueLabel,
  getTrackRowHeight,
  getAutomationValueFromY,
  getAutomationYFromValue,
  clampTimelineScrollLeft,
  getClampedPlayheadX,
  getDefaultViewport,
  getFitTimelineViewport,
  getFollowPlayheadScrollX,
  getMidiNotePreviewRects,
  getTimelineContentClipRect,
  getTimelineRulerTicks,
  getFadeDurationFromDrag,
  gridXToTime,
  hitTestClip,
  applyTimelineContentClip,
  clampFadeDurationBeats,
  pixelsToTimePosition,
  timeToGridX,
  useTimelineScroll,
} from './TimelineCanvas'
import type { Clip } from '../types'
import { createClip, createTimelineState, createTrack } from '../types'
import { getMarkerDisplayColor, getMarkerSectionRegions } from '../markers'
import { setAutomationLaneCollapsed } from '../automation'

describe('marker section regions', () => {
  it('derives compact song section regions from consecutive markers', () => {
    const timeline = {
      ...createTimelineState(),
      markers: [
        {
          id: 'marker-intro',
          name: 'Intro',
          time: { bars: 1, beats: 0, sixteenths: 0 },
        },
        {
          id: 'marker-verse',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
        },
      ],
    }

    expect(getMarkerDisplayColor(timeline.markers[1])).toBe('#99c9ff')
    expect(getMarkerSectionRegions(timeline, getDefaultViewport(), 600)).toEqual([
      expect.objectContaining({
        markerId: 'marker-intro',
        name: 'Intro',
        color: '#f1be32',
        left: 0,
        right: 200,
      }),
      expect.objectContaining({
        markerId: 'marker-verse',
        name: 'Verse',
        color: '#99c9ff',
        left: 200,
        right: 600,
      }),
    ])
  })
})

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
    const rects = getMidiNotePreviewRects(midiClip, 100, 40, 240, 60, [4, 4])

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
    const rects = getMidiNotePreviewRects({ ...midiClip, notes: [] }, 100, 40, 240, 60, [4, 4])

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

  it('renders a clip at time 0 at the grid boundary', () => {
    expect(timeToGridX(0, getDefaultViewport())).toBe(TRACK_HEADER_WIDTH)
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

    act(() => {
      result.current.handleWheel({
        ctrlKey: false,
        metaKey: false,
        deltaX: -120,
        deltaY: 0,
      } as unknown as Parameters<typeof result.current.handleWheel>[0])
    })

    expect(result.current.viewport.scrollX).toBe(0)
  })

  it('scrolls when the playhead approaches the right edge', () => {
    const viewport = getDefaultViewport()

    expect(getFollowPlayheadScrollX(10, viewport, 780)).toBe(320)
  })

  it('does not scroll when the playhead is inside the safe zone', () => {
    const viewport = { ...getDefaultViewport(), scrollX: 120 }

    expect(getFollowPlayheadScrollX(6, viewport, 780)).toBe(120)
  })

  it('uses the same follow behavior for recording callers', () => {
    const viewport = getDefaultViewport()

    expect(getFollowPlayheadScrollX(14, viewport, 780)).toBeGreaterThan(0)
  })

  it('never returns negative follow scroll', () => {
    expect(getFollowPlayheadScrollX(-2, { ...getDefaultViewport(), scrollX: -80 }, 780)).toBe(0)
  })

  it('returns timeline start for rewind to beat 0', () => {
    expect(getFollowPlayheadScrollX(0, { ...getDefaultViewport(), scrollX: 600 }, 780)).toBe(0)
  })

  it('keeps the fixed track header outside the timeline content clip', () => {
    expect(getTimelineContentClipRect(780, 320)).toEqual({
      x: TRACK_HEADER_WIDTH,
      y: 0,
      width: 600,
      height: 320,
    })
  })

  it('clips timeline content at the grid boundary', () => {
    const ctx = {
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
    }

    applyTimelineContentClip(ctx, 780, 320)

    expect(ctx.beginPath).toHaveBeenCalledTimes(1)
    expect(ctx.rect).toHaveBeenCalledWith(TRACK_HEADER_WIDTH, 0, 600, 320)
    expect(ctx.clip).toHaveBeenCalledTimes(1)
  })

  it('generates prominent bar labels and quarter-note beat ticks in 4/4', () => {
    const ticks = getTimelineRulerTicks(getDefaultViewport(4, [4, 4]), 900, 0)

    expect(
      ticks
        .filter((tick) => tick.type === 'bar')
        .map((tick) => [tick.beat, tick.label])
        .slice(0, 3)
    ).toEqual([
      [0, '1'],
      [4, '2'],
      [8, '3'],
    ])
    expect(
      ticks.filter((tick) => tick.type === 'beat' && tick.bar === 1).map((tick) => tick.beat)
    ).toEqual([1, 2, 3])
  })

  it('spaces 3/4 measure boundaries every three quarter-note beats', () => {
    const ticks = getTimelineRulerTicks(getDefaultViewport(3, [3, 4]), 900, 0)

    expect(
      ticks
        .filter((tick) => tick.type === 'bar')
        .map((tick) => tick.beat)
        .slice(0, 4)
    ).toEqual([0, 3, 6, 9])
    expect(
      ticks.filter((tick) => tick.type === 'beat' && tick.bar === 1).map((tick) => tick.beat)
    ).toEqual([1, 2])
  })

  it('renders 6/8 eighth-note beat ticks with dotted-quarter grouping emphasis', () => {
    const ticks = getTimelineRulerTicks(getDefaultViewport(3, [6, 8]), 700, 0)

    expect(
      ticks
        .filter((tick) => tick.type === 'bar')
        .map((tick) => tick.beat)
        .slice(0, 3)
    ).toEqual([0, 3, 6])
    expect(
      ticks
        .filter((tick) => tick.bar === 1 && tick.type !== 'subdivision')
        .map((tick) => [tick.beat, tick.beatIndex])
    ).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 2],
      [1.5, 3],
      [2, 4],
      [2.5, 5],
    ])
    expect(ticks.find((tick) => tick.beat === 1.5)).toEqual(
      expect.objectContaining({
        isCompoundGrouping: true,
        type: 'beat',
      })
    )
  })

  it('spaces 5/4 measure boundaries every five quarter-note beats', () => {
    const ticks = getTimelineRulerTicks(getDefaultViewport(5, [5, 4]), 1000, 0)

    expect(
      ticks
        .filter((tick) => tick.type === 'bar')
        .map((tick) => tick.beat)
        .slice(0, 3)
    ).toEqual([0, 5, 10])
    expect(
      ticks.filter((tick) => tick.type === 'beat' && tick.bar === 1).map((tick) => tick.beat)
    ).toEqual([1, 2, 3, 4])
  })
})

describe('audio clip fade handle interaction geometry', () => {
  const createAudioFadeTimeline = () => ({
    ...createTimelineState(),
    tracks: [
      {
        ...createTrack('track-1', 'Audio', 'audio'),
        clips: [
          {
            ...createClip(
              'clip-1',
              'Audio Clip',
              { bars: 1, beats: 0, sixteenths: 0 },
              { bars: 1, beats: 4, sixteenths: 0 },
              '#99c9ff',
              'audio-1'
            ),
            fadeInBeats: 1,
            fadeOutBeats: 1,
          },
        ],
      },
    ],
  })

  it('dragging the fade-in duration handle increases fade duration to the right', () => {
    expect(
      getFadeDurationFromDrag({
        edge: 'fade-in',
        originalFadeBeats: 1,
        dragOffsetPixels: 50,
        pixelsPerBeat: 50,
        clipDurationBeats: 4,
      })
    ).toBe(2)
  })

  it('dragging the fade-out duration handle increases fade duration to the left', () => {
    expect(
      getFadeDurationFromDrag({
        edge: 'fade-out',
        originalFadeBeats: 1,
        dragOffsetPixels: -50,
        pixelsPerBeat: 50,
        clipDurationBeats: 4,
      })
    ).toBe(2)
  })

  it('clamps fade duration safely inside the clip', () => {
    expect(clampFadeDurationBeats(-2, 4)).toBe(0)
    expect(clampFadeDurationBeats(99, 4)).toBeCloseTo(3.8)
  })

  it('hits fade duration handles without treating curve areas as editable handles', () => {
    const timeline = createAudioFadeTimeline()
    const viewport = getDefaultViewport()

    const fadeInDurationHit = hitTestClip(TRACK_HEADER_WIDTH + 50, 56, timeline, viewport)
    const fadeInCurveAreaHit = hitTestClip(TRACK_HEADER_WIDTH + 25, 88, timeline, viewport)
    const fadeOutDurationHit = hitTestClip(TRACK_HEADER_WIDTH + 150, 56, timeline, viewport)

    expect(fadeInDurationHit?.edge).toBe('fade-in')
    expect(fadeInCurveAreaHit?.edge).toBe('body')
    expect(fadeOutDurationHit?.edge).toBe('fade-out')
  })

  it('keeps body drag and resize hit zones distinct from fade handles', () => {
    const timeline = createAudioFadeTimeline()
    const viewport = getDefaultViewport()

    const bodyHit = hitTestClip(TRACK_HEADER_WIDTH + 100, 90, timeline, viewport)
    const leftResizeHit = hitTestClip(TRACK_HEADER_WIDTH + 2, 90, timeline, viewport)
    const rightResizeHit = hitTestClip(TRACK_HEADER_WIDTH + 198, 90, timeline, viewport)

    expect(bodyHit?.edge).toBe('body')
    expect(leftResizeHit?.edge).toBe('left')
    expect(rightResizeHit?.edge).toBe('right')
  })

  it('gives the clip loop handle a forgiving top-right hit zone', () => {
    const timeline = createAudioFadeTimeline()
    const viewport = getDefaultViewport()

    const loopHit = hitTestClip(TRACK_HEADER_WIDTH + 186, 70, timeline, viewport)
    const lowerRightResizeHit = hitTestClip(TRACK_HEADER_WIDTH + 198, 90, timeline, viewport)

    expect(loopHit?.edge).toBe('loop')
    expect(lowerRightResizeHit?.edge).toBe('right')
  })
})

describe('automation lane geometry', () => {
  it('defaults volume and pan automation to lane space', () => {
    const timeline = createTimelineState()
    timeline.tracks = [createTrack('track-1', 'Track 1')]

    const rects = getAutomationLaneRects(timeline, true)
    const overlays = getAutomationOverlayRects(timeline, true)

    expect(overlays).toHaveLength(0)
    expect(rects).toHaveLength(2)
    expect(rects[0]).toEqual(
      expect.objectContaining({
        trackId: 'track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        top: 122,
        height: 42,
        displayMode: 'lane',
      })
    )
    expect(rects[1]).toEqual(
      expect.objectContaining({
        trackId: 'track-1',
        target: { type: 'track-pan', trackId: 'track-1' },
        top: 164,
        height: 22,
        displayMode: 'lane',
      })
    )
    expect(getTrackRowHeight(timeline, timeline.tracks[0], true)).toBe(144)
  })

  it('ignores stored overlay mode and keeps automation in lanes', () => {
    let timeline = createTimelineState()
    timeline.tracks = [createTrack('track-1', 'Track 1')]
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-volume:track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        points: [],
        displayMode: 'overlay',
      },
    ]

    const rects = getAutomationLaneRects(timeline, true)
    const overlays = getAutomationOverlayRects(timeline, true)

    expect(overlays).toHaveLength(0)
    expect(rects.map((rect) => rect.target.type)).toEqual(['track-volume', 'track-pan'])
    expect(rects.map((rect) => rect.height)).toEqual([42, 22])
    expect(rects.map((rect) => rect.collapsed)).toEqual([false, true])
    expect(rects[1].top).toBe(rects[0].bottom)
    expect(getTrackRowHeight(timeline, timeline.tracks[0], true)).toBe(144)
  })

  it('keeps only the first lane expanded by default and honors explicit expansion', () => {
    let timeline = createTimelineState()
    timeline.tracks = [createTrack('track-1', 'Track 1')]
    const targets = [
      { type: 'eq-band' as const, trackId: 'track-1', band: 'mid' as const, label: 'EQ Mid' },
      {
        type: 'effect-param' as const,
        trackId: 'track-1',
        effectId: 'insert-filter',
        effectName: 'filter',
        parameterId: 'cutoff',
        parameterName: 'Cutoff',
      },
    ]

    let rects = getAutomationLaneRects(timeline, true, { 'track-1': targets })

    expect(rects.map((rect) => rect.height)).toEqual([42, 22, 22, 22])
    expect(rects.map((rect) => rect.collapsed)).toEqual([false, true, true, true])
    expect(getTrackRowHeight(timeline, timeline.tracks[0], true, { 'track-1': targets })).toBe(
      188
    )

    timeline = setAutomationLaneCollapsed(timeline, targets[1], false)
    rects = getAutomationLaneRects(timeline, true, { 'track-1': targets })

    expect(rects.map((rect) => rect.height)).toEqual([42, 22, 22, 42])
    expect(rects.map((rect) => rect.collapsed)).toEqual([false, true, true, false])
  })

  it('maps automation values vertically with pan centered at zero', () => {
    const rect = {
      laneId: 'track-pan:track-1',
      trackId: 'track-1',
      target: { type: 'track-pan' as const, trackId: 'track-1' },
      top: 110,
      bottom: 152,
      height: 42,
      collapsed: false,
    }

    const centerY = getAutomationYFromValue(0, rect)

    expect(centerY).toBeCloseTo(131)
    expect(getAutomationValueFromY(centerY, rect)).toBeCloseTo(0)
  })

  it('samples collapsed automation previews only where automation exists', () => {
    const rect = {
      laneId: 'track-volume:track-1',
      trackId: 'track-1',
      target: { type: 'track-volume' as const, trackId: 'track-1' },
      top: 110,
      bottom: 132,
      height: 22,
      collapsed: true,
    }
    const samples = getAutomationPreviewSamples(
      [
        { id: 'point-1', beat: 2, value: 0.25 },
        { id: 'point-2', beat: 6, value: 0.85 },
      ],
      rect,
      getDefaultViewport(),
      0,
      8,
      1
    )

    expect(samples[0].beat).toBe(2)
    expect(samples[samples.length - 1].beat).toBe(6)
    expect(samples.every((sample) => sample.y >= rect.top + 4 && sample.y <= rect.bottom - 4)).toBe(
      true
    )
  })

  it('caps collapsed automation preview samples for dense projects', () => {
    const rect = {
      laneId: 'track-pan:track-1',
      trackId: 'track-1',
      target: { type: 'track-pan' as const, trackId: 'track-1' },
      top: 110,
      bottom: 132,
      height: 22,
      collapsed: true,
    }
    const samples = getAutomationPreviewSamples(
      [
        { id: 'point-1', beat: 0, value: -1 },
        { id: 'point-2', beat: 128, value: 1 },
      ],
      rect,
      getDefaultViewport(),
      0,
      128,
      0,
      24
    )

    expect(samples).toHaveLength(24)
  })

  it('includes send-level targets after the default track lanes', () => {
    const track = createTrack('track-1', 'Track 1')
    const targets = getAutomationTargetsForTrack(track, [
      {
        type: 'send-level',
        trackId: 'track-1',
        sendId: 'send-a',
        sendName: 'Send 1',
      },
    ])

    expect(targets.map((target) => target.type)).toEqual([
      'track-volume',
      'track-pan',
      'send-level',
    ])
  })

  it('formats automation values for point tooltips', () => {
    expect(formatAutomationValueLabel({ type: 'track-volume', trackId: 'track-1' }, 0.69)).toBe(
      'Volume: -3.2 dB'
    )
    expect(formatAutomationValueLabel({ type: 'track-pan', trackId: 'track-1' }, -0.2)).toBe(
      'Pan: L 20%'
    )
    expect(
      formatAutomationValueLabel(
        {
          type: 'effect-param',
          trackId: 'track-1',
          effectId: 'filter',
          effectName: 'filter',
          parameterId: 'cutoff',
        },
        1200
      )
    ).toBe('Cutoff: 1200 Hz')
    expect(
      formatAutomationValueLabel(
        { type: 'send-level', trackId: 'track-1', sendId: 'send-a', sendName: 'Send' },
        0.45
      )
    ).toBe('Send: 45%')
  })

  it('includes compact EQ and effect automation targets with parameter ranges', () => {
    const track = createTrack('track-1', 'Track 1')
    const targets = getAutomationTargetsForTrack(track, [
      { type: 'eq-band', trackId: 'track-1', band: 'mid', label: 'EQ Mid' },
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'insert-filter',
        effectName: 'filter',
        parameterId: 'cutoff',
        parameterName: 'Cutoff',
      },
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'insert-delay',
        effectName: 'delay',
        parameterId: 'feedback',
        parameterName: 'Feedback',
      },
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'insert-reverb',
        effectName: 'reverb',
        parameterId: 'wet',
        parameterName: 'Mix',
      },
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'insert-compressor',
        effectName: 'compressor',
        parameterId: 'threshold',
        parameterName: 'Threshold',
      },
    ])

    expect(targets.map(getAutomationLaneLabel)).toEqual([
      'Volume',
      'Pan',
      'EQ Mid',
      'Filter Cutoff',
      'Delay Feedback',
      'Reverb Mix',
      'Compressor Threshold',
    ])
    expect(targets.map(getAutomationLaneTargetKey)).toContain(
      'effect-param:track-1:insert-filter:cutoff'
    )
    expect(getAutomationLaneValueRange(targets[2])).toEqual({ min: -12, max: 12, defaultValue: 0 })
    expect(getAutomationLaneValueRange(targets[3])).toEqual({
      min: 20,
      max: 20000,
      defaultValue: 1200,
    })
  })

  it('assigns subtle semantic colors to automation target families', () => {
    expect(getAutomationLaneColor({ type: 'track-volume', trackId: 'track-1' }).accent).toBe(
      'var(--wf-automation-volume)'
    )
    expect(getAutomationLaneColor({ type: 'track-pan', trackId: 'track-1' }).accent).toBe(
      'var(--wf-automation-pan)'
    )
    expect(
      getAutomationLaneColor({ type: 'eq-band', trackId: 'track-1', band: 'low' }).accent
    ).toBe('var(--wf-automation-eq)')
    expect(
      getAutomationLaneColor({
        type: 'effect-param',
        trackId: 'track-1',
        effectName: 'filter',
        parameterId: 'cutoff',
      }).accent
    ).toBe('var(--wf-automation-filter)')
    expect(
      getAutomationLaneColor({
        type: 'effect-param',
        trackId: 'track-1',
        effectName: 'delay',
        parameterId: 'feedback',
      }).accent
    ).toBe('var(--wf-automation-delay)')
    expect(
      getAutomationLaneColor({
        type: 'effect-param',
        trackId: 'track-1',
        effectName: 'compressor',
        parameterId: 'threshold',
      }).accent
    ).toBe('var(--wf-automation-compressor)')
    expect(
      getAutomationLaneColor({ type: 'send-level', trackId: 'track-1', sendId: 'send-1' }).accent
    ).toBe('var(--wf-automation-send)')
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
