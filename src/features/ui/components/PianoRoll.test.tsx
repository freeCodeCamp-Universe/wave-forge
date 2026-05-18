import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PianoRoll, {
  getMidiVelocityValue,
  PIANO_ROLL_GUTTER_WIDTH,
  quantizeBeat,
  snapBeat,
} from './PianoRoll'
import type { Clip, MidiNote } from '../../timeline/types'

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

  it('defaults missing velocity to 100', () => {
    expect(getMidiVelocityValue(undefined)).toBe(100)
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

  it('shows an empty selected note inspector before a note is selected', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Select a note to inspect MIDI values')).toBeInTheDocument()
  })

  it('populates the selected note inspector when a note is selected', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    const inspector = screen.getByLabelText('Selected MIDI note inspector')

    expect(within(inspector).getByText('C4')).toBeInTheDocument()
    expect(within(inspector).getByText('MIDI 60')).toBeInTheDocument()
    expect(screen.getByLabelText('Pitch')).toHaveValue(60)
    expect(screen.getByLabelText('Start')).toHaveValue(0)
    expect(screen.getByLabelText('Duration')).toHaveValue(1)
    expect(screen.getByLabelText('Velocity')).toHaveValue(102)
  })

  it('updates the selected note from inspector field edits', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.change(screen.getByLabelText('Pitch'), { target: { value: '63' } })
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '1.5' } })
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '2.25' } })
    fireEvent.change(screen.getByLabelText('Velocity'), { target: { value: '77' } })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 63,
        startBeat: 1.5,
        durationBeats: 2.25,
        velocity: 77,
      }),
    ])
  })

  it('clamps invalid selected note inspector edits safely', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.change(screen.getByLabelText('Pitch'), { target: { value: '-4' } })
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '-2' } })
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Velocity'), { target: { value: '999' } })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 0,
        startBeat: 0,
        durationBeats: 0.01,
        velocity: 127,
      }),
    ])
  })

  it('highlights the selected note velocity bar', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))

    expect(document.querySelector('.piano-roll__velocity-bar')).toHaveClass(
      'piano-roll__velocity-bar--selected'
    )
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
          velocity: 100,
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
          velocity: 100,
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

  it('renders velocity bars with missing velocity defaulting to 100', () => {
    const noteWithoutVelocity = {
      id: 'note-no-velocity',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
    } as MidiNote

    render(
      <PianoRoll
        selectedClip={{ ...editableMidiClip, notes: [noteWithoutVelocity] }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByTitle('Velocity 100')).toBeInTheDocument()
  })

  it('renders long note velocity bars as fixed-width note-on markers', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ ...editableMidiClip.notes![0], durationBeats: 8, velocity: 64 }],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByTitle('Double-click to delete')).toHaveStyle({ width: '480px' })
    expect(screen.getByTitle('Velocity 64')).toHaveStyle({ width: '12px' })
  })

  it('renders velocity bars for different start beats at separate positions', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 8, velocity: 64 },
            { id: 'note-2', pitch: 64, startBeat: 2, durationBeats: 8, velocity: 80 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByTitle('Velocity 64')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH}px`,
    })
    expect(screen.getByTitle('Velocity 80')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + 120}px`,
    })
  })

  it('offsets velocity bars that start on the same beat', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 4, velocity: 64 },
            { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 4, velocity: 80 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByTitle('Velocity 64')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + 60}px`,
    })
    expect(screen.getByTitle('Velocity 80')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + 65}px`,
    })
  })

  it('renders the selected velocity bar above unselected bars', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 4, velocity: 64 },
            { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 4, velocity: 80 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Velocity 64'), { clientY: 100 })

    const velocityBars = document.querySelectorAll('.piano-roll__velocity-bar')
    expect(velocityBars[velocityBars.length - 1]).toHaveClass('piano-roll__velocity-bar--selected')
    expect(velocityBars[velocityBars.length - 1]).toHaveAttribute('title', 'Velocity 64')
  })

  it('highlights the matching note when hovering a velocity bar', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.mouseEnter(screen.getByTitle('Velocity 102'))

    expect(screen.getByTitle('Double-click to delete')).toHaveClass(
      'piano-roll__note--velocity-hovered'
    )
  })

  it('shows the velocity value tooltip when hovering a velocity bar', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.mouseEnter(screen.getByTitle('Velocity 102'), { clientX: 80, clientY: 520 })

    expect(screen.getByRole('tooltip')).toHaveTextContent('Velocity: 102')
    expect(screen.getByRole('tooltip')).toHaveAttribute('aria-hidden', 'false')
  })

  it('hides the velocity value tooltip on mouse leave', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const velocityBar = screen.getByTitle('Velocity 102')
    fireEvent.mouseEnter(velocityBar, { clientX: 80, clientY: 520 })
    fireEvent.mouseLeave(velocityBar)

    expect(screen.getByRole('tooltip', { hidden: true })).toHaveTextContent('')
    expect(screen.getByRole('tooltip', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
  })

  it('selects the note when selecting its velocity bar', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.mouseDown(screen.getByTitle('Velocity 102'), { clientY: 100 })

    expect(screen.getByTitle('Double-click to delete')).toHaveClass('piano-roll__note--selected')
    expect(screen.getByTitle('Velocity 102')).toHaveClass('piano-roll__velocity-bar--selected')
  })

  it('updates note velocity by dragging a velocity bar', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ ...editableMidiClip.notes![0], velocity: 64 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const velocityBar = screen.getByTitle('Velocity 64')
    fireEvent.mouseDown(velocityBar, { clientY: 100 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
      clientY: 80,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        velocity: 92,
      }),
    ])
  })

  it('updates the velocity value tooltip while dragging a velocity bar', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ ...editableMidiClip.notes![0], velocity: 64 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const velocityBar = screen.getByTitle('Velocity 64')
    fireEvent.mouseDown(velocityBar, { clientX: 80, clientY: 100 })
    expect(screen.getByRole('tooltip')).toHaveTextContent('Velocity: 64')
    expect(screen.getByRole('tooltip')).toHaveClass('piano-roll__velocity-tooltip--selected')

    fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
      clientX: 80,
      clientY: 80,
    })

    expect(screen.getByRole('tooltip')).toHaveTextContent('Velocity: 92')
  })

  it('updates only the dragged note when velocity bars share a start beat', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 8, velocity: 40 },
            { id: 'note-2', pitch: 64, startBeat: 0, durationBeats: 8, velocity: 64 },
          ],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Velocity 64'), { clientY: 100 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
      clientY: 80,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        velocity: 40,
      }),
      expect.objectContaining({
        id: 'note-2',
        velocity: 92,
      }),
    ])
  })

  it('clamps velocity changes between 1 and 127', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ ...editableMidiClip.notes![0], velocity: 100 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const velocityBar = screen.getByTitle('Velocity 100')
    fireEvent.mouseDown(velocityBar, { clientY: 100 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
      clientY: -200,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        velocity: 127,
      }),
    ])

    fireEvent.mouseDown(velocityBar, { clientY: 100 })
    fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
      clientY: 400,
    })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        velocity: 1,
      }),
    ])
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
