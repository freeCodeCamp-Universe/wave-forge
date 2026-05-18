import type { TimelineState, TimePosition, Clip, MidiNote } from '../timeline/types'
import { timePositionToBeats } from '../timeline/operations'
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
  pitch: number
  velocity: number
  absoluteBeat: number
  transportTimeSeconds: number
  durationSeconds: number
}

export const timelineToScheduledClips = (timeline: TimelineState): ScheduledClip[] => {
  const clips: ScheduledClip[] = []

  timeline.tracks.forEach((track, trackIndex) => {
    track.clips.forEach((clip) => {
      const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
      const durationBeats = timePositionToBeats(clip.duration, timeline.timeSignature)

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

export const midiClipToScheduledNotes = (
  clip: Clip,
  playheadPosition: TimePosition,
  bpm: number,
  timeSignature: [number, number]
): ScheduledMidiNote[] => {
  if (clip.type !== 'midi') return []

  const clipStartBeat = timePositionToBeats(clip.startTime, timeSignature)
  const playheadBeat = timePositionToBeats(playheadPosition, timeSignature)

  return (clip.notes ?? [])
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
    .filter((scheduledNote) => scheduledNote.absoluteBeat >= playheadBeat)
    .sort((a, b) => a.absoluteBeat - b.absoluteBeat)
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
  const beatsPerBar = timeSignature[0]
  const bars = Math.floor(beats / beatsPerBar) + 1
  const remainingBeats = Math.floor(beats % beatsPerBar)

  return { bars, beats: remainingBeats, sixteenths: 0 }
}
