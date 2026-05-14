export interface TimePosition {
  bars: number
  beats: number
  sixteenths: number
}

export interface TimeRange {
  start: TimePosition
  end: TimePosition
}

export type ClipId = string
export type TrackId = string

export interface MidiNote {
  id: string
  pitch: number
  startBeat: number
  durationBeats: number
  velocity: number
}

export interface Clip {
  id: ClipId
  name: string
  startTime: TimePosition
  duration: TimePosition
  color: string
  type?: 'audio' | 'midi'
  audioBufferId?: string
  waveformData?: number[]
  isRecordingPreview?: boolean
  notes?: MidiNote[]
}

export interface Track {
  id: TrackId
  name: string
  volume: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
  clips: Clip[]
  eqLow: number
  eqMid: number
  eqHigh: number
}

export interface TimelineState {
  tracks: Track[]
  bpm: number
  timeSignature: [number, number]
  currentTime: TimePosition
  loopEnabled: boolean
  loopStart: TimePosition
  loopEnd: TimePosition
}

export const createTimePosition = (bars = 1, beats = 0, sixteenths = 0): TimePosition => ({
  bars,
  beats,
  sixteenths,
})

export const createClip = (
  id: ClipId,
  name: string,
  startTime: TimePosition,
  duration: TimePosition,
  color = '#99c9ff',
  audioBufferId?: string,
  waveformData?: number[]
): Clip => ({
  id,
  name,
  startTime,
  duration,
  color,
  audioBufferId,
  waveformData,
})

export const createMidiClip = (
  id: ClipId,
  name: string,
  startTime: TimePosition,
  duration: TimePosition,
  color = '#dbb8ff',
  notes: MidiNote[] = []
): Clip => ({
  id,
  name,
  startTime,
  duration,
  color,
  type: 'midi',
  notes,
})

export const createTrack = (id: TrackId, name: string): Track => ({
  id,
  name,
  volume: 1,
  pan: 0,
  muted: false,
  solo: false,
  isArmed: false,
  clips: [],
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
})

export const createTimelineState = (
  bpm = 120,
  timeSignature: [number, number] = [4, 4]
): TimelineState => ({
  tracks: [],
  bpm,
  timeSignature,
  currentTime: createTimePosition(1, 0, 0),
  loopEnabled: false,
  loopStart: createTimePosition(1, 0, 0),
  loopEnd: createTimePosition(5, 0, 0),
})
