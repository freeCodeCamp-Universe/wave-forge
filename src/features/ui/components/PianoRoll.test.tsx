import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PianoRoll, { PIANO_ROLL_GUTTER_WIDTH, quantizeBeat, snapBeat } from './PianoRoll'
import type { Clip } from '../../timeline/types'

const midiClip: Clip = {
  id: 'clip-midi',
  name: 'MIDI Clip',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 1, beats: 0, sixteenths: 0 },
  color: '#dbb8ff',
  type: 'midi',
  notes: [
    {
      id: 'note-1',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
      velocity: 0.8,
    },
  ],
}

const audioClip: Clip = {
  id: 'clip-audio',
  name: 'Audio Clip',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 1, beats: 0, sixteenths: 0 },
  color: '#99c9ff',
  audioBufferId: 'audio-buffer',
}

const editableMidiClip: Clip = {
  ...midiClip,
  duration: { bars: 2, beats: 0, sixteenths: 0 },
  notes: [
    {
      id: 'note-1',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
      velocity: 0.8,
    },
  ],
}

describe('PianoRoll', () => {
  it('snaps beats to the selected increment', () => {
    expect(snapBeat(1.2, 0.5)).toBe(1)
    expect(snapBeat(1.3, 0.5)).toBe(1.5)
    expect(quantizeBeat(-0.5, 0.25)).toBe(0)
  })

  it('asks the user to select a MIDI clip when no clip is selected', () => {
    render(<PianoRoll selectedClip={null} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Select a MIDI clip to edit notes')).toBeInTheDocument()
  })

  it('treats selected clips without a MIDI type as audio clips', () => {
    render(<PianoRoll selectedClip={audioClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Selected clip is an audio clip')).toBeInTheDocument()
  })

  it('renders the selected MIDI clip notes', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('1 notes')).toBeInTheDocument()
    expect(screen.getByTitle('Double-click to delete')).toBeInTheDocument()
  })

  it('selects a note when clicked', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note)

    expect(note).toHaveClass('piano-roll__note--selected')
  })

  it('reports note changes through onUpdateMidiNotes', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 480,
          width: 1200,
          height: 480,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(
        <PianoRoll
          selectedClip={{ ...midiClip, duration: { bars: 5, beats: 0, sixteenths: 0 } }}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 70,
        clientY: 10,
      })

      expect(onUpdateMidiNotes).toHaveBeenCalledWith([
        ...midiClip.notes!,
        expect.objectContaining({
          pitch: 83,
          startBeat: 1,
          durationBeats: 1,
          velocity: 0.8,
        }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('uses quarter-note snapping by default', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByLabelText('Snap')).toHaveValue('1/4')
  })

  it('does not add notes when clicking in the pitch-label gutter', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 480,
          width: 1200,
          height: 480,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH - 2,
        clientY: 10,
      })

      expect(onUpdateMidiNotes).not.toHaveBeenCalled()
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('creates a note at beat 0 when clicking the first grid cell after the gutter', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 480,
          width: 1200,
          height: 480,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH,
        clientY: 10,
      })

      expect(onUpdateMidiNotes).toHaveBeenCalledWith([
        ...editableMidiClip.notes!,
        expect.objectContaining({
          startBeat: 0,
        }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('creates sixteenth notes when snap is set to 1/16', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 480,
          width: 1200,
          height: 480,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)
      fireEvent.change(screen.getByLabelText('Snap'), { target: { value: '1/16' } })

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 16,
        clientY: 10,
      })

      expect(onUpdateMidiNotes).toHaveBeenCalledWith([
        ...editableMidiClip.notes!,
        expect.objectContaining({
          startBeat: 0.25,
          durationBeats: 0.25,
        }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('renders a beat-0 note after the fixed gutter', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByTitle('Double-click to delete')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH}px`,
    })
  })

  it('deletes the selected note with Delete', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note)
    fireEvent.keyDown(document.querySelector('.piano-roll')!, { key: 'Delete' })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([])
  })

  it('deletes the selected note with Backspace', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note)
    fireEvent.keyDown(document.querySelector('.piano-roll')!, { key: 'Backspace' })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([])
  })

  it('does nothing safely when Delete is pressed without a selected note', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.keyDown(document.querySelector('.piano-roll')!, { key: 'Delete' })

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('does not run note deletion shortcuts from form fields', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.keyDown(screen.getByLabelText('Snap'), { key: 'Backspace' })

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('clears all notes with Clear Notes', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))

    expect(onUpdateMidiNotes).toHaveBeenCalledWith([])
  })

  it('uses a custom modal before clearing a large number of notes', () => {
    const onUpdateMidiNotes = vi.fn()
    const manyNotes = Array.from({ length: 9 }, (_, index) => ({
      id: `note-${index}`,
      pitch: 60,
      startBeat: index,
      durationBeats: 1,
      velocity: 0.8,
    }))

    render(
      <PianoRoll
        selectedClip={{ ...editableMidiClip, notes: manyNotes }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))

    expect(screen.getByRole('dialog', { name: 'Clear all notes?' })).toBeInTheDocument()
    expect(
      screen.getByText('This will remove 9 notes from the selected MIDI clip.')
    ).toBeInTheDocument()
    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('cancels the custom clear notes modal without deleting notes', () => {
    const onUpdateMidiNotes = vi.fn()
    const manyNotes = Array.from({ length: 9 }, (_, index) => ({
      id: `note-${index}`,
      pitch: 60,
      startBeat: index,
      durationBeats: 1,
      velocity: 0.8,
    }))

    render(
      <PianoRoll
        selectedClip={{ ...editableMidiClip, notes: manyNotes }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Clear all notes?' })).not.toBeInTheDocument()
    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('confirms the custom clear notes modal and deletes all notes', () => {
    const onUpdateMidiNotes = vi.fn()
    const manyNotes = Array.from({ length: 9 }, (_, index) => ({
      id: `note-${index}`,
      pitch: 60,
      startBeat: index,
      durationBeats: 1,
      velocity: 0.8,
    }))

    render(
      <PianoRoll
        selectedClip={{ ...editableMidiClip, notes: manyNotes }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))
    const clearButtons = screen.getAllByRole('button', { name: 'Clear Notes' })
    fireEvent.click(clearButtons[clearButtons.length - 1])

    expect(onUpdateMidiNotes).toHaveBeenCalledWith([])
  })

  it('shows empty text outside the editable note grid', () => {
    render(
      <PianoRoll selectedClip={{ ...editableMidiClip, notes: [] }} onUpdateMidiNotes={vi.fn()} />
    )

    expect(screen.getByText('No notes yet. Click in the grid to add one.')).toHaveClass(
      'piano-roll__empty-hint'
    )
    expect(document.querySelector('.piano-roll__grid')).not.toContainElement(
      screen.getByText('No notes yet. Click in the grid to add one.')
    )
  })

  it('moves existing notes horizontally and vertically on the grid', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note, { clientX: 20, clientY: 120 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__grid')!, {
      clientX: 140,
      clientY: 80,
    })
    fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        startBeat: 2,
        pitch: 62,
        durationBeats: 1,
      }),
    ])
  })

  it('snaps moved notes to the selected grid resolution', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)
    fireEvent.change(screen.getByLabelText('Snap'), { target: { value: '1/8' } })

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note, { clientX: 20, clientY: 120 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__grid')!, {
      clientX: 48,
      clientY: 120,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        startBeat: 0.5,
      }),
    ])
  })

  it('snaps resized notes to the selected grid resolution', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)
    fireEvent.change(screen.getByLabelText('Snap'), { target: { value: '1/8' } })

    const resizeHandle = document.querySelector('.piano-roll__note-resize')!
    fireEvent.mouseDown(resizeHandle, { clientX: 60, clientY: 120 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__grid')!, {
      clientX: 88,
      clientY: 120,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        durationBeats: 1.5,
      }),
    ])
  })

  it('renders subdivision grid lines for the selected snap resolution', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(document.querySelectorAll('.piano-roll__beat-line--subdivision')).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('Snap'), { target: { value: '1/8' } })

    expect(document.querySelectorAll('.piano-roll__beat-line--subdivision').length).toBeGreaterThan(
      0
    )
  })

  it('resizes existing notes from the right edge', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    const resizeHandle = document.querySelector('.piano-roll__note-resize')!
    fireEvent.mouseDown(resizeHandle, { clientX: 60, clientY: 120 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__grid')!, {
      clientX: 180,
      clientY: 120,
    })
    fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        startBeat: 0,
        durationBeats: 3,
      }),
    ])
  })

  it('clamps moved notes within the selected MIDI clip duration', () => {
    const onUpdateMidiNotes = vi.fn()
    const clip: Clip = {
      ...editableMidiClip,
      notes: [
        {
          id: 'note-1',
          pitch: 60,
          startBeat: 2,
          durationBeats: 2,
          velocity: 0.8,
        },
      ],
    }
    render(<PianoRoll selectedClip={clip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'), { clientX: 20, clientY: 120 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__grid')!, {
      clientX: 620,
      clientY: 120,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        startBeat: 2,
        durationBeats: 2,
      }),
    ])
  })

  it('keeps double-click deletion for existing notes', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.doubleClick(screen.getByTitle('Double-click to delete'))

    expect(onUpdateMidiNotes).toHaveBeenCalledWith([])
  })
})
