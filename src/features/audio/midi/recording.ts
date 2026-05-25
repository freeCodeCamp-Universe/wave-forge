import {
  beatsToTimePosition,
  durationTimePositionToBeats,
  resolveMidiClipOverlap,
  timePositionToBeats,
} from '../../timeline/operations'
import { createMidiClip, type MidiNote, type TimelineState } from '../../timeline/types'

export interface ActiveMidiRecordingNote {
  id: string
  pitch: number
  velocity: number
  startBeat: number
}

export interface MidiRecordingSession {
  trackId: string
  clipId: string
  recordStartBeat: number
  clipStartBeat: number
  activeNotesByPitch: Map<number, ActiveMidiRecordingNote[]>
}

export interface MidiRecordingResult {
  timeline: TimelineState
  session: MidiRecordingSession
}

const MIN_RECORDED_NOTE_DURATION_BEATS = 0.01
const MIN_RECORDING_CLIP_DURATION_BEATS = 0.05

const secondsToBeats = (seconds: number, bpm: number): number => Math.max(0, seconds) * (bpm / 60)

const createNoteId = (): string => crypto.randomUUID()

const getClipEndBeat = (
  clip: TimelineState['tracks'][number]['clips'][number],
  timeSignature: [number, number]
): number => {
  const startBeat = timePositionToBeats(clip.startTime, timeSignature)
  return startBeat + durationTimePositionToBeats(clip.duration, timeSignature)
}

const getRecordingClipDurationBeats = (notes: MidiNote[]): number => {
  const noteEndBeat = notes.reduce(
    (endBeat, note) => Math.max(endBeat, note.startBeat + note.durationBeats),
    0
  )

  return Math.max(MIN_RECORDING_CLIP_DURATION_BEATS, noteEndBeat)
}

const updateMidiClip = (
  timeline: TimelineState,
  clipId: string,
  updater: (notes: MidiNote[]) => MidiNote[]
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => {
    let updatedClip: TimelineState['tracks'][number]['clips'][number] | null = null
    const clips = track.clips.map((clip) => {
      if (clip.id !== clipId || clip.type !== 'midi') return clip

      const notes = updater(clip.notes ?? [])
      updatedClip = {
        ...clip,
        notes,
        duration: beatsToTimePosition(getRecordingClipDurationBeats(notes), timeline.timeSignature),
      }
      return updatedClip
    })

    return updatedClip
      ? resolveMidiClipOverlap(
          { ...track, clips: clips.filter((clip) => clip.id !== clipId) },
          updatedClip,
          timeline.timeSignature
        )
      : track
  }),
})

export const beginMidiRecordingSession = (
  timeline: TimelineState,
  trackId: string,
  startSeconds: number,
  bpm: number
): MidiRecordingResult | null => {
  const track = timeline.tracks.find((item) => item.id === trackId && item.type === 'midi')
  if (!track) return null

  const recordStartBeat = secondsToBeats(startSeconds, bpm)
  const existingClip = track.clips.find((clip) => {
    if (clip.type !== 'midi') return false

    const clipStartBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
    const clipEndBeat = getClipEndBeat(clip, timeline.timeSignature)
    return recordStartBeat >= clipStartBeat && recordStartBeat <= clipEndBeat
  })

  if (existingClip) {
    return {
      timeline,
      session: {
        trackId,
        clipId: existingClip.id,
        recordStartBeat,
        clipStartBeat: timePositionToBeats(existingClip.startTime, timeline.timeSignature),
        activeNotesByPitch: new Map(),
      },
    }
  }

  const clipId = crypto.randomUUID()
  const clip = createMidiClip(
    clipId,
    'MIDI Recording',
    beatsToTimePosition(recordStartBeat, timeline.timeSignature),
    beatsToTimePosition(MIN_RECORDING_CLIP_DURATION_BEATS, timeline.timeSignature),
    '#dbb8ff',
    []
  )

  return {
    timeline: {
      ...timeline,
      tracks: timeline.tracks.map((item) =>
        item.id === trackId ? resolveMidiClipOverlap(item, clip, timeline.timeSignature) : item
      ),
    },
    session: {
      trackId,
      clipId,
      recordStartBeat,
      clipStartBeat: recordStartBeat,
      activeNotesByPitch: new Map(),
    },
  }
}

export const recordMidiNoteOn = (
  timeline: TimelineState,
  session: MidiRecordingSession,
  pitch: number,
  velocity: number,
  elapsedSeconds: number,
  bpm: number
): MidiRecordingResult => {
  const startBeat =
    session.recordStartBeat + secondsToBeats(elapsedSeconds, bpm) - session.clipStartBeat
  const note: MidiNote = {
    id: createNoteId(),
    pitch,
    velocity,
    startBeat,
    durationBeats: MIN_RECORDED_NOTE_DURATION_BEATS,
  }
  const activeNote: ActiveMidiRecordingNote = {
    id: note.id,
    pitch,
    velocity,
    startBeat,
  }
  const activeNotesForPitch = session.activeNotesByPitch.get(pitch) ?? []
  const activeNotesByPitch = new Map(session.activeNotesByPitch)
  activeNotesByPitch.set(pitch, [...activeNotesForPitch, activeNote])

  return {
    timeline: updateMidiClip(timeline, session.clipId, (notes) => [...notes, note]),
    session: { ...session, activeNotesByPitch },
  }
}

export const recordMidiNoteOff = (
  timeline: TimelineState,
  session: MidiRecordingSession,
  pitch: number,
  elapsedSeconds: number,
  bpm: number
): MidiRecordingResult => {
  const activeNotesForPitch = session.activeNotesByPitch.get(pitch) ?? []
  const activeNote = activeNotesForPitch[activeNotesForPitch.length - 1]
  if (!activeNote) return { timeline, session }

  const endBeat =
    session.recordStartBeat + secondsToBeats(elapsedSeconds, bpm) - session.clipStartBeat
  const durationBeats = Math.max(MIN_RECORDED_NOTE_DURATION_BEATS, endBeat - activeNote.startBeat)
  const activeNotesByPitch = new Map(session.activeNotesByPitch)
  const remainingActiveNotes = activeNotesForPitch.slice(0, -1)
  if (remainingActiveNotes.length > 0) {
    activeNotesByPitch.set(pitch, remainingActiveNotes)
  } else {
    activeNotesByPitch.delete(pitch)
  }

  return {
    timeline: updateMidiClip(timeline, session.clipId, (notes) =>
      notes.map((note) => (note.id === activeNote.id ? { ...note, durationBeats } : note))
    ),
    session: { ...session, activeNotesByPitch },
  }
}

export const finalizeMidiRecordingSession = (
  timeline: TimelineState,
  session: MidiRecordingSession,
  elapsedSeconds: number,
  bpm: number
): MidiRecordingResult => {
  let nextTimeline = timeline
  let nextSession = session

  for (const pitch of session.activeNotesByPitch.keys()) {
    while ((nextSession.activeNotesByPitch.get(pitch) ?? []).length > 0) {
      const result = recordMidiNoteOff(nextTimeline, nextSession, pitch, elapsedSeconds, bpm)
      nextTimeline = result.timeline
      nextSession = result.session
    }
  }

  return { timeline: nextTimeline, session: nextSession }
}
