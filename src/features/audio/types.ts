export type Track = {
  id: string
  name: string
  volume: number
  muted: boolean
  solo: boolean
}

export type Project = {
  id: string
  name: string
  tracks: Track[]
  bpm: number
  timeSignature: [number, number]
}

export interface ScheduledEvent {
  id: string
  time: number
  type: 'note' | 'control'
  payload: NoteEvent | ControlEvent
}

export interface NoteEvent {
  duration: string
  frequency: number
}

export interface ControlEvent {
  parameter: string
  value: number
}

export interface TransportState {
  isPlaying: boolean
  position: number
  bpm: number
}

export interface AudioEngineConfig {
  bpm?: number
  lookahead?: number
  scheduleAheadTime?: number
}

export const createDefaultProject = (): Project => ({
  id: crypto.randomUUID(),
  name: 'Untitled Project',
  tracks: [],
  bpm: 120,
  timeSignature: [4, 4],
})