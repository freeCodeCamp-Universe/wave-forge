import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import PianoRoll, {
  beatToPianoRollPixels,
  clampPianoRollScrollLeft,
  clampPianoRollScrollTop,
  createSeededRandom,
  createPianoRollChordNotes,
  getPianoRollChordPitches,
  getPianoRollCreatedNoteDuration,
  getPianoRollDrumName,
  getPianoRollDrumNoteClassName,
  getPianoRollDrumRowClassName,
  getPianoRollDrumRows,
  getPianoRollLayout,
  getPianoRollFollowScrollLeft,
  getPianoRollGridLines,
  getPianoRollPlaybackBeat,
  getPianoRollPitchRows,
  getPianoRollPlayheadContentX,
  getPianoRollPlayheadX,
  getVisiblePianoRollNotes,
  getVelocityPaintHits,
  grooveQuantizeMidiNotes,
  humanizeMidiNoteVelocities,
  interpolateVelocityAtX,
  isMidiNoteInPianoRollViewport,
  isPrimaryPianoRollDrumRow,
  isPitchInScale,
  getMidiVelocityValue,
  getMidiProbabilityValue,
  legatoMidiNotes,
  millisecondsToBeats,
  normalizeRootNote,
  PIANO_ROLL_BEAT_WIDTH,
  PIANO_ROLL_GUTTER_WIDTH,
  PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
  quantizeBeat,
  quantizeMidiNotes,
  snapBeat,
  strumMidiNotes,
  transformMidiNotes,
  xToPianoRollBeat,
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

const VelocityPaintHarness = ({
  clip,
  onUpdateMidiNotes,
  onBeginMidiEdit,
  editorMode = 'piano',
}: {
  clip: Clip
  onUpdateMidiNotes: (notes: MidiNote[]) => void
  onBeginMidiEdit?: () => void
  editorMode?: 'piano' | 'drum'
}) => {
  const [notes, setNotes] = useState(clip.notes ?? [])

  return (
    <PianoRoll
      selectedClip={{ ...clip, notes }}
      editorMode={editorMode}
      onBeginMidiEdit={onBeginMidiEdit}
      onUpdateMidiNotes={(nextNotes) => {
        setNotes(nextNotes)
        onUpdateMidiNotes(nextNotes)
      }}
    />
  )
}

describe('PianoRoll', () => {
  it('builds 6/8 grid lines with eighth-note beat ticks and three-beat bars', () => {
    const lines = getPianoRollGridLines(6, 0.25, [6, 8])

    expect(lines.filter((line) => line.type === 'bar').map((line) => line.beat)).toEqual([0, 3, 6])
    expect(
      lines
        .filter((line) => line.type === 'beat')
        .map((line) => line.beat)
        .slice(0, 5)
    ).toEqual([0.5, 1, 1.5, 2, 2.5])
  })

  it('snaps beats to the selected increment', () => {
    expect(snapBeat(1.2, 0.5)).toBe(1)
    expect(snapBeat(1.3, 0.5)).toBe(1.5)
    expect(quantizeBeat(-0.5, 0.25)).toBe(0)
  })

  it('calculates selected clip playback position from transport time', () => {
    expect(
      getPianoRollPlaybackBeat({
        transportSeconds: 3,
        bpm: 120,
        clipStartBeat: 4,
        clipDurationBeats: 8,
      })
    ).toBe(2)
    expect(
      getPianoRollPlaybackBeat({
        transportSeconds: 1,
        bpm: 120,
        clipStartBeat: 4,
        clipDurationBeats: 8,
      })
    ).toBe(0)
    expect(
      getPianoRollPlaybackBeat({
        transportSeconds: 10,
        bpm: 120,
        clipStartBeat: 4,
        clipDurationBeats: 8,
      })
    ).toBe(8)
  })

  it('maps playback beats to grid x coordinates', () => {
    expect(getPianoRollPlayheadX(2)).toBe(PIANO_ROLL_GUTTER_WIDTH + 120)
    expect(getPianoRollPlayheadX(0, 60, PIANO_ROLL_GUTTER_WIDTH, 600)).toBe(PIANO_ROLL_GUTTER_WIDTH)
    expect(getPianoRollPlayheadContentX(0, 600)).toBe(600 + PIANO_ROLL_GUTTER_WIDTH)
    expect(beatToPianoRollPixels(2)).toBe(120)
  })

  it('builds gutter-aware Piano Roll layout and x-to-beat coordinates', () => {
    expect(
      getPianoRollLayout({
        containerWidth: 500,
        scrollLeft: -30,
        maxScrollLeft: 1400,
      })
    ).toEqual({
      pitchLabelGutterWidth: PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
      gridLeft: PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
      scrollLeft: 0,
      visibleGridWidth: 500 - PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
    })
    expect(clampPianoRollScrollLeft(-20, 100)).toBe(0)
    expect(clampPianoRollScrollTop(-20, 100)).toBe(0)
    expect(clampPianoRollScrollTop(240, 100)).toBe(100)
    expect(xToPianoRollBeat({ x: PIANO_ROLL_GUTTER_WIDTH - 20 })).toBe(0)
    expect(xToPianoRollBeat({ x: PIANO_ROLL_GUTTER_WIDTH + 60 })).toBe(1)
    expect(xToPianoRollBeat({ x: PIANO_ROLL_GUTTER_WIDTH, scrollLeft: 120 })).toBe(2)
  })

  it('filters note rendering to the visible Piano Roll viewport with overscan', () => {
    const notes: MidiNote[] = [
      { id: 'before', pitch: 60, startBeat: 0, durationBeats: 0.25, velocity: 80 },
      { id: 'visible', pitch: 60, startBeat: 10, durationBeats: 1, velocity: 80 },
      { id: 'after', pitch: 60, startBeat: 20, durationBeats: 1, velocity: 80 },
      { id: 'hidden-pitch', pitch: 83, startBeat: 10, durationBeats: 1, velocity: 80 },
    ]

    expect(
      getVisiblePianoRollNotes(notes, {
        scrollLeft: PIANO_ROLL_GUTTER_WIDTH + 10 * PIANO_ROLL_BEAT_WIDTH,
        scrollTop: 960,
        width: 240,
        height: 40,
      }).map((note) => note.id)
    ).toEqual(['visible'])
    expect(
      isMidiNoteInPianoRollViewport({
        note: notes[2],
        viewport: {
          scrollLeft: PIANO_ROLL_GUTTER_WIDTH + 10 * PIANO_ROLL_BEAT_WIDTH,
          scrollTop: 0,
          width: 240,
          height: 480,
        },
      })
    ).toBe(false)
  })

  it('calculates horizontal auto-scroll for playback follow', () => {
    expect(
      getPianoRollFollowScrollLeft({
        playheadX: 900,
        viewportWidth: 500,
        scrollLeft: 0,
        maxScrollLeft: 1400,
      })
    ).toBe(725)

    expect(
      getPianoRollFollowScrollLeft({
        playheadX: 220,
        viewportWidth: 500,
        scrollLeft: 200,
        maxScrollLeft: 1400,
      })
    ).toBe(76)

    expect(
      getPianoRollFollowScrollLeft({
        playheadX: 320,
        viewportWidth: 500,
        scrollLeft: 20,
        maxScrollLeft: 1400,
      })
    ).toBe(20)

    expect(
      getPianoRollFollowScrollLeft({
        playheadX: PIANO_ROLL_GUTTER_WIDTH,
        viewportWidth: 500,
        scrollLeft: 600,
        maxScrollLeft: 1400,
      })
    ).toBe(0)
  })

  it('defaults missing velocity to 100', () => {
    expect(getMidiVelocityValue(undefined)).toBe(100)
  })

  it('normalizes MIDI note probability values', () => {
    expect(getMidiProbabilityValue(undefined)).toBe(100)
    expect(getMidiProbabilityValue(50.4)).toBe(50)
    expect(getMidiProbabilityValue(-10)).toBe(0)
    expect(getMidiProbabilityValue(130)).toBe(100)
  })

  it('normalizes root notes for scale helpers', () => {
    expect(normalizeRootNote('C#')).toBe(1)
    expect(normalizeRootNote(14)).toBe(2)
    expect(normalizeRootNote(-1)).toBe(11)
    expect(normalizeRootNote('bad-note')).toBe(0)
  })

  it('detects whether a pitch belongs to a selected scale', () => {
    expect(isPitchInScale(64, 'C', 'major')).toBe(true)
    expect(isPitchInScale(61, 'C', 'major')).toBe(false)
    expect(isPitchInScale(63, 'C', 'minor')).toBe(true)
    expect(isPitchInScale(61, 'C', 'chromatic')).toBe(true)
  })

  it('interpolates painted velocity values consistently', () => {
    expect(
      interpolateVelocityAtX(
        [
          { x: 0, velocity: 10 },
          { x: 100, velocity: 110 },
        ],
        50
      )
    ).toBe(60)
    expect(interpolateVelocityAtX([{ x: 0, velocity: 300 }], 20)).toBe(127)
    expect(interpolateVelocityAtX([], 20)).toBe(100)
  })

  it('detects velocity bars crossed by a paint gesture path', () => {
    expect(
      getVelocityPaintHits(
        [
          { noteId: 'note-1', left: 10, right: 22 },
          { noteId: 'note-2', left: 50, right: 62 },
          { noteId: 'note-3', left: 110, right: 122 },
        ],
        [
          { x: 16, velocity: 100 },
          { x: 56, velocity: 80 },
        ]
      )
    ).toEqual(['note-1', 'note-2'])
  })

  it('keeps humanized velocity values in MIDI range', () => {
    const notes: MidiNote[] = [
      { id: 'soft', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 2 },
      { id: 'loud', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 126 },
    ]

    expect(humanizeMidiNoteVelocities(notes, 'strong', null, () => 0)).toEqual([
      expect.objectContaining({ id: 'soft', velocity: 1 }),
      expect.objectContaining({ id: 'loud', velocity: 110 }),
    ])
    expect(humanizeMidiNoteVelocities(notes, 'strong', null, () => 1)).toEqual([
      expect.objectContaining({ id: 'soft', velocity: 18 }),
      expect.objectContaining({ id: 'loud', velocity: 127 }),
    ])
  })

  it('builds supported chord pitch sets from a root note', () => {
    expect(getPianoRollChordPitches(60, 'major')).toEqual([60, 64, 67])
    expect(getPianoRollChordPitches(60, 'minor')).toEqual([60, 63, 67])
    expect(getPianoRollChordPitches(60, 'diminished')).toEqual([60, 63, 66])
    expect(getPianoRollChordPitches(60, 'augmented')).toEqual([60, 64, 68])
    expect(getPianoRollChordPitches(60, 'major7')).toEqual([60, 64, 67, 71])
    expect(getPianoRollChordPitches(60, 'minor7')).toEqual([60, 63, 67, 70])
    expect(getPianoRollChordPitches(60, 'dominant7')).toEqual([60, 64, 67, 70])
    expect(getPianoRollChordPitches(60, 'sus2')).toEqual([60, 62, 67])
    expect(getPianoRollChordPitches(60, 'sus4')).toEqual([60, 65, 67])
    expect(getPianoRollChordPitches(106, 'major')).toEqual([106])
  })

  it('creates chord notes that inherit timing and velocity from the root note', () => {
    const chordNotes = createPianoRollChordNotes(
      { id: 'root', pitch: 60, startBeat: 2, durationBeats: 1.5, velocity: 0.5 },
      'minor7'
    )

    expect(chordNotes).toEqual([
      expect.objectContaining({
        id: 'root',
        pitch: 60,
        startBeat: 2,
        durationBeats: 1.5,
        velocity: 64,
      }),
      expect.objectContaining({ pitch: 63, startBeat: 2, durationBeats: 1.5, velocity: 64 }),
      expect.objectContaining({ pitch: 67, startBeat: 2, durationBeats: 1.5, velocity: 64 }),
      expect.objectContaining({ pitch: 70, startBeat: 2, durationBeats: 1.5, velocity: 64 }),
    ])
  })

  it('converts milliseconds to beats for MIDI strum offsets', () => {
    expect(millisecondsToBeats(500, 120)).toBe(1)
    expect(millisecondsToBeats(250, 60)).toBe(0.25)
    expect(millisecondsToBeats(Number.NaN, 120)).toBe(0)
  })

  it('strums selected notes in positive and negative pitch order', () => {
    const notes: MidiNote[] = [
      { id: 'low', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 80 },
      { id: 'mid', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 80 },
      { id: 'high', pitch: 67, startBeat: 0, durationBeats: 1, velocity: 80 },
    ]

    expect(
      strumMidiNotes({
        notes,
        targetNoteIds: ['low', 'mid', 'high'],
        direction: 'positive',
        amountMs: 50,
        bpm: 120,
        velocityRamp: false,
      })
    ).toEqual([
      expect.objectContaining({ id: 'low', startBeat: 0 }),
      expect.objectContaining({ id: 'mid', startBeat: 0.1 }),
      expect.objectContaining({ id: 'high', startBeat: 0.2 }),
    ])

    expect(
      strumMidiNotes({
        notes,
        targetNoteIds: ['low', 'mid', 'high'],
        direction: 'negative',
        amountMs: 50,
        bpm: 120,
        velocityRamp: false,
      })
    ).toEqual([
      expect.objectContaining({ id: 'low', startBeat: 0.2 }),
      expect.objectContaining({ id: 'mid', startBeat: 0.1 }),
      expect.objectContaining({ id: 'high', startBeat: 0 }),
    ])
  })

  it('can add a slight velocity ramp while strumming selected notes', () => {
    const notes: MidiNote[] = [
      { id: 'low', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 80 },
      { id: 'mid', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 80 },
      { id: 'high', pitch: 67, startBeat: 0, durationBeats: 1, velocity: 80 },
    ]

    expect(
      strumMidiNotes({
        notes,
        targetNoteIds: ['low', 'mid', 'high'],
        direction: 'positive',
        amountMs: 0,
        bpm: 120,
        velocityRamp: true,
      })
    ).toEqual([
      expect.objectContaining({ id: 'low', velocity: 77 }),
      expect.objectContaining({ id: 'mid', velocity: 80 }),
      expect.objectContaining({ id: 'high', velocity: 83 }),
    ])
  })

  it('extends selected notes to the next note start for legato editing', () => {
    const notes: MidiNote[] = [
      { id: 'first', pitch: 60, startBeat: 0, durationBeats: 0.25, velocity: 80 },
      { id: 'second', pitch: 64, startBeat: 1, durationBeats: 0.25, velocity: 88 },
      { id: 'third', pitch: 67, startBeat: 2.5, durationBeats: 0.25, velocity: 96 },
    ]

    expect(legatoMidiNotes(notes, ['first', 'second'])).toEqual([
      expect.objectContaining({ id: 'first', startBeat: 0, durationBeats: 1, velocity: 80 }),
      expect.objectContaining({ id: 'second', startBeat: 1, durationBeats: 1.5, velocity: 88 }),
      expect.objectContaining({ id: 'third', startBeat: 2.5, durationBeats: 0.25, velocity: 96 }),
    ])
  })

  it('extends same-start chord notes together and leaves final notes unchanged', () => {
    const notes: MidiNote[] = [
      { id: 'root', pitch: 60, startBeat: 0, durationBeats: 0.25, velocity: 80 },
      { id: 'third', pitch: 64, startBeat: 0, durationBeats: 0.5, velocity: 72, probability: 65 },
      { id: 'next', pitch: 67, startBeat: 2, durationBeats: 1, velocity: 96 },
    ]

    expect(legatoMidiNotes(notes, ['root', 'third', 'next'])).toEqual([
      expect.objectContaining({ id: 'root', durationBeats: 2 }),
      expect.objectContaining({ id: 'third', durationBeats: 2, probability: 65 }),
      expect.objectContaining({ id: 'next', durationBeats: 1 }),
    ])
  })

  it('applies groove preset offsets by amount', () => {
    const notes: MidiNote[] = [
      { id: 'downbeat', pitch: 60, startBeat: 0, durationBeats: 0.25, velocity: 80 },
      { id: 'offbeat', pitch: 64, startBeat: 0.5, durationBeats: 0.25, velocity: 80 },
      { id: 'sixteenth', pitch: 67, startBeat: 0.25, durationBeats: 0.25, velocity: 80 },
    ]

    expect(
      grooveQuantizeMidiNotes({
        notes,
        targetNoteIds: ['downbeat', 'offbeat', 'sixteenth'],
        preset: 'swing8',
        amount: 50,
      })
    ).toEqual([
      expect.objectContaining({ id: 'downbeat', startBeat: 0 }),
      expect.objectContaining({ id: 'offbeat', startBeat: 0.583333 }),
      expect.objectContaining({ id: 'sixteenth', startBeat: 0.25 }),
    ])

    expect(
      grooveQuantizeMidiNotes({
        notes,
        targetNoteIds: ['sixteenth'],
        preset: 'swing16',
        amount: 100,
      })
    ).toEqual([
      expect.objectContaining({ id: 'downbeat', startBeat: 0 }),
      expect.objectContaining({ id: 'offbeat', startBeat: 0.5 }),
      expect.objectContaining({ id: 'sixteenth', startBeat: 0.333333 }),
    ])
  })

  it('reapplies groove from original note timing instead of compounding offsets', () => {
    const notes: MidiNote[] = [
      { id: 'offbeat', pitch: 64, startBeat: 0.583333, durationBeats: 0.25, velocity: 80 },
    ]

    expect(
      grooveQuantizeMidiNotes({
        notes,
        targetNoteIds: ['offbeat'],
        preset: 'swing8',
        amount: 100,
        originalStartBeats: { offbeat: 0.5 },
      })
    ).toEqual([expect.objectContaining({ id: 'offbeat', startBeat: 0.666667 })])
  })

  it('transforms selected MIDI notes without touching unselected notes', () => {
    const notes: MidiNote[] = [
      { id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 40 },
      { id: 'note-2', pitch: 64, startBeat: 2, durationBeats: 2, velocity: 100 },
      { id: 'note-3', pitch: 67, startBeat: 3, durationBeats: 1, velocity: 80 },
    ]

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1', 'note-2'],
        transform: 'compressVelocity',
        amount: 50,
      })
    ).toEqual([
      expect.objectContaining({ id: 'note-1', velocity: 55 }),
      expect.objectContaining({ id: 'note-2', velocity: 85 }),
      expect.objectContaining({ id: 'note-3', velocity: 80 }),
    ])

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1'],
        transform: 'transpose',
        amount: 12,
      })
    ).toEqual([
      expect.objectContaining({ id: 'note-1', pitch: 72 }),
      expect.objectContaining({ id: 'note-2', pitch: 64 }),
      expect.objectContaining({ id: 'note-3', pitch: 67 }),
    ])
  })

  it('supports random timing, velocity scaling, and note length transforms', () => {
    const notes: MidiNote[] = [
      { id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 50 },
    ]

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1'],
        transform: 'randomTiming',
        amount: 0.25,
        random: () => 1,
      })
    ).toEqual([expect.objectContaining({ id: 'note-1', startBeat: 1.25 })])

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1'],
        transform: 'scaleVelocity',
        amount: 150,
      })
    ).toEqual([expect.objectContaining({ id: 'note-1', velocity: 75 })])

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1'],
        transform: 'lengthen',
        amount: 50,
      })
    ).toEqual([expect.objectContaining({ id: 'note-1', durationBeats: 1.5 })])

    expect(
      transformMidiNotes({
        notes,
        targetNoteIds: ['note-1'],
        transform: 'shorten',
        amount: 50,
      })
    ).toEqual([expect.objectContaining({ id: 'note-1', durationBeats: 0.5 })])
  })

  it('quantizes notes toward the selected snap grid by strength', () => {
    const notes: MidiNote[] = [
      { id: 'note-1', pitch: 60, startBeat: 0.4, durationBeats: 0.7, velocity: 50 },
    ]

    expect(quantizeMidiNotes(notes, 1, 50, true)).toEqual([
      {
        id: 'note-1',
        pitch: 60,
        startBeat: 0.2,
        durationBeats: 0.85,
        velocity: 50,
      },
    ])

    expect(quantizeMidiNotes(notes, 1, 75, false)).toEqual([
      {
        id: 'note-1',
        pitch: 60,
        startBeat: 0.1,
        durationBeats: 0.7,
        velocity: 50,
      },
    ])
  })

  it('keeps quantize stable when imported MIDI timing values are invalid', () => {
    const notes = [
      {
        id: 'note-1',
        pitch: 60,
        startBeat: Number.NaN,
        durationBeats: Number.NaN,
        velocity: 50,
      },
    ]

    expect(quantizeMidiNotes(notes, 1, 100, true)).toEqual([
      {
        id: 'note-1',
        pitch: 60,
        startBeat: 0,
        durationBeats: 0.01,
        velocity: 50,
      },
    ])
  })

  it('uses seeded randomness deterministically when humanizing velocities', () => {
    const notes: MidiNote[] = [
      { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 80 },
      { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 80 },
    ]

    expect(humanizeMidiNoteVelocities(notes, 'medium', null, createSeededRandom(7))).toEqual(
      humanizeMidiNoteVelocities(notes, 'medium', null, createSeededRandom(7))
    )
  })

  it('asks the user to select a MIDI clip when no clip is selected', () => {
    render(<PianoRoll selectedClip={null} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Select a MIDI clip to edit notes')).toHaveAttribute('role', 'status')
  })

  it('treats selected clips without a MIDI type as audio clips', () => {
    render(<PianoRoll selectedClip={audioClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Selected clip is an audio clip')).toHaveAttribute('role', 'status')
  })

  it('renders the selected MIDI clip notes', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('1 notes')).toBeInTheDocument()
    expect(screen.getByTitle('Double-click to delete')).toBeInTheDocument()
  })

  it('does not render an in-editor Piano/Drum mode toggle', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Piano Editor' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Drum Editor' })).not.toBeInTheDocument()
  })

  it('renders same-track ghost notes only when enabled', () => {
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        ghostNotes={[
          {
            id: 'ghost-1',
            clipId: 'clip-ghost',
            trackId: 'track-1',
            source: 'same-track',
            pitch: 64,
            startBeat: 1,
            durationBeats: 1,
            velocity: 80,
          },
        ]}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(document.querySelector('.piano-roll__ghost-note')).not.toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Show Ghost Notes'))

    const ghostNote = document.querySelector('.piano-roll__ghost-note')
    expect(ghostNote).toBeInTheDocument()
    expect(ghostNote).toHaveClass('piano-roll__ghost-note--same-track')
    expect(ghostNote).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + PIANO_ROLL_BEAT_WIDTH}px`,
    })
  })

  it('optionally includes other-track ghost notes', () => {
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        ghostNotes={[
          {
            id: 'same-track-ghost',
            clipId: 'clip-same',
            trackId: 'track-1',
            source: 'same-track',
            pitch: 64,
            startBeat: 1,
            durationBeats: 1,
            velocity: 80,
          },
          {
            id: 'other-track-ghost',
            clipId: 'clip-other',
            trackId: 'track-2',
            source: 'other-track',
            pitch: 67,
            startBeat: 2,
            durationBeats: 1,
            velocity: 80,
          },
        ]}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    fireEvent.click(screen.getByLabelText('Show Ghost Notes'))
    expect(document.querySelectorAll('.piano-roll__ghost-note')).toHaveLength(1)

    fireEvent.click(screen.getByLabelText('Other Tracks'))
    expect(document.querySelectorAll('.piano-roll__ghost-note')).toHaveLength(2)
    expect(document.querySelector('.piano-roll__ghost-note--other-track')).toBeInTheDocument()
  })

  it('keeps ghost notes non-editable', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        ghostNotes={[
          {
            id: 'ghost-1',
            clipId: 'clip-ghost',
            trackId: 'track-1',
            source: 'same-track',
            pitch: 64,
            startBeat: 1,
            durationBeats: 1,
            velocity: 80,
          },
        ]}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByLabelText('Show Ghost Notes'))
    fireEvent.mouseDown(document.querySelector('.piano-roll__ghost-note')!)
    fireEvent.doubleClick(document.querySelector('.piano-roll__ghost-note')!)

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
    expect(document.querySelector('.piano-roll__ghost-note')).toHaveClass('piano-roll__ghost-note')
  })

  it('virtualizes ghost note rendering to the visible viewport', () => {
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        ghostNotes={[
          {
            id: 'visible-ghost',
            clipId: 'clip-visible',
            trackId: 'track-1',
            source: 'same-track',
            pitch: 60,
            startBeat: 1,
            durationBeats: 1,
            velocity: 80,
          },
          {
            id: 'offscreen-ghost',
            clipId: 'clip-offscreen',
            trackId: 'track-1',
            source: 'same-track',
            pitch: 108,
            startBeat: 28,
            durationBeats: 1,
            velocity: 80,
          },
        ]}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    fireEvent.click(screen.getByLabelText('Show Ghost Notes'))

    expect(document.querySelectorAll('.piano-roll__ghost-note')).toHaveLength(1)
  })

  it('groups Piano Roll controls into readable DAW toolbar clusters', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    const header = document.querySelector('.piano-roll__header')!
    const controls = header.querySelector<HTMLElement>('.piano-roll__header-controls')

    expect(controls).toBeInTheDocument()
    expect(header).toContainElement(controls)
    expect(screen.getByRole('group', { name: 'Grid and snap controls' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Scale and fold controls' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Chord palette controls' })).toBeInTheDocument()
    expect(
      screen.getByRole('group', { name: 'Quantize and humanize controls' })
    ).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'View and navigation controls' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Row +' })).toHaveAttribute(
      'title',
      'Increase row height'
    )
  })

  it('keeps advanced MIDI tools collapsed until requested', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.queryByLabelText('Strength')).not.toBeInTheDocument()

    const advancedToggle = screen.getByRole('button', { name: 'Advanced MIDI Tools' })
    expect(advancedToggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(advancedToggle)

    expect(advancedToggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Strength')).toBeInTheDocument()
    expect(screen.getByLabelText('Quantize Duration')).toBeInTheDocument()
    expect(screen.getByLabelText('Humanize')).toBeInTheDocument()
    expect(screen.getByLabelText('Groove preset')).toBeInTheDocument()
    expect(screen.getByLabelText('Groove amount')).toBeInTheDocument()
    expect(screen.getByLabelText('Strum direction')).toBeInTheDocument()
    expect(screen.getByLabelText('Strum amount')).toBeInTheDocument()
  })

  it('selects a note when clicked', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const note = screen.getByTitle('Double-click to delete')
    fireEvent.mouseDown(note)

    expect(note).toHaveClass('piano-roll__note--selected')
  })

  it('selects a note with keyboard activation', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const note = screen.getByRole('button', { name: /MIDI note C4, beat 1/i })
    note.focus()
    fireEvent.keyDown(note, { key: 'Enter' })

    expect(note).toHaveFocus()
    expect(note).toHaveClass('piano-roll__note--selected')
    expect(note).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows a visual indicator for notes below 100% probability', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            {
              id: 'probable-note',
              pitch: 60,
              startBeat: 0,
              durationBeats: 1,
              velocity: 100,
              probability: 35,
            },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const note = screen.getByTitle('Double-click to delete')
    expect(note).toHaveClass('piano-roll__note--probability')
    expect(screen.getByText('35%')).toBeInTheDocument()
  })

  it('opens MIDI note actions from a right-click menu', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.contextMenu(screen.getByTitle('Double-click to delete'))

    const menu = screen.getByRole('menu', { name: 'MIDI note context menu' })
    expect(menu).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Quantize Q' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Humanize' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Legato' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Hard 112' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', velocity: 112 }),
    ])
  })

  it('converts a right-clicked note to a selected chord', () => {
    const onBeginMidiEdit = vi.fn()
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 2, velocity: 64 }],
        }}
        onBeginMidiEdit={onBeginMidiEdit}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.contextMenu(screen.getByTitle('Double-click to delete'))
    fireEvent.click(screen.getByRole('button', { name: 'Minor' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 60,
        startBeat: 1,
        durationBeats: 2,
        velocity: 64,
      }),
      expect.objectContaining({ pitch: 63, startBeat: 1, durationBeats: 2, velocity: 64 }),
      expect.objectContaining({ pitch: 67, startBeat: 1, durationBeats: 2, velocity: 64 }),
    ])
    expect(document.querySelectorAll('.piano-roll__note--group-selected')).toHaveLength(3)
  })

  it('uses the chord palette to quick-create chords from grid clicks', () => {
    const onBeginMidiEdit = vi.fn()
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
        <VelocityPaintHarness
          clip={{
            ...editableMidiClip,
            duration: { bars: 5, beats: 0, sixteenths: 0 },
            notes: [],
          }}
          onBeginMidiEdit={onBeginMidiEdit}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.change(screen.getByLabelText('Chord type'), { target: { value: 'augmented' } })
      fireEvent.click(screen.getByLabelText('Chord Mode'))
      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 70,
        clientY: 10,
      })
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

      expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({
          pitch: 74,
          startBeat: 1,
          durationBeats: 1,
          velocity: 100,
          probability: 100,
        }),
        expect.objectContaining({
          pitch: 78,
          startBeat: 1,
          durationBeats: 1,
          velocity: 100,
          probability: 100,
        }),
        expect.objectContaining({
          pitch: 82,
          startBeat: 1,
          durationBeats: 1,
          velocity: 100,
          probability: 100,
        }),
      ])
      expect(document.querySelectorAll('.piano-roll__velocity-bar--group-selected')).toHaveLength(3)
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('creates a palette chord from the selected note', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 80 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.change(screen.getByLabelText('Chord type'), { target: { value: 'dominant7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Chord' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', pitch: 60, velocity: 80 }),
      expect.objectContaining({ pitch: 64, velocity: 80 }),
      expect.objectContaining({ pitch: 67, velocity: 80 }),
      expect.objectContaining({ pitch: 70, velocity: 80 }),
    ])
  })

  it('applies custom negative strum with a velocity ramp to selected notes', () => {
    const onBeginMidiEdit = vi.fn()
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [
            { id: 'low', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 80 },
            { id: 'mid', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 80 },
            { id: 'high', pitch: 67, startBeat: 0, durationBeats: 1, velocity: 80 },
          ],
        }}
        onBeginMidiEdit={onBeginMidiEdit}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const noteElements = screen.getAllByTitle('Double-click to delete')
    fireEvent.mouseDown(noteElements[0])
    fireEvent.mouseDown(noteElements[1], { shiftKey: true })
    fireEvent.mouseDown(noteElements[2], { shiftKey: true })

    fireEvent.click(screen.getByRole('button', { name: 'Advanced MIDI Tools' }))
    fireEvent.change(screen.getByLabelText('Strum direction'), { target: { value: 'negative' } })
    fireEvent.change(screen.getByLabelText('Strum amount'), { target: { value: 'custom' } })
    fireEvent.change(screen.getByLabelText('Custom strum milliseconds'), {
      target: { value: '50' },
    })
    fireEvent.click(screen.getByLabelText('Velocity Ramp'))
    fireEvent.click(screen.getByRole('button', { name: 'Strum' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'low', startBeat: 0.2, velocity: 83 }),
      expect.objectContaining({ id: 'mid', startBeat: 0.1, velocity: 80 }),
      expect.objectContaining({ id: 'high', startBeat: 0, velocity: 77 }),
    ])
  })

  it('keeps strum disabled until multiple notes are selected', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Strum' })).toBeDisabled()

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))

    expect(screen.getByRole('button', { name: 'Strum' })).toBeDisabled()
  })

  it('applies groove from original timing and shows the groove indicator', () => {
    const onBeginMidiEdit = vi.fn()
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'offbeat', pitch: 60, startBeat: 0.5, durationBeats: 0.25, velocity: 80 }],
        }}
        onBeginMidiEdit={onBeginMidiEdit}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.click(screen.getByRole('button', { name: 'Advanced MIDI Tools' }))
    fireEvent.change(screen.getByLabelText('Groove amount'), { target: { value: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Groove' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'offbeat', startBeat: 0.583333 }),
    ])
    expect(screen.getByText('Groove applied')).toBeInTheDocument()
    expect(document.querySelector('.piano-roll__note')).toHaveClass(
      'piano-roll__note--groove-applied'
    )

    fireEvent.change(screen.getByLabelText('Groove amount'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Groove' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(2)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'offbeat', startBeat: 0.666667 }),
    ])
  })

  it('previews MIDI transforms without committing note changes', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 50 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.click(screen.getByRole('button', { name: 'MIDI Transform' }))
    fireEvent.change(screen.getByLabelText('MIDI transform'), {
      target: { value: 'scaleVelocity' },
    })
    fireEvent.change(screen.getByLabelText('MIDI transform amount'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
    expect(screen.getByText('Preview active')).toHaveAttribute('role', 'status')
    expect(screen.getByTitle('Velocity 75')).toHaveClass(
      'piano-roll__velocity-bar--transform-preview'
    )
    expect(document.querySelector('.piano-roll__note')).toHaveClass(
      'piano-roll__note--transform-preview'
    )
  })

  it('applies previewed MIDI transforms with undo support', () => {
    const onBeginMidiEdit = vi.fn()
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 50 }],
        }}
        onBeginMidiEdit={onBeginMidiEdit}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.click(screen.getByRole('button', { name: 'MIDI Transform' }))
    fireEvent.change(screen.getByLabelText('MIDI transform'), {
      target: { value: 'scaleVelocity' },
    })
    fireEvent.change(screen.getByLabelText('MIDI transform amount'), { target: { value: '150' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', velocity: 75 }),
    ])
    expect(screen.queryByText('Preview active')).not.toBeInTheDocument()
  })

  it('clears MIDI transform previews before they are applied', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 50 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.click(screen.getByRole('button', { name: 'MIDI Transform' }))
    fireEvent.change(screen.getByLabelText('MIDI transform'), {
      target: { value: 'scaleVelocity' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear Preview' }))

    expect(screen.queryByText('Preview active')).not.toBeInTheDocument()
    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
    expect(screen.getByTitle('Velocity 50')).not.toHaveClass(
      'piano-roll__velocity-bar--transform-preview'
    )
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
    expect(screen.getByLabelText('Probability')).toHaveValue(100)
  })

  it('updates the selected note from inspector field edits', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.change(screen.getByLabelText('Pitch'), { target: { value: '63' } })
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '1.5' } })
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '2.25' } })
    fireEvent.change(screen.getByLabelText('Velocity'), { target: { value: '77' } })
    fireEvent.change(screen.getByLabelText('Probability'), { target: { value: '45' } })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 63,
        startBeat: 1.5,
        durationBeats: 2.25,
        velocity: 77,
        probability: 45,
      }),
    ])
  })

  it('humanizes only the selected note velocity when a note is selected', () => {
    const onUpdateMidiNotes = vi.fn()
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(1)

    try {
      render(
        <PianoRoll
          selectedClip={{
            ...editableMidiClip,
            notes: [
              { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 50 },
              { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 60 },
            ],
          }}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.mouseDown(screen.getByTitle('Velocity 60'))
      fireEvent.click(screen.getByRole('button', { name: 'Humanize Velocity' }))

      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: 'note-1',
          pitch: 60,
          startBeat: 0,
          durationBeats: 1,
          velocity: 50,
        }),
        expect.objectContaining({
          id: 'note-2',
          pitch: 64,
          startBeat: 1,
          durationBeats: 1,
          velocity: 64,
        }),
      ])
    } finally {
      randomSpy.mockRestore()
    }
  })

  it('humanizes all note velocities when no note is selected', () => {
    const onUpdateMidiNotes = vi.fn()
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(1)

    try {
      render(
        <PianoRoll
          selectedClip={{
            ...editableMidiClip,
            notes: [
              { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 50 },
              { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 2, velocity: 60 },
            ],
          }}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: 'Humanize Velocity' }))

      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: 'note-1',
          pitch: 60,
          startBeat: 0,
          durationBeats: 1,
          velocity: 54,
        }),
        expect.objectContaining({
          id: 'note-2',
          pitch: 64,
          startBeat: 1,
          durationBeats: 2,
          velocity: 64,
        }),
      ])
    } finally {
      randomSpy.mockRestore()
    }
  })

  it('quantizes only the selected note when a note is selected', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0.3, durationBeats: 1, velocity: 50 },
            { id: 'note-2', pitch: 64, startBeat: 1.4, durationBeats: 2, velocity: 60 },
          ],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Velocity 60'))
    fireEvent.click(screen.getByRole('button', { name: 'Quantize' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 60,
        startBeat: 0.3,
        durationBeats: 1,
        velocity: 50,
      }),
      expect.objectContaining({
        id: 'note-2',
        pitch: 64,
        startBeat: 1,
        durationBeats: 2,
        velocity: 60,
      }),
    ])
  })

  it('applies legato to the selected note and starts an undoable MIDI edit', () => {
    const onBeginMidiEdit = vi.fn()
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 0.25, velocity: 50 },
            { id: 'note-2', pitch: 64, startBeat: 1.5, durationBeats: 0.5, velocity: 60 },
          ],
        }}
        onBeginMidiEdit={onBeginMidiEdit}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Velocity 50'))
    fireEvent.click(screen.getByRole('button', { name: 'Legato' }))

    expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        startBeat: 0,
        durationBeats: 1.5,
      }),
      expect.objectContaining({
        id: 'note-2',
        startBeat: 1.5,
        durationBeats: 0.5,
      }),
    ])
  })

  it('quantizes all notes when no note is selected', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0.3, durationBeats: 0.7, velocity: 50 },
            { id: 'note-2', pitch: 64, startBeat: 1.4, durationBeats: 2.2, velocity: 60 },
          ],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Advanced MIDI Tools' }))
    fireEvent.click(screen.getByLabelText('Quantize Duration'))
    fireEvent.click(screen.getByRole('button', { name: 'Quantize' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 60,
        startBeat: 0,
        durationBeats: 1,
        velocity: 50,
      }),
      expect.objectContaining({
        id: 'note-2',
        pitch: 64,
        startBeat: 1,
        durationBeats: 2,
        velocity: 60,
      }),
    ])
  })

  it('uses the selected quantize strength amount from the command controls', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0.4, durationBeats: 1, velocity: 50 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Advanced MIDI Tools' }))
    fireEvent.change(screen.getByLabelText('Strength'), { target: { value: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Quantize' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({
        id: 'note-1',
        pitch: 60,
        startBeat: 0.2,
        durationBeats: 1,
        velocity: 50,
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
        pitch: 21,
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
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

      expect(onUpdateMidiNotes).toHaveBeenCalledWith([
        ...midiClip.notes!,
        expect.objectContaining({
          pitch: 74,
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

  it('auditions piano key presses through the one-shot audition callback', () => {
    const onAuditionNote = vi.fn()
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        onUpdateMidiNotes={vi.fn()}
        onAuditionNote={onAuditionNote}
      />
    )

    const middleCKey = screen.getByRole('button', { name: 'C4' })
    fireEvent.mouseDown(middleCKey)
    fireEvent.mouseUp(middleCKey)

    expect(onAuditionNote).toHaveBeenCalledWith(60, 100)
  })

  it('auditions created notes through the one-shot audition callback', () => {
    const onAuditionNote = vi.fn()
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
          onUpdateMidiNotes={vi.fn()}
          onAuditionNote={onAuditionNote}
        />
      )

      const grid = document.querySelector('.piano-roll__grid')!
      fireEvent.mouseDown(grid, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 70,
        clientY: 10,
      })
      fireEvent.mouseUp(grid)

      expect(onAuditionNote).toHaveBeenCalledWith(74, 100)
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('auditions note pitch changes while dragging notes', () => {
    const onAuditionNote = vi.fn()
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        onUpdateMidiNotes={vi.fn()}
        onAuditionNote={onAuditionNote}
      />
    )

    const note = screen.getByTitle('Double-click to delete')
    const grid = document.querySelector('.piano-roll__grid')!
    fireEvent.mouseDown(note, { clientX: 80, clientY: 100 })
    fireEvent.mouseMove(grid, { clientX: 80, clientY: 80 })
    fireEvent.mouseUp(grid)

    expect(onAuditionNote).toHaveBeenNthCalledWith(1, 60, 102)
    expect(onAuditionNote).toHaveBeenNthCalledWith(2, 61, 102)
  })

  it('suppresses previews when auditioning is disabled', () => {
    const onAuditionNote = vi.fn()
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        onUpdateMidiNotes={vi.fn()}
        onAuditionNote={onAuditionNote}
      />
    )

    fireEvent.click(screen.getByLabelText('Audition'))
    fireEvent.mouseDown(screen.getByRole('button', { name: 'C4' }))

    expect(onAuditionNote).not.toHaveBeenCalled()
  })

  it('highlights pitch rows that belong to the selected scale', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('E4').parentElement).toHaveClass('piano-roll__pitch-row--in-scale')
    expect(screen.getByText('C#4').parentElement).toHaveClass('piano-roll__pitch-row--out-of-scale')
  })

  it('emphasizes root rows and octave boundary rows', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Root'), { target: { value: 'D' } })

    expect(screen.getByText('D4').parentElement).toHaveClass('piano-roll__pitch-row--root')
    expect(screen.getByText('C4').parentElement).toHaveClass('piano-roll__pitch-row--octave')
    expect(screen.getByText('C4').parentElement).not.toHaveClass('piano-roll__pitch-row--root')
  })

  it('highlights all pitch rows for the chromatic scale', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Scale'), { target: { value: 'chromatic' } })

    expect(document.querySelectorAll('.piano-roll__pitch-row--in-scale')).toHaveLength(88)
    expect(document.querySelectorAll('.piano-roll__pitch-row--out-of-scale')).toHaveLength(0)
  })

  it('renders the standard piano pitch range from C8 down to A0', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const pitchLabels = Array.from(document.querySelectorAll('.piano-roll__pitch-label')).map(
      (label) => label.textContent
    )

    expect(pitchLabels).toHaveLength(88)
    expect(pitchLabels[0]).toBe('C8')
    expect(pitchLabels[pitchLabels.length - 1]).toBe('A0')
    expect(pitchLabels).not.toContain('C#8')
    expect(pitchLabels).not.toContain('G#0')
  })

  it('uses instrument playable ranges without changing other instruments', () => {
    render(
      <PianoRoll
        selectedClip={editableMidiClip}
        instrument={{
          id: 'test-range-instrument',
          displayName: 'Range Test',
          playableRange: { lowMidi: 53, highMidi: 96 },
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const pitchLabels = Array.from(document.querySelectorAll('.piano-roll__pitch-label')).map(
      (label) => label.textContent
    )

    expect(screen.getByText('Range Test range: F3–C7')).toBeInTheDocument()
    expect(pitchLabels).toHaveLength(44)
    expect(pitchLabels[0]).toBe('C7')
    expect(pitchLabels[pitchLabels.length - 1]).toBe('F3')
    expect(pitchLabels).not.toContain('A0')
    expect(pitchLabels).not.toContain('C8')
  })

  it('preserves existing out-of-range instrument notes with a warning style', () => {
    const outOfRangeClip: Clip = {
      ...editableMidiClip,
      notes: [
        {
          id: 'too-high',
          pitch: 108,
          startBeat: 0,
          durationBeats: 1,
          velocity: 80,
        },
      ],
    }

    render(
      <PianoRoll
        selectedClip={outOfRangeClip}
        instrument={{
          id: 'test-range-instrument',
          displayName: 'Range Test',
          playableRange: { lowMidi: 53, highMidi: 96 },
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByText('Some notes are outside the Range Test range.')).toBeInTheDocument()
    expect(screen.getByText('C8')).toBeInTheDocument()
    expect(screen.getByText('C8').parentElement).toHaveClass(
      'piano-roll__pitch-row--out-of-instrument-range'
    )
  })

  it('prevents creating notes outside the instrument playable range', () => {
    const outOfRangeClip: Clip = {
      ...editableMidiClip,
      notes: [
        {
          id: 'too-high',
          pitch: 108,
          startBeat: 0,
          durationBeats: 1,
          velocity: 80,
        },
      ],
    }
    const onUpdateMidiNotes = vi.fn()

    render(
      <PianoRoll
        selectedClip={outOfRangeClip}
        instrument={{
          id: 'test-range-instrument',
          displayName: 'Range Test',
          playableRange: { lowMidi: 53, highMidi: 96 },
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const container = document.querySelector<HTMLElement>('.piano-roll__container')!
    container.scrollTop = 0
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: PIANO_ROLL_GUTTER_WIDTH + PIANO_ROLL_BEAT_WIDTH * 2,
      clientY: 2,
    })

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('builds playable Drum Kit rows with named drum labels', () => {
    expect(getPianoRollDrumRows()).toEqual([50, 49, 47, 46, 45, 42, 39, 38, 36])
    expect(getPianoRollDrumRows([36, 38, 42], true)).toEqual([42, 38, 36])
    expect(getPianoRollDrumName(36)).toBe('Kick')
    expect(getPianoRollDrumName(38)).toBe('Snare')
    expect(getPianoRollDrumName(42)).toBe('Closed Hat')
    expect(getPianoRollDrumNoteClassName(36)).toBe('kick')
    expect(getPianoRollDrumNoteClassName(38)).toBe('snare')
    expect(getPianoRollDrumNoteClassName(42)).toBe('hat')
    expect(isPrimaryPianoRollDrumRow(36)).toBe(true)
    expect(isPrimaryPianoRollDrumRow(38)).toBe(true)
    expect(isPrimaryPianoRollDrumRow(42)).toBe(true)
    expect(isPrimaryPianoRollDrumRow(46)).toBe(true)
    expect(isPrimaryPianoRollDrumRow(49)).toBe(false)
    expect(getPianoRollDrumRowClassName(36)).toContain('piano-roll__pitch-row--drum-primary')
    expect(getPianoRollDrumRowClassName(45)).toContain('piano-roll__pitch-row--drum-secondary')
    expect(
      getPianoRollCreatedNoteDuration({
        isDrumMode: true,
        isFixedDrumLengthEnabled: true,
        snapIncrement: 0.25,
        inheritedDurationBeats: 2,
      })
    ).toBe(0.25)
    expect(
      getPianoRollCreatedNoteDuration({
        isDrumMode: true,
        isFixedDrumLengthEnabled: false,
        snapIncrement: 0.25,
        inheritedDurationBeats: 2,
      })
    ).toBe(2)
  })

  it('renders piano rows in Piano Roll and drum rows in Drum Editor mode', () => {
    const { rerender } = render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ id: 'kick', pitch: 36, startBeat: 0, durationBeats: 1, velocity: 90 }],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByText('C2')).toBeInTheDocument()
    expect(screen.queryByText('Kick')).not.toBeInTheDocument()

    rerender(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ id: 'kick', pitch: 36, startBeat: 0, durationBeats: 1, velocity: 90 }],
        }}
        editorMode="drum"
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByText('Kick')).toBeInTheDocument()
    expect(screen.queryByText('C2')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.piano-roll__pitch-label')).toHaveLength(0)
    expect(document.querySelectorAll('.piano-roll__drum-label')).toHaveLength(
      getPianoRollDrumRows().length
    )
  })

  it('emphasizes primary drum rows in Drum Editor', () => {
    render(
      <PianoRoll selectedClip={editableMidiClip} editorMode="drum" onUpdateMidiNotes={vi.fn()} />
    )

    const rows = Array.from(document.querySelectorAll<HTMLElement>('.piano-roll__pitch-row'))
    const kickRow = rows.find((row) => row.textContent?.includes('Kick'))
    const snareRow = rows.find((row) => row.textContent?.includes('Snare'))
    const closedHatRow = rows.find((row) => row.textContent?.includes('Closed Hat'))
    const lowTomRow = rows.find((row) => row.textContent?.includes('Low Tom'))

    expect(kickRow).toHaveClass(
      'piano-roll__pitch-row--drum-primary',
      'piano-roll__pitch-row--drum-kick'
    )
    expect(snareRow).toHaveClass(
      'piano-roll__pitch-row--drum-primary',
      'piano-roll__pitch-row--drum-snare'
    )
    expect(closedHatRow).toHaveClass(
      'piano-roll__pitch-row--drum-primary',
      'piano-roll__pitch-row--drum-hat'
    )
    expect(lowTomRow).toHaveClass(
      'piano-roll__pitch-row--drum-secondary',
      'piano-roll__pitch-row--drum-tom'
    )
  })

  it('shows Fixed Drum Length in Drum Editor', () => {
    render(
      <PianoRoll selectedClip={editableMidiClip} editorMode="drum" onUpdateMidiNotes={vi.fn()} />
    )

    expect(screen.getByLabelText('Fixed Drum Length')).toBeChecked()
  })

  it('creates fixed-length drum hits at one grid cell by default', () => {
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
          selectedClip={{ ...editableMidiClip, notes: [] }}
          editorMode="drum"
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.change(screen.getByTitle('Snap resolution'), { target: { value: '1/16' } })
      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 70,
        clientY: getPianoRollDrumRows().indexOf(36) * 20 + 2,
      })
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({ pitch: 36, durationBeats: 0.25 }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('renders drum lanes when opened as the Drum Editor', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ id: 'kick', pitch: 36, startBeat: 0, durationBeats: 1, velocity: 90 }],
        }}
        editorMode="drum"
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByText('Kick')).toBeInTheDocument()
  })

  it('keeps notes and velocity bars aligned in Drum Editor', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'kick', pitch: 36, startBeat: 1, durationBeats: 1, velocity: 90 },
            { id: 'snare', pitch: 38, startBeat: 2, durationBeats: 1, velocity: 70 },
          ],
        }}
        editorMode="drum"
        onUpdateMidiNotes={vi.fn()}
      />
    )

    expect(screen.getByTitle('Velocity 90')).toBeInTheDocument()
    expect(screen.getByTitle('Velocity 70')).toBeInTheDocument()

    const drumRows = getPianoRollDrumRows()
    const notes = Array.from(document.querySelectorAll<HTMLElement>('.piano-roll__note'))
    expect(
      notes.find(
        (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + PIANO_ROLL_BEAT_WIDTH}px`
      )
    ).toHaveStyle({
      top: `${drumRows.indexOf(36) * 20}px`,
    })
    expect(
      notes.find(
        (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + 2 * PIANO_ROLL_BEAT_WIDTH}px`
      )
    ).toHaveStyle({
      top: `${drumRows.indexOf(38) * 20}px`,
    })
  })

  it('renders Drum Editor notes as compact drum hits while preserving timing width', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'kick', pitch: 36, startBeat: 1, durationBeats: 2, velocity: 90 },
            { id: 'hat', pitch: 42, startBeat: 4, durationBeats: 1, velocity: 70 },
          ],
        }}
        editorMode="drum"
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const notes = Array.from(document.querySelectorAll<HTMLElement>('.piano-roll__note'))
    const kick = notes.find(
      (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + PIANO_ROLL_BEAT_WIDTH}px`
    )
    const hat = notes.find(
      (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + 4 * PIANO_ROLL_BEAT_WIDTH}px`
    )

    expect(kick).toHaveClass('piano-roll__note--drum-hit', 'piano-roll__note--drum-kick')
    expect(kick).toHaveStyle({
      width: `${2 * PIANO_ROLL_BEAT_WIDTH}px`,
    })
    expect(kick?.style.getPropertyValue('--drum-hit-width')).toBe('16px')
    expect(hat).toHaveClass('piano-roll__note--drum-hit', 'piano-roll__note--drum-hat')
  })

  it('creates Kick and Snare MIDI notes from Drum Editor rows', () => {
    const onBeginMidiEdit = vi.fn()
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
        <VelocityPaintHarness
          clip={{
            ...editableMidiClip,
            notes: [],
          }}
          editorMode="drum"
          onBeginMidiEdit={onBeginMidiEdit}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 70,
        clientY: getPianoRollDrumRows().indexOf(36) * 20 + 2,
      })
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

      expect(onBeginMidiEdit).toHaveBeenCalledTimes(1)
      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({ pitch: 36, startBeat: 1 }),
      ])

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 130,
        clientY: getPianoRollDrumRows().indexOf(38) * 20 + 2,
      })
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({ pitch: 36, startBeat: 1 }),
        expect.objectContaining({ pitch: 38, startBeat: 2 }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })

  it('folds the pitch grid to rows in the active scale', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Fold To Scale'))

    expect(screen.getByText('C4')).toBeInTheDocument()
    expect(screen.getByText('E4')).toBeInTheDocument()
    expect(screen.queryByText('C#4')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.piano-roll__pitch-row')).toHaveLength(
      getPianoRollPitchRows({ root: 'C', scale: 'major', foldToScale: true }).length
    )
  })

  it('builds folded pitch rows from used notes and scale filters', () => {
    expect(
      getPianoRollPitchRows({
        root: 'C',
        scale: 'major',
        foldToScale: false,
        foldToUsedNotes: true,
        usedPitches: [60, 61, 64],
      })
    ).toEqual([64, 61, 60])

    expect(
      getPianoRollPitchRows({
        root: 'C',
        scale: 'major',
        foldToScale: true,
        foldToUsedNotes: true,
        usedPitches: [60, 61, 64],
      })
    ).toEqual([64, 60])
  })

  it('folds the pitch grid to rows used by the selected clip', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-c4', pitch: 60, startBeat: 2, durationBeats: 1, velocity: 64 },
            { id: 'note-e4', pitch: 64, startBeat: 4, durationBeats: 1, velocity: 80 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    fireEvent.click(screen.getByLabelText('Fold To Used Notes'))

    expect(screen.getByText('C4')).toBeInTheDocument()
    expect(screen.getByText('E4')).toBeInTheDocument()
    expect(screen.queryByText('D4')).not.toBeInTheDocument()
    expect(document.querySelectorAll('.piano-roll__pitch-row')).toHaveLength(2)
    expect(screen.getByTitle('Velocity 64')).toBeInTheDocument()
    expect(screen.getByTitle('Velocity 80')).toBeInTheDocument()

    const notes = Array.from(document.querySelectorAll<HTMLElement>('.piano-roll__note'))
    expect(
      notes.find(
        (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + 2 * PIANO_ROLL_BEAT_WIDTH}px`
      )
    ).toHaveStyle({
      top: '20px',
    })
    expect(
      notes.find(
        (note) => note.style.left === `${PIANO_ROLL_GUTTER_WIDTH + 4 * PIANO_ROLL_BEAT_WIDTH}px`
      )
    ).toHaveStyle({
      top: '0px',
    })
  })

  it('updates Fold To Used Notes rows when clip pitches change', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-c4', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 64 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.click(screen.getByLabelText('Fold To Used Notes'))
    expect(screen.getByText('C4')).toBeInTheDocument()
    expect(screen.queryByText('E4')).not.toBeInTheDocument()

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.change(screen.getByLabelText('Pitch'), { target: { value: '64' } })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-c4', pitch: 64 }),
    ])
    expect(screen.queryByText('C4')).not.toBeInTheDocument()
    expect(screen.getAllByText('E4').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('.piano-roll__pitch-row')).toHaveLength(1)
  })

  it('keeps folded note positions aligned to visible scale rows', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-c4', pitch: 60, startBeat: 2, durationBeats: 1, velocity: 64 },
            { id: 'note-c-sharp', pitch: 61, startBeat: 4, durationBeats: 1, velocity: 64 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    fireEvent.click(screen.getByLabelText('Fold To Scale'))

    const note = document.querySelector('.piano-roll__note') as HTMLElement
    const cMajorRows = getPianoRollPitchRows({ root: 'C', scale: 'major', foldToScale: true })

    expect(document.querySelectorAll('.piano-roll__note')).toHaveLength(1)
    expect(note).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + 2 * PIANO_ROLL_BEAT_WIDTH}px`,
      top: `${cMajorRows.indexOf(60) * 20}px`,
    })
  })

  it('restores the full pitch grid when Fold To Scale is disabled', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.click(screen.getByLabelText('Fold To Scale'))
    fireEvent.click(screen.getByLabelText('Fold To Scale'))

    expect(screen.getByText('C#4')).toBeInTheDocument()
    expect(document.querySelectorAll('.piano-roll__pitch-row')).toHaveLength(88)
  })

  it('clamps vertical scrolling through the standard piano pitch range', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const container = document.querySelector('.piano-roll__container') as HTMLDivElement
    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 1760 + 92 })
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 480 })
    container.scrollTop = 9999
    fireEvent.scroll(container)

    expect(container.scrollTop).toBe(1372)
  })

  it('keeps note rendering aligned after vertical zoom', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Row +' }))

    expect(screen.getByTitle('Double-click to delete')).toHaveStyle({
      top: `${48 * 24}px`,
      height: '24px',
    })
  })

  it('keeps pitch labels correct while navigating octaves', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const container = document.querySelector('.piano-roll__container') as HTMLDivElement
    Object.defineProperty(container, 'scrollHeight', { configurable: true, value: 1760 + 92 })
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 480 })

    fireEvent.click(screen.getByRole('button', { name: 'Octave Up' }))
    expect(screen.getByText('C5')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Middle C' }))
    expect(container.scrollTop).toBeGreaterThan(0)
    expect(screen.getByText('C4')).toBeInTheDocument()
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

  it('keeps horizontal swipe left clamped at the scroll start', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const container = document.querySelector('.piano-roll__container') as HTMLDivElement
    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 2000 })
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 500 })
    container.scrollLeft = 0

    const preventDefault = vi.fn()
    fireEvent.wheel(container, { deltaX: -120, preventDefault })

    expect(container.scrollLeft).toBe(0)
    expect(preventDefault).not.toHaveBeenCalled()
  })

  it('renders the playhead and visible notes in content coordinates while scrolled', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [{ ...editableMidiClip.notes![0], startBeat: 10 }],
        }}
        playheadSeconds={0}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const container = document.querySelector('.piano-roll__container') as HTMLDivElement
    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 2000 })
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 500 })
    container.scrollLeft = 600
    fireEvent.scroll(container)

    expect(document.querySelector('.piano-roll__playhead')).toHaveStyle({
      left: `${600 + PIANO_ROLL_GUTTER_WIDTH}px`,
    })
    expect(document.querySelector('.piano-roll__note')).toHaveStyle({
      left: `${PIANO_ROLL_GUTTER_WIDTH + 10 * PIANO_ROLL_BEAT_WIDTH}px`,
    })
  })

  it('virtualizes note and velocity rendering for large scrolled MIDI clips', () => {
    const manyNotes: MidiNote[] = Array.from({ length: 32 }, (_, index) => ({
      id: `note-${index}`,
      pitch: 60,
      startBeat: index,
      durationBeats: 0.5,
      velocity: 100,
    }))

    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          duration: { bars: 8, beats: 0, sixteenths: 0 },
          notes: manyNotes,
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const container = document.querySelector('.piano-roll__container') as HTMLDivElement
    Object.defineProperty(container, 'scrollWidth', { configurable: true, value: 2200 })
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 240 })
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 480 })
    container.scrollLeft = PIANO_ROLL_GUTTER_WIDTH + 10 * PIANO_ROLL_BEAT_WIDTH
    fireEvent.scroll(container)

    expect(document.querySelectorAll('.piano-roll__note')).toHaveLength(7)
    expect(document.querySelectorAll('.piano-roll__velocity-bar')).toHaveLength(7)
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
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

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
      fireEvent.mouseUp(document.querySelector('.piano-roll__grid')!)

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

  it('duplicates the selected note with the keyboard shortcut', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<VelocityPaintHarness clip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.keyDown(document.querySelector('.piano-roll')!, { key: 'd', ctrlKey: true })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', startBeat: 0, pitch: 60 }),
      expect.objectContaining({ startBeat: 1, pitch: 60 }),
    ])
  })

  it('nudges, transposes, and changes velocity for selected notes from the keyboard', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 64 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const root = document.querySelector('.piano-roll')!
    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', startBeat: 2 }),
    ])

    fireEvent.keyDown(root, { key: 'ArrowUp', shiftKey: true })
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', pitch: 72 }),
    ])

    fireEvent.keyDown(root, { key: ']' })
    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', velocity: 69 }),
    ])
  })

  it('quantizes selected notes with the keyboard shortcut', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <VelocityPaintHarness
        clip={{
          ...editableMidiClip,
          notes: [{ id: 'note-1', pitch: 60, startBeat: 0.3, durationBeats: 1, velocity: 64 }],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))
    fireEvent.keyDown(document.querySelector('.piano-roll')!, { key: 'q' })

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', startBeat: 0 }),
    ])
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

  it('does not run note deletion shortcuts from contenteditable fields', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.mouseDown(screen.getByTitle('Double-click to delete'))

    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    document.querySelector('.piano-roll')!.append(editor)
    fireEvent.keyDown(editor, { key: 'Backspace' })
    editor.remove()

    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
  })

  it('opens the custom clear notes modal before clearing notes', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))

    expect(screen.getByRole('dialog', { name: 'Clear all notes?' })).toBeInTheDocument()
    expect(
      screen.getByText('This will remove 1 notes from the selected MIDI clip.')
    ).toBeInTheDocument()
    expect(onUpdateMidiNotes).not.toHaveBeenCalled()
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

  it('closes the custom clear notes modal when clicking the backdrop', () => {
    const onUpdateMidiNotes = vi.fn()
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

    fireEvent.click(screen.getByRole('button', { name: 'Clear Notes' }))
    const dialog = screen.getByRole('dialog', { name: 'Clear all notes?' })
    fireEvent.click(dialog.parentElement!)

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

    const emptyHint = screen.getByText('No notes yet. Click in the grid to add one.')
    expect(emptyHint).toHaveAttribute('role', 'status')
    expect(emptyHint).toHaveClass(
      'piano-roll__empty-hint'
    )
    expect(screen.queryByText('Select a note to inspect MIDI values')).not.toBeInTheDocument()
    expect(document.querySelector('.piano-roll__grid')).not.toContainElement(
      emptyHint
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

  it('keeps the velocity lane gutter label compact', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const velocityGutter = document.querySelector('.piano-roll__velocity-gutter')

    expect(velocityGutter).toHaveTextContent('Vel')
    expect(velocityGutter).toHaveAttribute('title', 'Velocity')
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

  it('selects the note from its velocity bar with keyboard activation', () => {
    render(<PianoRoll selectedClip={editableMidiClip} onUpdateMidiNotes={vi.fn()} />)

    const velocityBar = screen.getByRole('button', { name: /Velocity 102 for C4, beat 1/i })
    velocityBar.focus()
    fireEvent.keyDown(velocityBar, { key: ' ' })

    expect(velocityBar).toHaveFocus()
    expect(screen.getByTitle('Double-click to delete')).toHaveClass('piano-roll__note--selected')
    expect(velocityBar).toHaveClass('piano-roll__velocity-bar--selected')
    expect(velocityBar).toHaveAttribute('aria-pressed', 'true')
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

  it('paints multiple crossed note velocities with shift-drag', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 92,
          width: 1200,
          height: 92,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(
        <VelocityPaintHarness
          clip={{
            ...editableMidiClip,
            notes: [
              { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 40 },
              { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 60 },
              { id: 'note-3', pitch: 67, startBeat: 4, durationBeats: 1, velocity: 70 },
            ],
          }}
          onUpdateMidiNotes={onUpdateMidiNotes}
        />
      )

      fireEvent.mouseDown(screen.getByTitle('Velocity 40'), {
        shiftKey: true,
        clientX: PIANO_ROLL_GUTTER_WIDTH + 6,
        clientY: 20,
      })
      fireEvent.mouseMove(document.querySelector('.piano-roll__velocity-lane')!, {
        clientX: PIANO_ROLL_GUTTER_WIDTH + 66,
        clientY: 60,
      })

      expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
        expect.objectContaining({
          id: 'note-1',
          velocity: 99,
        }),
        expect.objectContaining({
          id: 'note-2',
          velocity: 44,
        }),
        expect.objectContaining({
          id: 'note-3',
          velocity: 70,
        }),
      ])
      expect(document.querySelectorAll('.piano-roll__velocity-bar--painted')).toHaveLength(2)
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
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

  it('selects multiple notes with a marquee drag', () => {
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 74, startBeat: 1, durationBeats: 1, velocity: 50 },
            { id: 'note-2', pitch: 73, startBeat: 2, durationBeats: 1, velocity: 60 },
            { id: 'note-3', pitch: 60, startBeat: 8, durationBeats: 1, velocity: 70 },
          ],
        }}
        onUpdateMidiNotes={vi.fn()}
      />
    )

    const grid = document.querySelector('.piano-roll__grid')!
    fireEvent.mouseDown(grid, {
      clientX: PIANO_ROLL_GUTTER_WIDTH + 40,
      clientY: 4,
    })
    fireEvent.mouseMove(grid, {
      clientX: PIANO_ROLL_GUTTER_WIDTH + 190,
      clientY: 44,
    })
    fireEvent.mouseUp(grid)

    expect(document.querySelectorAll('.piano-roll__note--group-selected')).toHaveLength(2)
  })

  it('moves selected notes together as a group', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 74, startBeat: 1, durationBeats: 1, velocity: 50 },
            { id: 'note-2', pitch: 73, startBeat: 2, durationBeats: 1, velocity: 60 },
            { id: 'note-3', pitch: 60, startBeat: 8, durationBeats: 1, velocity: 70 },
          ],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const grid = document.querySelector('.piano-roll__grid')!
    fireEvent.mouseDown(grid, {
      clientX: PIANO_ROLL_GUTTER_WIDTH + 40,
      clientY: 4,
    })
    fireEvent.mouseMove(grid, {
      clientX: PIANO_ROLL_GUTTER_WIDTH + 190,
      clientY: 44,
    })
    fireEvent.mouseUp(grid)

    const firstNote = document.querySelectorAll('.piano-roll__note')[0]
    fireEvent.mouseDown(firstNote, { clientX: 100, clientY: 40 })
    fireEvent.mouseMove(grid, { clientX: 160, clientY: 20 })
    fireEvent.mouseUp(grid)

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', startBeat: 2, pitch: 75 }),
      expect.objectContaining({ id: 'note-2', startBeat: 3, pitch: 74 }),
      expect.objectContaining({ id: 'note-3', startBeat: 8, pitch: 60 }),
    ])
  })

  it('quantizes selected notes together as a group', () => {
    const onUpdateMidiNotes = vi.fn()
    render(
      <PianoRoll
        selectedClip={{
          ...editableMidiClip,
          notes: [
            { id: 'note-1', pitch: 60, startBeat: 0.3, durationBeats: 1, velocity: 50 },
            { id: 'note-2', pitch: 64, startBeat: 1.4, durationBeats: 1, velocity: 60 },
            { id: 'note-3', pitch: 67, startBeat: 2.4, durationBeats: 1, velocity: 70 },
          ],
        }}
        onUpdateMidiNotes={onUpdateMidiNotes}
      />
    )

    const notes = document.querySelectorAll('.piano-roll__note')
    fireEvent.mouseDown(notes[0])
    fireEvent.mouseDown(notes[1], { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Quantize' }))

    expect(onUpdateMidiNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'note-1', startBeat: 0 }),
      expect.objectContaining({ id: 'note-2', startBeat: 1 }),
      expect.objectContaining({ id: 'note-3', startBeat: 2.4 }),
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
