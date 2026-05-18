import { useCallback, useEffect, useRef, useState } from 'react'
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
const CLEAR_NOTES_CONFIRM_THRESHOLD = 8
const SNAP_OPTIONS = ['1/1', '1/2', '1/4', '1/8', '1/16'] as const

export type PianoRollSnapResolution = (typeof SNAP_OPTIONS)[number]

const SNAP_BEAT_INCREMENTS: Record<PianoRollSnapResolution, number> = {
  '1/1': 4,
  '1/2': 2,
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
}

export const snapBeat = (value: number, snapIncrement: number): number => {
  if (!Number.isFinite(value) || !Number.isFinite(snapIncrement) || snapIncrement <= 0) {
    return 0
  }

  return Math.round(value / snapIncrement) * snapIncrement
}

export const quantizeBeat = (value: number, snapIncrement: number): number =>
  Math.max(0, snapBeat(value, snapIncrement))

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
  const rootRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [snapResolution, setSnapResolution] = useState<PianoRollSnapResolution>('1/4')
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false)
  const notes = selectedClip?.type === 'midi' ? (selectedClip.notes ?? []) : []
  const notesRef = useRef(notes)
  const editStateRef = useRef<NoteEditState | null>(null)
  notesRef.current = notes
  const rawClipDurationBeats =
    selectedClip?.type === 'midi' ? timePositionToBeats(selectedClip.duration, [4, 4]) : 0
  const clipDurationBeats = Math.max(1, Math.min(TOTAL_BEATS, Math.ceil(rawClipDurationBeats)))
  const snapIncrement = SNAP_BEAT_INCREMENTS[snapResolution]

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

    const beat = quantizeBeat(gridX / BEAT_WIDTH, snapIncrement)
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
      const startBeat = clamp(pos.beat, 0, Math.max(0, clipDurationBeats - snapIncrement))

      const newNote: MidiNote = {
        id: crypto.randomUUID(),
        pitch: pos.pitch,
        startBeat,
        durationBeats: snapIncrement,
        velocity: 0.8,
      }

      updateNotes([...notesRef.current, newNote])
      setSelectedNoteId(newNote.id)
      rootRef.current?.focus()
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
    [clipDurationBeats, snapIncrement, updateNotes]
  )

  const handleNoteMouseDown = useCallback(
    (note: MidiNote, mode: 'move' | 'resize') => (e: React.MouseEvent) => {
      e.stopPropagation()
      setSelectedNoteId(note.id)
      rootRef.current?.focus()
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

      const deltaBeats = snapBeat((e.clientX - editState.startClientX) / BEAT_WIDTH, snapIncrement)
      const deltaPitches = Math.round((editState.startClientY - e.clientY) / PITCH_HEIGHT)

      if (editState.mode === 'move') {
        const maxStartBeat = Math.max(0, clipDurationBeats - editState.originalDurationBeats)
        updateNote(editState.noteId, {
          startBeat: clamp(
            quantizeBeat(editState.originalStartBeat + deltaBeats, snapIncrement),
            0,
            maxStartBeat
          ),
          pitch: clamp(
            editState.originalPitch + deltaPitches,
            MIN_PITCH,
            MIN_PITCH + PITCH_COUNT - 1
          ),
        })
        return
      }

      const newDuration = clamp(
        quantizeBeat(editState.originalDurationBeats + deltaBeats, snapIncrement),
        snapIncrement,
        Math.max(snapIncrement, clipDurationBeats - editState.originalStartBeat)
      )
      updateNote(editState.noteId, { durationBeats: newDuration })
    },
    [clipDurationBeats, snapIncrement, updateNote]
  )

  const handleMouseUp = useCallback(() => {
    editStateRef.current = null
  }, [])

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      updateNotes(notesRef.current.filter((note) => note.id !== noteId))
      setSelectedNoteId((current) => (current === noteId ? null : current))
    },
    [updateNotes]
  )

  const handleClearNotes = useCallback(() => {
    if (notesRef.current.length === 0) return
    if (notesRef.current.length > CLEAR_NOTES_CONFIRM_THRESHOLD) {
      setIsClearConfirmOpen(true)
      return
    }

    updateNotes([])
    setSelectedNoteId(null)
  }, [updateNotes])

  const confirmClearNotes = useCallback(() => {
    updateNotes([])
    setSelectedNoteId(null)
    setIsClearConfirmOpen(false)
    rootRef.current?.focus()
  }, [updateNotes])

  const cancelClearNotes = useCallback(() => {
    setIsClearConfirmOpen(false)
    rootRef.current?.focus()
  }, [])

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null
      const tagName = target?.tagName
      const isTextEntry =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        target?.isContentEditable
      if (isTextEntry || !selectedNoteId) return
      if (event.key !== 'Delete' && event.key !== 'Backspace') return

      event.preventDefault()
      event.stopPropagation()
      handleDeleteNote(selectedNoteId)
    },
    [handleDeleteNote, selectedNoteId]
  )

  useEffect(() => {
    if (!selectedNoteId) return
    if (!notes.some((note) => note.id === selectedNoteId)) {
      setSelectedNoteId(null)
    }
  }, [notes, selectedNoteId])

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
    <div className="piano-roll" ref={rootRef} tabIndex={-1} onKeyDown={handleKeyDown}>
      <div className="piano-roll__header">
        <span className="piano-roll__title">Piano Roll</span>
        <div className="piano-roll__header-controls">
          <label className="piano-roll__snap-label" htmlFor="piano-roll-snap">
            Snap
          </label>
          <select
            id="piano-roll-snap"
            className="piano-roll__snap-select"
            value={snapResolution}
            onChange={(event) =>
              setSnapResolution(event.currentTarget.value as PianoRollSnapResolution)
            }
          >
            {SNAP_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="piano-roll__clear-btn"
            onClick={handleClearNotes}
            disabled={notes.length === 0}
          >
            Clear Notes
          </button>
          <span className="piano-roll__info">{notes.length} notes</span>
        </div>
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

          {Array.from({ length: Math.floor(TOTAL_BEATS / snapIncrement) + 1 }, (_, i) => {
            const beat = i * snapIncrement
            const isBar = beat % 4 === 0
            const isWholeBeat = beat % 1 === 0
            return (
              <div
                key={`beat-${beat}`}
                className={`piano-roll__beat-line${beat === 0 ? ' piano-roll__beat-line--start' : ''}${isBar ? ' piano-roll__beat-line--bar' : ''}${!isWholeBeat ? ' piano-roll__beat-line--subdivision' : ''}`}
                style={{ left: PIANO_ROLL_GUTTER_WIDTH + beat * BEAT_WIDTH }}
              />
            )
          })}

          {notes.map((note) => {
            const pitchIndex = PITCH_COUNT - 1 - (note.pitch - MIN_PITCH)
            if (pitchIndex < 0 || pitchIndex >= PITCH_COUNT) return null
            return (
              <div
                key={note.id}
                className={`piano-roll__note${selectedNoteId === note.id ? ' piano-roll__note--selected' : ''}`}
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

      {isClearConfirmOpen && (
        <div className="piano-roll__modal-backdrop" role="presentation">
          <div
            className="piano-roll__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="piano-roll-clear-title"
          >
            <h2 id="piano-roll-clear-title" className="piano-roll__modal-title">
              Clear all notes?
            </h2>
            <p className="piano-roll__modal-copy">
              This will remove {notes.length} notes from the selected MIDI clip.
            </p>
            <div className="piano-roll__modal-actions">
              <button type="button" className="piano-roll__modal-btn" onClick={cancelClearNotes}>
                Cancel
              </button>
              <button
                type="button"
                className="piano-roll__modal-btn piano-roll__modal-btn--danger"
                onClick={confirmClearNotes}
              >
                Clear Notes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PianoRoll
