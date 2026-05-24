import type { AutomationLane, AutomationPoint, AutomationTarget, TimelineState } from './types'

const EPSILON = 0.0001

export const AUTOMATION_TARGETS = {
  trackVolume: 'track-volume',
  trackPan: 'track-pan',
  sendLevel: 'send-level',
  masterVolume: 'master-volume',
  effectParam: 'effect-param',
} as const

export const getAutomationLaneId = (target: AutomationTarget): string => {
  if (target.type === 'track-volume' || target.type === 'track-pan') {
    return `${target.type}:${target.trackId ?? 'unknown'}`
  }

  if (target.type === 'send-level') {
    return `send-level:${target.trackId}:${target.sendId}`
  }

  if (target.type === 'eq-band') {
    return `eq-band:${target.trackId}:${target.band}`
  }

  if (target.type === 'master-volume') {
    return 'master-volume'
  }

  return `effect-param:${target.trackId ?? 'master'}:${target.effectId ?? 'unknown'}:${target.parameterId ?? 'value'}`
}

export const createAutomationLane = (target: AutomationTarget): AutomationLane => ({
  id: getAutomationLaneId(target),
  target,
  points: [],
})

export const sortAutomationPoints = (points: AutomationPoint[]): AutomationPoint[] =>
  [...points].sort((a, b) => a.beat - b.beat || a.id.localeCompare(b.id))

export const interpolateAutomationValue = (
  points: AutomationPoint[] | undefined,
  beat: number,
  defaultValue: number
): number => {
  if (!points || points.length === 0) return defaultValue

  const sortedPoints = sortAutomationPoints(points)
  const safeBeat = Number.isFinite(beat) ? beat : 0

  if (safeBeat <= sortedPoints[0].beat) return sortedPoints[0].value

  for (let index = 0; index < sortedPoints.length - 1; index++) {
    const current = sortedPoints[index]
    const next = sortedPoints[index + 1]

    if (safeBeat > next.beat) continue

    const span = next.beat - current.beat
    if (span <= EPSILON) return next.value

    const progress = (safeBeat - current.beat) / span
    return current.value + (next.value - current.value) * progress
  }

  return sortedPoints[sortedPoints.length - 1].value
}

export const upsertAutomationPoint = (
  points: AutomationPoint[] | undefined,
  point: AutomationPoint
): AutomationPoint[] => {
  const existingPoints = points ?? []
  const nextPoints = existingPoints.some((item) => item.id === point.id)
    ? existingPoints.map((item) => (item.id === point.id ? point : item))
    : [...existingPoints, point]

  return sortAutomationPoints(nextPoints)
}

export const moveAutomationPoint = (
  points: AutomationPoint[] | undefined,
  pointId: string,
  beat: number,
  value: number
): AutomationPoint[] =>
  sortAutomationPoints(
    (points ?? []).map((point) =>
      point.id === pointId
        ? {
            ...point,
            beat: Number.isFinite(beat) ? Math.max(0, beat) : point.beat,
            value: Number.isFinite(value) ? value : point.value,
          }
        : point
    )
  )

export const removeAutomationPoint = (
  points: AutomationPoint[] | undefined,
  pointId: string
): AutomationPoint[] => (points ?? []).filter((point) => point.id !== pointId)

export const findAutomationLane = (
  timeline: TimelineState,
  target: AutomationTarget
): AutomationLane | null => {
  const laneId = getAutomationLaneId(target)

  if (target.type === 'master-volume') {
    return timeline.masterAutomationLanes?.find((lane) => lane.id === laneId) ?? null
  }

  const track = target.trackId
    ? timeline.tracks.find((item) => item.id === target.trackId)
    : undefined

  return track?.automationLanes?.find((lane) => lane.id === laneId) ?? null
}

export const updateAutomationLane = (
  timeline: TimelineState,
  target: AutomationTarget,
  updater: (lane: AutomationLane) => AutomationLane
): TimelineState => {
  const laneId = getAutomationLaneId(target)

  if (target.type === 'master-volume') {
    const lanes = timeline.masterAutomationLanes ?? []
    const existingLane = lanes.find((lane) => lane.id === laneId) ?? createAutomationLane(target)
    const nextLane = updater(existingLane)
    const nextLanes = lanes.some((lane) => lane.id === laneId)
      ? lanes.map((lane) => (lane.id === laneId ? nextLane : lane))
      : [...lanes, nextLane]

    return {
      ...timeline,
      masterAutomationLanes: nextLanes,
    }
  }

  return {
    ...timeline,
    tracks: timeline.tracks.map((track) => {
      if (track.id !== target.trackId) return track

      const lanes = track.automationLanes ?? []
      const existingLane = lanes.find((lane) => lane.id === laneId) ?? createAutomationLane(target)
      const nextLane = updater(existingLane)
      const nextLanes = lanes.some((lane) => lane.id === laneId)
        ? lanes.map((lane) => (lane.id === laneId ? nextLane : lane))
        : [...lanes, nextLane]

      return {
        ...track,
        automationLanes: nextLanes,
      }
    }),
  }
}

export const setAutomationPoint = (
  timeline: TimelineState,
  target: AutomationTarget,
  point: AutomationPoint
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    points: upsertAutomationPoint(lane.points, point),
  }))

export const updateAutomationPoint = (
  timeline: TimelineState,
  target: AutomationTarget,
  pointId: string,
  beat: number,
  value: number
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    points: moveAutomationPoint(lane.points, pointId, beat, value),
  }))

export const deleteAutomationPoint = (
  timeline: TimelineState,
  target: AutomationTarget,
  pointId: string
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    points: removeAutomationPoint(lane.points, pointId),
  }))

export const setAutomationLaneCollapsed = (
  timeline: TimelineState,
  target: AutomationTarget,
  collapsed: boolean
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    collapsed,
  }))
