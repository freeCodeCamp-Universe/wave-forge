import { describe, expect, it } from 'vitest'
import {
  deleteAutomationPoint,
  getAutomationLaneId,
  interpolateAutomationValue,
  setAutomationLaneCollapsed,
  setAutomationPoint,
  sortAutomationPoints,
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
})
