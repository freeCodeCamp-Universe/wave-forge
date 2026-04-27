import type { TimelineState } from '../timeline/types'

export type ProjectId = string
export type AudioBufferId = string

export interface Project {
  id: ProjectId
  name: string
  timeline: TimelineState
  createdAt: number
  updatedAt: number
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
): Project => ({
  id,
  name,
  timeline,
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

export const createProjectListItem = (
  project: Project,
): ProjectListItem => ({
  id: project.id,
  name: project.name,
  updatedAt: project.updatedAt,
  trackCount: project.timeline.tracks.length,
  clipCount: project.timeline.tracks.reduce(
    (sum, track) => sum + track.clips.length,
    0
  ),
})