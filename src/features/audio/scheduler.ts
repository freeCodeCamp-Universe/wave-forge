import type { TimelineState, TimePosition, Clip, MidiNote } from '../timeline/types'
import {
  beatsToTimePosition as timelineBeatsToTimePosition,
  durationTimePositionToBeats,
  getClipLoopSourceDurationBeats,
  isClipLoopEnabled,
  timePositionToBeats,
} from '../timeline/operations'
import { clipHasPlayableContent } from '../timeline/playbackEligibility'

export interface AudioSchedulerConfig {
  bpm: number
  timeSignature: [number, number]
}

export interface ScheduledClip {
  clipId: string
  clip: Clip
  trackIndex: number
  startBeat: number
  durationBeats: number
}

export interface ScheduledMidiNote {
  clipId: string
  note: MidiNote
  repeatIndex?: number
  pitch: number
  velocity: number
  absoluteBeat: number
  transportTimeSeconds: number
  durationSeconds: number
}

export interface ScheduledAudioSegment {
  clipId: string
  repeatIndex: number
  transportStartSeconds: number
  offsetSeconds: number
  durationSeconds: number
}

export interface LoopRegion {
  startBeat: number
  endBeat: number
  startSeconds: number
  endSeconds: number
}

export interface MidiScheduleOptions {
  loopStartBeat?: number
  loopEndBeat?: number
  probabilityRandom?: (note: MidiNote, clip: Clip) => number
}

export const getMidiNoteProbabilityValue = (probability: MidiNote['probability']): number => {
  if (!Number.isFinite(probability)) return 100
  return Math.max(0, Math.min(100, Math.round(probability ?? 100)))
}

const createDeterministicProbabilityValue = (note: MidiNote, clip: Clip): number => {
  const source = `${clip.id}:${note.id}:${note.pitch}:${note.startBeat}:${note.durationBeats}`
  let hash = 2166136261

  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return (hash >>> 0) / 0xffffffff
}

export const shouldScheduleMidiNote = (
  note: MidiNote,
  clip: Clip,
  probabilityRandom: MidiScheduleOptions['probabilityRandom'] = createDeterministicProbabilityValue
): boolean => {
  const probability = getMidiNoteProbabilityValue(note.probability)
  if (probability >= 100) return true
  if (probability <= 0) return false

  return probabilityRandom(note, clip) < probability / 100
}

export const timelineToScheduledClips = (timeline: TimelineState): ScheduledClip[] => {
  const clips: ScheduledClip[] = []

  timeline.tracks.forEach((track, trackIndex) => {
    track.clips.forEach((clip) => {
      if (clip.hidden || clip.muted) return

      const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
      const durationBeats = durationTimePositionToBeats(clip.duration, timeline.timeSignature)

      clips.push({
        clipId: clip.id,
        clip,
        trackIndex,
        startBeat,
        durationBeats,
      })
    })
  })

  return clips.sort((a, b) => a.startBeat - b.startBeat)
}

export const beatsToSeconds = (beats: number, bpm: number): number => {
  return (beats / bpm) * 60
}

export const getTimelineEndSeconds = (timeline: TimelineState): number => {
  const playableClips = timelineToScheduledClips(timeline).filter((scheduledClip) =>
    clipHasPlayableContent(scheduledClip.clip)
  )

  if (playableClips.length === 0) return 0

  const endBeat = Math.max(
    ...playableClips.map((scheduledClip) => scheduledClip.startBeat + scheduledClip.durationBeats)
  )

  return beatsToSeconds(endBeat, timeline.bpm)
}

export const getLoopRegion = (timeline: TimelineState): LoopRegion | null => {
  if (!timeline.loopEnabled) return null

  const startBeat = timePositionToBeats(timeline.loopStart, timeline.timeSignature)
  const endBeat = timePositionToBeats(timeline.loopEnd, timeline.timeSignature)

  if (!Number.isFinite(startBeat) || !Number.isFinite(endBeat) || endBeat <= startBeat) {
    return null
  }

  return {
    startBeat,
    endBeat,
    startSeconds: beatsToSeconds(startBeat, timeline.bpm),
    endSeconds: beatsToSeconds(endBeat, timeline.bpm),
  }
}

export const wrapTransportSecondsForLoop = (
  transportSeconds: number,
  timeline: TimelineState
): number => {
  const loopRegion = getLoopRegion(timeline)
  if (!loopRegion) return Math.max(0, transportSeconds)

  if (transportSeconds >= loopRegion.endSeconds) {
    return loopRegion.startSeconds
  }

  if (transportSeconds < loopRegion.startSeconds) {
    return loopRegion.startSeconds
  }

  return Math.max(0, transportSeconds)
}

export const midiClipToScheduledNotes = (
  clip: Clip,
  playheadPosition: TimePosition,
  bpm: number,
  timeSignature: [number, number],
  options: MidiScheduleOptions = {}
): ScheduledMidiNote[] => {
  if (clip.type !== 'midi') return []

  const clipStartBeat = timePositionToBeats(clip.startTime, timeSignature)
  const clipDurationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  const clipLoopEnabled = isClipLoopEnabled(clip, timeSignature)
  const clipEndBeat = clipStartBeat + clipDurationBeats
  const sourceDurationBeats = clipLoopEnabled
    ? getClipLoopSourceDurationBeats(clip, timeSignature)
    : clipDurationBeats
  const playheadBeat = timePositionToBeats(playheadPosition, timeSignature)
  const effectiveStartBeat = Math.max(playheadBeat, options.loopStartBeat ?? playheadBeat)
  const effectiveEndBeat = clipLoopEnabled
    ? Math.min(options.loopEndBeat ?? Number.POSITIVE_INFINITY, clipEndBeat)
    : (options.loopEndBeat ?? Number.POSITIVE_INFINITY)

  if (!clipLoopEnabled) {
    return (clip.notes ?? [])
      .filter((note) => shouldScheduleMidiNote(note, clip, options.probabilityRandom))
      .map((note) => {
        const absoluteBeat = clipStartBeat + note.startBeat
        return {
          clipId: clip.id,
          note,
          pitch: note.pitch,
          velocity: note.velocity,
          absoluteBeat,
          transportTimeSeconds: beatsToSeconds(absoluteBeat, bpm),
          durationSeconds: beatsToSeconds(note.durationBeats, bpm),
        }
      })
      .filter(
        (scheduledNote) =>
          scheduledNote.absoluteBeat >= effectiveStartBeat &&
          scheduledNote.absoluteBeat < effectiveEndBeat
      )
      .sort((a, b) => a.absoluteBeat - b.absoluteBeat)
  }

  if (clipDurationBeats <= 0 || effectiveEndBeat <= effectiveStartBeat || sourceDurationBeats <= 0) {
    return []
  }

  const scheduledNotes: ScheduledMidiNote[] = []
  const sourceNotes = (clip.notes ?? []).filter(
    (note) =>
      note.startBeat >= 0 &&
      note.startBeat < sourceDurationBeats &&
      note.durationBeats > 0 &&
      shouldScheduleMidiNote(note, clip, options.probabilityRandom)
  )
  const repeatCount = Math.ceil(clipDurationBeats / sourceDurationBeats)

  for (let repeatIndex = 0; repeatIndex < repeatCount; repeatIndex += 1) {
    const repeatOffsetBeats = repeatIndex * sourceDurationBeats
    const repeatStartBeat = clipStartBeat + repeatOffsetBeats
    const repeatEndBeat = Math.min(repeatStartBeat + sourceDurationBeats, clipEndBeat)

    for (const note of sourceNotes) {
      const absoluteBeat = repeatStartBeat + note.startBeat
      if (absoluteBeat < effectiveStartBeat || absoluteBeat >= effectiveEndBeat) continue
      if (absoluteBeat >= repeatEndBeat) continue

      const durationBeats = Math.max(
        0,
        Math.min(note.durationBeats, repeatEndBeat - absoluteBeat, clipEndBeat - absoluteBeat)
      )
      if (durationBeats <= 0) continue

      scheduledNotes.push({
        clipId: clip.id,
        note,
        repeatIndex,
        pitch: note.pitch,
        velocity: note.velocity,
        absoluteBeat,
        transportTimeSeconds: beatsToSeconds(absoluteBeat, bpm),
        durationSeconds: beatsToSeconds(durationBeats, bpm),
      })
    }
  }

  return scheduledNotes.sort((a, b) => a.absoluteBeat - b.absoluteBeat)
}

export const audioClipToScheduledSegments = (
  clip: Clip,
  playheadSeconds: number,
  bpm: number,
  timeSignature: [number, number],
  scheduleEndSeconds?: number,
  sourceDurationLimitSeconds = Number.POSITIVE_INFINITY
): ScheduledAudioSegment[] => {
  const clipStartBeat = timePositionToBeats(clip.startTime, timeSignature)
  const clipDurationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  const sourceDurationBeats = isClipLoopEnabled(clip, timeSignature)
    ? getClipLoopSourceDurationBeats(clip, timeSignature)
    : clipDurationBeats

  if (clipDurationBeats <= 0 || sourceDurationBeats <= 0) return []

  const clipStartSeconds = beatsToSeconds(clipStartBeat, bpm)
  const clipDurationSeconds = beatsToSeconds(clipDurationBeats, bpm)
  const sourceDurationSeconds = Math.min(
    beatsToSeconds(sourceDurationBeats, bpm),
    sourceDurationLimitSeconds
  )
  if (sourceDurationSeconds <= 0) return []

  const clipEndSeconds = clipStartSeconds + clipDurationSeconds
  const effectiveEndSeconds =
    scheduleEndSeconds === undefined ? clipEndSeconds : Math.min(clipEndSeconds, scheduleEndSeconds)
  if (effectiveEndSeconds <= playheadSeconds || effectiveEndSeconds <= clipStartSeconds) return []

  const repeatCount = isClipLoopEnabled(clip, timeSignature)
    ? Math.ceil(clipDurationSeconds / sourceDurationSeconds)
    : 1
  const segments: ScheduledAudioSegment[] = []

  for (let repeatIndex = 0; repeatIndex < repeatCount; repeatIndex += 1) {
    const segmentStartSeconds = clipStartSeconds + repeatIndex * sourceDurationSeconds
    const segmentEndSeconds = Math.min(
      segmentStartSeconds + sourceDurationSeconds,
      clipEndSeconds,
      effectiveEndSeconds
    )
    const scheduledStartSeconds = Math.max(segmentStartSeconds, playheadSeconds)
    const durationSeconds = Math.max(0, segmentEndSeconds - scheduledStartSeconds)
    if (durationSeconds <= 0) continue

    segments.push({
      clipId: clip.id,
      repeatIndex,
      transportStartSeconds: scheduledStartSeconds,
      offsetSeconds: Math.max(0, scheduledStartSeconds - segmentStartSeconds),
      durationSeconds,
    })
  }

  return segments
}

export const timePositionToSeconds = (
  time: TimePosition,
  bpm: number,
  timeSignature: [number, number]
): number => {
  const beats = timePositionToBeats(time, timeSignature)
  return beatsToSeconds(beats, bpm)
}

export interface ScheduleResult {
  eventIds: string[]
  duration: number
}

export interface AudioEngineLike {
  scheduleEvent: (event: {
    time: number
    type: 'note' | 'control'
    payload: Record<string, unknown>
  }) => string
  cancelScheduledEvents: () => void
  setBpm: (bpm: number) => void
  getBpm: () => number
}

export const scheduleTimeline = async (
  engine: AudioEngineLike,
  timeline: TimelineState,
  startPosition: TimePosition,
  onClipSchedule?: (clipId: string, time: number) => void
): Promise<ScheduleResult> => {
  const currentBpm = engine.getBpm()
  if (currentBpm !== timeline.bpm) {
    engine.setBpm(timeline.bpm)
  }

  engine.cancelScheduledEvents()

  const clips = timelineToScheduledClips(timeline)
  const startBeat = timePositionToBeats(startPosition, timeline.timeSignature)
  const eventIds: string[] = []

  for (const scheduledClip of clips) {
    const relativeStartBeat = scheduledClip.startBeat - startBeat

    if (relativeStartBeat < 0) continue

    const startTimeSeconds = beatsToSeconds(relativeStartBeat, timeline.bpm)

    if (onClipSchedule) {
      onClipSchedule(scheduledClip.clipId, startTimeSeconds)
    }

    if (scheduledClip.clip.audioBufferId) {
      const id = engine.scheduleEvent({
        time: startTimeSeconds,
        type: 'note',
        payload: {
          frequency: 440,
          duration: scheduledClip.durationBeats / timeline.bpm,
        },
      })
      eventIds.push(id)
    } else {
      const id = engine.scheduleEvent({
        time: startTimeSeconds,
        type: 'control',
        payload: {
          parameter: 'clip_start',
          value: scheduledClip.startBeat,
        },
      })
      eventIds.push(id)
    }
  }

  const maxBeat =
    clips.length > 0 ? Math.max(...clips.map((c) => c.startBeat + c.durationBeats)) : startBeat
  const duration = beatsToSeconds(maxBeat - startBeat, timeline.bpm)

  return { eventIds, duration }
}

export const getPlayheadPosition = (
  transportSeconds: number,
  bpm: number,
  timeSignature: [number, number]
): TimePosition => {
  const beats = (transportSeconds * bpm) / 60
  return beatsToTimePosition(beats, timeSignature)
}

export const beatsToTimePosition = (
  beats: number,
  timeSignature: [number, number]
): TimePosition => {
  return timelineBeatsToTimePosition(beats, timeSignature)
}
