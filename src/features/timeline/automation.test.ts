import { describe, expect, it } from 'vitest'
import {
  AUTOMATION_SHAPE_PRESETS,
  createAutomationShapePresetPoints,
  deleteAutomationPoint,
  findAutomationLane,
  getAutomationDisplayMode,
  getAutomationCurveType,
  getAutomationLaneId,
  interpolateAutomationValue,
  sampleAutomationPoints,
  setAutomationLaneCollapsed,
  setAutomationLaneDisplayMode,
  setAutomationPoint,
  sortAutomationPoints,
  insertAutomationShapePreset,
  updateAutomationPointCurve,
  updateAutomationPoint,
} from './automation'
import { createTimelineState, createTrack } from './types'

describe('automation interpolation', () => {
  it('sorts automation points by beat', () => {
    expect(
      sortAutomationPoints([
        { id: 'b', beat: 4, value: 0.8 },
        { id: 'a', beat: 0, value: 0.2 },
      ])
    ).toEqual([
      { id: 'a', beat: 0, value: 0.2 },
      { id: 'b', beat: 4, value: 0.8 },
    ])
  })

  it('interpolates between points and holds before and after the lane', () => {
    const points = [
      { id: 'a', beat: 2, value: 0.2 },
      { id: 'b', beat: 6, value: 1 },
    ]

    expect(interpolateAutomationValue(points, 0, 0.5)).toBe(0.2)
    expect(interpolateAutomationValue(points, 4, 0.5)).toBeCloseTo(0.6)
    expect(interpolateAutomationValue(points, 8, 0.5)).toBe(1)
  })

  it('supports shaped automation interpolation curves', () => {
    const basePoints = [
      { id: 'a', beat: 0, value: 0 },
      { id: 'b', beat: 4, value: 1 },
    ]

    expect(interpolateAutomationValue(basePoints, 2, 0)).toBeCloseTo(0.5)
    expect(
      interpolateAutomationValue([{ ...basePoints[0], curveType: 'ease-in' }, basePoints[1]], 2, 0)
    ).toBeLessThan(0.5)
    expect(
      interpolateAutomationValue([{ ...basePoints[0], curveType: 'ease-out' }, basePoints[1]], 2, 0)
    ).toBeGreaterThan(0.5)
    expect(
      interpolateAutomationValue(
        [{ ...basePoints[0], curveType: 'exponential' }, basePoints[1]],
        2,
        0
      )
    ).toBeLessThan(0.5)
    expect(
      interpolateAutomationValue(
        [{ ...basePoints[0], curveType: 'logarithmic' }, basePoints[1]],
        2,
        0
      )
    ).toBeGreaterThan(0.5)
  })

  it('samples curved automation while preserving linear point lists', () => {
    const linearPoints = [
      { id: 'a', beat: 0, value: 0 },
      { id: 'b', beat: 1, value: 1 },
    ]
    const curvedPoints = [{ ...linearPoints[0], curveAmount: -0.75 }, linearPoints[1]]

    expect(sampleAutomationPoints(linearPoints, 0, 1, 0)).toEqual(linearPoints)
    expect(sampleAutomationPoints(curvedPoints, 0, 1, 0, 0.25).map((point) => point.beat)).toEqual([
      0, 0.25, 0.5, 0.75, 1,
    ])
  })

  it('creates and updates track and master lanes', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }

    const withTrackPoint = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      { id: 'point-1', beat: 1, value: 0.4 }
    )
    const withMasterPoint = setAutomationPoint(
      withTrackPoint,
      { type: 'master-volume' },
      { id: 'point-2', beat: 2, value: 0.7 }
    )

    expect(withMasterPoint.tracks[0].automationLanes?.[0].points).toEqual([
      { id: 'point-1', beat: 1, value: 0.4 },
    ])
    expect(withMasterPoint.masterAutomationLanes?.[0].points).toEqual([
      { id: 'point-2', beat: 2, value: 0.7 },
    ])
  })

  it('supports send-level automation lane ids', () => {
    expect(
      getAutomationLaneId({
        type: 'send-level',
        trackId: 'track-1',
        sendId: 'send-a',
      })
    ).toBe('send-level:track-1:send-a')
  })

  it('moves and deletes automation points', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }
    const target = { type: 'track-volume' as const, trackId: 'track-1' }
    const withPoint = setAutomationPoint(timeline, target, {
      id: 'point-1',
      beat: 1,
      value: 0.4,
    })
    const moved = updateAutomationPoint(withPoint, target, 'point-1', 3, 0.8)
    const deleted = deleteAutomationPoint(moved, target, 'point-1')

    expect(moved.tracks[0].automationLanes?.[0].points).toEqual([
      { id: 'point-1', beat: 3, value: 0.8 },
    ])
    expect(deleted.tracks[0].automationLanes?.[0].points).toEqual([])
  })

  it('creates automation shape preset point patterns', () => {
    expect(AUTOMATION_SHAPE_PRESETS.map((preset) => preset.label)).toEqual([
      'Fade In',
      'Fade Out',
      'Ramp Up',
      'Ramp Down',
      'Tremolo',
      'Sidechain Duck',
    ])

    expect(createAutomationShapePresetPoints('fade-in', 2, 0, 1, 4)).toEqual([
      {
        id: 'shape-fade-in-2.000-0',
        beat: 2,
        value: 0,
        curveType: 'ease-in',
        curveAmount: -0.35,
      },
      {
        id: 'shape-fade-in-2.000-1',
        beat: 6,
        value: 1,
        curveType: undefined,
        curveAmount: undefined,
      },
    ])
    expect(createAutomationShapePresetPoints('tremolo', 0, 0, 1, 4)).toHaveLength(9)
    expect(createAutomationShapePresetPoints('sidechain-duck', 0, 0, 1, 4).length).toBeGreaterThan(
      9
    )
  })

  it('inserts automation shape presets and replaces points inside the shape span', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }
    const target = { type: 'track-volume' as const, trackId: 'track-1' }
    const withPoints = [
      { id: 'before', beat: 1, value: 0.2 },
      { id: 'inside', beat: 3, value: 0.4 },
      { id: 'after', beat: 8, value: 0.8 },
    ].reduce((current, point) => setAutomationPoint(current, target, point), timeline)
    const shaped = insertAutomationShapePreset(withPoints, target, 'ramp-up', {
      startBeat: 2,
      minValue: 0,
      maxValue: 1,
      durationBeats: 4,
    })

    expect(shaped.tracks[0].automationLanes?.[0].points).toEqual([
      { id: 'before', beat: 1, value: 0.2 },
      {
        id: 'shape-ramp-up-2.000-0',
        beat: 2,
        value: 0,
        curveType: undefined,
        curveAmount: undefined,
      },
      {
        id: 'shape-ramp-up-2.000-1',
        beat: 6,
        value: 1,
        curveType: undefined,
        curveAmount: undefined,
      },
      { id: 'after', beat: 8, value: 0.8 },
    ])
  })

  it('updates point curve metadata from dragged curve amount', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }
    const target = { type: 'track-volume' as const, trackId: 'track-1' }
    const withPoint = setAutomationPoint(timeline, target, {
      id: 'point-1',
      beat: 1,
      value: 0.4,
    })
    const curved = updateAutomationPointCurve(withPoint, target, 'point-1', 0.8)
    const point = curved.tracks[0].automationLanes?.[0].points[0]

    expect(point?.curveAmount).toBe(0.8)
    expect(point?.curveType).toBe('exponential')
    expect(getAutomationCurveType(point!)).toBe('exponential')
  })

  it('toggles lane collapse state for undoable UI state', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }
    const target = { type: 'track-pan' as const, trackId: 'track-1' }
    const collapsed = setAutomationLaneCollapsed(timeline, target, true)
    const expanded = setAutomationLaneCollapsed(collapsed, target, false)

    expect(collapsed.tracks[0].automationLanes?.[0].collapsed).toBe(true)
    expect(expanded.tracks[0].automationLanes?.[0].collapsed).toBe(false)
  })

  it('defaults volume to overlay and stores explicit display modes', () => {
    const timeline = {
      ...createTimelineState(),
      tracks: [createTrack('track-1', 'Track 1')],
    }
    const volumeTarget = { type: 'track-volume' as const, trackId: 'track-1' }
    const panTarget = { type: 'track-pan' as const, trackId: 'track-1' }
    const withLaneMode = setAutomationLaneDisplayMode(timeline, volumeTarget, 'lane')

    expect(getAutomationDisplayMode(findAutomationLane(timeline, volumeTarget), volumeTarget)).toBe(
      'overlay'
    )
    expect(getAutomationDisplayMode(findAutomationLane(timeline, panTarget), panTarget)).toBe(
      'lane'
    )
    expect(
      getAutomationDisplayMode(findAutomationLane(withLaneMode, volumeTarget), volumeTarget)
    ).toBe('lane')
  })
})
