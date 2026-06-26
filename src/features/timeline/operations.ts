import type {
  TimePosition,
  Clip,
  Track,
  TimelineMarker,
  TimelineState,
  MidiNote,
  TimeSelection,
  TempoEvent,
  MeterEvent,
} from './types'
import { createTimePosition } from './types'

export type TimeSignature = [number, number]

export interface MeterMapRulerTick {
  beat: number
  beatInBar: number
  beatIndex: number
  bar: number
  label: string | null
  timeSignature: TimeSignature
  isCompoundGrouping: boolean
  type: 'bar' | 'beat' | 'subdivision'
}

export const SUPPORTED_TIME_SIGNATURE_DENOMINATORS = [2, 4, 8, 16] as const
const MIN_BPM = 20
const MAX_BPM = 300
const METER_MAP_EPSILON = 0.0001

const clampNumber = (value: number, min = 0): number => {
  if (!Number.isFinite(value) || Number.isNaN(value)) {
    return min
  }

  return Math.max(min, value)
}

const sanitizeBpm = (bpm: number): number => {
  if (!Number.isFinite(bpm) || Number.isNaN(bpm)) return 120
  return Math.max(MIN_BPM, Math.min(MAX_BPM, bpm))
}

const getSortedTempoEvents = (tempoEvents: TempoEvent[] = []): TempoEvent[] =>
  tempoEvents
    .filter((event) => Number.isFinite(event.beat) && Number.isFinite(event.bpm))
    .map((event, index) => ({
      ...event,
      beat: Math.max(0, event.beat),
      bpm: sanitizeBpm(event.bpm),
      sortIndex: index,
    }))
    .sort((a, b) => a.beat - b.beat || a.sortIndex - b.sortIndex)
    .map(({ sortIndex: _sortIndex, ...event }) => event)

export const sanitizeTimeSignature = (timeSignature: TimeSignature): TimeSignature => {
  const [rawNumerator, rawDenominator] = timeSignature
  const roundedNumerator = Math.round(rawNumerator)
  const numerator = Number.isFinite(roundedNumerator)
    ? Math.max(1, Math.min(32, roundedNumerator))
    : 4
  const denominator = SUPPORTED_TIME_SIGNATURE_DENOMINATORS.includes(
    rawDenominator as (typeof SUPPORTED_TIME_SIGNATURE_DENOMINATORS)[number]
  )
    ? rawDenominator
    : 4

  return [numerator, denominator]
}

const getSortedMeterEvents = (meterEvents: MeterEvent[] = []): MeterEvent[] =>
  meterEvents
    .filter((event) => Number.isFinite(event.beat) && Array.isArray(event.timeSignature))
    .map((event, index) => ({
      ...event,
      beat: Math.max(0, event.beat),
      timeSignature: sanitizeTimeSignature(event.timeSignature),
      sortIndex: index,
    }))
    .sort((a, b) => a.beat - b.beat || a.sortIndex - b.sortIndex)
    .map(({ sortIndex: _sortIndex, ...event }) => event)

export const getMeasureBeatLength = (timeSignature: TimeSignature): number => {
  const [numerator, denominator] = sanitizeTimeSignature(timeSignature)
  return numerator * (4 / denominator)
}

export const getTimeSignatureBeatUnit = (timeSignature: TimeSignature): number => {
  const [, denominator] = sanitizeTimeSignature(timeSignature)
  return 4 / denominator
}

export const clampTimePositionToTimelineStart = (
  time: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): TimePosition => {
  const totalBeats = timePositionToBeats(time, timeSignature)
  if (totalBeats >= 0) {
    return time
  }

  return createTimePosition(1, 0, 0)
}

export const clampDurationTimePosition = (duration: TimePosition): TimePosition => ({
  bars: clampNumber(duration.bars),
  beats: clampNumber(duration.beats),
  sixteenths: clampNumber(duration.sixteenths),
})

export const timePositionToBeats = (time: TimePosition, timeSignature: TimeSignature): number => {
  const measureBeatLength = getMeasureBeatLength(timeSignature)
  const beatUnit = getTimeSignatureBeatUnit(timeSignature)
  return (time.bars - 1) * measureBeatLength + time.beats * beatUnit + time.sixteenths / 4
}

export const beatsToTimePosition = (beats: number, timeSignature: TimeSignature): TimePosition => {
  const measureBeatLength = getMeasureBeatLength(timeSignature)
  const beatUnit = getTimeSignatureBeatUnit(timeSignature)
  const safeBeats = clampNumber(beats)
  const fullBars = Math.floor(safeBeats / measureBeatLength) + 1
  const remainingMeasureBeats = safeBeats % measureBeatLength
  const remainingBeats = Math.floor(remainingMeasureBeats / beatUnit)
  const sixteenths = Math.floor((remainingMeasureBeats % beatUnit) / 0.25 + 1e-6)

  return {
    bars: fullBars,
    beats: remainingBeats,
    sixteenths,
  }
}

const getBarCountBetweenBeats = (
  startBeat: number,
  endBeat: number,
  timeSignature: TimeSignature
): number => {
  const durationBeats = Math.max(0, endBeat - startBeat)
  if (durationBeats < METER_MAP_EPSILON) return 0

  return Math.ceil(durationBeats / getMeasureBeatLength(timeSignature) - METER_MAP_EPSILON)
}

export const getTimeSignatureAtBeat = (
  beat: number,
  defaultTimeSignature: TimeSignature,
  meterEvents: MeterEvent[] = []
): TimeSignature => {
  const safeBeat = clampNumber(beat)
  let activeTimeSignature = sanitizeTimeSignature(defaultTimeSignature)

  for (const event of getSortedMeterEvents(meterEvents)) {
    if (event.beat > safeBeat) break
    activeTimeSignature = event.timeSignature
  }

  return activeTimeSignature
}

export const beatToBarBeat = (
  beat: number,
  defaultTimeSignature: TimeSignature,
  meterEvents: MeterEvent[] = []
): TimePosition => {
  const safeBeat = clampNumber(beat)
  const sortedMeterEvents = getSortedMeterEvents(meterEvents).filter(
    (event) => event.beat <= safeBeat
  )
  let segmentStartBeat = 0
  let segmentStartBar = 1
  let segmentTimeSignature = sanitizeTimeSignature(defaultTimeSignature)

  for (const event of sortedMeterEvents) {
    segmentStartBar += getBarCountBetweenBeats(
      segmentStartBeat,
      event.beat,
      segmentTimeSignature
    )
    segmentStartBeat = event.beat
    segmentTimeSignature = event.timeSignature
  }

  const measureBeatLength = getMeasureBeatLength(segmentTimeSignature)
  const beatUnit = getTimeSignatureBeatUnit(segmentTimeSignature)
  const offsetBeats = Math.max(0, safeBeat - segmentStartBeat)
  const fullBars = Math.floor(offsetBeats / measureBeatLength)
  const remainingMeasureBeats = offsetBeats % measureBeatLength

  return {
    bars: segmentStartBar + fullBars,
    beats: Math.floor(remainingMeasureBeats / beatUnit),
    sixteenths: Math.floor((remainingMeasureBeats % beatUnit) / 0.25 + 1e-6),
  }
}

export const barBeatToBeat = (
  barBeat: TimePosition,
  defaultTimeSignature: TimeSignature,
  meterEvents: MeterEvent[] = []
): number => {
  const targetBar = Math.max(1, Math.floor(barBeat.bars))
  const sortedMeterEvents = getSortedMeterEvents(meterEvents)
  let segmentStartBeat = 0
  let segmentStartBar = 1
  let segmentTimeSignature = sanitizeTimeSignature(defaultTimeSignature)

  for (const event of sortedMeterEvents) {
    const eventStartBar =
      segmentStartBar +
      getBarCountBetweenBeats(segmentStartBeat, event.beat, segmentTimeSignature)

    if (eventStartBar > targetBar) break

    segmentStartBeat = event.beat
    segmentStartBar = eventStartBar
    segmentTimeSignature = event.timeSignature
  }

  const measureBeatLength = getMeasureBeatLength(segmentTimeSignature)
  const beatUnit = getTimeSignatureBeatUnit(segmentTimeSignature)

  return (
    segmentStartBeat +
    Math.max(0, targetBar - segmentStartBar) * measureBeatLength +
    Math.max(0, barBeat.beats) * beatUnit +
    Math.max(0, barBeat.sixteenths) / 4
  )
}

const isCloseToMeterMapInteger = (value: number): boolean =>
  Math.abs(value - Math.round(value)) < METER_MAP_EPSILON

const isCompoundDupleMeter = ([numerator, denominator]: TimeSignature): boolean =>
  denominator === 8 && numerator > 3 && numerator % 3 === 0

export const generateRulerTicksWithMeterMap = (
  startBeat: number,
  endBeat: number,
  defaultTimeSignature: TimeSignature,
  meterEvents: MeterEvent[] = [],
  resolution = 0.25
): MeterMapRulerTick[] => {
  const safeResolution = Number.isFinite(resolution) && resolution > 0 ? resolution : 0.25
  const firstTick = Math.floor(clampNumber(startBeat) / safeResolution) * safeResolution
  const lastTick = Math.max(firstTick, clampNumber(endBeat))
  const ticks: MeterMapRulerTick[] = []

  for (let beat = firstTick; beat <= lastTick + safeResolution; beat += safeResolution) {
    const roundedBeat = Math.round(beat * 1_000_000) / 1_000_000
    if (roundedBeat < startBeat - METER_MAP_EPSILON || roundedBeat > endBeat + safeResolution) {
      continue
    }

    const timeSignature = getTimeSignatureAtBeat(roundedBeat, defaultTimeSignature, meterEvents)
    const barBeat = beatToBarBeat(roundedBeat, defaultTimeSignature, meterEvents)
    const beatUnit = getTimeSignatureBeatUnit(timeSignature)
    const beatInBar = barBeat.beats * beatUnit + barBeat.sixteenths / 4
    const isBar = beatInBar < METER_MAP_EPSILON
    const isBeat = isCloseToMeterMapInteger(beatInBar / beatUnit)
    const compoundGroupLength = isCompoundDupleMeter(timeSignature) ? beatUnit * 3 : 0
    const isCompoundGrouping =
      compoundGroupLength > 0 &&
      beatInBar > METER_MAP_EPSILON &&
      beatInBar < getMeasureBeatLength(timeSignature) - METER_MAP_EPSILON &&
      isCloseToMeterMapInteger(beatInBar / compoundGroupLength)

    ticks.push({
      beat: roundedBeat,
      beatInBar,
      beatIndex: Math.round(beatInBar / beatUnit),
      bar: barBeat.bars,
      label: isBar ? String(barBeat.bars) : null,
      timeSignature,
      isCompoundGrouping,
      type: isBar ? 'bar' : isBeat ? 'beat' : 'subdivision',
    })
  }

  return ticks
}

export const timePositionToSeconds = (
  time: TimePosition,
  bpm: number,
  timeSignature: TimeSignature = [4, 4]
): number => {
  const beatsPerSecond = bpm / 60
  const totalBeats = timePositionToBeats(time, timeSignature)
  return totalBeats / beatsPerSecond
}

export const secondsToTimePosition = (
  seconds: number,
  bpm: number,
  timeSignature: TimeSignature = [4, 4]
): TimePosition => {
  const beatsPerSecond = bpm / 60
  const totalBeats = clampNumber(seconds) * beatsPerSecond
  return beatsToTimePosition(totalBeats, timeSignature)
}

export const getBpmAtBeat = (
  beat: number,
  globalBpm: number,
  tempoEvents: TempoEvent[] = []
): number => {
  const safeBeat = clampNumber(beat)
  let activeBpm = globalBpm

  for (const event of getSortedTempoEvents(tempoEvents)) {
    if (event.beat > safeBeat) break
    activeBpm = event.bpm
  }

  return activeBpm
}

export const beatToSecondsWithTempoMap = (
  beat: number,
  globalBpm: number,
  tempoEvents: TempoEvent[] = []
): number => {
  const targetBeat = clampNumber(beat)
  const sortedEvents = getSortedTempoEvents(tempoEvents).filter((event) => event.beat < targetBeat)
  let seconds = 0
  let segmentStartBeat = 0
  let segmentBpm = globalBpm

  for (const event of sortedEvents) {
    if (event.beat > segmentStartBeat) {
      seconds += ((event.beat - segmentStartBeat) / segmentBpm) * 60
      segmentStartBeat = event.beat
    }

    segmentBpm = event.bpm
  }

  if (targetBeat > segmentStartBeat) {
    seconds += ((targetBeat - segmentStartBeat) / segmentBpm) * 60
  }

  return seconds
}

export const secondsToBeatWithTempoMap = (
  seconds: number,
  globalBpm: number,
  tempoEvents: TempoEvent[] = []
): number => {
  const targetSeconds = clampNumber(seconds)
  const sortedEvents = getSortedTempoEvents(tempoEvents)
  let elapsedSeconds = 0
  let segmentStartBeat = 0
  let segmentBpm = globalBpm

  for (const event of sortedEvents) {
    const segmentBeatLength = Math.max(0, event.beat - segmentStartBeat)
    const segmentSeconds = (segmentBeatLength / segmentBpm) * 60

    if (targetSeconds <= elapsedSeconds + segmentSeconds) {
      return segmentStartBeat + ((targetSeconds - elapsedSeconds) * segmentBpm) / 60
    }

    elapsedSeconds += segmentSeconds
    segmentStartBeat = event.beat
    segmentBpm = event.bpm
  }

  return segmentStartBeat + ((targetSeconds - elapsedSeconds) * segmentBpm) / 60
}

export const durationTimePositionToBeats = (
  duration: TimePosition,
  timeSignature: TimeSignature
): number => {
  if (duration.bars <= 0) {
    return (
      duration.bars * getMeasureBeatLength(timeSignature) +
      duration.beats * getTimeSignatureBeatUnit(timeSignature) +
      duration.sixteenths / 4
    )
  }

  return timePositionToBeats(duration, timeSignature)
}

export const addTimePositions = (
  a: TimePosition,
  b: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): TimePosition =>
  beatsToTimePosition(
    timePositionToBeats(a, timeSignature) + durationTimePositionToBeats(b, timeSignature),
    timeSignature
  )

export const subtractTimePositions = (
  a: TimePosition,
  b: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): TimePosition => {
  const diffBeats = Math.max(
    0,
    timePositionToBeats(a, timeSignature) - timePositionToBeats(b, timeSignature)
  )

  return beatsToTimePosition(diffBeats, timeSignature)
}

export const isTimePositionAfter = (
  time: TimePosition,
  compareTo: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): boolean => {
  const timeTotal = timePositionToBeats(time, timeSignature)
  const compareTotal = timePositionToBeats(compareTo, timeSignature)
  return timeTotal > compareTotal
}

export const clipEndTime = (clip: Clip): TimePosition => {
  return addTimePositions(clip.startTime, clip.duration)
}

export const getClipLoopSourceDuration = (clip: Clip): TimePosition =>
  clip.loopSourceDuration ?? clip.duration

export const getClipLoopSourceDurationBeats = (
  clip: Clip,
  timeSignature: TimeSignature = [4, 4]
): number => durationTimePositionToBeats(getClipLoopSourceDuration(clip), timeSignature)

export const isClipLoopEnabled = (
  clip: Clip,
  timeSignature: TimeSignature = [4, 4]
): boolean => {
  const sourceDurationBeats = getClipLoopSourceDurationBeats(clip, timeSignature)
  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)

  return clip.isLooped === true && sourceDurationBeats > 0 && durationBeats > sourceDurationBeats
}

export const toggleClipLoop = (
  clip: Clip,
  timeSignature: TimeSignature = [4, 4]
): Clip => {
  if (clip.isLooped) {
    return {
      ...clip,
      isLooped: false,
      loopSourceDuration: undefined,
      loopEndTime: undefined,
    }
  }

  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  return {
    ...clip,
    isLooped: true,
    loopSourceDuration:
      durationBeats > 0 ? clip.duration : beatsToTimePosition(0.25, timeSignature),
    loopEndTime: clipEndTime(clip),
  }
}

export const moveClip = (clip: Clip, newStartTime: TimePosition): Clip => ({
  ...clip,
  startTime: clampTimePositionToTimelineStart(newStartTime),
})

export const resizeClip = (clip: Clip, newDuration: TimePosition): Clip => ({
  ...clip,
  duration: clampDurationTimePosition(newDuration),
})

export const getClipBeatRange = (
  clip: Clip,
  timeSignature: TimeSignature
): { startBeat: number; endBeat: number } => {
  const startBeat = timePositionToBeats(clip.startTime, timeSignature)
  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)

  return {
    startBeat,
    endBeat: startBeat + Math.max(0, durationBeats),
  }
}

export const normalizeTimeSelection = (
  selection: TimeSelection | null | undefined,
  timeSignature: TimeSignature
): { startBeat: number; endBeat: number } | null => {
  if (!selection) return null

  const startBeat = timePositionToBeats(selection.start, timeSignature)
  const endBeat = timePositionToBeats(selection.end, timeSignature)
  if (!Number.isFinite(startBeat) || !Number.isFinite(endBeat)) return null

  const normalizedStart = Math.max(0, Math.min(startBeat, endBeat))
  const normalizedEnd = Math.max(0, Math.max(startBeat, endBeat))
  if (normalizedEnd <= normalizedStart) return null

  return { startBeat: normalizedStart, endBeat: normalizedEnd }
}

export const setTimeSelectionInTimeline = (
  timeline: TimelineState,
  startBeat: number,
  endBeat: number
): TimelineState => {
  const normalizedStart = Math.max(0, Math.min(startBeat, endBeat))
  const normalizedEnd = Math.max(0, Math.max(startBeat, endBeat))

  if (normalizedEnd <= normalizedStart) {
    return { ...timeline, timeSelection: null }
  }

  return {
    ...timeline,
    timeSelection: {
      start: beatsToTimePosition(normalizedStart, timeline.timeSignature),
      end: beatsToTimePosition(normalizedEnd, timeline.timeSignature),
    },
  }
}

const createDuplicateId = (prefix: string): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Math.random().toString(36).slice(2)}`

const cloneMidiNotesForDuplicate = (notes: MidiNote[] | undefined): MidiNote[] | undefined =>
  notes?.map((note) => ({ ...note, id: createDuplicateId(note.id) }))

const trimMidiNotesToDuplicateRange = (
  notes: MidiNote[] | undefined,
  clipStartBeat: number,
  selectionStartBeat: number,
  selectionEndBeat: number,
  selectedClipStartBeat: number
): MidiNote[] | undefined => {
  if (!notes) return undefined

  return notes.flatMap((note) => {
    const absoluteStartBeat = clipStartBeat + note.startBeat
    const absoluteEndBeat = absoluteStartBeat + note.durationBeats
    const trimmedStartBeat = Math.max(absoluteStartBeat, selectionStartBeat)
    const trimmedEndBeat = Math.min(absoluteEndBeat, selectionEndBeat)
    if (trimmedEndBeat <= trimmedStartBeat) return []

    return [
      {
        ...note,
        id: createDuplicateId(note.id),
        startBeat: trimmedStartBeat - selectedClipStartBeat,
        durationBeats: trimmedEndBeat - trimmedStartBeat,
      },
    ]
  })
}

const duplicateClipForTimeSelection = (
  clip: Clip,
  range: { startBeat: number; endBeat: number },
  timeSignature: TimeSignature
): Clip | null => {
  const clipRange = getClipBeatRange(clip, timeSignature)
  if (!clipsOverlap(clipRange, range)) return null

  const selectedClipStartBeat = Math.max(clipRange.startBeat, range.startBeat)
  const selectedClipEndBeat = Math.min(clipRange.endBeat, range.endBeat)
  if (selectedClipEndBeat <= selectedClipStartBeat) return null

  const selectionDurationBeats = range.endBeat - range.startBeat
  const duplicateStartBeat = range.endBeat + selectedClipStartBeat - range.startBeat
  const duplicateDurationBeats = selectedClipEndBeat - selectedClipStartBeat

  return {
    ...clip,
    id: createDuplicateId(clip.id),
    startTime: beatsToTimePosition(duplicateStartBeat, timeSignature),
    duration: beatsToTimePosition(
      Math.min(duplicateDurationBeats, selectionDurationBeats),
      timeSignature
    ),
    notes:
      clip.type === 'midi'
        ? trimMidiNotesToDuplicateRange(
            clip.notes,
            clipRange.startBeat,
            range.startBeat,
            range.endBeat,
            selectedClipStartBeat
          )
        : cloneMidiNotesForDuplicate(clip.notes),
  }
}

export const duplicateTimeSelectionInTimeline = (
  timeline: TimelineState,
  selection: TimeSelection | null | undefined = timeline.timeSelection
): TimelineState => {
  const range = normalizeTimeSelection(selection, timeline.timeSignature)
  if (!range) return timeline

  return {
    ...timeline,
    tracks: timeline.tracks.map((track) => {
      const duplicatedClips = track.clips
        .map((clip) => duplicateClipForTimeSelection(clip, range, timeline.timeSignature))
        .filter((clip): clip is Clip => Boolean(clip))

      if (duplicatedClips.length === 0) return track

      return duplicatedClips.some((clip) => clip.type === 'midi')
        ? resolveMidiClipOverlap(track, duplicatedClips, timeline.timeSignature)
        : { ...track, clips: [...track.clips, ...duplicatedClips] }
    }),
  }
}

const trimClipForDeletedTime = (
  clip: Clip,
  range: { startBeat: number; endBeat: number },
  timeSignature: TimeSignature
): Clip[] => {
  const clipRange = getClipBeatRange(clip, timeSignature)
  const deleteDurationBeats = range.endBeat - range.startBeat

  if (clipRange.endBeat <= range.startBeat) return [clip]

  if (clipRange.startBeat >= range.endBeat) {
    return [
      {
        ...clip,
        startTime: beatsToTimePosition(clipRange.startBeat - deleteDurationBeats, timeSignature),
      },
    ]
  }

  if (!clipsOverlap(clipRange, range)) return [clip]

  const nextClips: Clip[] = []
  const leftEndBeat = Math.max(clipRange.startBeat, Math.min(range.startBeat, clipRange.endBeat))
  const rightStartBeat = Math.max(clipRange.startBeat, Math.min(range.endBeat, clipRange.endBeat))

  if (leftEndBeat > clipRange.startBeat) {
    nextClips.push({
      ...clip,
      duration: beatsToTimePosition(leftEndBeat - clipRange.startBeat, timeSignature),
      notes:
        clip.type === 'midi'
          ? trimMidiNotesToSegment(clip.notes, 0, leftEndBeat - clipRange.startBeat)
          : clip.notes,
    })
  }

  if (clipRange.endBeat > rightStartBeat) {
    const rightOffsetBeats = rightStartBeat - clipRange.startBeat
    nextClips.push({
      ...clip,
      id: nextClips.length > 0 ? createDuplicateId(`${clip.id}-right`) : clip.id,
      startTime: beatsToTimePosition(range.startBeat, timeSignature),
      duration: beatsToTimePosition(clipRange.endBeat - rightStartBeat, timeSignature),
      notes:
        clip.type === 'midi'
          ? trimMidiNotesToSegment(clip.notes, rightOffsetBeats, clipRange.endBeat - clipRange.startBeat)
          : clip.notes,
    })
  }

  return nextClips
}

export const deleteTimeSelectionInTimeline = (
  timeline: TimelineState,
  selection: TimeSelection | null | undefined = timeline.timeSelection
): TimelineState => {
  const range = normalizeTimeSelection(selection, timeline.timeSignature)
  if (!range) return timeline

  return {
    ...timeline,
    timeSelection: null,
    tracks: timeline.tracks.map((track) => ({
      ...track,
      clips: track.clips.flatMap((clip) =>
        trimClipForDeletedTime(clip, range, timeline.timeSignature)
      ),
    })),
    markers: (timeline.markers ?? []).map((marker) => {
      const markerBeat = markerPositionToBeats(marker, timeline.timeSignature)
      if (markerBeat < range.endBeat) return marker

      const nextBeat = markerBeat - (range.endBeat - range.startBeat)
      return {
        ...marker,
        time: beatsToTimePosition(nextBeat, timeline.timeSignature),
        beat: marker.beat === undefined ? undefined : nextBeat,
      }
    }),
  }
}

export const setLoopFromTimeSelection = (
  timeline: TimelineState,
  selection: TimeSelection | null | undefined = timeline.timeSelection
): TimelineState => {
  const range = normalizeTimeSelection(selection, timeline.timeSignature)
  if (!range) return timeline

  return {
    ...timeline,
    loopEnabled: true,
    loopStart: beatsToTimePosition(range.startBeat, timeline.timeSignature),
    loopEnd: beatsToTimePosition(range.endBeat, timeline.timeSignature),
  }
}

export const clipsOverlap = (
  first: { startBeat: number; endBeat: number },
  second: { startBeat: number; endBeat: number }
): boolean => first.startBeat < second.endBeat && second.startBeat < first.endBeat

const cloneMidiNoteForTrim = (
  note: MidiNote,
  segmentStartBeat: number,
  segmentEndBeat: number
): MidiNote | null => {
  const noteStartBeat = note.startBeat
  const noteEndBeat = note.startBeat + note.durationBeats
  const trimmedStartBeat = Math.max(noteStartBeat, segmentStartBeat)
  const trimmedEndBeat = Math.min(noteEndBeat, segmentEndBeat)

  if (trimmedEndBeat <= trimmedStartBeat) return null

  return {
    ...note,
    id:
      trimmedStartBeat === noteStartBeat && trimmedEndBeat === noteEndBeat
        ? note.id
        : `${note.id}-${trimmedStartBeat.toFixed(3)}-${trimmedEndBeat.toFixed(3)}`,
    startBeat: trimmedStartBeat - segmentStartBeat,
    durationBeats: trimmedEndBeat - trimmedStartBeat,
  }
}

const trimMidiNotesToSegment = (
  notes: MidiNote[] | undefined,
  segmentStartBeat: number,
  segmentEndBeat: number
): MidiNote[] =>
  (notes ?? []).flatMap((note) => {
    const trimmed = cloneMidiNoteForTrim(note, segmentStartBeat, segmentEndBeat)
    return trimmed ? [trimmed] : []
  })

export const trimClipAgainstRange = (
  clip: Clip,
  trimRange: { startBeat: number; endBeat: number },
  timeSignature: TimeSignature
): Clip[] => {
  if (clip.type !== 'midi') return [clip]
  if (trimRange.endBeat <= trimRange.startBeat) return [clip]

  const clipRange = getClipBeatRange(clip, timeSignature)
  if (!clipsOverlap(clipRange, trimRange)) return [clip]

  const leftStartBeat = clipRange.startBeat
  const leftEndBeat = Math.max(
    clipRange.startBeat,
    Math.min(trimRange.startBeat, clipRange.endBeat)
  )
  const rightStartBeat = Math.max(
    clipRange.startBeat,
    Math.min(trimRange.endBeat, clipRange.endBeat)
  )
  const rightEndBeat = clipRange.endBeat
  const nextClips: Clip[] = []

  if (leftEndBeat > leftStartBeat) {
    nextClips.push({
      ...clip,
      duration: beatsToTimePosition(leftEndBeat - leftStartBeat, timeSignature),
      notes: trimMidiNotesToSegment(clip.notes, 0, leftEndBeat - clipRange.startBeat),
    })
  }

  if (rightEndBeat > rightStartBeat) {
    const rightOffsetBeats = rightStartBeat - clipRange.startBeat
    nextClips.push({
      ...clip,
      id: nextClips.length > 0 ? `${clip.id}-right` : clip.id,
      startTime: beatsToTimePosition(rightStartBeat, timeSignature),
      duration: beatsToTimePosition(rightEndBeat - rightStartBeat, timeSignature),
      notes: trimMidiNotesToSegment(
        clip.notes,
        rightOffsetBeats,
        rightEndBeat - clipRange.startBeat
      ),
    })
  }

  return nextClips
}

export const resolveMidiClipOverlap = (
  track: Track,
  incomingClips: Clip | Clip[],
  timeSignature: TimeSignature
): Track => {
  const clipsToAdd = Array.isArray(incomingClips) ? incomingClips : [incomingClips]
  if (clipsToAdd.length === 0 || clipsToAdd.every((clip) => clip.type !== 'midi')) {
    return { ...track, clips: [...track.clips, ...clipsToAdd] }
  }

  const clips = clipsToAdd.reduce<Clip[]>((currentClips, incomingClip) => {
    if (incomingClip.type !== 'midi') return [...currentClips, incomingClip]

    const incomingRange = getClipBeatRange(incomingClip, timeSignature)
    const resolvedClips = currentClips.flatMap((clip) =>
      clip.type === 'midi' && clip.id !== incomingClip.id
        ? trimClipAgainstRange(clip, incomingRange, timeSignature)
        : [clip]
    )

    return [...resolvedClips, incomingClip]
  }, track.clips)

  return { ...track, clips }
}

export const splitClip = (clip: Clip, splitTime: TimePosition): [Clip, Clip] | null => {
  const clipEnd = clipEndTime(clip)

  if (!isTimePositionAfter(splitTime, clip.startTime) || !isTimePositionAfter(clipEnd, splitTime)) {
    return null
  }

  const leftDuration = subtractTimePositions(splitTime, clip.startTime)
  const rightStartTime = splitTime
  const rightDuration = subtractTimePositions(clipEnd, splitTime)

  const leftClip: Clip = {
    ...clip,
    id: `${clip.id}-left`,
    duration: leftDuration,
  }

  const rightClip: Clip = {
    ...clip,
    id: `${clip.id}-right`,
    startTime: rightStartTime,
    duration: rightDuration,
  }

  return [leftClip, rightClip]
}

export const moveClipInTrack = (
  track: Track,
  clipId: string,
  newStartTime: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): Track => {
  const clip = track.clips.find((item) => item.id === clipId)
  if (!clip) return track

  const movedClip = moveClip(clip, newStartTime)
  if (movedClip.type !== 'midi') {
    return {
      ...track,
      clips: track.clips.map((item) => (item.id === clipId ? movedClip : item)),
    }
  }

  return resolveMidiClipOverlap(
    { ...track, clips: track.clips.filter((item) => item.id !== clipId) },
    movedClip,
    timeSignature
  )
}

export const moveClipToTrack = (
  timeline: TimelineState,
  clipId: string,
  newStartTime: TimePosition,
  targetTrackIndex: number
): TimelineState => {
  const sourceTrackIndex = timeline.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId))
  if (
    sourceTrackIndex === -1 ||
    targetTrackIndex < 0 ||
    targetTrackIndex >= timeline.tracks.length
  ) {
    return timeline
  }

  const clip = timeline.tracks[sourceTrackIndex].clips.find((c) => c.id === clipId)
  if (!clip) return timeline

  const updatedClip = moveClip(clip, newStartTime)

  return {
    ...timeline,
    tracks: timeline.tracks.map((track, index) => {
      if (index === sourceTrackIndex) {
        return { ...track, clips: track.clips.filter((c) => c.id !== clipId) }
      }
      if (index === targetTrackIndex) {
        return updatedClip.type === 'midi'
          ? resolveMidiClipOverlap(track, updatedClip, timeline.timeSignature)
          : { ...track, clips: [...track.clips, updatedClip] }
      }
      return track
    }),
  }
}

export const resizeClipInTrack = (
  track: Track,
  clipId: string,
  newDuration: TimePosition,
  timeSignature: TimeSignature = [4, 4]
): Track => {
  const clip = track.clips.find((item) => item.id === clipId)
  if (!clip) return track

  const resizedClip = resizeClip(clip, newDuration)
  if (resizedClip.type !== 'midi') {
    return {
      ...track,
      clips: track.clips.map((item) => (item.id === clipId ? resizedClip : item)),
    }
  }

  return resolveMidiClipOverlap(
    { ...track, clips: track.clips.filter((item) => item.id !== clipId) },
    resizedClip,
    timeSignature
  )
}

export const splitClipInTrack = (
  track: Track,
  clipId: string,
  splitTime: TimePosition
): Track | null => {
  const clip = track.clips.find((c) => c.id === clipId)
  if (!clip) return null

  const splitResult = splitClip(clip, splitTime)
  if (!splitResult) return null

  const [leftClip, rightClip] = splitResult

  return {
    ...track,
    clips: track.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c])),
  }
}

export const addClipToTrack = (
  track: Track,
  clip: Clip,
  timeSignature: TimeSignature = [4, 4]
): Track =>
  clip.type === 'midi'
    ? resolveMidiClipOverlap(track, clip, timeSignature)
    : { ...track, clips: [...track.clips, clip] }

export const removeClipFromTrack = (track: Track, clipId: string): Track => ({
  ...track,
  clips: track.clips.filter((c) => c.id !== clipId),
})

const updateMidiClipInTimeline = (
  timeline: TimelineState,
  clipId: string,
  updater: (clip: Clip) => Clip
): TimelineState => {
  let changed = false

  const tracks = timeline.tracks.map((track) => {
    let trackChanged = false
    const clips = track.clips.map((clip) => {
      if (clip.id !== clipId || clip.type !== 'midi') return clip

      const updatedClip = updater(clip)
      if (updatedClip === clip) return clip

      trackChanged = true
      changed = true
      return updatedClip
    })

    return trackChanged ? { ...track, clips } : track
  })

  return changed ? { ...timeline, tracks } : timeline
}

export const addMidiNoteToClip = (
  timeline: TimelineState,
  clipId: string,
  note: MidiNote
): TimelineState =>
  updateMidiClipInTimeline(timeline, clipId, (clip) => ({
    ...clip,
    notes: [...(clip.notes ?? []), note],
  }))

export const updateMidiNoteInClip = (
  timeline: TimelineState,
  clipId: string,
  noteId: string,
  patch: Partial<MidiNote>
): TimelineState =>
  updateMidiClipInTimeline(timeline, clipId, (clip) => {
    if (!(clip.notes ?? []).some((note) => note.id === noteId)) return clip

    return {
      ...clip,
      notes: (clip.notes ?? []).map((note) => (note.id === noteId ? { ...note, ...patch } : note)),
    }
  })

export const removeMidiNoteFromClip = (
  timeline: TimelineState,
  clipId: string,
  noteId: string
): TimelineState =>
  updateMidiClipInTimeline(timeline, clipId, (clip) => {
    if (!(clip.notes ?? []).some((note) => note.id === noteId)) return clip

    return {
      ...clip,
      notes: (clip.notes ?? []).filter((note) => note.id !== noteId),
    }
  })

export const addTrackToTimeline = (timeline: TimelineState, track: Track): TimelineState => ({
  ...timeline,
  tracks: [...timeline.tracks, track],
})

export const updateTrackInTimeline = (
  timeline: TimelineState,
  trackId: string,
  updater: (track: Track) => Track
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => (track.id === trackId ? updater(track) : track)),
})

export const toggleTrackArmInTimeline = (
  timeline: TimelineState,
  trackId: string
): TimelineState => {
  return {
    ...timeline,
    tracks: timeline.tracks.map((track) => ({
      ...track,
      isArmed: track.id === trackId ? !track.isArmed : false,
    })),
  }
}

export const removeTrackFromTimeline = (
  timeline: TimelineState,
  trackId: string
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.filter((track) => track.id !== trackId),
})

export const reorderTrackInTimeline = (
  timeline: TimelineState,
  sourceTrackId: string,
  targetIndex: number
): TimelineState => {
  const sourceIndex = timeline.tracks.findIndex((track) => track.id === sourceTrackId)
  if (sourceIndex < 0) return timeline

  const tracks = [...timeline.tracks]
  const [movedTrack] = tracks.splice(sourceIndex, 1)
  const nextIndex = Math.max(0, Math.min(tracks.length, targetIndex))
  tracks.splice(nextIndex, 0, movedTrack)

  if (tracks.every((track, index) => track.id === timeline.tracks[index]?.id)) {
    return timeline
  }

  return {
    ...timeline,
    tracks,
  }
}

export const markerPositionToBeats = (
  marker: TimelineMarker,
  timeSignature: TimeSignature
): number => {
  if (Number.isFinite(marker.beat)) return Math.max(0, marker.beat ?? 0)
  return timePositionToBeats(marker.time, timeSignature)
}

export const addMarkerToTimeline = (
  timeline: TimelineState,
  marker: TimelineMarker
): TimelineState => ({
  ...timeline,
  markers: [...(timeline.markers ?? []), marker].sort(
    (a, b) => markerPositionToBeats(a, timeline.timeSignature) - markerPositionToBeats(b, timeline.timeSignature)
  ),
})

export const updateMarkerInTimeline = (
  timeline: TimelineState,
  markerId: string,
  updater: (marker: TimelineMarker, index: number) => TimelineMarker
): TimelineState => {
  const markerIndex = (timeline.markers ?? []).findIndex((marker) => marker.id === markerId)
  if (markerIndex < 0) return timeline

  return {
    ...timeline,
    markers: (timeline.markers ?? [])
      .map((marker, index) => (marker.id === markerId ? updater(marker, index) : marker))
      .sort(
        (a, b) =>
          markerPositionToBeats(a, timeline.timeSignature) -
          markerPositionToBeats(b, timeline.timeSignature)
      ),
  }
}

export const removeMarkerFromTimeline = (
  timeline: TimelineState,
  markerId: string
): TimelineState => ({
  ...timeline,
  markers: (timeline.markers ?? []).filter((marker) => marker.id !== markerId),
})

export const setCurrentTime = (timeline: TimelineState, time: TimePosition): TimelineState => ({
  ...timeline,
  currentTime: clampTimePositionToTimelineStart(time, timeline.timeSignature),
})

export const setBpm = (timeline: TimelineState, bpm: number): TimelineState => ({
  ...timeline,
  bpm: Math.max(20, Math.min(300, bpm)),
})

export const setTimeSignature = (
  timeline: TimelineState,
  timeSignature: TimeSignature
): TimelineState => ({
  ...timeline,
  timeSignature: sanitizeTimeSignature(timeSignature),
})
