import type { Clip, TimelineState } from '../timeline/types'
import { createDefaultInstrumentSettings } from '../timeline/types'
import type { MixerState } from '../mixer/types'
import { reconcileMixerStateWithTracks } from '../mixer/operations'

export type ProjectId = string
export type AudioBufferId = string

export interface Project {
  id: ProjectId
  name: string
  timeline: TimelineState
  mixerState: MixerState
  createdAt: number
  updatedAt: number
}

export type PersistedProject = Omit<Project, 'mixerState'> & {
  mixerState?: MixerState
}

export interface AudioBufferRecord {
  id: AudioBufferId
  projectId: ProjectId
  blob: Blob
  duration: number
  sampleRate: number
  createdAt: number
}

export interface ProjectListItem {
  id: ProjectId
  name: string
  updatedAt: number
  trackCount: number
  clipCount: number
}

export const DATABASE_NAME = 'waveforge-db'
export const DATABASE_VERSION = 1

export const STORES = {
  PROJECTS: 'projects',
  AUDIO_BUFFERS: 'audioBuffers',
} as const

export const createProject = (
  id: ProjectId,
  name: string,
  timeline: TimelineState,
  mixerState?: MixerState
): Project => ({
  id,
  name,
  timeline: normalizeTimeline(timeline),
  mixerState: reconcileMixerStateWithTracks(timeline.tracks, mixerState),
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

export const normalizeClip = (clip: Clip): Clip => {
  if (clip.type === 'midi') {
    return {
      ...clip,
      type: 'midi',
      notes: clip.notes ?? [],
    }
  }

  return {
    ...clip,
    type: 'audio',
    notes: undefined,
  }
}

export const normalizeTimeline = (timeline: TimelineState): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => ({
    ...track,
    type:
      track.type ??
      (track.clips.length > 0 &&
      track.clips.every((clip) => clip.type === 'midi') &&
      !track.clips.some((clip) => clip.type !== 'midi')
        ? 'midi'
        : 'audio'),
    instrument: {
      ...createDefaultInstrumentSettings(),
      ...(track.instrument ?? {}),
    },
    clips: track.clips.map(normalizeClip),
  })),
})

export const normalizeProject = (project: PersistedProject): Project => ({
  ...project,
  timeline: normalizeTimeline(project.timeline),
  mixerState: reconcileMixerStateWithTracks(project.timeline.tracks, project.mixerState),
})

export const createProjectListItem = (project: Project): ProjectListItem => ({
  id: project.id,
  name: project.name,
  updatedAt: project.updatedAt,
  trackCount: project.timeline.tracks.length,
  clipCount: project.timeline.tracks.reduce((sum, track) => sum + track.clips.length, 0),
})

export interface ProjectJsonExportMetadata {
  audioAssetsIncluded: boolean
  audioAssetWarning?: string
}

export const serializeProjectToJson = (
  project: Project,
  exportMetadata?: ProjectJsonExportMetadata
): string => JSON.stringify(exportMetadata ? { ...project, exportMetadata } : project, null, 2)

export const getProjectJsonFilename = (name: string): string => {
  const safeName =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-project'

  return `${safeName}.waveforge.json`
}
