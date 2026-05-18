import type { TimePosition, Clip, Track, TimelineState, MidiNote } from './types'
import { createTimePosition } from './types'

const clampNumber = (value: number, min = 0): number => {
  if (!Number.isFinite(value) || Number.isNaN(value)) {
    return min
  }

  return Math.max(min, value)
}

export const clampTimePositionToTimelineStart = (
  time: TimePosition,
  timeSignature: [number, number] = [4, 4]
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

export const timePositionToBeats = (
  time: TimePosition,
  timeSignature: [number, number]
): number => {
  const beatsPerBar = timeSignature[0]
  return (time.bars - 1) * beatsPerBar + time.beats + time.sixteenths / 4
}

export const beatsToTimePosition = (
  beats: number,
  timeSignature: [number, number]
): TimePosition => {
  const beatsPerBar = timeSignature[0]
  const safeBeats = clampNumber(beats)
  const fullBars = Math.floor(safeBeats / beatsPerBar) + 1
  const remainingBeats = Math.floor(safeBeats % beatsPerBar)
  const sixteenths = Math.floor((safeBeats % 1) * 4)

  return {
    bars: fullBars,
    beats: remainingBeats,
    sixteenths,
  }
}

export const timePositionToSeconds = (time: TimePosition, bpm: number): number => {
  const beatsPerSecond = bpm / 60
  const totalBeats = (time.bars - 1) * 4 + time.beats + time.sixteenths / 4
  return totalBeats / beatsPerSecond
}

export const secondsToTimePosition = (seconds: number, bpm: number): TimePosition => {
  const beatsPerSecond = bpm / 60
  const totalBeats = clampNumber(seconds) * beatsPerSecond
  return beatsToTimePosition(totalBeats, [4, 4])
}

export const addTimePositions = (a: TimePosition, b: TimePosition): TimePosition => {
  const totalSixteenths = a.sixteenths + b.sixteenths
  const newSixteenths = totalSixteenths % 4
  const carryBeats = Math.floor(totalSixteenths / 4)

  const totalBeats = a.beats + b.beats + carryBeats
  const newBeats = totalBeats % 4
  const carryBars = Math.floor(totalBeats / 4)

  return {
    bars: a.bars + b.bars + carryBars,
    beats: newBeats,
    sixteenths: newSixteenths,
  }
}

export const subtractTimePositions = (a: TimePosition, b: TimePosition): TimePosition => {
  const aTotalSixteenths = (a.bars - 1) * 16 + a.beats * 4 + a.sixteenths
  const bTotalSixteenths = (b.bars - 1) * 16 + b.beats * 4 + b.sixteenths
  const diffSixteenths = Math.max(0, aTotalSixteenths - bTotalSixteenths)

  return beatsToTimePosition(diffSixteenths / 4, [4, 4])
}

export const isTimePositionAfter = (time: TimePosition, compareTo: TimePosition): boolean => {
  const timeTotal = timePositionToBeats(time, [4, 4])
  const compareTotal = timePositionToBeats(compareTo, [4, 4])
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
  const targetTrack = timeline.tracks.find((track) => track.id === trackId)
  if (targetTrack?.type === 'midi') return timeline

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
