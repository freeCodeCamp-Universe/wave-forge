import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUp, CircleDot, Minus, Plus, Trash2 } from 'lucide-react'
import type { Clip, MidiNote } from '../../timeline/types'
import {
  durationTimePositionToBeats,
  getMeasureBeatLength,
  getTimeSignatureBeatUnit,
  timePositionToBeats,
  type TimeSignature,
} from '../../timeline/operations'
import { DRUM_KIT_ROWS, getDrumKitNameForPitch } from '../../audio/synth'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'

export interface PianoRollProps {
  selectedClip: Clip | null
  instrument?: PianoRollInstrumentContext | null
  timeSignature?: TimeSignature
  activeMidiNotes?: number[]
  ghostNotes?: PianoRollGhostNote[]
  playheadSeconds?: number
  bpm?: number
  isPlaying?: boolean
  editorMode?: PianoRollEditorMode
  onUpdateMidiNotes: (notes: MidiNote[]) => void
  onBeginMidiEdit?: () => void
  onAuditionNote?: (pitch: number, velocity: number) => void
}

export interface PianoRollPlayableRange {
  lowMidi: number
  highMidi: number
}

export interface PianoRollInstrumentContext {
  id: string
  displayName: string
  playableRange?: PianoRollPlayableRange
}

export interface PianoRollGhostNote extends MidiNote {
  clipId: string
  trackId: string
  source: 'same-track' | 'other-track'
}

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

const getPitchName = (midiNote: number): string => {
  const octave = Math.floor(midiNote / 12) - 1
  const noteIndex = midiNote % 12
  return `${PITCH_NAMES[noteIndex]}${octave}`
}

const formatPitchRange = (range: PianoRollPlayableRange): string =>
  `${getPitchName(range.lowMidi)}–${getPitchName(range.highMidi)}`

const normalizePlayableRange = (
  range: PianoRollPlayableRange | undefined
): PianoRollPlayableRange | null => {
  if (!range) return null
  const lowMidi = clamp(Math.round(range.lowMidi), MIN_MIDI_PITCH, MAX_MIDI_PITCH)
  const highMidi = clamp(Math.round(range.highMidi), MIN_MIDI_PITCH, MAX_MIDI_PITCH)
  if (lowMidi > highMidi) return null
  return { lowMidi, highMidi }
}

const isPitchInPlayableRange = (pitch: number, range: PianoRollPlayableRange | null): boolean =>
  !range || (pitch >= range.lowMidi && pitch <= range.highMidi)

const clampPitchToPlayableRange = (
  pitch: number,
  range: PianoRollPlayableRange | null
): number => {
  const clampedPitch = clamp(Math.round(pitch), MIN_MIDI_PITCH, MAX_MIDI_PITCH)
  if (!range) return clampedPitch
  return clamp(clampedPitch, range.lowMidi, range.highMidi)
}

const MIN_PITCH = 21
const MAX_PITCH = 108
const PITCH_COUNT = MAX_PITCH - MIN_PITCH + 1
const BEAT_WIDTH = 60
const DEFAULT_PITCH_HEIGHT = 20
const MIN_PITCH_HEIGHT = 12
const MAX_PITCH_HEIGHT = 36
const MIDDLE_C_PITCH = 60
const TOTAL_BEATS = 32
const RESIZE_HANDLE_WIDTH = 8
const VELOCITY_LANE_HEIGHT = 92
const VELOCITY_BAR_WIDTH = 12
const VELOCITY_BAR_STACK_OFFSET = 5
const VELOCITY_TOOLTIP_WIDTH = 104
const VELOCITY_TOOLTIP_HEIGHT = 28
const VELOCITY_TOOLTIP_OFFSET = 10
const MIN_MIDI_VELOCITY = 1
const MAX_MIDI_VELOCITY = 127
const DEFAULT_MIDI_VELOCITY = 100
const MIN_NOTE_PROBABILITY = 0
const MAX_NOTE_PROBABILITY = 100
const DEFAULT_NOTE_PROBABILITY = 100
const MIN_MIDI_PITCH = MIN_PITCH
const MAX_MIDI_PITCH = MAX_PITCH
const MIN_NOTE_DURATION_BEATS = 0.01
const AUDITION_RETRIGGER_INTERVAL_MS = 120
export const PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH = 64
export const PIANO_ROLL_GUTTER_WIDTH = PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH
export const PIANO_ROLL_BEAT_WIDTH = BEAT_WIDTH
const PIANO_ROLL_NOTE_RENDER_OVERSCAN_BEATS = 1
const PIANO_ROLL_NOTE_RENDER_OVERSCAN_PX = DEFAULT_PITCH_HEIGHT * 2
const SNAP_OPTIONS = ['1/1', '1/2', '1/4', '1/8', '1/16'] as const
const HUMANIZE_VELOCITY_OPTIONS = ['subtle', 'medium', 'strong'] as const
const QUANTIZE_STRENGTH_OPTIONS = [50, 75, 100] as const
const GROOVE_PRESET_OPTIONS = ['swing8', 'swing16', 'mpc', 'shuffle'] as const
const MIDI_TRANSFORM_OPTIONS = [
  'randomVelocity',
  'randomTiming',
  'humanize',
  'compressVelocity',
  'expandVelocity',
  'transpose',
  'scaleVelocity',
  'lengthen',
  'shorten',
] as const
const STRUM_AMOUNT_OPTIONS = ['subtle', 'medium', 'strong', 'custom'] as const
const STRUM_DIRECTIONS = ['positive', 'negative'] as const
const SCALE_OPTIONS = ['major', 'minor', 'pentatonic', 'chromatic'] as const
const CHORD_TYPE_OPTIONS = [
  'major',
  'minor',
  'diminished',
  'augmented',
  'major7',
  'minor7',
  'dominant7',
  'sus2',
  'sus4',
] as const

export type PianoRollSnapResolution = (typeof SNAP_OPTIONS)[number]
export type HumanizeVelocityAmount = (typeof HUMANIZE_VELOCITY_OPTIONS)[number]
export type QuantizeStrength = (typeof QUANTIZE_STRENGTH_OPTIONS)[number]
export type PianoRollGroovePreset = (typeof GROOVE_PRESET_OPTIONS)[number]
export type PianoRollEditorMode = 'piano' | 'drum'
export type PianoRollMidiTransform = (typeof MIDI_TRANSFORM_OPTIONS)[number]
export type PianoRollStrumAmount = (typeof STRUM_AMOUNT_OPTIONS)[number]
export type PianoRollStrumDirection = (typeof STRUM_DIRECTIONS)[number]
export type PianoRollScale = (typeof SCALE_OPTIONS)[number]
export type PianoRollChordType = (typeof CHORD_TYPE_OPTIONS)[number]

const SNAP_BEAT_INCREMENTS: Record<PianoRollSnapResolution, number> = {
  '1/1': 4,
  '1/2': 2,
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
}

const HUMANIZE_VELOCITY_RANGES: Record<HumanizeVelocityAmount, number> = {
  subtle: 4,
  medium: 9,
  strong: 16,
}

const STRUM_AMOUNT_MS: Record<Exclude<PianoRollStrumAmount, 'custom'>, number> = {
  subtle: 20,
  medium: 45,
  strong: 90,
}

const GROOVE_LABELS: Record<PianoRollGroovePreset, string> = {
  swing8: 'Swing 8th',
  swing16: 'Swing 16th',
  mpc: 'MPC Style',
  shuffle: 'Shuffle',
}

const MIDI_TRANSFORM_LABELS: Record<PianoRollMidiTransform, string> = {
  randomVelocity: 'Random velocity',
  randomTiming: 'Random timing',
  humanize: 'Humanize',
  compressVelocity: 'Compress velocity',
  expandVelocity: 'Expand velocity',
  transpose: 'Transpose',
  scaleVelocity: 'Scale velocity',
  lengthen: 'Lengthen notes',
  shorten: 'Shorten notes',
}

const MIDI_TRANSFORM_DEFAULT_AMOUNTS: Record<PianoRollMidiTransform, number> = {
  randomVelocity: 16,
  randomTiming: 0.1,
  humanize: 10,
  compressVelocity: 50,
  expandVelocity: 50,
  transpose: 1,
  scaleVelocity: 110,
  lengthen: 25,
  shorten: 25,
}

export const getPianoRollDrumNoteClassName = (pitch: number): string => {
  if (pitch === 36) return 'kick'
  if (pitch === 38 || pitch === 39) return 'snare'
  if (pitch === 42 || pitch === 46) return 'hat'
  if (pitch === 45 || pitch === 47 || pitch === 50) return 'tom'
  if (pitch === 49) return 'cymbal'
  return 'percussion'
}

export const isPrimaryPianoRollDrumRow = (pitch: number): boolean =>
  pitch === 36 || pitch === 38 || pitch === 42 || pitch === 46

export const getPianoRollDrumRowClassName = (pitch: number): string =>
  isPrimaryPianoRollDrumRow(pitch)
    ? ` piano-roll__pitch-row--drum-primary piano-roll__pitch-row--drum-${getPianoRollDrumNoteClassName(pitch)}`
    : ` piano-roll__pitch-row--drum-secondary piano-roll__pitch-row--drum-${getPianoRollDrumNoteClassName(pitch)}`

export const getPianoRollCreatedNoteDuration = ({
  isDrumMode,
  isFixedDrumLengthEnabled,
  snapIncrement,
  inheritedDurationBeats,
}: {
  isDrumMode: boolean
  isFixedDrumLengthEnabled: boolean
  snapIncrement: number
  inheritedDurationBeats?: number
}): number => {
  if (!isDrumMode || isFixedDrumLengthEnabled) return snapIncrement
  if (!Number.isFinite(inheritedDurationBeats)) return snapIncrement

  return Math.max(MIN_NOTE_DURATION_BEATS, inheritedDurationBeats ?? snapIncrement)
}

const SCALE_INTERVALS: Record<PianoRollScale, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
}

const CHORD_INTERVALS: Record<PianoRollChordType, number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  diminished: [0, 3, 6],
  augmented: [0, 4, 8],
  major7: [0, 4, 7, 11],
  minor7: [0, 3, 7, 10],
  dominant7: [0, 4, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
}

const CHORD_LABELS: Record<PianoRollChordType, string> = {
  major: 'Major',
  minor: 'Minor',
  diminished: 'Diminished',
  augmented: 'Augmented',
  major7: 'Major 7',
  minor7: 'Minor 7',
  dominant7: 'Dominant 7',
  sus2: 'Sus2',
  sus4: 'Sus4',
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))

const getPitchRowIndex = (pitch: number, minPitch = MIN_PITCH, pitchCount = PITCH_COUNT): number =>
  pitchCount - 1 - (pitch - minPitch)

export interface PianoRollLayout {
  pitchLabelGutterWidth: number
  gridLeft: number
  scrollLeft: number
  visibleGridWidth: number
}

export const clampPianoRollScrollLeft = (
  scrollLeft: number,
  maxScrollLeft = Number.POSITIVE_INFINITY
): number => {
  if (!Number.isFinite(scrollLeft)) return 0
  return clamp(scrollLeft, 0, Math.max(0, maxScrollLeft))
}

export const clampPianoRollScrollTop = (
  scrollTop: number,
  maxScrollTop = Number.POSITIVE_INFINITY
): number => {
  if (!Number.isFinite(scrollTop)) return 0
  return clamp(scrollTop, 0, Math.max(0, maxScrollTop))
}

export const getPianoRollLayout = ({
  containerWidth,
  scrollLeft,
  maxScrollLeft = Number.POSITIVE_INFINITY,
  pitchLabelGutterWidth = PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
}: {
  containerWidth: number
  scrollLeft: number
  maxScrollLeft?: number
  pitchLabelGutterWidth?: number
}): PianoRollLayout => {
  const safeGutterWidth = Math.max(0, pitchLabelGutterWidth)
  const safeContainerWidth = Number.isFinite(containerWidth) ? Math.max(0, containerWidth) : 0

  return {
    pitchLabelGutterWidth: safeGutterWidth,
    gridLeft: safeGutterWidth,
    scrollLeft: clampPianoRollScrollLeft(scrollLeft, maxScrollLeft),
    visibleGridWidth: Math.max(0, safeContainerWidth - safeGutterWidth),
  }
}

export const beatToPianoRollPixels = (beat: number, beatWidth = BEAT_WIDTH): number =>
  Math.max(0, Number.isFinite(beat) ? beat : 0) * beatWidth

export const xToPianoRollBeat = ({
  x,
  gridLeft = PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
  scrollLeft = 0,
  beatWidth = BEAT_WIDTH,
}: {
  x: number
  gridLeft?: number
  scrollLeft?: number
  beatWidth?: number
}): number => {
  if (!Number.isFinite(x) || !Number.isFinite(beatWidth) || beatWidth <= 0) return 0
  return Math.max(0, (x - gridLeft + clampPianoRollScrollLeft(scrollLeft)) / beatWidth)
}

export const snapBeat = (value: number, snapIncrement: number): number => {
  if (!Number.isFinite(value) || !Number.isFinite(snapIncrement) || snapIncrement <= 0) {
    return 0
  }

  return Math.round(value / snapIncrement) * snapIncrement
}

export const quantizeBeat = (value: number, snapIncrement: number): number =>
  Math.max(0, snapBeat(value, snapIncrement))

export const getPianoRollPlaybackBeat = ({
  transportSeconds,
  bpm,
  clipStartBeat,
  clipDurationBeats,
}: {
  transportSeconds: number
  bpm: number
  clipStartBeat: number
  clipDurationBeats: number
}): number | null => {
  if (
    !Number.isFinite(transportSeconds) ||
    !Number.isFinite(bpm) ||
    bpm <= 0 ||
    !Number.isFinite(clipStartBeat) ||
    !Number.isFinite(clipDurationBeats) ||
    clipDurationBeats <= 0
  ) {
    return null
  }

  const transportBeat = (Math.max(0, transportSeconds) * bpm) / 60
  return clamp(transportBeat - clipStartBeat, 0, clipDurationBeats)
}

export const getPianoRollPlayheadX = (
  playbackBeat: number,
  beatWidth = BEAT_WIDTH,
  gridLeft = PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
  scrollLeft = 0
): number =>
  Math.max(
    gridLeft,
    gridLeft + beatToPianoRollPixels(playbackBeat, beatWidth) - clampPianoRollScrollLeft(scrollLeft)
  )

export const getPianoRollPlayheadContentX = (
  playbackBeat: number,
  scrollLeft: number,
  beatWidth = BEAT_WIDTH,
  gridLeft = PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH
): number =>
  clampPianoRollScrollLeft(scrollLeft) +
  getPianoRollPlayheadX(playbackBeat, beatWidth, gridLeft, scrollLeft)

export const getPianoRollFollowScrollLeft = ({
  playheadX,
  viewportWidth,
  scrollLeft,
  maxScrollLeft,
  gutterWidth = PIANO_ROLL_GUTTER_WIDTH,
}: {
  playheadX: number
  viewportWidth: number
  scrollLeft: number
  maxScrollLeft: number
  gutterWidth?: number
}): number => {
  if (!Number.isFinite(playheadX) || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return Math.max(0, scrollLeft)
  }

  const safeScrollLeft = Math.max(0, scrollLeft)
  const safeMaxScrollLeft = Math.max(0, maxScrollLeft)
  const visibleX = playheadX - safeScrollLeft
  const leftThreshold = gutterWidth + viewportWidth * 0.16
  const rightThreshold = viewportWidth * 0.78

  if (visibleX > rightThreshold) {
    return clamp(playheadX - viewportWidth * 0.35, 0, safeMaxScrollLeft)
  }

  if (visibleX < leftThreshold) {
    return clamp(playheadX - leftThreshold, 0, safeMaxScrollLeft)
  }

  return safeScrollLeft
}

const roundBeatValue = (value: number): number => Math.round(value * 1_000_000) / 1_000_000
const getFiniteBeatValue = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback
const isQuantizeStrength = (value: number): value is QuantizeStrength =>
  QUANTIZE_STRENGTH_OPTIONS.includes(value as QuantizeStrength)

export interface PianoRollGridLine {
  beat: number
  bar: number
  type: 'bar' | 'beat' | 'subdivision'
}

export const getPianoRollGridLines = (
  totalBeats: number,
  snapIncrement: number,
  timeSignature: TimeSignature
): PianoRollGridLine[] => {
  const measureBeatLength = getMeasureBeatLength(timeSignature)
  const beatUnit = getTimeSignatureBeatUnit(timeSignature)
  const lineCount = Math.floor(totalBeats / snapIncrement) + 1

  return Array.from({ length: lineCount }, (_, i) => {
    const beat = Math.round(i * snapIncrement * 1_000_000) / 1_000_000
    const barIndex = Math.floor(beat / measureBeatLength)
    const beatIntoBar = beat - barIndex * measureBeatLength
    const isBar =
      Math.abs(beatIntoBar) < 0.0001 || Math.abs(beatIntoBar - measureBeatLength) < 0.0001
    const isBeat = Math.abs(beatIntoBar / beatUnit - Math.round(beatIntoBar / beatUnit)) < 0.0001

    return {
      beat,
      bar: barIndex + 1,
      type: isBar ? 'bar' : isBeat ? 'beat' : 'subdivision',
    }
  })
}

export const quantizeMidiNotes = (
  notes: MidiNote[],
  snapIncrement: number,
  strength: QuantizeStrength,
  quantizeDuration: boolean,
  targetNoteIds: string[] | null = null
): MidiNote[] => {
  const targetIdSet = targetNoteIds ? new Set(targetNoteIds) : null
  const strengthRatio = strength / 100

  return notes.map((note) => {
    if (targetIdSet && !targetIdSet.has(note.id)) {
      return note
    }

    const startBeat = getFiniteBeatValue(note.startBeat)
    const durationBeats = getFiniteBeatValue(note.durationBeats, MIN_NOTE_DURATION_BEATS)
    const snappedStartBeat = quantizeBeat(startBeat, snapIncrement)
    const nextStartBeat = roundBeatValue(
      Math.max(0, startBeat + (snappedStartBeat - startBeat) * strengthRatio)
    )
    const snappedDurationBeats = Math.max(
      MIN_NOTE_DURATION_BEATS,
      quantizeBeat(durationBeats, snapIncrement)
    )
    const nextDurationBeats = quantizeDuration
      ? roundBeatValue(
          Math.max(
            MIN_NOTE_DURATION_BEATS,
            durationBeats + (snappedDurationBeats - durationBeats) * strengthRatio
          )
        )
      : durationBeats

    return {
      ...note,
      startBeat: nextStartBeat,
      durationBeats: nextDurationBeats,
    }
  })
}

const haveMidiNotesChanged = (currentNotes: MidiNote[], nextNotes: MidiNote[]): boolean =>
  currentNotes.some((note, index) => {
    const nextNote = nextNotes[index]
    return (
      !nextNote ||
      nextNote.startBeat !== note.startBeat ||
      nextNote.durationBeats !== note.durationBeats ||
      nextNote.pitch !== note.pitch ||
      nextNote.velocity !== note.velocity
    )
  })

type EditMode = 'draw' | 'move' | 'resize' | 'velocity'

export interface VelocityPaintPoint {
  x: number
  velocity: number
}

export interface VelocityPaintTarget {
  noteId: string
  left: number
  right: number
}

interface NoteEditState {
  mode: EditMode
  noteId: string
  startClientX: number
  startClientY: number
  originalStartBeat: number
  originalDurationBeats: number
  originalPitch: number
  originalVelocity: number
  editedNoteIds: string[]
  originalNotes: Array<{
    id: string
    startBeat: number
    durationBeats: number
    pitch: number
    velocity: number
  }>
}

interface VelocityPaintState {
  points: VelocityPaintPoint[]
}

interface MarqueeState {
  startX: number
  startY: number
  currentX: number
  currentY: number
  baseSelectedNoteIds: string[]
  additive: boolean
  didDrag: boolean
}

interface PendingGridNoteState {
  startClientX: number
  startClientY: number
  pitch: number
  startBeat: number
  createdNoteIds: string[]
}

export interface PianoRollViewport {
  scrollLeft: number
  scrollTop: number
  width: number
  height: number
}

const DEFAULT_PIANO_ROLL_VIEWPORT: PianoRollViewport = {
  scrollLeft: 0,
  scrollTop: Math.max(
    0,
    getPitchRowIndex(MIDDLE_C_PITCH) * DEFAULT_PITCH_HEIGHT - (24 * DEFAULT_PITCH_HEIGHT) / 2
  ),
  width: PIANO_ROLL_GUTTER_WIDTH + TOTAL_BEATS * BEAT_WIDTH,
  height: 24 * DEFAULT_PITCH_HEIGHT + VELOCITY_LANE_HEIGHT,
}

export const isMidiNoteInPianoRollViewport = ({
  note,
  viewport,
  includePitch = true,
  beatWidth = BEAT_WIDTH,
  gutterWidth = PIANO_ROLL_GUTTER_WIDTH,
  pitchHeight = DEFAULT_PITCH_HEIGHT,
  pitchCount = PITCH_COUNT,
  minPitch = MIN_PITCH,
  visiblePitches,
  horizontalOverscanBeats = PIANO_ROLL_NOTE_RENDER_OVERSCAN_BEATS,
  verticalOverscanPx = PIANO_ROLL_NOTE_RENDER_OVERSCAN_PX,
}: {
  note: MidiNote
  viewport: PianoRollViewport
  includePitch?: boolean
  beatWidth?: number
  gutterWidth?: number
  pitchHeight?: number
  pitchCount?: number
  minPitch?: number
  visiblePitches?: number[]
  horizontalOverscanBeats?: number
  verticalOverscanPx?: number
}): boolean => {
  const viewportRight = viewport.scrollLeft + Math.max(0, viewport.width)
  const noteLeft = gutterWidth + note.startBeat * beatWidth
  const noteRight = noteLeft + Math.max(MIN_NOTE_DURATION_BEATS, note.durationBeats) * beatWidth
  const horizontalOverscanPx = Math.max(0, horizontalOverscanBeats) * beatWidth
  const isHorizontallyVisible =
    noteRight >= viewport.scrollLeft - horizontalOverscanPx &&
    noteLeft <= viewportRight + horizontalOverscanPx

  if (!isHorizontallyVisible || !includePitch) {
    return isHorizontallyVisible
  }

  const pitchIndex = visiblePitches
    ? getPitchIndex(note.pitch, visiblePitches)
    : pitchCount - 1 - (note.pitch - minPitch)
  const rowCount = visiblePitches?.length ?? pitchCount
  if (pitchIndex < 0 || pitchIndex >= rowCount) return false

  const viewportBottom = viewport.scrollTop + Math.max(0, viewport.height)
  const noteTop = pitchIndex * pitchHeight
  const noteBottom = noteTop + pitchHeight

  return (
    noteBottom >= viewport.scrollTop - verticalOverscanPx &&
    noteTop <= viewportBottom + verticalOverscanPx
  )
}

export const getVisiblePianoRollNotes = (
  notes: MidiNote[],
  viewport: PianoRollViewport,
  options: { includePitch?: boolean; visiblePitches?: number[] } = {}
): MidiNote[] =>
  notes.filter((note) =>
    isMidiNoteInPianoRollViewport({
      note,
      viewport,
      includePitch: options.includePitch ?? true,
      visiblePitches: options.visiblePitches,
    })
  )

export const getMidiVelocityValue = (velocity?: number): number => {
  if (!Number.isFinite(velocity)) {
    return DEFAULT_MIDI_VELOCITY
  }

  if (velocity !== undefined && velocity > 0 && velocity <= 1) {
    return clamp(Math.round(velocity * MAX_MIDI_VELOCITY), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
  }

  return clamp(Math.round(velocity ?? DEFAULT_MIDI_VELOCITY), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
}

export const getMidiProbabilityValue = (probability?: number): number => {
  if (!Number.isFinite(probability)) {
    return DEFAULT_NOTE_PROBABILITY
  }

  return clamp(
    Math.round(probability ?? DEFAULT_NOTE_PROBABILITY),
    MIN_NOTE_PROBABILITY,
    MAX_NOTE_PROBABILITY
  )
}

export const getPianoRollChordPitches = (
  rootPitch: number,
  chordType: PianoRollChordType
): number[] =>
  CHORD_INTERVALS[chordType]
    .map((interval) => rootPitch + interval)
    .filter((pitch) => pitch >= MIN_MIDI_PITCH && pitch <= MAX_MIDI_PITCH)

export const createPianoRollChordNotes = (
  rootNote: MidiNote,
  chordType: PianoRollChordType,
  options: { includeRoot?: boolean } = {}
): MidiNote[] => {
  const includeRoot = options.includeRoot ?? true
  const rootVelocity = getMidiVelocityValue(rootNote.velocity)

  return getPianoRollChordPitches(rootNote.pitch, chordType)
    .filter((pitch) => includeRoot || pitch !== rootNote.pitch)
    .map((pitch) => ({
      ...rootNote,
      id: pitch === rootNote.pitch && includeRoot ? rootNote.id : crypto.randomUUID(),
      pitch,
      velocity: rootVelocity,
    }))
}

export const interpolateVelocityAtX = (points: VelocityPaintPoint[], x: number): number => {
  if (points.length === 0) {
    return DEFAULT_MIDI_VELOCITY
  }

  const sortedPoints = [...points].sort((a, b) => a.x - b.x)
  if (x <= sortedPoints[0].x) {
    return clamp(Math.round(sortedPoints[0].velocity), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
  }

  const lastPoint = sortedPoints[sortedPoints.length - 1]
  if (x >= lastPoint.x) {
    return clamp(Math.round(lastPoint.velocity), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
  }

  for (let index = 1; index < sortedPoints.length; index += 1) {
    const previousPoint = sortedPoints[index - 1]
    const nextPoint = sortedPoints[index]
    if (x > nextPoint.x) continue

    if (previousPoint.x === nextPoint.x) {
      return clamp(Math.round(nextPoint.velocity), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
    }

    const progress = (x - previousPoint.x) / (nextPoint.x - previousPoint.x)
    return clamp(
      Math.round(previousPoint.velocity + (nextPoint.velocity - previousPoint.velocity) * progress),
      MIN_MIDI_VELOCITY,
      MAX_MIDI_VELOCITY
    )
  }

  return clamp(Math.round(lastPoint.velocity), MIN_MIDI_VELOCITY, MAX_MIDI_VELOCITY)
}

export const getVelocityPaintHits = (
  targets: VelocityPaintTarget[],
  points: VelocityPaintPoint[]
): string[] => {
  if (points.length === 0) {
    return []
  }

  const hitIds = new Set<string>()
  const segments =
    points.length === 1
      ? [{ startX: points[0].x, endX: points[0].x }]
      : points.slice(1).map((point, index) => ({
          startX: points[index].x,
          endX: point.x,
        }))

  targets.forEach((target) => {
    segments.forEach((segment) => {
      const segmentLeft = Math.min(segment.startX, segment.endX)
      const segmentRight = Math.max(segment.startX, segment.endX)
      const targetCenter = (target.left + target.right) / 2
      const segmentIntersectsTarget = segmentRight >= target.left && segmentLeft <= target.right
      const targetCenterInSegment = targetCenter >= segmentLeft && targetCenter <= segmentRight

      if (segmentIntersectsTarget || targetCenterInSegment) {
        hitIds.add(target.noteId)
      }
    })
  })

  return Array.from(hitIds)
}

export const createSeededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0

  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

export const humanizeMidiNoteVelocities = (
  notes: MidiNote[],
  amount: HumanizeVelocityAmount,
  targetNoteIds: string[] | null = null,
  random: () => number = Math.random
): MidiNote[] => {
  const range = HUMANIZE_VELOCITY_RANGES[amount]
  const targetIdSet = targetNoteIds ? new Set(targetNoteIds) : null

  return notes.map((note) => {
    if (targetIdSet && !targetIdSet.has(note.id)) {
      return note
    }

    const delta = Math.round((random() * 2 - 1) * range)

    return {
      ...note,
      velocity: clamp(
        getMidiVelocityValue(note.velocity) + delta,
        MIN_MIDI_VELOCITY,
        MAX_MIDI_VELOCITY
      ),
    }
  })
}

export const millisecondsToBeats = (milliseconds: number, bpm: number): number => {
  if (!Number.isFinite(milliseconds) || !Number.isFinite(bpm) || bpm <= 0) return 0
  return Math.max(0, milliseconds) * (bpm / 60_000)
}

export const strumMidiNotes = ({
  notes,
  targetNoteIds,
  direction,
  amountMs,
  bpm,
  velocityRamp,
  clipDurationBeats = Number.POSITIVE_INFINITY,
}: {
  notes: MidiNote[]
  targetNoteIds: string[]
  direction: PianoRollStrumDirection
  amountMs: number
  bpm: number
  velocityRamp: boolean
  clipDurationBeats?: number
}): MidiNote[] => {
  if (targetNoteIds.length < 2) return notes

  const targetIdSet = new Set(targetNoteIds)
  const targetNotes = notes
    .filter((note) => targetIdSet.has(note.id))
    .sort((a, b) => {
      const pitchSort = direction === 'positive' ? a.pitch - b.pitch : b.pitch - a.pitch
      if (pitchSort !== 0) return pitchSort
      if (a.startBeat !== b.startBeat) return a.startBeat - b.startBeat
      return a.id.localeCompare(b.id)
    })

  if (targetNotes.length < 2) return notes

  const beatStep = millisecondsToBeats(amountMs, bpm)
  const centerRank = (targetNotes.length - 1) / 2
  const rankById = new Map(targetNotes.map((note, index) => [note.id, index]))

  return notes.map((note) => {
    const rank = rankById.get(note.id)
    if (rank === undefined) return note

    const durationBeats = getFiniteBeatValue(note.durationBeats, MIN_NOTE_DURATION_BEATS)
    const maxStartBeat = Math.max(0, clipDurationBeats - durationBeats)
    const startBeat = roundBeatValue(
      clamp(getFiniteBeatValue(note.startBeat) + rank * beatStep, 0, maxStartBeat)
    )
    const velocity = velocityRamp
      ? clamp(
          getMidiVelocityValue(note.velocity) + Math.round((rank - centerRank) * 3),
          MIN_MIDI_VELOCITY,
          MAX_MIDI_VELOCITY
        )
      : note.velocity

    return {
      ...note,
      startBeat,
      velocity,
    }
  })
}

export const legatoMidiNotes = (notes: MidiNote[], targetNoteIds: string[]): MidiNote[] => {
  if (targetNoteIds.length === 0 || notes.length < 2) return notes

  const targetIdSet = new Set(targetNoteIds)
  const sortedStartBeats = Array.from(
    new Set(notes.map((note) => roundBeatValue(getFiniteBeatValue(note.startBeat))))
  ).sort((a, b) => a - b)

  return notes.map((note) => {
    if (!targetIdSet.has(note.id)) return note

    const startBeat = roundBeatValue(getFiniteBeatValue(note.startBeat))
    const nextStartBeat = sortedStartBeats.find((candidate) => candidate > startBeat)
    if (nextStartBeat === undefined) return note

    const durationBeats = roundBeatValue(
      Math.max(MIN_NOTE_DURATION_BEATS, nextStartBeat - startBeat)
    )

    return {
      ...note,
      durationBeats,
    }
  })
}

const getGrooveOffset = (beat: number, preset: PianoRollGroovePreset): number => {
  switch (preset) {
    case 'swing8': {
      const eighthIndex = Math.floor(beat / 0.5)
      return eighthIndex % 2 === 1 ? 1 / 6 : 0
    }
    case 'swing16': {
      const sixteenthIndex = Math.floor(beat / 0.25)
      return sixteenthIndex % 2 === 1 ? 1 / 12 : 0
    }
    case 'mpc': {
      const sixteenthIndex = ((Math.floor(beat / 0.25) % 4) + 4) % 4
      return [0, 0.035, -0.015, 0.045][sixteenthIndex]
    }
    case 'shuffle': {
      const sixteenthIndex = ((Math.floor(beat / 0.25) % 4) + 4) % 4
      return [0, 1 / 12, 0, 1 / 24][sixteenthIndex]
    }
  }
}

export const grooveQuantizeMidiNotes = ({
  notes,
  targetNoteIds,
  preset,
  amount,
  originalStartBeats = {},
  clipDurationBeats = Number.POSITIVE_INFINITY,
}: {
  notes: MidiNote[]
  targetNoteIds: string[]
  preset: PianoRollGroovePreset
  amount: number
  originalStartBeats?: Record<string, number>
  clipDurationBeats?: number
}): MidiNote[] => {
  if (targetNoteIds.length === 0) return notes

  const targetIdSet = new Set(targetNoteIds)
  const amountRatio = clamp(Number.isFinite(amount) ? amount : 0, 0, 100) / 100

  return notes.map((note) => {
    if (!targetIdSet.has(note.id)) return note

    const originalStartBeat = getFiniteBeatValue(originalStartBeats[note.id], note.startBeat)
    const durationBeats = getFiniteBeatValue(note.durationBeats, MIN_NOTE_DURATION_BEATS)
    const maxStartBeat = Math.max(0, clipDurationBeats - durationBeats)
    const startBeat = roundBeatValue(
      clamp(
        originalStartBeat + getGrooveOffset(originalStartBeat, preset) * amountRatio,
        0,
        maxStartBeat
      )
    )

    return {
      ...note,
      startBeat,
    }
  })
}

export const transformMidiNotes = ({
  notes,
  targetNoteIds,
  transform,
  amount,
  clipDurationBeats = Number.POSITIVE_INFINITY,
  random = Math.random,
  playableRange,
}: {
  notes: MidiNote[]
  targetNoteIds: string[]
  transform: PianoRollMidiTransform
  amount: number
  clipDurationBeats?: number
  random?: () => number
  playableRange?: PianoRollPlayableRange | null
}): MidiNote[] => {
  if (targetNoteIds.length === 0) return notes

  const targetIdSet = new Set(targetNoteIds)
  const targetNotes = notes.filter((note) => targetIdSet.has(note.id))
  if (targetNotes.length === 0) return notes

  const averageVelocity =
    targetNotes.reduce((sum, note) => sum + getMidiVelocityValue(note.velocity), 0) /
    targetNotes.length

  return notes.map((note) => {
    if (!targetIdSet.has(note.id)) return note

    const durationBeats = getFiniteBeatValue(note.durationBeats, MIN_NOTE_DURATION_BEATS)
    const maxStartBeat = Math.max(0, clipDurationBeats - durationBeats)

    switch (transform) {
      case 'randomVelocity':
        return {
          ...note,
          velocity: clamp(
            getMidiVelocityValue(note.velocity) + Math.round((random() * 2 - 1) * amount),
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }
      case 'randomTiming':
        return {
          ...note,
          startBeat: roundBeatValue(
            clamp(getFiniteBeatValue(note.startBeat) + (random() * 2 - 1) * amount, 0, maxStartBeat)
          ),
        }
      case 'humanize':
        return {
          ...note,
          startBeat: roundBeatValue(
            clamp(
              getFiniteBeatValue(note.startBeat) + (random() * 2 - 1) * (amount / 100),
              0,
              maxStartBeat
            )
          ),
          velocity: clamp(
            getMidiVelocityValue(note.velocity) + Math.round((random() * 2 - 1) * amount),
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }
      case 'compressVelocity':
        return {
          ...note,
          velocity: clamp(
            Math.round(
              getMidiVelocityValue(note.velocity) +
                (averageVelocity - getMidiVelocityValue(note.velocity)) * (amount / 100)
            ),
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }
      case 'expandVelocity':
        return {
          ...note,
          velocity: clamp(
            Math.round(
              averageVelocity +
                (getMidiVelocityValue(note.velocity) - averageVelocity) * (1 + amount / 100)
            ),
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }
      case 'transpose':
        return {
          ...note,
          pitch: clampPitchToPlayableRange(note.pitch + amount, playableRange ?? null),
        }
      case 'scaleVelocity':
        return {
          ...note,
          velocity: clamp(
            Math.round(getMidiVelocityValue(note.velocity) * (amount / 100)),
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }
      case 'lengthen':
        return {
          ...note,
          durationBeats: roundBeatValue(
            Math.max(
              MIN_NOTE_DURATION_BEATS,
              Math.min(
                clipDurationBeats - getFiniteBeatValue(note.startBeat),
                durationBeats * (1 + amount / 100)
              )
            )
          ),
        }
      case 'shorten':
        return {
          ...note,
          durationBeats: roundBeatValue(
            Math.max(MIN_NOTE_DURATION_BEATS, durationBeats * Math.max(0, 1 - amount / 100))
          ),
        }
    }
  })
}

export const normalizeRootNote = (root: string | number): number => {
  if (typeof root === 'number') {
    return ((Math.round(root) % 12) + 12) % 12
  }

  const rootIndex = PITCH_NAMES.findIndex((pitchName) => pitchName === root.trim().toUpperCase())
  return rootIndex === -1 ? 0 : rootIndex
}

export const isPitchInScale = (
  pitch: number,
  root: string | number,
  scale: PianoRollScale
): boolean => {
  const pitchClass = normalizeRootNote(pitch)
  const rootClass = normalizeRootNote(root)
  const interval = (pitchClass - rootClass + 12) % 12

  return SCALE_INTERVALS[scale].includes(interval)
}

export const getPianoRollPitchRows = ({
  root,
  scale,
  foldToScale,
  usedPitches,
  foldToUsedNotes = false,
  minPitch = MIN_PITCH,
  pitchCount = PITCH_COUNT,
}: {
  root: string | number
  scale: PianoRollScale
  foldToScale: boolean
  usedPitches?: number[]
  foldToUsedNotes?: boolean
  minPitch?: number
  pitchCount?: number
}): number[] => {
  const pitches = Array.from(
    { length: pitchCount },
    (_, index) => minPitch + pitchCount - 1 - index
  )
  const usedPitchSet = new Set(usedPitches ?? [])

  return pitches.filter((pitch) => {
    if (foldToScale && !isPitchInScale(pitch, root, scale)) return false
    if (foldToUsedNotes && !usedPitchSet.has(pitch)) return false
    return true
  })
}

const getInstrumentAwarePianoRollPitchRows = ({
  root,
  scale,
  foldToScale,
  usedPitches,
  foldToUsedNotes,
  playableRange,
}: {
  root: string | number
  scale: PianoRollScale
  foldToScale: boolean
  usedPitches: number[]
  foldToUsedNotes: boolean
  playableRange: PianoRollPlayableRange | null
}): number[] => {
  if (!playableRange) {
    return getPianoRollPitchRows({
      root,
      scale,
      foldToScale,
      usedPitches,
      foldToUsedNotes,
    })
  }

  const playableRows = getPianoRollPitchRows({
    root,
    scale,
    foldToScale,
    usedPitches,
    foldToUsedNotes,
    minPitch: playableRange.lowMidi,
    pitchCount: playableRange.highMidi - playableRange.lowMidi + 1,
  })
  const outOfRangeUsedPitches = usedPitches.filter(
    (pitch) => !isPitchInPlayableRange(pitch, playableRange)
  )

  return Array.from(new Set([...playableRows, ...outOfRangeUsedPitches])).sort((a, b) => b - a)
}

export const getPianoRollDrumRows = (usedPitches?: number[], foldToUsedNotes = false): number[] => {
  const usedPitchSet = new Set(usedPitches ?? [])

  return DRUM_KIT_ROWS.map((row) => row.pitch).filter(
    (pitch) => !foldToUsedNotes || usedPitchSet.has(pitch)
  )
}

export const getPianoRollDrumName = (pitch: number): string => getDrumKitNameForPitch(pitch)

const getPitchIndex = (pitch: number, visiblePitches: number[]): number =>
  visiblePitches.indexOf(pitch)

const snapPitchToScale = (pitch: number, root: string | number, scale: PianoRollScale): number => {
  if (isPitchInScale(pitch, root, scale)) {
    return pitch
  }

  for (let distance = 1; distance < 12; distance += 1) {
    const higherPitch = pitch + distance
    if (higherPitch <= MAX_MIDI_PITCH && isPitchInScale(higherPitch, root, scale)) {
      return higherPitch
    }

    const lowerPitch = pitch - distance
    if (lowerPitch >= MIN_MIDI_PITCH && isPitchInScale(lowerPitch, root, scale)) {
      return lowerPitch
    }
  }

  return pitch
}

const getNumericInputValue = (value: string, fallback: number): number => {
  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : fallback
}

const PianoRoll = ({
  selectedClip,
  instrument = null,
  timeSignature = [4, 4],
  activeMidiNotes = [],
  ghostNotes = [],
  playheadSeconds,
  bpm = 120,
  isPlaying = false,
  editorMode = 'piano',
  onUpdateMidiNotes,
  onBeginMidiEdit,
  onAuditionNote,
}: PianoRollProps) => {
  const rootRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const velocityLaneRef = useRef<HTMLDivElement>(null)
  const velocityTooltipRef = useRef<HTMLDivElement>(null)
  const playheadRef = useRef<HTMLDivElement>(null)
  const velocityPlayheadRef = useRef<HTMLDivElement>(null)
  const [snapResolution, setSnapResolution] = useState<PianoRollSnapResolution>('1/4')
  const [humanizeVelocityAmount, setHumanizeVelocityAmount] =
    useState<HumanizeVelocityAmount>('subtle')
  const [quantizeStrength, setQuantizeStrength] = useState<QuantizeStrength>(100)
  const [groovePreset, setGroovePreset] = useState<PianoRollGroovePreset>('swing8')
  const [grooveAmount, setGrooveAmount] = useState(50)
  const [groovedNoteIds, setGroovedNoteIds] = useState<string[]>([])
  const [isFixedDrumLengthEnabled, setIsFixedDrumLengthEnabled] = useState(true)
  const [isTransformPanelOpen, setIsTransformPanelOpen] = useState(false)
  const [midiTransform, setMidiTransform] = useState<PianoRollMidiTransform>('randomVelocity')
  const [midiTransformAmount, setMidiTransformAmount] = useState(
    MIDI_TRANSFORM_DEFAULT_AMOUNTS.randomVelocity
  )
  const [previewMidiNotes, setPreviewMidiNotes] = useState<MidiNote[] | null>(null)
  const [strumDirection, setStrumDirection] = useState<PianoRollStrumDirection>('positive')
  const [strumAmount, setStrumAmount] = useState<PianoRollStrumAmount>('subtle')
  const [customStrumMs, setCustomStrumMs] = useState(30)
  const [isStrumVelocityRampEnabled, setIsStrumVelocityRampEnabled] = useState(false)
  const [shouldQuantizeDuration, setShouldQuantizeDuration] = useState(false)
  const [scaleRoot, setScaleRoot] = useState('C')
  const [scaleType, setScaleType] = useState<PianoRollScale>('major')
  const [chordType, setChordType] = useState<PianoRollChordType>('major')
  const [isScaleSnapEnabled, setIsScaleSnapEnabled] = useState(false)
  const [isFoldToScaleEnabled, setIsFoldToScaleEnabled] = useState(false)
  const [isFoldToUsedNotesEnabled, setIsFoldToUsedNotesEnabled] = useState(false)
  const [showGhostNotes, setShowGhostNotes] = useState(false)
  const [showOtherTrackGhostNotes, setShowOtherTrackGhostNotes] = useState(false)
  const [isChordCreateModeEnabled, setIsChordCreateModeEnabled] = useState(false)
  const [isNoteAuditionEnabled, setIsNoteAuditionEnabled] = useState(true)
  const [areAdvancedMidiToolsOpen, setAreAdvancedMidiToolsOpen] = useState(false)
  const [pitchHeight, setPitchHeight] = useState(DEFAULT_PITCH_HEIGHT)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [viewport, setViewport] = useState<PianoRollViewport>(DEFAULT_PIANO_ROLL_VIEWPORT)
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([])
  const [noteContextMenu, setNoteContextMenu] = useState<{
    noteId: string
    x: number
    y: number
  } | null>(null)
  const [hoveredVelocityNoteId, setHoveredVelocityNoteId] = useState<string | null>(null)
  const [paintedVelocityNoteIds, setPaintedVelocityNoteIds] = useState<string[]>([])
  const [marqueeState, setMarqueeState] = useState<MarqueeState | null>(null)
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false)
  const notes = useMemo(
    () => (selectedClip?.type === 'midi' ? (selectedClip.notes ?? []) : []),
    [selectedClip]
  )
  const notesRef = useRef(notes)
  const editStateRef = useRef<NoteEditState | null>(null)
  const marqueeStateRef = useRef<MarqueeState | null>(null)
  const pendingGridNoteRef = useRef<PendingGridNoteState | null>(null)
  const velocityPaintStateRef = useRef<VelocityPaintState | null>(null)
  const hasRecordedEditHistoryRef = useRef(false)
  const hasInitializedVerticalScrollRef = useRef(false)
  const grooveOriginalStartBeatsRef = useRef<Record<string, number>>({})
  const lastAuditionRef = useRef<{ pitch: number; timestamp: number } | null>(null)
  notesRef.current = notes
  const rawClipDurationBeats =
    selectedClip?.type === 'midi'
      ? durationTimePositionToBeats(selectedClip.duration, timeSignature)
      : 0
  const clipDurationBeats = Math.max(1, Math.min(TOTAL_BEATS, Math.ceil(rawClipDurationBeats)))
  const clipStartBeat =
    selectedClip?.type === 'midi' ? timePositionToBeats(selectedClip.startTime, timeSignature) : 0
  const playbackBeat =
    selectedClip?.type === 'midi' && playheadSeconds !== undefined
      ? getPianoRollPlaybackBeat({
          transportSeconds: playheadSeconds,
          bpm,
          clipStartBeat,
          clipDurationBeats,
        })
      : null
  const snapIncrement = SNAP_BEAT_INCREMENTS[snapResolution]
  const strumAmountMs = strumAmount === 'custom' ? customStrumMs : STRUM_AMOUNT_MS[strumAmount]
  const gridLines = getPianoRollGridLines(TOTAL_BEATS, snapIncrement, timeSignature)
  const usedPitches = useMemo(() => Array.from(new Set(notes.map((note) => note.pitch))), [notes])
  const isDrumMode = editorMode === 'drum'
  const playableRange = useMemo(
    () => (!isDrumMode ? normalizePlayableRange(instrument?.playableRange) : null),
    [instrument?.playableRange, isDrumMode]
  )
  const hasOutOfRangeNotes = useMemo(
    () => playableRange !== null && notes.some((note) => !isPitchInPlayableRange(note.pitch, playableRange)),
    [notes, playableRange]
  )
  const instrumentRangeLabel =
    !isDrumMode && instrument && playableRange
      ? `${instrument.displayName} range: ${formatPitchRange(playableRange)}`
      : null
  const visiblePitches = useMemo(
    () =>
      isDrumMode
        ? getPianoRollDrumRows(usedPitches, isFoldToUsedNotesEnabled)
        : getInstrumentAwarePianoRollPitchRows({
            root: scaleRoot,
            scale: scaleType,
            foldToScale: isFoldToScaleEnabled,
            usedPitches,
            foldToUsedNotes: isFoldToUsedNotesEnabled,
            playableRange,
          }),
    [
      isDrumMode,
      isFoldToScaleEnabled,
      isFoldToUsedNotesEnabled,
      playableRange,
      scaleRoot,
      scaleType,
      usedPitches,
    ]
  )
  const pitchIndexByPitch = useMemo(
    () => new Map(visiblePitches.map((pitch, index) => [pitch, index])),
    [visiblePitches]
  )
  const visiblePitchSet = useMemo(() => new Set(visiblePitches), [visiblePitches])
  const pitchRowCount = visiblePitches.length
  const gridHeight = pitchRowCount * pitchHeight
  const noteIds = useMemo(() => new Set(notes.map((note) => note.id)), [notes])
  const selectedNote = useMemo(
    () => notes.find((note) => note.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  )
  const activeSelectedNoteIds = useMemo(
    () => selectedNoteIds.filter((noteId) => noteIds.has(noteId)),
    [noteIds, selectedNoteIds]
  )
  const targetSelectedNoteIds = useMemo(
    () =>
      activeSelectedNoteIds.length > 0
        ? activeSelectedNoteIds
        : selectedNote
          ? [selectedNote.id]
          : [],
    [activeSelectedNoteIds, selectedNote]
  )
  const previewNoteById = useMemo(
    () => new Map((previewMidiNotes ?? []).map((note) => [note.id, note])),
    [previewMidiNotes]
  )
  const previewedNotes = useMemo(
    () => notes.map((note) => previewNoteById.get(note.id) ?? note),
    [notes, previewNoteById]
  )
  // Profiling target: note and velocity rendering should scale with visible notes, not clip size.
  // In local React render benchmarks, this is the hot path for 1k+ note MIDI clips.
  const visibleNotes = useMemo(
    () => getVisiblePianoRollNotes(previewedNotes, viewport, { visiblePitches }),
    [previewedNotes, viewport, visiblePitches]
  )
  const visibleGhostNotes = useMemo(() => {
    if (!showGhostNotes) return []

    return ghostNotes
      .filter((note) => showOtherTrackGhostNotes || note.source === 'same-track')
      .filter((note) =>
        isMidiNoteInPianoRollViewport({
          note,
          viewport,
          visiblePitches,
        })
      )
  }, [ghostNotes, showGhostNotes, showOtherTrackGhostNotes, viewport, visiblePitches])
  const velocityLaneNotes = useMemo(() => {
    const visibleVelocityNotes = getVisiblePianoRollNotes(previewedNotes, viewport, {
      includePitch: false,
    }).filter(
      (note) =>
        !(isFoldToScaleEnabled || isFoldToUsedNotesEnabled) || visiblePitchSet.has(note.pitch)
    )
    const visibleVelocityNoteIds = new Set(visibleVelocityNotes.map((note) => note.id))
    const startCounts = new Map<number, number>()

    return previewedNotes
      .map((note, index) => {
        const stackIndex = startCounts.get(note.startBeat) ?? 0
        startCounts.set(note.startBeat, stackIndex + 1)
        return { note, index, stackIndex }
      })
      .filter(({ note }) => visibleVelocityNoteIds.has(note.id))
      .sort((a, b) => {
        const aIsHovered = a.note.id === hoveredVelocityNoteId
        const bIsHovered = b.note.id === hoveredVelocityNoteId
        const aIsSelected = targetSelectedNoteIds.includes(a.note.id)
        const bIsSelected = targetSelectedNoteIds.includes(b.note.id)

        if (aIsSelected !== bIsSelected) return aIsSelected ? 1 : -1
        if (aIsHovered !== bIsHovered) return aIsHovered ? 1 : -1
        return a.index - b.index
      })
  }, [
    hoveredVelocityNoteId,
    isFoldToUsedNotesEnabled,
    isFoldToScaleEnabled,
    previewedNotes,
    targetSelectedNoteIds,
    viewport,
    visiblePitchSet,
  ])

  const updateNotes = useCallback(
    (nextNotes: MidiNote[]) => {
      notesRef.current = nextNotes
      onUpdateMidiNotes(nextNotes)
    },
    [onUpdateMidiNotes]
  )

  const auditionNote = useCallback(
    (pitch: number, velocity = DEFAULT_MIDI_VELOCITY) => {
      if (!isNoteAuditionEnabled || !onAuditionNote) return

      const timestamp = performance.now()
      const lastAudition = lastAuditionRef.current
      if (
        lastAudition?.pitch === pitch &&
        timestamp - lastAudition.timestamp < AUDITION_RETRIGGER_INTERVAL_MS
      ) {
        return
      }

      lastAuditionRef.current = { pitch, timestamp }
      onAuditionNote(pitch, velocity)
    },
    [isNoteAuditionEnabled, onAuditionNote]
  )

  const updateViewportFromContainer = useCallback(
    (container: HTMLDivElement) => {
      const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth)
      const safeClientHeight = container.clientHeight || DEFAULT_PIANO_ROLL_VIEWPORT.height
      const safeScrollHeight = container.scrollHeight || gridHeight + VELOCITY_LANE_HEIGHT
      const maxScrollTop = Math.max(0, safeScrollHeight - safeClientHeight)
      const nextScrollLeft = clampPianoRollScrollLeft(container.scrollLeft, maxScrollLeft)
      const nextScrollTop = clampPianoRollScrollTop(container.scrollTop, maxScrollTop)
      const nextViewport = {
        scrollLeft: nextScrollLeft,
        scrollTop: nextScrollTop,
        width: container.clientWidth || DEFAULT_PIANO_ROLL_VIEWPORT.width,
        height: safeClientHeight,
      }

      if (container.scrollLeft !== nextScrollLeft) {
        container.scrollLeft = nextScrollLeft
      }
      if (container.scrollTop !== nextScrollTop) {
        container.scrollTop = nextScrollTop
      }

      setScrollLeft(nextScrollLeft)
      setViewport((current) =>
        current.scrollLeft === nextViewport.scrollLeft &&
        current.scrollTop === nextViewport.scrollTop &&
        current.width === nextViewport.width &&
        current.height === nextViewport.height
          ? current
          : nextViewport
      )
    },
    [gridHeight]
  )

  const getScrollTopForPitch = useCallback(
    (pitch: number, rowHeight = pitchHeight): number => {
      const pitchIndex = pitchIndexByPitch.get(pitch)
      if (pitchIndex === undefined) return viewport.scrollTop

      const viewportHeight =
        containerRef.current?.clientHeight || DEFAULT_PIANO_ROLL_VIEWPORT.height
      const maxScrollTop = Math.max(0, visiblePitches.length * rowHeight - viewportHeight)

      return clampPianoRollScrollTop(
        pitchIndex * rowHeight + rowHeight / 2 - viewportHeight / 2,
        maxScrollTop
      )
    },
    [pitchHeight, pitchIndexByPitch, viewport.scrollTop, visiblePitches.length]
  )

  const scrollToPitch = useCallback(
    (pitch: number) => {
      const container = containerRef.current
      if (!container) return

      container.scrollTop = getScrollTopForPitch(pitch)
      updateViewportFromContainer(container)
    },
    [getScrollTopForPitch, updateViewportFromContainer]
  )

  const handleCenterMiddleC = useCallback(() => {
    scrollToPitch(MIDDLE_C_PITCH)
  }, [scrollToPitch])

  const handleOctaveJump = useCallback(
    (direction: -1 | 1) => {
      const container = containerRef.current
      const viewportHeight = container?.clientHeight || DEFAULT_PIANO_ROLL_VIEWPORT.height
      const centerY = (container?.scrollTop ?? viewport.scrollTop) + viewportHeight / 2
      const centerPitchIndex = clamp(
        Math.round(centerY / pitchHeight),
        0,
        Math.max(0, visiblePitches.length - 1)
      )
      const centerPitch = visiblePitches[centerPitchIndex] ?? MIDDLE_C_PITCH
      scrollToPitch(clamp(centerPitch + direction * 12, MIN_MIDI_PITCH, MAX_MIDI_PITCH))
    },
    [pitchHeight, scrollToPitch, viewport.scrollTop, visiblePitches]
  )

  const handlePitchZoom = useCallback(
    (direction: -1 | 1) => {
      const container = containerRef.current
      const viewportHeight = container?.clientHeight || DEFAULT_PIANO_ROLL_VIEWPORT.height
      const centerY = (container?.scrollTop ?? viewport.scrollTop) + viewportHeight / 2
      const centerPitchIndex = clamp(
        Math.round(centerY / pitchHeight),
        0,
        Math.max(0, visiblePitches.length - 1)
      )
      const centerPitch = visiblePitches[centerPitchIndex] ?? MIDDLE_C_PITCH

      setPitchHeight((current) => {
        const next = clamp(current + direction * 4, MIN_PITCH_HEIGHT, MAX_PITCH_HEIGHT)

        if (container) {
          const pitchIndex = pitchIndexByPitch.get(centerPitch)
          const maxScrollTop = Math.max(0, visiblePitches.length * next - viewportHeight)

          if (pitchIndex !== undefined) {
            container.scrollTop = clampPianoRollScrollTop(
              pitchIndex * next + next / 2 - viewportHeight / 2,
              maxScrollTop
            )
          }
        }

        return next
      })
    },
    [pitchHeight, pitchIndexByPitch, viewport.scrollTop, visiblePitches]
  )

  const selectNoteIds = useCallback((noteIds: string[]) => {
    const uniqueNoteIds = Array.from(new Set(noteIds))
    setSelectedNoteIds(uniqueNoteIds)
    setSelectedNoteId(uniqueNoteIds[uniqueNoteIds.length - 1] ?? null)
  }, [])

  const getGridPosition = useCallback(
    (e: React.MouseEvent): { pitch: number; beat: number } | null => {
      const container = containerRef.current
      if (!container) return null

      const rect = container.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top + container.scrollTop

      if (x < PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH) {
        return null
      }

      const beat = quantizeBeat(
        xToPianoRollBeat({
          x,
          gridLeft: PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH,
          scrollLeft: container.scrollLeft,
          beatWidth: BEAT_WIDTH,
        }),
        snapIncrement
      )
      const pitchIndex = Math.floor(y / pitchHeight)
      const pitch = visiblePitches[pitchIndex]

      if (beat < 0 || beat >= TOTAL_BEATS || pitch === undefined) {
        return null
      }

      return { pitch, beat }
    },
    [pitchHeight, snapIncrement, visiblePitches]
  )

  const getGridPoint = useCallback((event: React.MouseEvent): { x: number; y: number } | null => {
    const container = containerRef.current
    if (!container) return null

    const rect = container.getBoundingClientRect()
    return {
      x: event.clientX - rect.left + container.scrollLeft,
      y: event.clientY - rect.top + container.scrollTop,
    }
  }, [])

  const getNormalizedMarqueeRect = useCallback((state: MarqueeState) => {
    return {
      left: Math.min(state.startX, state.currentX),
      top: Math.min(state.startY, state.currentY),
      right: Math.max(state.startX, state.currentX),
      bottom: Math.max(state.startY, state.currentY),
    }
  }, [])

  const getNoteIdsInMarquee = useCallback(
    (state: MarqueeState): string[] => {
      const rect = getNormalizedMarqueeRect(state)

      return notesRef.current
        .filter((note) => {
          const pitchIndex = pitchIndexByPitch.get(note.pitch) ?? -1
          if (pitchIndex < 0 || pitchIndex >= pitchRowCount) return false

          const left = PIANO_ROLL_GUTTER_WIDTH + note.startBeat * BEAT_WIDTH
          const right = left + note.durationBeats * BEAT_WIDTH
          const top = pitchIndex * pitchHeight
          const bottom = top + pitchHeight

          return (
            right >= rect.left && left <= rect.right && bottom >= rect.top && top <= rect.bottom
          )
        })
        .map((note) => note.id)
    },
    [getNormalizedMarqueeRect, pitchIndexByPitch, pitchRowCount]
  )

  const updateSelectedNotes = useCallback(
    (noteIds: string[], patch: Partial<MidiNote>) => {
      const noteIdSet = new Set(noteIds)
      updateNotes(
        notesRef.current.map((note) => (noteIdSet.has(note.id) ? { ...note, ...patch } : note))
      )
    },
    [updateNotes]
  )

  const createChordFromRootNote = useCallback(
    (rootNote: MidiNote, selectedRootIds: string[] = []) => {
      const chordNotes = createPianoRollChordNotes(rootNote, chordType, {
        includeRoot: false,
      }).filter((note) => isPitchInPlayableRange(note.pitch, playableRange))
      if (chordNotes.length === 0) return

      const nextSelectedNoteIds = Array.from(new Set([...selectedRootIds, rootNote.id]))
      onBeginMidiEdit?.()
      updateNotes([...notesRef.current, ...chordNotes])
      selectNoteIds([...nextSelectedNoteIds, ...chordNotes.map((note) => note.id)])
      auditionNote(rootNote.pitch, getMidiVelocityValue(rootNote.velocity))
    },
    [auditionNote, chordType, onBeginMidiEdit, playableRange, selectNoteIds, updateNotes]
  )

  const getOriginalNotesForEdit = useCallback((noteIds: string[]) => {
    const noteIdSet = new Set(noteIds)
    return notesRef.current
      .filter((note) => noteIdSet.has(note.id))
      .map((note) => ({
        id: note.id,
        startBeat: note.startBeat,
        durationBeats: note.durationBeats,
        pitch: note.pitch,
        velocity: getMidiVelocityValue(note.velocity),
      }))
  }, [])

  const getVelocityPaintPoint = useCallback(
    (event: React.MouseEvent): VelocityPaintPoint | null => {
      const lane = velocityLaneRef.current
      if (!lane) return null

      const rect = lane.getBoundingClientRect()
      const localY = event.clientY - rect.top
      const velocity = clamp(
        Math.round(MAX_MIDI_VELOCITY - (localY / VELOCITY_LANE_HEIGHT) * MAX_MIDI_VELOCITY),
        MIN_MIDI_VELOCITY,
        MAX_MIDI_VELOCITY
      )

      return {
        x: event.clientX - rect.left,
        velocity,
      }
    },
    []
  )

  const getVelocityPaintTargets = useCallback((paintNotes: MidiNote[]): VelocityPaintTarget[] => {
    const startCounts = new Map<number, number>()

    return paintNotes.map((note) => {
      const stackIndex = startCounts.get(note.startBeat) ?? 0
      startCounts.set(note.startBeat, stackIndex + 1)
      const left =
        PIANO_ROLL_GUTTER_WIDTH +
        note.startBeat * BEAT_WIDTH +
        stackIndex * VELOCITY_BAR_STACK_OFFSET

      return {
        noteId: note.id,
        left,
        right: left + VELOCITY_BAR_WIDTH,
      }
    })
  }, [])

  const applyVelocityPaint = useCallback(
    (points: VelocityPaintPoint[]) => {
      const currentNotes = notesRef.current
      const targets = getVelocityPaintTargets(currentNotes)
      const hitNoteIds = getVelocityPaintHits(targets, points)

      setPaintedVelocityNoteIds(hitNoteIds)
      if (hitNoteIds.length === 0) return

      const hitNoteIdSet = new Set(hitNoteIds)
      updateNotes(
        currentNotes.map((note) => {
          if (!hitNoteIdSet.has(note.id)) return note
          const target = targets.find((candidate) => candidate.noteId === note.id)
          if (!target) return note

          return {
            ...note,
            velocity: interpolateVelocityAtX(points, (target.left + target.right) / 2),
          }
        })
      )
    },
    [getVelocityPaintTargets, updateNotes]
  )

  const updateVelocityTooltip = useCallback(
    (event: React.MouseEvent, velocity: number, isSelected: boolean) => {
      const lane = velocityLaneRef.current
      const tooltip = velocityTooltipRef.current
      if (!lane || !tooltip) return

      const rect = lane.getBoundingClientRect()
      const tooltipWidth = tooltip.offsetWidth || VELOCITY_TOOLTIP_WIDTH
      const tooltipHeight = tooltip.offsetHeight || VELOCITY_TOOLTIP_HEIGHT
      const localX = event.clientX - rect.left
      const localY = event.clientY - rect.top
      const x = clamp(
        localX + VELOCITY_TOOLTIP_OFFSET,
        4,
        Math.max(4, rect.width - tooltipWidth - 4)
      )
      const y = clamp(
        localY - tooltipHeight - VELOCITY_TOOLTIP_OFFSET,
        4,
        Math.max(4, rect.height - tooltipHeight - 4)
      )

      tooltip.textContent = `Velocity: ${velocity}`
      tooltip.style.transform = `translate(${x}px, ${y}px)`
      tooltip.classList.add('piano-roll__velocity-tooltip--visible')
      tooltip.classList.toggle('piano-roll__velocity-tooltip--selected', isSelected)
      tooltip.setAttribute('aria-hidden', 'false')
    },
    []
  )

  const hideVelocityTooltip = useCallback(() => {
    const tooltip = velocityTooltipRef.current
    if (!tooltip) return

    tooltip.classList.remove(
      'piano-roll__velocity-tooltip--visible',
      'piano-roll__velocity-tooltip--selected'
    )
    tooltip.setAttribute('aria-hidden', 'true')
    tooltip.textContent = ''
  }, [])

  const startVelocityPaint = useCallback(
    (event: React.MouseEvent) => {
      const point = getVelocityPaintPoint(event)
      if (!point) return

      event.preventDefault()
      onBeginMidiEdit?.()
      rootRef.current?.focus()
      editStateRef.current = null
      velocityPaintStateRef.current = { points: [point] }
      updateVelocityTooltip(event, point.velocity, true)
      applyVelocityPaint([point])
    },
    [applyVelocityPaint, getVelocityPaintPoint, onBeginMidiEdit, updateVelocityTooltip]
  )

  const updateSelectedNote = useCallback(
    (patch: Partial<MidiNote>) => {
      const noteIds =
        targetSelectedNoteIds.length > 0
          ? targetSelectedNoteIds
          : selectedNoteId
            ? [selectedNoteId]
            : []
      if (noteIds.length === 0) return
      onBeginMidiEdit?.()
      updateSelectedNotes(noteIds, patch)
    },
    [onBeginMidiEdit, selectedNoteId, targetSelectedNoteIds, updateSelectedNotes]
  )

  const handleInspectorPitchChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateSelectedNote({
        pitch: clampPitchToPlayableRange(
          getNumericInputValue(event.currentTarget.value, MIN_MIDI_PITCH),
          playableRange
        ),
      })
    },
    [playableRange, updateSelectedNote]
  )

  const handleInspectorStartBeatChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateSelectedNote({
        startBeat: Math.max(0, getNumericInputValue(event.currentTarget.value, 0)),
      })
    },
    [updateSelectedNote]
  )

  const handleInspectorDurationChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateSelectedNote({
        durationBeats: Math.max(
          MIN_NOTE_DURATION_BEATS,
          getNumericInputValue(event.currentTarget.value, MIN_NOTE_DURATION_BEATS)
        ),
      })
    },
    [updateSelectedNote]
  )

  const handleInspectorVelocityChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateSelectedNote({
        velocity: clamp(
          Math.round(getNumericInputValue(event.currentTarget.value, MIN_MIDI_VELOCITY)),
          MIN_MIDI_VELOCITY,
          MAX_MIDI_VELOCITY
        ),
      })
    },
    [updateSelectedNote]
  )

  const handleInspectorProbabilityChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      updateSelectedNote({
        probability: clamp(
          Math.round(getNumericInputValue(event.currentTarget.value, DEFAULT_NOTE_PROBABILITY)),
          MIN_NOTE_PROBABILITY,
          MAX_NOTE_PROBABILITY
        ),
      })
    },
    [updateSelectedNote]
  )

  const handleHumanizeVelocity = useCallback(() => {
    if (notesRef.current.length === 0) return

    onBeginMidiEdit?.()
    updateNotes(
      humanizeMidiNoteVelocities(
        notesRef.current,
        humanizeVelocityAmount,
        targetSelectedNoteIds.length > 0 ? targetSelectedNoteIds : null
      )
    )
  }, [humanizeVelocityAmount, onBeginMidiEdit, targetSelectedNoteIds, updateNotes])

  const handleQuantize = useCallback(() => {
    if (notesRef.current.length === 0) return

    const currentNotes = notesRef.current
    const nextNotes = quantizeMidiNotes(
      currentNotes,
      snapIncrement,
      quantizeStrength,
      shouldQuantizeDuration,
      targetSelectedNoteIds.length > 0 ? targetSelectedNoteIds : null
    )

    if (!haveMidiNotesChanged(currentNotes, nextNotes)) return

    onBeginMidiEdit?.()
    updateNotes(nextNotes)
  }, [
    onBeginMidiEdit,
    quantizeStrength,
    shouldQuantizeDuration,
    snapIncrement,
    targetSelectedNoteIds,
    updateNotes,
  ])

  const handleApplyGroove = useCallback(() => {
    if (targetSelectedNoteIds.length === 0) return

    const currentNotes = notesRef.current
    const targetNoteIdSet = new Set(targetSelectedNoteIds)
    const nextOriginalStartBeats = { ...grooveOriginalStartBeatsRef.current }

    currentNotes.forEach((note) => {
      if (!targetNoteIdSet.has(note.id)) return
      if (nextOriginalStartBeats[note.id] === undefined) {
        nextOriginalStartBeats[note.id] = getFiniteBeatValue(note.startBeat)
      }
    })

    const nextNotes = grooveQuantizeMidiNotes({
      notes: currentNotes,
      targetNoteIds: targetSelectedNoteIds,
      preset: groovePreset,
      amount: grooveAmount,
      originalStartBeats: nextOriginalStartBeats,
      clipDurationBeats,
    })

    if (!haveMidiNotesChanged(currentNotes, nextNotes)) return

    grooveOriginalStartBeatsRef.current = nextOriginalStartBeats
    onBeginMidiEdit?.()
    updateNotes(nextNotes)
    setGroovedNoteIds((current) =>
      Array.from(new Set([...current, ...targetSelectedNoteIds])).filter((noteId) =>
        noteIds.has(noteId)
      )
    )
  }, [
    clipDurationBeats,
    grooveAmount,
    groovePreset,
    noteIds,
    onBeginMidiEdit,
    targetSelectedNoteIds,
    updateNotes,
  ])

  const handleApplyStrum = useCallback(() => {
    if (targetSelectedNoteIds.length < 2) return

    const currentNotes = notesRef.current
    const nextNotes = strumMidiNotes({
      notes: currentNotes,
      targetNoteIds: targetSelectedNoteIds,
      direction: strumDirection,
      amountMs: strumAmountMs,
      bpm,
      velocityRamp: isStrumVelocityRampEnabled,
      clipDurationBeats,
    })

    if (!haveMidiNotesChanged(currentNotes, nextNotes)) return

    onBeginMidiEdit?.()
    updateNotes(nextNotes)
  }, [
    bpm,
    clipDurationBeats,
    isStrumVelocityRampEnabled,
    onBeginMidiEdit,
    strumAmountMs,
    strumDirection,
    targetSelectedNoteIds,
    updateNotes,
  ])

  const handleApplyLegato = useCallback(() => {
    if (targetSelectedNoteIds.length === 0) return

    const currentNotes = notesRef.current
    const nextNotes = legatoMidiNotes(currentNotes, targetSelectedNoteIds)

    if (!haveMidiNotesChanged(currentNotes, nextNotes)) return

    onBeginMidiEdit?.()
    updateNotes(nextNotes)
  }, [onBeginMidiEdit, targetSelectedNoteIds, updateNotes])

  const getMidiTransformPreview = useCallback((): MidiNote[] | null => {
    if (targetSelectedNoteIds.length === 0) return null

    return transformMidiNotes({
      notes: notesRef.current,
      targetNoteIds: targetSelectedNoteIds,
      transform: midiTransform,
      amount: midiTransformAmount,
      clipDurationBeats,
      playableRange,
    })
  }, [clipDurationBeats, midiTransform, midiTransformAmount, playableRange, targetSelectedNoteIds])

  const handlePreviewMidiTransform = useCallback(() => {
    const nextNotes = getMidiTransformPreview()
    if (!nextNotes) return

    setPreviewMidiNotes(nextNotes)
  }, [getMidiTransformPreview])

  const handleApplyMidiTransform = useCallback(() => {
    const nextNotes = previewMidiNotes ?? getMidiTransformPreview()
    if (!nextNotes || !haveMidiNotesChanged(notesRef.current, nextNotes)) return

    onBeginMidiEdit?.()
    updateNotes(nextNotes)
    setPreviewMidiNotes(null)
  }, [getMidiTransformPreview, onBeginMidiEdit, previewMidiNotes, updateNotes])

  const handleClearMidiTransformPreview = useCallback(() => {
    setPreviewMidiNotes(null)
  }, [])

  const handlePianoKeyMouseDown = useCallback(
    (pitch: number) => (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault()
      event.stopPropagation()
      rootRef.current?.focus()
      auditionNote(pitch)
    },
    [auditionNote]
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      const pos = getGridPosition(e)
      if (!pos) return
      const startBeat = clamp(pos.beat, 0, Math.max(0, clipDurationBeats - snapIncrement))
      const pitch = isScaleSnapEnabled
        ? clampPitchToPlayableRange(snapPitchToScale(pos.pitch, scaleRoot, scaleType), playableRange)
        : pos.pitch
      if (!isPitchInPlayableRange(pitch, playableRange)) return

      const point = getGridPoint(e)
      if (!point) return

      if (!(e.shiftKey || e.metaKey || e.ctrlKey)) {
        selectNoteIds([])
      }
      rootRef.current?.focus()
      let createdNoteIds: string[] = []
      if (!(e.shiftKey || e.metaKey || e.ctrlKey)) {
        onBeginMidiEdit?.()
        const createdNoteDuration = getPianoRollCreatedNoteDuration({
          isDrumMode,
          isFixedDrumLengthEnabled,
          snapIncrement,
          inheritedDurationBeats: selectedNote?.durationBeats,
        })
        const rootNote: MidiNote = {
          id: crypto.randomUUID(),
          pitch,
          startBeat,
          durationBeats: clamp(
            createdNoteDuration,
            MIN_NOTE_DURATION_BEATS,
            Math.max(MIN_NOTE_DURATION_BEATS, clipDurationBeats - startBeat)
          ),
          velocity: DEFAULT_MIDI_VELOCITY,
          probability: DEFAULT_NOTE_PROBABILITY,
        }
        const newNotes = isChordCreateModeEnabled
          ? createPianoRollChordNotes(rootNote, chordType).filter((note) =>
              isPitchInPlayableRange(note.pitch, playableRange)
            )
          : [rootNote]
        if (newNotes.length === 0) return
        createdNoteIds = newNotes.map((note) => note.id)
        updateNotes([...notesRef.current, ...newNotes])
        selectNoteIds(newNotes.map((note) => note.id))
        auditionNote(pitch, rootNote.velocity)
      }
      pendingGridNoteRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        pitch,
        startBeat,
        createdNoteIds,
      }
      const nextMarqueeState = {
        startX: point.x,
        startY: point.y,
        currentX: point.x,
        currentY: point.y,
        baseSelectedNoteIds: e.shiftKey || e.metaKey || e.ctrlKey ? targetSelectedNoteIds : [],
        additive: e.shiftKey || e.metaKey || e.ctrlKey,
        didDrag: false,
      }
      marqueeStateRef.current = nextMarqueeState
      setMarqueeState(nextMarqueeState)
    },
    [
      clipDurationBeats,
      chordType,
      getGridPosition,
      getGridPoint,
      isChordCreateModeEnabled,
      isDrumMode,
      isFixedDrumLengthEnabled,
      isScaleSnapEnabled,
      onBeginMidiEdit,
      playableRange,
      scaleRoot,
      scaleType,
      selectNoteIds,
      selectedNote?.durationBeats,
      snapIncrement,
      auditionNote,
      targetSelectedNoteIds,
      updateNotes,
    ]
  )

  const handleNoteMouseDown = useCallback(
    (note: MidiNote, mode: 'move' | 'resize') => (e: React.MouseEvent) => {
      e.stopPropagation()
      hasRecordedEditHistoryRef.current = false
      const existingSelection =
        targetSelectedNoteIds.length > 0
          ? targetSelectedNoteIds
          : selectedNoteId
            ? [selectedNoteId]
            : []
      const isToggleSelection = e.metaKey || e.ctrlKey
      const isAdditiveSelection = e.shiftKey
      let nextSelection: string[]

      if (isToggleSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection.filter((noteId) => noteId !== note.id)
          : [...existingSelection, note.id]
      } else if (isAdditiveSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection
          : [...existingSelection, note.id]
      } else if (existingSelection.length > 1 && existingSelection.includes(note.id)) {
        nextSelection = existingSelection
      } else {
        nextSelection = [note.id]
      }

      selectNoteIds(nextSelection)
      auditionNote(note.pitch, getMidiVelocityValue(note.velocity))
      if (isToggleSelection && !nextSelection.includes(note.id)) {
        editStateRef.current = null
        return
      }

      rootRef.current?.focus()
      const editedNoteIds = mode === 'move' || mode === 'resize' ? nextSelection : [note.id]
      editStateRef.current = {
        mode,
        noteId: note.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originalStartBeat: note.startBeat,
        originalDurationBeats: note.durationBeats,
        originalPitch: note.pitch,
        originalVelocity: getMidiVelocityValue(note.velocity),
        editedNoteIds,
        originalNotes: getOriginalNotesForEdit(editedNoteIds),
      }
    },
    [getOriginalNotesForEdit, auditionNote, selectNoteIds, selectedNoteId, targetSelectedNoteIds]
  )

  const handleVelocityMouseDown = useCallback(
    (note: MidiNote) => (e: React.MouseEvent) => {
      e.stopPropagation()
      if (e.shiftKey) {
        startVelocityPaint(e)
        return
      }

      const velocity = getMidiVelocityValue(note.velocity)
      hasRecordedEditHistoryRef.current = false
      const existingSelection =
        targetSelectedNoteIds.length > 0
          ? targetSelectedNoteIds
          : selectedNoteId
            ? [selectedNoteId]
            : []
      const isToggleSelection = e.metaKey || e.ctrlKey
      const isAdditiveSelection = e.shiftKey
      let nextSelection: string[]

      if (isToggleSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection.filter((noteId) => noteId !== note.id)
          : [...existingSelection, note.id]
      } else if (isAdditiveSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection
          : [...existingSelection, note.id]
      } else if (existingSelection.length > 1 && existingSelection.includes(note.id)) {
        nextSelection = existingSelection
      } else {
        nextSelection = [note.id]
      }

      selectNoteIds(nextSelection)
      if (isToggleSelection && !nextSelection.includes(note.id)) {
        editStateRef.current = null
        return
      }

      rootRef.current?.focus()
      const editedNoteIds = nextSelection.includes(note.id) ? nextSelection : [note.id]
      editStateRef.current = {
        mode: 'velocity',
        noteId: note.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originalStartBeat: note.startBeat,
        originalDurationBeats: note.durationBeats,
        originalPitch: note.pitch,
        originalVelocity: velocity,
        editedNoteIds,
        originalNotes: getOriginalNotesForEdit(editedNoteIds),
      }
      updateVelocityTooltip(e, velocity, true)
    },
    [
      getOriginalNotesForEdit,
      selectNoteIds,
      selectedNoteId,
      startVelocityPaint,
      targetSelectedNoteIds,
      updateVelocityTooltip,
    ]
  )

  const selectNoteFromKeyboard = useCallback(
    (note: MidiNote, event: React.KeyboardEvent<HTMLElement>, audition = false) => {
      if (event.key !== 'Enter' && event.key !== ' ') return

      event.preventDefault()
      event.stopPropagation()

      const existingSelection =
        targetSelectedNoteIds.length > 0
          ? targetSelectedNoteIds
          : selectedNoteId
            ? [selectedNoteId]
            : []
      const isToggleSelection = event.metaKey || event.ctrlKey
      const isAdditiveSelection = event.shiftKey
      let nextSelection: string[]

      if (isToggleSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection.filter((noteId) => noteId !== note.id)
          : [...existingSelection, note.id]
      } else if (isAdditiveSelection) {
        nextSelection = existingSelection.includes(note.id)
          ? existingSelection
          : [...existingSelection, note.id]
      } else if (existingSelection.length > 1 && existingSelection.includes(note.id)) {
        nextSelection = existingSelection
      } else {
        nextSelection = [note.id]
      }

      selectNoteIds(nextSelection)
      if (audition && nextSelection.includes(note.id)) {
        auditionNote(note.pitch, getMidiVelocityValue(note.velocity))
      }
    },
    [auditionNote, selectNoteIds, selectedNoteId, targetSelectedNoteIds]
  )

  const handleNoteKeyboardSelect = useCallback(
    (note: MidiNote) => (event: React.KeyboardEvent<HTMLDivElement>) => {
      selectNoteFromKeyboard(note, event, true)
    },
    [selectNoteFromKeyboard]
  )

  const handleVelocityKeyboardSelect = useCallback(
    (note: MidiNote) => (event: React.KeyboardEvent<HTMLDivElement>) => {
      selectNoteFromKeyboard(note, event)
    },
    [selectNoteFromKeyboard]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const paintState = velocityPaintStateRef.current
      if (paintState) {
        const point = getVelocityPaintPoint(e)
        if (!point) return

        const nextPoints = [...paintState.points, point]
        velocityPaintStateRef.current = { points: nextPoints }
        updateVelocityTooltip(e, point.velocity, true)
        applyVelocityPaint(nextPoints)
        return
      }

      const marquee = marqueeStateRef.current
      if (marquee) {
        const point = getGridPoint(e)
        if (!point) return

        const nextMarqueeState = {
          ...marquee,
          currentX: Math.max(PIANO_ROLL_GUTTER_WIDTH, point.x),
          currentY: clamp(point.y, 0, gridHeight),
          didDrag:
            marquee.didDrag ||
            Math.abs(e.clientX - (pendingGridNoteRef.current?.startClientX ?? e.clientX)) > 4 ||
            Math.abs(e.clientY - (pendingGridNoteRef.current?.startClientY ?? e.clientY)) > 4,
        }
        marqueeStateRef.current = nextMarqueeState
        setMarqueeState(nextMarqueeState)
        return
      }

      const editState = editStateRef.current
      if (!editState) return

      const currentNotes = notesRef.current
      const editedNote = currentNotes.find((note) => note.id === editState.noteId)
      if (!editedNote) return

      if (!hasRecordedEditHistoryRef.current && editState.mode !== 'draw') {
        onBeginMidiEdit?.()
        hasRecordedEditHistoryRef.current = true
      }

      const deltaBeats = snapBeat((e.clientX - editState.startClientX) / BEAT_WIDTH, snapIncrement)
      const deltaPitches = Math.round((editState.startClientY - e.clientY) / pitchHeight)

      if (editState.mode === 'velocity') {
        const deltaVelocity = Math.round(
          ((editState.startClientY - e.clientY) / VELOCITY_LANE_HEIGHT) * MAX_MIDI_VELOCITY
        )
        const editedNoteIdSet = new Set(editState.editedNoteIds)
        let tooltipVelocity = editState.originalVelocity
        updateNotes(
          currentNotes.map((note) => {
            if (!editedNoteIdSet.has(note.id)) return note

            const originalNote = editState.originalNotes.find(
              (candidate) => candidate.id === note.id
            )
            const velocity = clamp(
              (originalNote?.velocity ?? editState.originalVelocity) + deltaVelocity,
              MIN_MIDI_VELOCITY,
              MAX_MIDI_VELOCITY
            )
            if (note.id === editState.noteId) {
              tooltipVelocity = velocity
            }
            return { ...note, velocity }
          })
        )
        updateVelocityTooltip(e, tooltipVelocity, true)
        return
      }

      if (editState.mode === 'move') {
        const editedNoteIdSet = new Set(editState.editedNoteIds)
        let nextAuditionPitch: number | null = null
        let nextAuditionVelocity = DEFAULT_MIDI_VELOCITY
        updateNotes(
          currentNotes.map((note) => {
            if (!editedNoteIdSet.has(note.id)) return note
            const originalNote = editState.originalNotes.find(
              (candidate) => candidate.id === note.id
            )
            if (!originalNote) return note

            const maxStartBeat = Math.max(0, clipDurationBeats - originalNote.durationBeats)
            const originalPitchIndex = pitchIndexByPitch.get(originalNote.pitch)
            const movedPitch =
              originalPitchIndex === undefined
                ? originalNote.pitch + deltaPitches
                : (visiblePitches[clamp(originalPitchIndex - deltaPitches, 0, pitchRowCount - 1)] ??
                  originalNote.pitch)
            const snappedMovedPitch = isScaleSnapEnabled
              ? snapPitchToScale(movedPitch, scaleRoot, scaleType)
              : movedPitch
            const nextPitch = clampPitchToPlayableRange(snappedMovedPitch, playableRange)
            if (note.id === editState.noteId) {
              nextAuditionPitch = nextPitch
              nextAuditionVelocity = getMidiVelocityValue(note.velocity)
            }
            return {
              ...note,
              startBeat: clamp(
                quantizeBeat(originalNote.startBeat + deltaBeats, snapIncrement),
                0,
                maxStartBeat
              ),
              pitch: nextPitch,
            }
          })
        )
        if (nextAuditionPitch !== null) {
          auditionNote(nextAuditionPitch, nextAuditionVelocity)
        }
        return
      }

      const editedNoteIdSet = new Set(editState.editedNoteIds)
      updateNotes(
        currentNotes.map((note) => {
          if (!editedNoteIdSet.has(note.id)) return note
          const originalNote = editState.originalNotes.find((candidate) => candidate.id === note.id)
          if (!originalNote) return note

          const newDuration = clamp(
            quantizeBeat(originalNote.durationBeats + deltaBeats, snapIncrement),
            snapIncrement,
            Math.max(snapIncrement, clipDurationBeats - originalNote.startBeat)
          )
          return { ...note, durationBeats: newDuration }
        })
      )
    },
    [
      applyVelocityPaint,
      clipDurationBeats,
      getGridPoint,
      getVelocityPaintPoint,
      gridHeight,
      isScaleSnapEnabled,
      onBeginMidiEdit,
      playableRange,
      pitchIndexByPitch,
      pitchRowCount,
      scaleRoot,
      scaleType,
      snapIncrement,
      auditionNote,
      updateNotes,
      updateVelocityTooltip,
      visiblePitches,
    ]
  )

  const handleMouseUp = useCallback(() => {
    if (marqueeStateRef.current) {
      const marquee = marqueeStateRef.current
      const pendingGridNote = pendingGridNoteRef.current

      marqueeStateRef.current = null
      pendingGridNoteRef.current = null
      setMarqueeState(null)

      if (marquee.didDrag) {
        if (pendingGridNote && pendingGridNote.createdNoteIds.length > 0) {
          const createdNoteIdSet = new Set(pendingGridNote.createdNoteIds)
          updateNotes(notesRef.current.filter((note) => !createdNoteIdSet.has(note.id)))
        }
        const marqueeNoteIds = getNoteIdsInMarquee(marquee)
        selectNoteIds(
          marquee.additive ? [...marquee.baseSelectedNoteIds, ...marqueeNoteIds] : marqueeNoteIds
        )
      } else if (pendingGridNote && pendingGridNote.createdNoteIds.length === 0) {
        onBeginMidiEdit?.()
        const createdNoteDuration = getPianoRollCreatedNoteDuration({
          isDrumMode,
          isFixedDrumLengthEnabled,
          snapIncrement,
          inheritedDurationBeats: selectedNote?.durationBeats,
        })
        const rootNote: MidiNote = {
          id: crypto.randomUUID(),
          pitch: pendingGridNote.pitch,
          startBeat: pendingGridNote.startBeat,
          durationBeats: clamp(
            createdNoteDuration,
            MIN_NOTE_DURATION_BEATS,
            Math.max(MIN_NOTE_DURATION_BEATS, clipDurationBeats - pendingGridNote.startBeat)
          ),
          velocity: DEFAULT_MIDI_VELOCITY,
        }
        const newNotes = isChordCreateModeEnabled
          ? createPianoRollChordNotes(rootNote, chordType).filter((note) =>
              isPitchInPlayableRange(note.pitch, playableRange)
            )
          : [rootNote]
        if (newNotes.length === 0) return

        updateNotes([...notesRef.current, ...newNotes])
        selectNoteIds(newNotes.map((note) => note.id))
        editStateRef.current = {
          mode: 'draw',
          noteId: rootNote.id,
          startClientX: pendingGridNote.startClientX,
          startClientY: pendingGridNote.startClientY,
          originalStartBeat: rootNote.startBeat,
          originalDurationBeats: rootNote.durationBeats,
          originalPitch: rootNote.pitch,
          originalVelocity: getMidiVelocityValue(rootNote.velocity),
          editedNoteIds: newNotes.map((note) => note.id),
          originalNotes: newNotes.map((note) => ({
            id: note.id,
            startBeat: note.startBeat,
            durationBeats: note.durationBeats,
            pitch: note.pitch,
            velocity: getMidiVelocityValue(note.velocity),
          })),
        }
      }
    }

    if (editStateRef.current?.mode === 'velocity') {
      hideVelocityTooltip()
    }
    if (velocityPaintStateRef.current) {
      hideVelocityTooltip()
    }
    editStateRef.current = null
    velocityPaintStateRef.current = null
    hasRecordedEditHistoryRef.current = false
    setPaintedVelocityNoteIds([])
  }, [
    getNoteIdsInMarquee,
    hideVelocityTooltip,
    chordType,
    clipDurationBeats,
    isChordCreateModeEnabled,
    isDrumMode,
    isFixedDrumLengthEnabled,
    onBeginMidiEdit,
    playableRange,
    selectNoteIds,
    selectedNote?.durationBeats,
    snapIncrement,
    updateNotes,
  ])

  const handleVelocityLaneMouseDown = useCallback(
    (event: React.MouseEvent) => {
      if (!event.shiftKey) return
      startVelocityPaint(event)
    },
    [startVelocityPaint]
  )

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      const noteIdsToDelete = targetSelectedNoteIds.includes(noteId)
        ? targetSelectedNoteIds
        : [noteId]
      const noteIdSet = new Set(noteIdsToDelete)
      onBeginMidiEdit?.()
      updateNotes(notesRef.current.filter((note) => !noteIdSet.has(note.id)))
      setSelectedNoteIds((current) => current.filter((selectedId) => !noteIdSet.has(selectedId)))
      setSelectedNoteId((current) => (current && noteIdSet.has(current) ? null : current))
      setHoveredVelocityNoteId((current) => (current && noteIdSet.has(current) ? null : current))
    },
    [onBeginMidiEdit, targetSelectedNoteIds, updateNotes]
  )

  const handleNoteContextMenu = useCallback(
    (event: React.MouseEvent, noteId: string) => {
      event.preventDefault()
      event.stopPropagation()
      if (!targetSelectedNoteIds.includes(noteId)) {
        selectNoteIds([noteId])
      }
      setNoteContextMenu({ noteId, x: event.clientX, y: event.clientY })
    },
    [selectNoteIds, targetSelectedNoteIds]
  )

  const applyVelocityPreset = useCallback(
    (noteId: string, velocity: number) => {
      const noteIdsToUpdate = targetSelectedNoteIds.includes(noteId)
        ? targetSelectedNoteIds
        : [noteId]
      const noteIdSet = new Set(noteIdsToUpdate)

      onBeginMidiEdit?.()
      updateNotes(
        notesRef.current.map((note) => (noteIdSet.has(note.id) ? { ...note, velocity } : note))
      )
    },
    [onBeginMidiEdit, targetSelectedNoteIds, updateNotes]
  )

  const convertNoteToChord = useCallback(
    (noteId: string, nextChordType: PianoRollChordType) => {
      const rootNote = notesRef.current.find((note) => note.id === noteId)
      if (!rootNote) return

      const chordNotes = createPianoRollChordNotes(rootNote, nextChordType, {
        includeRoot: false,
      }).filter((note) => isPitchInPlayableRange(note.pitch, playableRange))
      if (chordNotes.length === 0) return

      const selectedRootIds = targetSelectedNoteIds.includes(noteId) ? targetSelectedNoteIds : []
      onBeginMidiEdit?.()
      updateNotes([...notesRef.current, ...chordNotes])
      selectNoteIds(
        Array.from(new Set([...selectedRootIds, noteId, ...chordNotes.map((note) => note.id)]))
      )
      auditionNote(rootNote.pitch, getMidiVelocityValue(rootNote.velocity))
    },
    [auditionNote, onBeginMidiEdit, playableRange, selectNoteIds, targetSelectedNoteIds, updateNotes]
  )

  const handleCreateChordFromSelection = useCallback(() => {
    const rootNoteId = targetSelectedNoteIds[targetSelectedNoteIds.length - 1] ?? selectedNoteId
    const rootNote = rootNoteId
      ? notesRef.current.find((note) => note.id === rootNoteId)
      : notesRef.current[notesRef.current.length - 1]

    if (!rootNote) return

    createChordFromRootNote(
      rootNote,
      targetSelectedNoteIds.includes(rootNote.id) ? targetSelectedNoteIds : []
    )
  }, [createChordFromRootNote, selectedNoteId, targetSelectedNoteIds])

  const noteContextMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!noteContextMenu) return []

    return [
      { id: 'quantize', label: 'Quantize', shortcut: 'Q', onSelect: handleQuantize },
      { id: 'humanize', label: 'Humanize', onSelect: handleHumanizeVelocity },
      { id: 'legato', label: 'Legato', onSelect: handleApplyLegato },
      {
        id: 'convert-to-chord',
        label: 'Convert To Chord',
        children: CHORD_TYPE_OPTIONS.map((option) => ({
          id: `convert-to-chord-${option}`,
          label: CHORD_LABELS[option],
          onSelect: () => convertNoteToChord(noteContextMenu.noteId, option),
        })),
      },
      {
        id: 'velocity',
        label: 'Velocity preset',
        children: [
          {
            id: 'velocity-soft',
            label: 'Soft 48',
            onSelect: () => applyVelocityPreset(noteContextMenu.noteId, 48),
          },
          {
            id: 'velocity-medium',
            label: 'Medium 80',
            onSelect: () => applyVelocityPreset(noteContextMenu.noteId, 80),
          },
          {
            id: 'velocity-hard',
            label: 'Hard 112',
            onSelect: () => applyVelocityPreset(noteContextMenu.noteId, 112),
          },
          {
            id: 'velocity-full',
            label: 'Full 127',
            onSelect: () => applyVelocityPreset(noteContextMenu.noteId, 127),
          },
        ],
      },
      {
        id: 'delete',
        label: 'Delete',
        shortcut: 'Delete',
        danger: true,
        separatorBefore: true,
        onSelect: () => handleDeleteNote(noteContextMenu.noteId),
      },
    ]
  }, [
    applyVelocityPreset,
    convertNoteToChord,
    handleApplyLegato,
    handleDeleteNote,
    handleHumanizeVelocity,
    handleQuantize,
    noteContextMenu,
  ])

  const getKeyboardTargetNoteIds = useCallback(
    () =>
      targetSelectedNoteIds.length > 0
        ? targetSelectedNoteIds
        : selectedNoteId
          ? [selectedNoteId]
          : [],
    [selectedNoteId, targetSelectedNoteIds]
  )

  const handleDuplicateSelectedNotes = useCallback(() => {
    const noteIds = getKeyboardTargetNoteIds()
    if (noteIds.length === 0) return

    const noteIdSet = new Set(noteIds)
    const duplicates = notesRef.current
      .filter((note) => noteIdSet.has(note.id))
      .map((note) => ({
        ...note,
        id: crypto.randomUUID(),
        startBeat: clamp(
          note.startBeat + snapIncrement,
          0,
          Math.max(0, clipDurationBeats - note.durationBeats)
        ),
      }))

    if (duplicates.length === 0) return

    onBeginMidiEdit?.()
    updateNotes([...notesRef.current, ...duplicates])
    selectNoteIds(duplicates.map((note) => note.id))
  }, [
    clipDurationBeats,
    getKeyboardTargetNoteIds,
    onBeginMidiEdit,
    selectNoteIds,
    snapIncrement,
    updateNotes,
  ])

  const patchKeyboardSelectedNotes = useCallback(
    (updater: (note: MidiNote) => MidiNote) => {
      const noteIds = getKeyboardTargetNoteIds()
      if (noteIds.length === 0) return

      const noteIdSet = new Set(noteIds)
      onBeginMidiEdit?.()
      updateNotes(notesRef.current.map((note) => (noteIdSet.has(note.id) ? updater(note) : note)))
    },
    [getKeyboardTargetNoteIds, onBeginMidiEdit, updateNotes]
  )

  const getKeyboardPitch = useCallback(
    (pitch: number, direction: -1 | 1, isOctaveMove: boolean): number => {
      const pitchDelta = direction * (isOctaveMove ? 12 : 1)

      if (isOctaveMove) {
        const nextPitch = clampPitchToPlayableRange(pitch + pitchDelta, playableRange)
        return isScaleSnapEnabled
          ? clampPitchToPlayableRange(snapPitchToScale(nextPitch, scaleRoot, scaleType), playableRange)
          : nextPitch
      }

      if (isFoldToScaleEnabled) {
        const pitchIndex = pitchIndexByPitch.get(pitch)
        if (pitchIndex === undefined) return pitch

        return clampPitchToPlayableRange(
          visiblePitches[clamp(pitchIndex - direction, 0, pitchRowCount - 1)] ?? pitch,
          playableRange
        )
      }

      const nextPitch = clampPitchToPlayableRange(pitch + pitchDelta, playableRange)
      return isScaleSnapEnabled
        ? clampPitchToPlayableRange(snapPitchToScale(nextPitch, scaleRoot, scaleType), playableRange)
        : nextPitch
    },
    [
      isFoldToScaleEnabled,
      isScaleSnapEnabled,
      playableRange,
      pitchIndexByPitch,
      pitchRowCount,
      scaleRoot,
      scaleType,
      visiblePitches,
    ]
  )

  const handleClearNotes = useCallback(() => {
    if (notesRef.current.length === 0) return
    setIsClearConfirmOpen(true)
  }, [])

  const confirmClearNotes = useCallback(() => {
    onBeginMidiEdit?.()
    updateNotes([])
    setSelectedNoteId(null)
    setSelectedNoteIds([])
    setIsClearConfirmOpen(false)
    hideVelocityTooltip()
    rootRef.current?.focus()
  }, [hideVelocityTooltip, onBeginMidiEdit, updateNotes])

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
        target?.isContentEditable ||
        target?.contentEditable === 'true' ||
        target?.getAttribute('contenteditable') === 'true'
      if (isTextEntry || targetSelectedNoteIds.length === 0) return

      const key = event.key.toLowerCase()
      const hasCommandModifier = event.metaKey || event.ctrlKey
      const noteIds = getKeyboardTargetNoteIds()
      if (noteIds.length === 0) return

      if (hasCommandModifier && key === 'd') {
        event.preventDefault()
        event.stopPropagation()
        handleDuplicateSelectedNotes()
        return
      }

      if (!hasCommandModifier && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        event.stopPropagation()
        const direction = event.key === 'ArrowLeft' ? -1 : 1
        patchKeyboardSelectedNotes((note) => ({
          ...note,
          startBeat: clamp(
            note.startBeat + direction * snapIncrement,
            0,
            Math.max(0, clipDurationBeats - note.durationBeats)
          ),
        }))
        return
      }

      if (!hasCommandModifier && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault()
        event.stopPropagation()
        const direction = event.key === 'ArrowUp' ? 1 : -1
        patchKeyboardSelectedNotes((note) => ({
          ...note,
          pitch: getKeyboardPitch(note.pitch, direction, event.shiftKey),
        }))
        return
      }

      if (!hasCommandModifier && (event.key === ']' || event.key === '[')) {
        event.preventDefault()
        event.stopPropagation()
        const velocityDelta = event.key === ']' ? 5 : -5
        patchKeyboardSelectedNotes((note) => ({
          ...note,
          velocity: clamp(
            getMidiVelocityValue(note.velocity) + velocityDelta,
            MIN_MIDI_VELOCITY,
            MAX_MIDI_VELOCITY
          ),
        }))
        return
      }

      if (!hasCommandModifier && key === 'q') {
        event.preventDefault()
        event.stopPropagation()
        handleQuantize()
        return
      }

      if (event.key !== 'Delete' && event.key !== 'Backspace') return

      event.preventDefault()
      event.stopPropagation()
      handleDeleteNote(noteIds[noteIds.length - 1])
    },
    [
      clipDurationBeats,
      getKeyboardPitch,
      getKeyboardTargetNoteIds,
      handleDeleteNote,
      handleDuplicateSelectedNotes,
      handleQuantize,
      patchKeyboardSelectedNotes,
      snapIncrement,
      targetSelectedNoteIds.length,
    ]
  )

  const handleContainerScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      updateViewportFromContainer(event.currentTarget)
    },
    [updateViewportFromContainer]
  )

  const handleContainerWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      const container = event.currentTarget
      const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth)
      const nextScrollLeft = clampPianoRollScrollLeft(
        container.scrollLeft + event.deltaX,
        maxScrollLeft
      )

      if (nextScrollLeft === 0 && event.deltaX < 0) {
        container.scrollLeft = 0
        updateViewportFromContainer(container)
      }
    },
    [updateViewportFromContainer]
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container || hasInitializedVerticalScrollRef.current) return

    hasInitializedVerticalScrollRef.current = true
    container.scrollTop = getScrollTopForPitch(MIDDLE_C_PITCH)
    updateViewportFromContainer(container)
  }, [getScrollTopForPitch, updateViewportFromContainer])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    updateViewportFromContainer(container)
  }, [pitchHeight, updateViewportFromContainer])

  useEffect(() => {
    if (!(isFoldToScaleEnabled || isFoldToUsedNotesEnabled)) return
    scrollToPitch(
      visiblePitches.includes(MIDDLE_C_PITCH)
        ? MIDDLE_C_PITCH
        : (visiblePitches[0] ?? MIDDLE_C_PITCH)
    )
  }, [
    isFoldToScaleEnabled,
    isFoldToUsedNotesEnabled,
    scaleRoot,
    scaleType,
    scrollToPitch,
    visiblePitches,
  ])

  useEffect(() => {
    setSelectedNoteIds((current) => {
      const next = current.filter((noteId) => noteIds.has(noteId))
      if (
        next.length === current.length &&
        next.every((noteId, index) => noteId === current[index])
      ) {
        return current
      }
      return next
    })
    if (!selectedNoteId) return
    if (!noteIds.has(selectedNoteId)) {
      setSelectedNoteId(null)
    }
  }, [noteIds, selectedNoteId])

  useEffect(() => {
    setPreviewMidiNotes(null)
  }, [midiTransform, midiTransformAmount, selectedClip?.id, targetSelectedNoteIds])

  useEffect(() => {
    if (!hoveredVelocityNoteId) return
    if (!noteIds.has(hoveredVelocityNoteId)) {
      setHoveredVelocityNoteId(null)
    }
  }, [hoveredVelocityNoteId, noteIds])

  useEffect(() => {
    setGroovedNoteIds((current) => {
      const next = current.filter((noteId) => noteIds.has(noteId))
      return next.length === current.length ? current : next
    })

    Object.keys(grooveOriginalStartBeatsRef.current).forEach((noteId) => {
      if (!noteIds.has(noteId)) {
        delete grooveOriginalStartBeatsRef.current[noteId]
      }
    })
  }, [noteIds])

  useEffect(() => {
    if (playbackBeat === null) return
    if (editStateRef.current || velocityPaintStateRef.current) return

    const container = containerRef.current
    if (!container) return

    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth)
    const safeScrollLeft = clampPianoRollScrollLeft(container.scrollLeft, maxScrollLeft)
    const playheadContentX =
      PIANO_ROLL_PITCH_LABEL_GUTTER_WIDTH + beatToPianoRollPixels(playbackBeat, BEAT_WIDTH)
    const nextScrollLeft = getPianoRollFollowScrollLeft({
      playheadX: playheadContentX,
      viewportWidth: container.clientWidth,
      scrollLeft: safeScrollLeft,
      maxScrollLeft,
    })

    if (Math.abs(nextScrollLeft - safeScrollLeft) > 0.5) {
      container.scrollLeft = nextScrollLeft
    }
    updateViewportFromContainer(container)
  }, [playbackBeat, playheadSeconds, updateViewportFromContainer])

  useEffect(() => {
    const playheads = [playheadRef.current, velocityPlayheadRef.current]

    if (playbackBeat === null) {
      playheads.forEach((playhead) => {
        if (!playhead) return
        playhead.style.display = 'none'
      })
      return
    }

    const nextPlayheadX = getPianoRollPlayheadContentX(playbackBeat, scrollLeft, BEAT_WIDTH)

    playheads.forEach((playhead) => {
      if (!playhead) return
      playhead.style.display = 'block'
      playhead.style.left = `${nextPlayheadX}px`
    })
  }, [playbackBeat, playheadSeconds, scrollLeft])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    updateViewportFromContainer(container)

    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(() => {
      updateViewportFromContainer(container)
    })
    observer.observe(container)

    return () => observer.disconnect()
  }, [updateViewportFromContainer])

  if (!selectedClip) {
    return (
      <div className="piano-roll">
        <div className="piano-roll__empty" role="status">
          Select a MIDI clip to edit notes
        </div>
      </div>
    )
  }

  if (selectedClip.type !== 'midi') {
    return (
      <div className="piano-roll">
        <div className="piano-roll__empty" role="status">
          Selected clip is an audio clip
        </div>
      </div>
    )
  }

  return (
    <div className="piano-roll" ref={rootRef} tabIndex={-1} onKeyDown={handleKeyDown}>
      <div className="piano-roll__header">
        <div className="piano-roll__header-controls">
          <div className="piano-roll__toolbar-row">
            <fieldset className="piano-roll__control-group" aria-label="Grid and snap controls">
              <legend>Grid</legend>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-snap">
                Snap
              </label>
              <select
                id="piano-roll-snap"
                className="piano-roll__snap-select"
                value={snapResolution}
                title="Snap resolution"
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
              {isDrumMode ? (
                <label
                  className="piano-roll__toggle"
                  title="Create new drum hits at one grid-cell length"
                >
                  <input
                    type="checkbox"
                    checked={isFixedDrumLengthEnabled}
                    onChange={(event) => setIsFixedDrumLengthEnabled(event.currentTarget.checked)}
                  />
                  Fixed Drum Length
                </label>
              ) : null}
            </fieldset>

            {!isDrumMode ? (
              <>
                <fieldset
                  className="piano-roll__control-group"
                  aria-label="Scale and fold controls"
                >
                  <legend>Scale</legend>
                  <label className="piano-roll__snap-label" htmlFor="piano-roll-scale-root">
                    Root
                  </label>
                  <select
                    id="piano-roll-scale-root"
                    className="piano-roll__snap-select piano-roll__snap-select--short"
                    value={scaleRoot}
                    title="Scale root"
                    onChange={(event) => setScaleRoot(event.currentTarget.value)}
                  >
                    {PITCH_NAMES.map((pitchName) => (
                      <option key={pitchName} value={pitchName}>
                        {pitchName}
                      </option>
                    ))}
                  </select>
                  <label className="piano-roll__snap-label" htmlFor="piano-roll-scale">
                    Mode
                  </label>
                  <select
                    id="piano-roll-scale"
                    aria-label="Scale"
                    className="piano-roll__snap-select"
                    value={scaleType}
                    title="Scale mode"
                    onChange={(event) => setScaleType(event.currentTarget.value as PianoRollScale)}
                  >
                    {SCALE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <label
                    className="piano-roll__toggle"
                    title="Snap moved and created notes to scale"
                  >
                    <input
                      type="checkbox"
                      checked={isScaleSnapEnabled}
                      onChange={(event) => setIsScaleSnapEnabled(event.currentTarget.checked)}
                    />
                    Scale Snap
                  </label>
                  <label
                    className="piano-roll__toggle"
                    title="Show only pitches in the selected scale"
                  >
                    <input
                      type="checkbox"
                      checked={isFoldToScaleEnabled}
                      onChange={(event) => setIsFoldToScaleEnabled(event.currentTarget.checked)}
                    />
                    Fold To Scale
                  </label>
                  <label
                    className="piano-roll__toggle"
                    title="Show only pitches used by this MIDI clip"
                  >
                    <input
                      type="checkbox"
                      checked={isFoldToUsedNotesEnabled}
                      onChange={(event) => setIsFoldToUsedNotesEnabled(event.currentTarget.checked)}
                    />
                    Fold To Used Notes
                  </label>
                </fieldset>

                <fieldset
                  className="piano-roll__control-group piano-roll__control-group--timing"
                  aria-label="Chord palette controls"
                >
                  <legend>Chord</legend>
                  <label className="piano-roll__snap-label" htmlFor="piano-roll-chord-type">
                    Type
                  </label>
                  <select
                    id="piano-roll-chord-type"
                    aria-label="Chord type"
                    className="piano-roll__snap-select"
                    value={chordType}
                    title="Chord type"
                    onChange={(event) =>
                      setChordType(event.currentTarget.value as PianoRollChordType)
                    }
                  >
                    {CHORD_TYPE_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {CHORD_LABELS[option]}
                      </option>
                    ))}
                  </select>
                  <label
                    className="piano-roll__toggle"
                    title="Create chords when clicking the grid"
                  >
                    <input
                      type="checkbox"
                      checked={isChordCreateModeEnabled}
                      onChange={(event) => setIsChordCreateModeEnabled(event.currentTarget.checked)}
                    />
                    Chord Mode
                  </label>
                  <button
                    type="button"
                    className="piano-roll__tool-btn"
                    onClick={handleCreateChordFromSelection}
                    disabled={notes.length === 0}
                    title="Create a chord from the selected note"
                  >
                    Create Chord
                  </button>
                </fieldset>
              </>
            ) : null}

            <fieldset
              className="piano-roll__control-group piano-roll__control-group--timing"
              aria-label="Quantize and humanize controls"
            >
              <legend>Timing</legend>
              <button
                type="button"
                className="piano-roll__tool-btn piano-roll__quantize-btn"
                onClick={handleQuantize}
                disabled={notes.length === 0}
                title="Quantize selected notes, or all notes if none are selected"
              >
                Quantize
              </button>
              <button
                type="button"
                className="piano-roll__tool-btn piano-roll__humanize-btn"
                aria-label="Humanize Velocity"
                onClick={handleHumanizeVelocity}
                disabled={notes.length === 0}
                title="Humanize selected note velocities, or all notes if none are selected"
              >
                Humanize
              </button>
              <button
                type="button"
                className="piano-roll__tool-btn"
                onClick={handleApplyStrum}
                disabled={targetSelectedNoteIds.length < 2}
                title="Spread selected notes in time"
              >
                Strum
              </button>
              <button
                type="button"
                className="piano-roll__tool-btn"
                onClick={handleApplyLegato}
                disabled={targetSelectedNoteIds.length === 0}
                title="Extend selected notes to the next note start"
              >
                Legato
              </button>
              <button
                type="button"
                className="piano-roll__tool-btn"
                onClick={handleApplyGroove}
                disabled={targetSelectedNoteIds.length === 0}
                title="Apply groove timing to selected notes"
              >
                Groove
              </button>
              <button
                type="button"
                className="piano-roll__tool-btn piano-roll__tool-btn--ghost"
                onClick={() => setIsTransformPanelOpen((current) => !current)}
                aria-expanded={isTransformPanelOpen}
                aria-controls="piano-roll-transform-panel"
                title="Open MIDI transform panel"
              >
                MIDI Transform
              </button>
              {groovedNoteIds.length > 0 ? (
                <span className="piano-roll__status" title="Groove applied to selected MIDI notes">
                  Groove applied
                </span>
              ) : null}
              <button
                type="button"
                className="piano-roll__tool-btn piano-roll__tool-btn--ghost"
                onClick={() => setAreAdvancedMidiToolsOpen((current) => !current)}
                aria-expanded={areAdvancedMidiToolsOpen}
                aria-controls="piano-roll-advanced-tools"
                title="Show quantize, humanize, strum, and groove options"
              >
                Advanced MIDI Tools
              </button>
            </fieldset>

            <fieldset
              className="piano-roll__control-group piano-roll__control-group--view"
              aria-label="View and navigation controls"
            >
              <legend>View</legend>
              <div className="piano-roll__segmented" aria-label="Row height controls">
                <button
                  type="button"
                  className="piano-roll__icon-btn piano-roll__nav-btn"
                  aria-label="Row -"
                  title="Decrease row height"
                  onClick={() => handlePitchZoom(-1)}
                  disabled={pitchHeight <= MIN_PITCH_HEIGHT}
                >
                  <Minus size={13} strokeWidth={2.3} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="piano-roll__icon-btn piano-roll__nav-btn"
                  aria-label="Row +"
                  title="Increase row height"
                  onClick={() => handlePitchZoom(1)}
                  disabled={pitchHeight >= MAX_PITCH_HEIGHT}
                >
                  <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
                </button>
              </div>
              <div className="piano-roll__segmented" aria-label="Pitch navigation controls">
                <button
                  type="button"
                  className="piano-roll__icon-btn piano-roll__nav-btn"
                  aria-label="Octave Down"
                  title="Jump down one octave"
                  onClick={() => handleOctaveJump(-1)}
                >
                  <ArrowDown size={13} strokeWidth={2.3} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="piano-roll__icon-btn piano-roll__nav-btn"
                  aria-label="Middle C"
                  title="Center Middle C"
                  onClick={handleCenterMiddleC}
                >
                  <CircleDot size={13} strokeWidth={2.3} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="piano-roll__icon-btn piano-roll__nav-btn"
                  aria-label="Octave Up"
                  title="Jump up one octave"
                  onClick={() => handleOctaveJump(1)}
                >
                  <ArrowUp size={13} strokeWidth={2.3} aria-hidden="true" />
                </button>
              </div>
              <label className="piano-roll__toggle" title="Audition notes while editing">
                <input
                  type="checkbox"
                  checked={isNoteAuditionEnabled}
                  onChange={(event) => setIsNoteAuditionEnabled(event.currentTarget.checked)}
                />
                Audition
              </label>
              <label className="piano-roll__toggle" title="Show notes from other MIDI clips">
                <input
                  type="checkbox"
                  checked={showGhostNotes}
                  onChange={(event) => setShowGhostNotes(event.currentTarget.checked)}
                />
                Show Ghost Notes
              </label>
              <label className="piano-roll__toggle" title="Include ghost notes from other tracks">
                <input
                  type="checkbox"
                  checked={showOtherTrackGhostNotes}
                  onChange={(event) => setShowOtherTrackGhostNotes(event.currentTarget.checked)}
                  disabled={!showGhostNotes}
                />
                Other Tracks
              </label>
              <button
                type="button"
                className="piano-roll__tool-btn piano-roll__tool-btn--danger"
                aria-label="Clear Notes"
                title="Clear all notes from this MIDI clip"
                onClick={handleClearNotes}
                disabled={notes.length === 0}
              >
                <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                Clear
              </button>
            </fieldset>

            <span className="piano-roll__info">{notes.length} notes</span>
            {instrumentRangeLabel ? (
              <span className="piano-roll__range-status">{instrumentRangeLabel}</span>
            ) : null}
            {hasOutOfRangeNotes ? (
              <span className="piano-roll__range-warning">
                Some notes are outside the {instrument?.displayName ?? 'instrument'} range.
              </span>
            ) : null}
          </div>

          {areAdvancedMidiToolsOpen ? (
            <div
              id="piano-roll-advanced-tools"
              className="piano-roll__advanced-tools"
              aria-label="Advanced MIDI Tools"
            >
              <label className="piano-roll__snap-label" htmlFor="piano-roll-quantize-strength">
                Strength
              </label>
              <select
                id="piano-roll-quantize-strength"
                className="piano-roll__snap-select"
                value={quantizeStrength}
                title="Quantize strength"
                onChange={(event) => {
                  const nextStrength = Number(event.currentTarget.value)
                  setQuantizeStrength(isQuantizeStrength(nextStrength) ? nextStrength : 100)
                }}
              >
                {QUANTIZE_STRENGTH_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}%
                  </option>
                ))}
              </select>
              <label className="piano-roll__toggle" title="Quantize note durations">
                <input
                  type="checkbox"
                  checked={shouldQuantizeDuration}
                  onChange={(event) => setShouldQuantizeDuration(event.currentTarget.checked)}
                />
                Quantize Duration
              </label>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-humanize-velocity">
                Humanize
              </label>
              <select
                id="piano-roll-humanize-velocity"
                className="piano-roll__snap-select"
                value={humanizeVelocityAmount}
                title="Humanize velocity amount"
                onChange={(event) =>
                  setHumanizeVelocityAmount(event.currentTarget.value as HumanizeVelocityAmount)
                }
              >
                {HUMANIZE_VELOCITY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-groove-preset">
                Groove
              </label>
              <select
                id="piano-roll-groove-preset"
                aria-label="Groove preset"
                className="piano-roll__snap-select"
                value={groovePreset}
                title="Groove preset"
                onChange={(event) =>
                  setGroovePreset(event.currentTarget.value as PianoRollGroovePreset)
                }
              >
                {GROOVE_PRESET_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {GROOVE_LABELS[option]}
                  </option>
                ))}
              </select>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-groove-amount">
                Amount
              </label>
              <input
                id="piano-roll-groove-amount"
                aria-label="Groove amount"
                className="piano-roll__range-input"
                type="range"
                min={0}
                max={100}
                step={1}
                value={grooveAmount}
                onChange={(event) =>
                  setGrooveAmount(clamp(getNumericInputValue(event.currentTarget.value, 0), 0, 100))
                }
              />
              <span className="piano-roll__value-label">{grooveAmount}%</span>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-strum-direction">
                Strum
              </label>
              <select
                id="piano-roll-strum-direction"
                aria-label="Strum direction"
                className="piano-roll__snap-select"
                value={strumDirection}
                title="Strum direction"
                onChange={(event) =>
                  setStrumDirection(event.currentTarget.value as PianoRollStrumDirection)
                }
              >
                {STRUM_DIRECTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option === 'positive' ? 'Positive' : 'Negative'}
                  </option>
                ))}
              </select>
              <label className="piano-roll__snap-label" htmlFor="piano-roll-strum-amount">
                Amount
              </label>
              <select
                id="piano-roll-strum-amount"
                aria-label="Strum amount"
                className="piano-roll__snap-select"
                value={strumAmount}
                title="Strum amount"
                onChange={(event) =>
                  setStrumAmount(event.currentTarget.value as PianoRollStrumAmount)
                }
              >
                {STRUM_AMOUNT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              {strumAmount === 'custom' ? (
                <label className="piano-roll__snap-label" htmlFor="piano-roll-strum-custom-ms">
                  Custom
                  <input
                    id="piano-roll-strum-custom-ms"
                    aria-label="Custom strum milliseconds"
                    className="piano-roll__number-input"
                    type="number"
                    min={0}
                    max={500}
                    step={1}
                    value={customStrumMs}
                    onChange={(event) =>
                      setCustomStrumMs(
                        clamp(getNumericInputValue(event.currentTarget.value, 0), 0, 500)
                      )
                    }
                  />
                </label>
              ) : null}
              <label className="piano-roll__toggle" title="Apply a slight velocity ramp">
                <input
                  type="checkbox"
                  checked={isStrumVelocityRampEnabled}
                  onChange={(event) => setIsStrumVelocityRampEnabled(event.currentTarget.checked)}
                />
                Velocity Ramp
              </label>
            </div>
          ) : null}
        </div>
      </div>

      <div className="piano-roll__inspector" aria-label="Selected MIDI note inspector">
        {selectedNote ? (
          <>
            <div className="piano-roll__inspector-summary">
              <span className="piano-roll__inspector-note-name">
                {getPitchName(selectedNote.pitch)}
              </span>
              <span className="piano-roll__inspector-note-detail">MIDI {selectedNote.pitch}</span>
            </div>
            <label className="piano-roll__inspector-field">
              <span>Pitch</span>
              <input
                type="number"
                min={playableRange?.lowMidi ?? MIN_MIDI_PITCH}
                max={playableRange?.highMidi ?? MAX_MIDI_PITCH}
                step={1}
                value={selectedNote.pitch}
                onChange={handleInspectorPitchChange}
              />
            </label>
            <label className="piano-roll__inspector-field">
              <span>Start</span>
              <input
                type="number"
                min={0}
                step={snapIncrement}
                value={selectedNote.startBeat}
                onChange={handleInspectorStartBeatChange}
              />
            </label>
            <label className="piano-roll__inspector-field">
              <span>Duration</span>
              <input
                type="number"
                min={MIN_NOTE_DURATION_BEATS}
                step={snapIncrement}
                value={selectedNote.durationBeats}
                onChange={handleInspectorDurationChange}
              />
            </label>
            <label className="piano-roll__inspector-field">
              <span>Velocity</span>
              <input
                type="number"
                min={MIN_MIDI_VELOCITY}
                max={MAX_MIDI_VELOCITY}
                step={1}
                value={getMidiVelocityValue(selectedNote.velocity)}
                onChange={handleInspectorVelocityChange}
              />
            </label>
            <label className="piano-roll__inspector-field">
              <span>Probability</span>
              <input
                type="number"
                min={MIN_NOTE_PROBABILITY}
                max={MAX_NOTE_PROBABILITY}
                step={1}
                value={getMidiProbabilityValue(selectedNote.probability)}
                onChange={handleInspectorProbabilityChange}
              />
            </label>
          </>
        ) : notes.length > 0 ? (
          <div className="piano-roll__inspector-empty">Select a note to inspect MIDI values</div>
        ) : (
          <div className="piano-roll__inspector-empty" aria-hidden="true" />
        )}
      </div>

      {isTransformPanelOpen ? (
        <div
          id="piano-roll-transform-panel"
          className="piano-roll__transform-panel"
          aria-label="MIDI Transform panel"
        >
          <label className="piano-roll__snap-label" htmlFor="piano-roll-midi-transform">
            Transform
          </label>
          <select
            id="piano-roll-midi-transform"
            aria-label="MIDI transform"
            className="piano-roll__snap-select"
            value={midiTransform}
            onChange={(event) => {
              const nextTransform = event.currentTarget.value as PianoRollMidiTransform
              setMidiTransform(nextTransform)
              setMidiTransformAmount(MIDI_TRANSFORM_DEFAULT_AMOUNTS[nextTransform])
            }}
          >
            {MIDI_TRANSFORM_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {MIDI_TRANSFORM_LABELS[option]}
              </option>
            ))}
          </select>
          <label className="piano-roll__snap-label" htmlFor="piano-roll-midi-transform-amount">
            Amount
          </label>
          <input
            id="piano-roll-midi-transform-amount"
            aria-label="MIDI transform amount"
            className="piano-roll__number-input"
            type="number"
            step={midiTransform === 'randomTiming' ? 0.01 : 1}
            value={midiTransformAmount}
            onChange={(event) =>
              setMidiTransformAmount(getNumericInputValue(event.currentTarget.value, 0))
            }
          />
          <button
            type="button"
            className="piano-roll__tool-btn"
            onClick={handlePreviewMidiTransform}
            disabled={targetSelectedNoteIds.length === 0}
          >
            Preview
          </button>
          <button
            type="button"
            className="piano-roll__tool-btn"
            onClick={handleApplyMidiTransform}
            disabled={targetSelectedNoteIds.length === 0}
          >
            Apply
          </button>
          <button
            type="button"
            className="piano-roll__tool-btn piano-roll__tool-btn--ghost"
            onClick={handleClearMidiTransformPreview}
            disabled={!previewMidiNotes}
          >
            Clear Preview
          </button>
          {previewMidiNotes ? (
            <span
              className="piano-roll__status"
              title="MIDI transform preview active"
              role="status"
            >
              Preview active
            </span>
          ) : null}
        </div>
      ) : null}

      {notes.length === 0 && (
        <div className="piano-roll__empty-hint" role="status">
          No notes yet. Click in the grid to add one.
        </div>
      )}

      <div
        className="piano-roll__container"
        ref={containerRef}
        onScroll={handleContainerScroll}
        onWheel={handleContainerWheel}
      >
        <div
          className="piano-roll__content"
          style={{ width: PIANO_ROLL_GUTTER_WIDTH + TOTAL_BEATS * BEAT_WIDTH }}
        >
          <div
            className="piano-roll__grid"
            style={{ height: gridHeight }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <div className="piano-roll__gutter" style={{ width: PIANO_ROLL_GUTTER_WIDTH }} />
            {visiblePitches.map((pitch, i) => {
              const isBlack = PITCH_NAMES[pitch % 12].includes('#')
              const isInScale = isPitchInScale(pitch, scaleRoot, scaleType)
              const isRoot = normalizeRootNote(pitch) === normalizeRootNote(scaleRoot)
              const isOctaveBoundary = normalizeRootNote(pitch) === 0
              const isActiveMidiNote = activeMidiNotes.includes(pitch)
              const isOutOfInstrumentRange = !isPitchInPlayableRange(pitch, playableRange)
              const rowLabel = isDrumMode ? getPianoRollDrumName(pitch) : getPitchName(pitch)
              const drumRowClassName = isDrumMode ? getPianoRollDrumRowClassName(pitch) : ''
              return (
                <div
                  key={pitch}
                  className={`piano-roll__pitch-row${isDrumMode ? ' piano-roll__pitch-row--drum' : ''}${drumRowClassName}${!isDrumMode && isBlack ? ' piano-roll__pitch-row--black' : ''}${!isDrumMode && isInScale ? ' piano-roll__pitch-row--in-scale' : ''}${!isDrumMode && !isInScale ? ' piano-roll__pitch-row--out-of-scale' : ''}${!isDrumMode && isRoot ? ' piano-roll__pitch-row--root' : ''}${!isDrumMode && isOctaveBoundary ? ' piano-roll__pitch-row--octave' : ''}${isActiveMidiNote ? ' piano-roll__pitch-row--active-midi' : ''}${isOutOfInstrumentRange ? ' piano-roll__pitch-row--out-of-instrument-range' : ''}`}
                  style={{ top: i * pitchHeight, height: pitchHeight }}
                >
                  <button
                    type="button"
                    className={isDrumMode ? 'piano-roll__drum-label' : 'piano-roll__pitch-label'}
                    onMouseDown={handlePianoKeyMouseDown(pitch)}
                    title={isDrumMode ? `MIDI ${pitch}` : undefined}
                  >
                    {rowLabel}
                  </button>
                </div>
              )
            })}

            <div
              className="piano-roll__start-line"
              style={{ left: PIANO_ROLL_GUTTER_WIDTH }}
              aria-hidden="true"
            />

            {gridLines.map((line) => {
              return (
                <div
                  key={`beat-${line.beat}`}
                  className={`piano-roll__beat-line${line.beat === 0 ? ' piano-roll__beat-line--start' : ''}${line.type === 'bar' ? ' piano-roll__beat-line--bar' : ''}${line.type === 'subdivision' ? ' piano-roll__beat-line--subdivision' : ''}`}
                  style={{ left: PIANO_ROLL_GUTTER_WIDTH + line.beat * BEAT_WIDTH }}
                >
                  {line.type === 'bar' && <span className="piano-roll__bar-label">{line.bar}</span>}
                </div>
              )
            })}

            <div
              ref={playheadRef}
              className={`piano-roll__playhead${isPlaying ? ' piano-roll__playhead--playing' : ''}`}
              style={{ display: playbackBeat === null ? 'none' : 'block' }}
              aria-hidden="true"
            />

            {marqueeState?.didDrag && (
              <div
                className="piano-roll__marquee"
                style={{
                  left: getNormalizedMarqueeRect(marqueeState).left,
                  top: getNormalizedMarqueeRect(marqueeState).top,
                  width:
                    getNormalizedMarqueeRect(marqueeState).right -
                    getNormalizedMarqueeRect(marqueeState).left,
                  height:
                    getNormalizedMarqueeRect(marqueeState).bottom -
                    getNormalizedMarqueeRect(marqueeState).top,
                }}
                aria-hidden="true"
              />
            )}

            {visibleGhostNotes.map((note) => {
              const pitchIndex = pitchIndexByPitch.get(note.pitch) ?? -1
              if (pitchIndex < 0 || pitchIndex >= pitchRowCount) return null

              return (
                <div
                  key={`ghost-${note.trackId}-${note.clipId}-${note.id}`}
                  className={`piano-roll__ghost-note piano-roll__ghost-note--${note.source}`}
                  style={{
                    left: PIANO_ROLL_GUTTER_WIDTH + note.startBeat * BEAT_WIDTH,
                    top: pitchIndex * pitchHeight,
                    width: note.durationBeats * BEAT_WIDTH,
                    height: pitchHeight,
                  }}
                  title="Ghost note"
                  aria-hidden="true"
                />
              )
            })}

            {visibleNotes.map((note) => {
              const pitchIndex = pitchIndexByPitch.get(note.pitch) ?? -1
              if (pitchIndex < 0 || pitchIndex >= pitchRowCount) return null
              const isSelected = targetSelectedNoteIds.includes(note.id)
              const isGroupSelected = isSelected && targetSelectedNoteIds.length > 1
              const isGrooved = groovedNoteIds.includes(note.id)
              const isPreviewed = previewNoteById.has(note.id)
              const probability = getMidiProbabilityValue(note.probability)
              const hasProbability = probability < MAX_NOTE_PROBABILITY
              const isOutOfInstrumentRange = !isPitchInPlayableRange(note.pitch, playableRange)
              const noteWidth = note.durationBeats * BEAT_WIDTH
              const drumHitWidth = Math.min(noteWidth, Math.max(14, pitchHeight - 4))
              const drumNoteClassName = isDrumMode
                ? ` piano-roll__note--drum-hit piano-roll__note--drum-${getPianoRollDrumNoteClassName(note.pitch)}`
                : ''
              const noteLabel = isDrumMode
                ? getPianoRollDrumName(note.pitch)
                : getPitchName(note.pitch)
              return (
                <div
                  key={note.id}
                  className={`piano-roll__note${drumNoteClassName}${isSelected ? ' piano-roll__note--selected' : ''}${isGroupSelected ? ' piano-roll__note--group-selected' : ''}${isGrooved ? ' piano-roll__note--groove-applied' : ''}${isPreviewed ? ' piano-roll__note--transform-preview' : ''}${hasProbability ? ' piano-roll__note--probability' : ''}${hoveredVelocityNoteId === note.id ? ' piano-roll__note--velocity-hovered' : ''}${isOutOfInstrumentRange ? ' piano-roll__note--out-of-instrument-range' : ''}`}
                  style={
                    {
                      left: PIANO_ROLL_GUTTER_WIDTH + note.startBeat * BEAT_WIDTH,
                      top: pitchIndex * pitchHeight,
                      width: noteWidth,
                      height: pitchHeight,
                      '--drum-hit-width': `${drumHitWidth}px`,
                      '--note-probability': probability / 100,
                    } as CSSProperties
                  }
                  role="button"
                  tabIndex={0}
                  aria-label={`${isDrumMode ? 'Drum note' : 'MIDI note'} ${noteLabel}, beat ${note.startBeat + 1}`}
                  aria-pressed={isSelected}
                  onMouseDown={handleNoteMouseDown(note, 'move')}
                  onKeyDown={handleNoteKeyboardSelect(note)}
                  onContextMenu={(event) => handleNoteContextMenu(event, note.id)}
                  onDoubleClick={() => handleDeleteNote(note.id)}
                  title={
                    isOutOfInstrumentRange
                      ? `${getPitchName(note.pitch)} is outside the ${instrument?.displayName ?? 'instrument'} range`
                      : 'Double-click to delete'
                  }
                >
                  {hasProbability ? (
                    <span className="piano-roll__note-probability">{probability}%</span>
                  ) : null}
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

          <div
            className="piano-roll__velocity-lane"
            ref={velocityLaneRef}
            style={{ height: VELOCITY_LANE_HEIGHT }}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseDown={handleVelocityLaneMouseDown}
            onMouseLeave={() => {
              handleMouseUp()
              hideVelocityTooltip()
            }}
          >
            <div
              className="piano-roll__velocity-gutter"
              style={{ width: PIANO_ROLL_GUTTER_WIDTH }}
              title="Velocity"
            >
              Vel
            </div>
            {gridLines.map((line) => {
              return (
                <div
                  key={`velocity-beat-${line.beat}`}
                  className={`piano-roll__velocity-line${line.type === 'bar' ? ' piano-roll__velocity-line--bar' : ''}${line.type === 'subdivision' ? ' piano-roll__velocity-line--subdivision' : ''}`}
                  style={{ left: PIANO_ROLL_GUTTER_WIDTH + line.beat * BEAT_WIDTH }}
                />
              )
            })}
            {velocityLaneNotes.map(({ note, stackIndex }) => {
              const velocity = getMidiVelocityValue(note.velocity)
              const height = (velocity / MAX_MIDI_VELOCITY) * (VELOCITY_LANE_HEIGHT - 18)
              const isSelected = targetSelectedNoteIds.includes(note.id)
              const isGroupSelected = isSelected && targetSelectedNoteIds.length > 1
              const isHovered = hoveredVelocityNoteId === note.id
              const isPainted = paintedVelocityNoteIds.includes(note.id)
              const isPreviewed = previewNoteById.has(note.id)
              const noteLabel = isDrumMode
                ? getPianoRollDrumName(note.pitch)
                : getPitchName(note.pitch)
              return (
                <div
                  key={`velocity-${note.id}`}
                  className={`piano-roll__velocity-bar${isSelected ? ' piano-roll__velocity-bar--selected' : ''}${isGroupSelected ? ' piano-roll__velocity-bar--group-selected' : ''}${isHovered ? ' piano-roll__velocity-bar--hovered' : ''}${isPainted ? ' piano-roll__velocity-bar--painted' : ''}${isPreviewed ? ' piano-roll__velocity-bar--transform-preview' : ''}`}
                  style={{
                    left:
                      PIANO_ROLL_GUTTER_WIDTH +
                      note.startBeat * BEAT_WIDTH +
                      stackIndex * VELOCITY_BAR_STACK_OFFSET,
                    width: VELOCITY_BAR_WIDTH,
                    height,
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Velocity ${velocity} for ${noteLabel}, beat ${note.startBeat + 1}`}
                  aria-pressed={isSelected}
                  onMouseDown={handleVelocityMouseDown(note)}
                  onKeyDown={handleVelocityKeyboardSelect(note)}
                  onMouseEnter={(event) => {
                    setHoveredVelocityNoteId(note.id)
                    updateVelocityTooltip(event, velocity, isSelected)
                  }}
                  onMouseMove={(event) => {
                    if (editStateRef.current?.mode === 'velocity') return
                    updateVelocityTooltip(event, velocity, isSelected)
                  }}
                  onMouseLeave={() => {
                    setHoveredVelocityNoteId((current) => (current === note.id ? null : current))
                    if (editStateRef.current?.mode !== 'velocity') {
                      hideVelocityTooltip()
                    }
                  }}
                  title={`Velocity ${velocity}`}
                />
              )
            })}
            <div
              ref={velocityPlayheadRef}
              className={`piano-roll__velocity-playhead${isPlaying ? ' piano-roll__velocity-playhead--playing' : ''}`}
              style={{ display: playbackBeat === null ? 'none' : 'block' }}
              aria-hidden="true"
            />
            <div
              ref={velocityTooltipRef}
              className="piano-roll__velocity-tooltip"
              role="tooltip"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {isClearConfirmOpen && (
        <div className="piano-roll__modal-backdrop" role="presentation" onClick={cancelClearNotes}>
          <div
            className="piano-roll__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="piano-roll-clear-title"
            onClick={(event) => event.stopPropagation()}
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
      {noteContextMenu ? (
        <ContextMenu
          items={noteContextMenuItems}
          x={noteContextMenu.x}
          y={noteContextMenu.y}
          onClose={() => setNoteContextMenu(null)}
          ariaLabel="MIDI note context menu"
        />
      ) : null}
    </div>
  )
}

export default memo(PianoRoll)
