import type { MidiNote } from '../../timeline/types'

export const MIN_MIDI_CAPTURE_BUFFER_MINUTES = 1
export const MAX_MIDI_CAPTURE_BUFFER_MINUTES = 5
export const DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES = 2

const MIN_CAPTURED_NOTE_DURATION_BEATS = 0.01

export interface MidiCaptureEvent {
  type: 'note-on' | 'note-off'
  pitch: number
  velocity: number
  timestampMs: number
}

export interface MidiCaptureResult {
  notes: MidiNote[]
  durationBeats: number
  eventCount: number
}

interface PendingCaptureNote {
  pitch: number
  velocity: number
  startMs: number
}

interface CapturedNote {
  pitch: number
  velocity: number
  startMs: number
  endMs: number
}

const clampBufferMinutes = (minutes: number): number => {
  if (!Number.isFinite(minutes)) return DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES
  return Math.min(MAX_MIDI_CAPTURE_BUFFER_MINUTES, Math.max(MIN_MIDI_CAPTURE_BUFFER_MINUTES, minutes))
}

const millisecondsToBeats = (milliseconds: number, bpm: number): number => {
  if (!Number.isFinite(milliseconds) || !Number.isFinite(bpm) || bpm <= 0) return 0
  return Math.max(0, milliseconds) * (bpm / 60_000)
}

const createCapturedNoteId = (): string => crypto.randomUUID()

export const createMidiCaptureResult = (
  events: MidiCaptureEvent[],
  bpm: number,
  nowMs: number,
  createNoteId: () => string = createCapturedNoteId
): MidiCaptureResult => {
  const sortedEvents = [...events]
    .filter(
      (event) =>
        Number.isFinite(event.timestampMs) &&
        Number.isFinite(event.pitch) &&
        event.pitch >= 0 &&
        event.pitch <= 127 &&
        Number.isFinite(event.velocity) &&
        event.velocity >= 0 &&
        event.velocity <= 127
    )
    .sort((a, b) => a.timestampMs - b.timestampMs)
  const activeByPitch = new Map<number, PendingCaptureNote[]>()
  const capturedNotes: CapturedNote[] = []

  sortedEvents.forEach((event) => {
    if (event.type === 'note-on') {
      const activeNotes = activeByPitch.get(event.pitch) ?? []
      activeByPitch.set(event.pitch, [
        ...activeNotes,
        { pitch: event.pitch, velocity: event.velocity, startMs: event.timestampMs },
      ])
      return
    }

    const activeNotes = activeByPitch.get(event.pitch) ?? []
    const activeNote = activeNotes[activeNotes.length - 1]
    if (!activeNote) return

    capturedNotes.push({
      ...activeNote,
      endMs: Math.max(event.timestampMs, activeNote.startMs),
    })

    const remainingActiveNotes = activeNotes.slice(0, -1)
    if (remainingActiveNotes.length > 0) {
      activeByPitch.set(event.pitch, remainingActiveNotes)
    } else {
      activeByPitch.delete(event.pitch)
    }
  })

  activeByPitch.forEach((activeNotes) => {
    activeNotes.forEach((activeNote) => {
      capturedNotes.push({
        ...activeNote,
        endMs: Math.max(nowMs, activeNote.startMs),
      })
    })
  })

  if (capturedNotes.length === 0) {
    return { notes: [], durationBeats: 0, eventCount: sortedEvents.length }
  }

  const firstStartMs = Math.min(...capturedNotes.map((note) => note.startMs))
  const notes = capturedNotes
    .sort((a, b) => a.startMs - b.startMs || a.pitch - b.pitch)
    .map((note) => {
      const startBeat = millisecondsToBeats(note.startMs - firstStartMs, bpm)
      const durationBeats = Math.max(
        MIN_CAPTURED_NOTE_DURATION_BEATS,
        millisecondsToBeats(note.endMs - note.startMs, bpm)
      )

      return {
        id: createNoteId(),
        pitch: note.pitch,
        startBeat,
        durationBeats,
        velocity: note.velocity,
      }
    })
  const durationBeats = Math.max(
    MIN_CAPTURED_NOTE_DURATION_BEATS,
    notes.reduce((duration, note) => Math.max(duration, note.startBeat + note.durationBeats), 0)
  )

  return { notes, durationBeats, eventCount: sortedEvents.length }
}

export class MidiCaptureBuffer {
  private events: MidiCaptureEvent[] = []
  private bufferLengthMinutes = DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES

  constructor(bufferLengthMinutes = DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES) {
    this.setBufferLengthMinutes(bufferLengthMinutes)
  }

  setBufferLengthMinutes(bufferLengthMinutes: number): void {
    this.bufferLengthMinutes = clampBufferMinutes(bufferLengthMinutes)
    this.trim()
  }

  getBufferLengthMinutes(): number {
    return this.bufferLengthMinutes
  }

  addEvent(event: MidiCaptureEvent): void {
    this.events = [...this.events, event]
    this.trim(event.timestampMs)
  }

  getEvents(): MidiCaptureEvent[] {
    return [...this.events]
  }

  capture(bpm: number, nowMs = performance.now()): MidiCaptureResult {
    this.trim(nowMs)
    return createMidiCaptureResult(this.events, bpm, nowMs)
  }

  clear(): void {
    this.events = []
  }

  private trim(nowMs = performance.now()): void {
    const cutoffMs = nowMs - this.bufferLengthMinutes * 60_000
    this.events = this.events.filter((event) => event.timestampMs >= cutoffMs)
  }
}
