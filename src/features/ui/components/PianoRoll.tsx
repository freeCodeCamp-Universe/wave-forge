import { useCallback, useRef } from 'react'
import type { Clip, MidiNote } from '../../timeline/types'
import { timePositionToBeats } from '../../timeline/operations'

interface PianoRollProps {
  selectedClip: Clip | null
  onUpdateMidiNotes: (notes: MidiNote[]) => void
}

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

const getPitchName = (midiNote: number): string => {
  const octave = Math.floor(midiNote / 12) - 1
  const noteIndex = midiNote % 12
  return `${PITCH_NAMES[noteIndex]}${octave}`
}

const PITCH_COUNT = 24
const MIN_PITCH = 60 // C4
const BEAT_WIDTH = 60
const PITCH_HEIGHT = 20
const TOTAL_BEATS = 32
const RESIZE_HANDLE_WIDTH = 8
export const PIANO_ROLL_GUTTER_WIDTH = 64

type EditMode = 'draw' | 'move' | 'resize'

interface NoteEditState {
  mode: EditMode
  noteId: string
  startClientX: number
  startClientY: number
  originalStartBeat: number
  originalDurationBeats: number
  originalPitch: number
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const PianoRoll = ({ selectedClip, onUpdateMidiNotes }: PianoRollProps) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const notes = selectedClip?.type === 'midi' ? (selectedClip.notes ?? []) : []
  const notesRef = useRef(notes)
  const editStateRef = useRef<NoteEditState | null>(null)
  notesRef.current = notes
  const rawClipDurationBeats =
    selectedClip?.type === 'midi' ? timePositionToBeats(selectedClip.duration, [4, 4]) : 0
  const clipDurationBeats = Math.max(1, Math.min(TOTAL_BEATS, Math.ceil(rawClipDurationBeats)))

  const updateNotes = useCallback(
    (nextNotes: MidiNote[]) => {
      notesRef.current = nextNotes
      onUpdateMidiNotes(nextNotes)
    },
    [onUpdateMidiNotes]
  )

  const getGridPosition = (e: React.MouseEvent): { pitch: number; beat: number } | null => {
    const container = containerRef.current
    if (!container) return null

    const rect = container.getBoundingClientRect()
    const x = e.clientX - rect.left + container.scrollLeft
    const y = e.clientY - rect.top + container.scrollTop
    const gridX = x - PIANO_ROLL_GUTTER_WIDTH

    if (gridX < 0) {
      return null
    }

    const beat = Math.floor(gridX / BEAT_WIDTH)
    const pitchIndex = Math.floor(y / PITCH_HEIGHT)
    const pitch = MIN_PITCH + (PITCH_COUNT - 1 - pitchIndex)

    if (beat < 0 || beat >= TOTAL_BEATS || pitchIndex < 0 || pitchIndex >= PITCH_COUNT) {
      return null
    }

    return { pitch, beat }
  }

  const updateNote = useCallback(
    (noteId: string, patch: Partial<MidiNote>) => {
      updateNotes(
        notesRef.current.map((note) => (note.id === noteId ? { ...note, ...patch } : note))
      )
    },
    [updateNotes]
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      const pos = getGridPosition(e)
      if (!pos) return
      const startBeat = clamp(pos.beat, 0, clipDurationBeats - 1)

      const newNote: MidiNote = {
        id: crypto.randomUUID(),
        pitch: pos.pitch,
        startBeat,
        durationBeats: 1,
        velocity: 0.8,
      }

      updateNotes([...notesRef.current, newNote])
      editStateRef.current = {
        mode: 'draw',
        noteId: newNote.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originalStartBeat: newNote.startBeat,
        originalDurationBeats: newNote.durationBeats,
        originalPitch: newNote.pitch,
      }
    },
    [clipDurationBeats, updateNotes]
  )

  const handleNoteMouseDown = useCallback(
    (note: MidiNote, mode: 'move' | 'resize') => (e: React.MouseEvent) => {
      e.stopPropagation()
      editStateRef.current = {
        mode,
        noteId: note.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originalStartBeat: note.startBeat,
        originalDurationBeats: note.durationBeats,
        originalPitch: note.pitch,
      }
    },
    []
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const editState = editStateRef.current
      if (!editState) return

      const currentNotes = notesRef.current
      const editedNote = currentNotes.find((note) => note.id === editState.noteId)
      if (!editedNote) return

      const deltaBeats = Math.round((e.clientX - editState.startClientX) / BEAT_WIDTH)
      const deltaPitches = Math.round((editState.startClientY - e.clientY) / PITCH_HEIGHT)

      if (editState.mode === 'move') {
        const maxStartBeat = Math.max(0, clipDurationBeats - editState.originalDurationBeats)
        updateNote(editState.noteId, {
          startBeat: clamp(editState.originalStartBeat + deltaBeats, 0, maxStartBeat),
          pitch: clamp(
            editState.originalPitch + deltaPitches,
            MIN_PITCH,
            MIN_PITCH + PITCH_COUNT - 1
          ),
        })
        return
      }

      const newDuration = clamp(
        editState.originalDurationBeats + deltaBeats,
        1,
        Math.max(1, clipDurationBeats - editState.originalStartBeat)
      )
      updateNote(editState.noteId, { durationBeats: newDuration })
    },
    [clipDurationBeats, updateNote]
  )

  const handleMouseUp = useCallback(() => {
    editStateRef.current = null
  }, [])

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      updateNotes(notesRef.current.filter((note) => note.id !== noteId))
    },
    [updateNotes]
  )

  if (!selectedClip) {
    return (
      <div className="piano-roll">
        <div className="piano-roll__header">
          <span className="piano-roll__title">Piano Roll</span>
        </div>
        <div className="piano-roll__empty">Select a MIDI clip to edit notes</div>
      </div>
    )
  }

  if (selectedClip.type !== 'midi') {
    return (
      <div className="piano-roll">
        <div className="piano-roll__header">
          <span className="piano-roll__title">Piano Roll</span>
        </div>
        <div className="piano-roll__empty">Selected clip is an audio clip</div>
      </div>
    )
  }

  return (
    <div className="piano-roll">
      <div className="piano-roll__header">
        <span className="piano-roll__title">Piano Roll</span>
        <span className="piano-roll__info">{notes.length} notes</span>
      </div>

      {notes.length === 0 && (
        <div className="piano-roll__empty-hint">No notes yet. Click in the grid to add one.</div>
      )}

      <div className="piano-roll__container" ref={containerRef}>
        <div
          className="piano-roll__grid"
          style={{ width: PIANO_ROLL_GUTTER_WIDTH + TOTAL_BEATS * BEAT_WIDTH }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <div className="piano-roll__gutter" style={{ width: PIANO_ROLL_GUTTER_WIDTH }} />
          {Array.from({ length: PITCH_COUNT }, (_, i) => {
            const pitch = MIN_PITCH + (PITCH_COUNT - 1 - i)
            const isBlack = PITCH_NAMES[pitch % 12].includes('#')
            return (
              <div
                key={pitch}
                className={`piano-roll__pitch-row${isBlack ? ' piano-roll__pitch-row--black' : ''}`}
                style={{ top: i * PITCH_HEIGHT, height: PITCH_HEIGHT }}
              >
                <div className="piano-roll__pitch-label">{getPitchName(pitch)}</div>
              </div>
            )
          })}

          <div
            className="piano-roll__start-line"
            style={{ left: PIANO_ROLL_GUTTER_WIDTH }}
            aria-hidden="true"
          />

          {Array.from({ length: TOTAL_BEATS }, (_, i) => (
            <div
              key={`beat-${i}`}
              className={`piano-roll__beat-line${i === 0 ? ' piano-roll__beat-line--start' : ''}`}
              style={{ left: PIANO_ROLL_GUTTER_WIDTH + i * BEAT_WIDTH }}
            />
          ))}

          {notes.map((note) => {
            const pitchIndex = PITCH_COUNT - 1 - (note.pitch - MIN_PITCH)
            if (pitchIndex < 0 || pitchIndex >= PITCH_COUNT) return null
            return (
              <div
                key={note.id}
                className="piano-roll__note"
                style={{
                  left: PIANO_ROLL_GUTTER_WIDTH + note.startBeat * BEAT_WIDTH,
                  top: pitchIndex * PITCH_HEIGHT,
                  width: note.durationBeats * BEAT_WIDTH,
                  height: PITCH_HEIGHT,
                }}
                onMouseDown={handleNoteMouseDown(note, 'move')}
                onDoubleClick={() => handleDeleteNote(note.id)}
                title="Double-click to delete"
              >
                <div
                  className="piano-roll__note-resize"
                  style={{ width: RESIZE_HANDLE_WIDTH }}
                  onMouseDown={handleNoteMouseDown(note, 'resize')}
                  aria-hidden="true"
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default PianoRoll
