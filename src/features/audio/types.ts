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

export const createDefaultProject = (): Project => ({
  id: crypto.randomUUID(),
  name: 'Untitled Project',
  tracks: [],
  bpm: 120,
  timeSignature: [4, 4],
})