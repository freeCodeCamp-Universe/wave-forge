import type { InstrumentId } from '../audio/instruments'

export interface TimePosition {
  bars: number
  beats: number
  sixteenths: number
}

export interface TimeRange {
  start: TimePosition
  end: TimePosition
}

export interface TimeSelection {
  start: TimePosition
  end: TimePosition
}

export type ClipId = string
export type TrackId = string
export type TrackType = 'audio' | 'midi' | 'folder'
export type ClipFadeCurveType = 'linear' | 'slow' | 'fast' | 'equal-power'

export interface TimelineMarker {
  id: string
  name: string
  time: TimePosition
  beat?: number
  color?: string
}

export interface MidiNote {
  id: string
  pitch: number
  startBeat: number
  durationBeats: number
  velocity: number
  probability?: number
}

export interface AutomationPoint {
  id: string
  beat: number
  value: number
  curveAmount?: number
  curveType?: AutomationCurveType
}

export type AutomationDisplayMode = 'overlay' | 'lane'

export type AutomationCurveType = 'linear' | 'ease-in' | 'ease-out' | 'exponential' | 'logarithmic'

export interface TempoEvent {
  id: string
  beat: number
  bpm: number
}

export interface MeterEvent {
  id: string
  beat: number
  timeSignature: [number, number]
}

export type AutomationTarget =
  | { type: 'track-volume'; trackId: TrackId }
  | { type: 'track-pan'; trackId: TrackId }
  | { type: 'eq-band'; trackId: TrackId; band: 'low' | 'mid' | 'high'; label?: string }
  | { type: 'send-level'; trackId: TrackId; sendId: string; sendName?: string }
  | { type: 'master-volume' }
  | {
      type: 'effect-param'
      trackId?: TrackId
      effectId?: string
      effectName?: string
      parameterId?: string
      parameterName?: string
    }

export interface AutomationLane {
  id: string
  target: AutomationTarget
  points: AutomationPoint[]
  collapsed?: boolean
  displayMode?: AutomationDisplayMode
}

export type TrackInstrumentWaveform = 'sine' | 'triangle' | 'square' | 'sawtooth'
export type TrackInstrumentKind = 'simple-synth' | 'sampler' | 'drumKit'

export interface TrackInstrumentSettings {
  kind?: TrackInstrumentKind
  waveform: TrackInstrumentWaveform
  volume: number
  sampleBufferId?: string
  sampleAssetId?: string
  sampleName?: string
  sampleMissing?: boolean
  sampleWaveformData?: number[]
  sampleDuration?: number
  presetId?: string
  rootPitch?: number
  attackSeconds?: number
  decaySeconds?: number
  sustainLevel?: number
  releaseSeconds?: number
  trimStartSeconds?: number
  trimEndSeconds?: number
}

export interface Clip {
  id: ClipId
  name: string
  startTime: TimePosition
  duration: TimePosition
  color: string
  clipGain?: number
  fadeInBeats?: number
  fadeOutBeats?: number
  fadeInCurve?: ClipFadeCurveType
  fadeOutCurve?: ClipFadeCurveType
  isLooped?: boolean
  loopSourceDuration?: TimePosition
  loopEndTime?: TimePosition
  type?: 'audio' | 'midi'
  audioBufferId?: string
  audioAssetId?: string
  audioMissing?: boolean
  waveformData?: number[]
  isRecordingPreview?: boolean
  muted?: boolean
  hidden?: boolean
  notes?: MidiNote[]
}

export interface FrozenTrackState {
  originalClips: Clip[]
  renderedClipId: ClipId
  renderedAudioBufferId: string
}

export interface Track {
  id: TrackId
  name: string
  type?: TrackType
  color?: string
  parentFolderId?: TrackId | null
  folderCollapsed?: boolean
  volume: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
  clips: Clip[]
  eqLow: number
  eqMid: number
  eqHigh: number
  instrumentId?: InstrumentId
  instrument?: TrackInstrumentSettings
  automationLanes?: AutomationLane[]
  frozen?: FrozenTrackState
}

export interface TimelineState {
  tracks: Track[]
  bpm: number
  tempoEvents?: TempoEvent[]
  meterEvents?: MeterEvent[]
  timeSignature: [number, number]
  currentTime: TimePosition
  loopEnabled: boolean
  loopStart: TimePosition
  loopEnd: TimePosition
  timeSelection?: TimeSelection | null
  markers?: TimelineMarker[]
  masterAutomationLanes?: AutomationLane[]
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
  clipGain: 1,
  fadeInBeats: 0,
  fadeOutBeats: 0,
  fadeInCurve: 'linear',
  fadeOutCurve: 'linear',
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
  clipGain: 1,
  fadeInBeats: 0,
  fadeOutBeats: 0,
  fadeInCurve: 'linear',
  fadeOutCurve: 'linear',
  type: 'midi',
  notes,
})

export const createDefaultInstrumentSettings = (): TrackInstrumentSettings => ({
  kind: 'simple-synth',
  waveform: 'triangle',
  volume: 0.8,
  rootPitch: 60,
})

export const createTrack = (
  id: TrackId,
  name: string,
  type: TrackType = 'audio',
  color = type === 'midi' ? '#dbb8ff' : '#99c9ff'
): Track => ({
  id,
  name,
  type,
  color,
  parentFolderId: null,
  folderCollapsed: false,
  volume: 1,
  pan: 0,
  muted: false,
  solo: false,
  isArmed: false,
  clips: [],
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  instrumentId: type === 'midi' ? 'simple-synth' : undefined,
  instrument: createDefaultInstrumentSettings(),
})

export const createDrumTrack = (id: TrackId, name: string): Track => ({
  ...createTrack(id, name, 'midi', '#f1be32'),
  instrument: {
    ...createDefaultInstrumentSettings(),
    kind: 'drumKit',
  },
  instrumentId: 'drum-kit',
})

export const createFolderTrack = (id: TrackId, name = 'Folder'): Track => ({
  ...createTrack(id, name, 'folder', '#99c9ff'),
  clips: [],
  instrumentId: undefined,
  instrument: undefined,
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
  timeSelection: null,
  markers: [],
})
