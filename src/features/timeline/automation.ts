import type {
  AutomationCurveType,
  AutomationDisplayMode,
  AutomationLane,
  AutomationPoint,
  AutomationTarget,
  TimelineState,
} from './types'

const EPSILON = 0.0001
const DEFAULT_CURVE_SAMPLE_STEP_BEATS = 0.25
const DEFAULT_AUTOMATION_SHAPE_DURATION_BEATS = 4

export type AutomationShapePresetId =
  | 'fade-in'
  | 'fade-out'
  | 'ramp-up'
  | 'ramp-down'
  | 'tremolo'
  | 'sidechain-duck'

export const AUTOMATION_SHAPE_PRESETS: Array<{ id: AutomationShapePresetId; label: string }> = [
  { id: 'fade-in', label: 'Fade In' },
  { id: 'fade-out', label: 'Fade Out' },
  { id: 'ramp-up', label: 'Ramp Up' },
  { id: 'ramp-down', label: 'Ramp Down' },
  { id: 'tremolo', label: 'Tremolo' },
  { id: 'sidechain-duck', label: 'Sidechain Duck' },
]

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

export const getDefaultAutomationDisplayMode = (target: AutomationTarget): AutomationDisplayMode =>
  target.type === 'track-volume' ? 'overlay' : 'lane'

export const getAutomationDisplayMode = (
  lane: AutomationLane | null | undefined,
  target: AutomationTarget
): AutomationDisplayMode => lane?.displayMode ?? getDefaultAutomationDisplayMode(target)

export const sortAutomationPoints = (points: AutomationPoint[]): AutomationPoint[] =>
  [...points].sort((a, b) => a.beat - b.beat || a.id.localeCompare(b.id))

export const clampAutomationCurveAmount = (amount: number): number =>
  Number.isFinite(amount) ? Math.max(-1, Math.min(1, amount)) : 0

export const getAutomationCurveType = (
  point: Pick<AutomationPoint, 'curveAmount' | 'curveType'>
): AutomationCurveType => {
  if (point.curveType) return point.curveType

  const amount = clampAutomationCurveAmount(point.curveAmount ?? 0)
  if (Math.abs(amount) < EPSILON) return 'linear'
  if (amount >= 0.66) return 'exponential'
  if (amount > 0) return 'ease-out'
  if (amount <= -0.66) return 'logarithmic'
  return 'ease-in'
}

export const getAutomationCurveAmountForType = (curveType: AutomationCurveType): number => {
  if (curveType === 'ease-in') return -0.35
  if (curveType === 'ease-out') return 0.35
  if (curveType === 'exponential') return 0.75
  if (curveType === 'logarithmic') return -0.75
  return 0
}

const applyAutomationCurveProgress = (
  progress: number,
  point: Pick<AutomationPoint, 'curveAmount' | 'curveType'>
): number => {
  const safeProgress = Math.max(0, Math.min(1, progress))
  const amount = clampAutomationCurveAmount(
    point.curveAmount ?? getAutomationCurveAmountForType(point.curveType ?? 'linear')
  )
  const strength = Math.min(1, Math.abs(amount))

  if (strength < EPSILON) return safeProgress

  const curveType = getAutomationCurveType({ ...point, curveAmount: amount })
  if (curveType === 'ease-in') {
    return safeProgress + (safeProgress ** 3 - safeProgress) * strength
  }
  if (curveType === 'ease-out') {
    return safeProgress + (1 - (1 - safeProgress) ** 3 - safeProgress) * strength
  }
  if (curveType === 'exponential') {
    return safeProgress + (safeProgress ** (1 + strength * 4) - safeProgress) * strength
  }
  if (curveType === 'logarithmic') {
    return safeProgress + (1 - (1 - safeProgress) ** (1 + strength * 4) - safeProgress) * strength
  }

  return safeProgress
}

export const interpolateAutomationSegmentValue = (
  current: AutomationPoint,
  next: AutomationPoint,
  beat: number
): number => {
  const span = next.beat - current.beat
  if (span <= EPSILON) return next.value

  const progress = (beat - current.beat) / span
  const curvedProgress = applyAutomationCurveProgress(progress, current)
  return current.value + (next.value - current.value) * curvedProgress
}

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

    return interpolateAutomationSegmentValue(current, next, safeBeat)
  }

  return sortedPoints[sortedPoints.length - 1].value
}

export const sampleAutomationPoints = (
  points: AutomationPoint[] | undefined,
  startBeat: number,
  endBeat: number | undefined,
  defaultValue: number,
  stepBeats = DEFAULT_CURVE_SAMPLE_STEP_BEATS
): AutomationPoint[] => {
  const sortedPoints = sortAutomationPoints(points ?? [])
  if (!sortedPoints.length) return []
  if (sortedPoints.every((point) => getAutomationCurveType(point) === 'linear')) {
    return sortedPoints
  }

  const safeStartBeat = Number.isFinite(startBeat) ? Math.max(0, startBeat) : 0
  const safeEndBeat =
    endBeat !== undefined && Number.isFinite(endBeat)
      ? Math.max(safeStartBeat, endBeat)
      : sortedPoints[sortedPoints.length - 1].beat
  const safeStep = Number.isFinite(stepBeats)
    ? Math.max(EPSILON, stepBeats)
    : DEFAULT_CURVE_SAMPLE_STEP_BEATS
  const samples = new Map<number, AutomationPoint>()
  const addSample = (beat: number) => {
    if (beat < safeStartBeat - EPSILON || beat > safeEndBeat + EPSILON) return
    const normalizedBeat = Number(beat.toFixed(6))
    samples.set(normalizedBeat, {
      id: `sample-${normalizedBeat}`,
      beat: normalizedBeat,
      value: interpolateAutomationValue(sortedPoints, normalizedBeat, defaultValue),
    })
  }

  addSample(safeStartBeat)
  sortedPoints.forEach((point) => addSample(point.beat))

  for (let index = 0; index < sortedPoints.length - 1; index++) {
    const current = sortedPoints[index]
    const next = sortedPoints[index + 1]
    if (next.beat < safeStartBeat || current.beat > safeEndBeat) continue

    const segmentStart = Math.max(current.beat, safeStartBeat)
    const segmentEnd = Math.min(next.beat, safeEndBeat)
    for (let beat = segmentStart + safeStep; beat < segmentEnd - EPSILON; beat += safeStep) {
      addSample(beat)
    }
    addSample(segmentEnd)
  }

  addSample(safeEndBeat)
  return sortAutomationPoints(Array.from(samples.values()))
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

export const setAutomationPointCurve = (
  points: AutomationPoint[] | undefined,
  pointId: string,
  curveAmount: number
): AutomationPoint[] =>
  sortAutomationPoints(
    (points ?? []).map((point) => {
      if (point.id !== pointId) return point
      const nextAmount = clampAutomationCurveAmount(curveAmount)
      const curveType = getAutomationCurveType({ curveAmount: nextAmount })

      return {
        ...point,
        curveAmount: nextAmount,
        curveType: curveType === 'linear' ? undefined : curveType,
      }
    })
  )

export const removeAutomationPoint = (
  points: AutomationPoint[] | undefined,
  pointId: string
): AutomationPoint[] => (points ?? []).filter((point) => point.id !== pointId)

const createAutomationShapePoint = (
  presetId: AutomationShapePresetId,
  startBeat: number,
  beat: number,
  value: number,
  index: number,
  curveType?: AutomationCurveType
): AutomationPoint => ({
  id: `shape-${presetId}-${startBeat.toFixed(3)}-${index}`,
  beat: Number(beat.toFixed(6)),
  value,
  curveType,
  curveAmount: curveType ? getAutomationCurveAmountForType(curveType) : undefined,
})

export const createAutomationShapePresetPoints = (
  presetId: AutomationShapePresetId,
  startBeat: number,
  minValue: number,
  maxValue: number,
  durationBeats = DEFAULT_AUTOMATION_SHAPE_DURATION_BEATS
): AutomationPoint[] => {
  const safeStartBeat = Number.isFinite(startBeat) ? Math.max(0, startBeat) : 0
  const safeDuration = Number.isFinite(durationBeats)
    ? Math.max(DEFAULT_CURVE_SAMPLE_STEP_BEATS, durationBeats)
    : DEFAULT_AUTOMATION_SHAPE_DURATION_BEATS
  const low = Math.min(minValue, maxValue)
  const high = Math.max(minValue, maxValue)
  const at = (offset: number, value: number, index: number, curveType?: AutomationCurveType) =>
    createAutomationShapePoint(
      presetId,
      safeStartBeat,
      safeStartBeat + offset,
      value,
      index,
      curveType
    )

  if (presetId === 'fade-in') {
    return [at(0, low, 0, 'ease-in'), at(safeDuration, high, 1)]
  }

  if (presetId === 'fade-out') {
    return [at(0, high, 0, 'ease-out'), at(safeDuration, low, 1)]
  }

  if (presetId === 'ramp-up') {
    return [at(0, low, 0), at(safeDuration, high, 1)]
  }

  if (presetId === 'ramp-down') {
    return [at(0, high, 0), at(safeDuration, low, 1)]
  }

  if (presetId === 'tremolo') {
    const steps = Math.max(4, Math.round(safeDuration * 2))
    return Array.from({ length: steps + 1 }, (_, index) =>
      at((safeDuration * index) / steps, index % 2 === 0 ? high : low, index)
    )
  }

  const duckDepth = low + (high - low) * 0.18
  const cycleBeats = 1
  const cycles = Math.max(1, Math.floor(safeDuration / cycleBeats))
  const points: AutomationPoint[] = []

  for (let cycle = 0; cycle < cycles; cycle++) {
    const cycleStart = cycle * cycleBeats
    const baseIndex = cycle * 3
    points.push(at(cycleStart, high, baseIndex))
    points.push(at(cycleStart + 0.12, duckDepth, baseIndex + 1, 'ease-out'))
    points.push(at(cycleStart + 0.82, high, baseIndex + 2, 'logarithmic'))
  }

  points.push(at(safeDuration, high, points.length))
  return sortAutomationPoints(points)
}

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

export const updateAutomationPointCurve = (
  timeline: TimelineState,
  target: AutomationTarget,
  pointId: string,
  curveAmount: number
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    points: setAutomationPointCurve(lane.points, pointId, curveAmount),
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

export const insertAutomationShapePreset = (
  timeline: TimelineState,
  target: AutomationTarget,
  presetId: AutomationShapePresetId,
  options: {
    startBeat: number
    minValue: number
    maxValue: number
    durationBeats?: number
  }
): TimelineState => {
  const points = createAutomationShapePresetPoints(
    presetId,
    options.startBeat,
    options.minValue,
    options.maxValue,
    options.durationBeats
  )
  const startBeat = points[0]?.beat ?? Math.max(0, options.startBeat)
  const endBeat = points[points.length - 1]?.beat ?? startBeat

  return updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    points: sortAutomationPoints([
      ...lane.points.filter(
        (point) => point.beat < startBeat - EPSILON || point.beat > endBeat + EPSILON
      ),
      ...points,
    ]),
  }))
}

export const setAutomationLaneCollapsed = (
  timeline: TimelineState,
  target: AutomationTarget,
  collapsed: boolean
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    collapsed,
  }))

export const setAutomationLaneDisplayMode = (
  timeline: TimelineState,
  target: AutomationTarget,
  displayMode: AutomationDisplayMode
): TimelineState =>
  updateAutomationLane(timeline, target, (lane) => ({
    ...lane,
    displayMode,
  }))
