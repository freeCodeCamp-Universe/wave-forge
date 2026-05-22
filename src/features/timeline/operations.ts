import type { TimePosition, Clip, Track, TimelineState, MidiNote } from './types'
import { createTimePosition } from './types'

export type TimeSignature = [number, number]

export const SUPPORTED_TIME_SIGNATURE_DENOMINATORS = [2, 4, 8, 16] as const

const clampNumber = (value: number, min = 0): number => {
  if (!Number.isFinite(value) || Number.isNaN(value)) {
    return min
  }

  return Math.max(min, value)
}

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

export const moveClip = (clip: Clip, newStartTime: TimePosition): Clip => ({
  ...clip,
  startTime: clampTimePositionToTimelineStart(newStartTime),
})

export const resizeClip = (clip: Clip, newDuration: TimePosition): Clip => ({
  ...clip,
  duration: clampDurationTimePosition(newDuration),
})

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
  newStartTime: TimePosition
): Track => ({
  ...track,
  clips: track.clips.map((clip) => (clip.id === clipId ? moveClip(clip, newStartTime) : clip)),
})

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
        return { ...track, clips: [...track.clips, updatedClip] }
      }
      return track
    }),
  }
}

export const resizeClipInTrack = (
  track: Track,
  clipId: string,
  newDuration: TimePosition
): Track => ({
  ...track,
  clips: track.clips.map((clip) => (clip.id === clipId ? resizeClip(clip, newDuration) : clip)),
})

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

export const addClipToTrack = (track: Track, clip: Clip): Track => ({
  ...track,
  clips: [...track.clips, clip],
})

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
