import type { Clip, MeterEvent, TempoEvent, TimelineMarker, TimelineState } from '../timeline/types'
import { createDefaultInstrumentSettings } from '../timeline/types'
import { clampTimePositionToTimelineStart, sanitizeTimeSignature } from '../timeline/operations'
import type { MixerState } from '../mixer/types'
import { reconcileMixerStateWithTracks } from '../mixer/operations'
import { sanitizeTrackFolderAssignments } from '../timeline/trackFolders'
import { createEmptyProjectOperationLog, type ProjectOperationLog } from '../project/events'
import {
  createProjectMetadata,
  PROJECT_SCHEMA_VERSION,
  type ProjectMetadata,
} from '../project/state'
import { serializeDeterministicJson } from './serialization'

export type ProjectId = string
export type AudioBufferId = string

export interface Project {
  id: ProjectId
  name: string
  metadata: ProjectMetadata
  timeline: TimelineState
  mixerState: MixerState
  operationLog: ProjectOperationLog
  createdAt: number
  updatedAt: number
}

export type PersistedProject = Omit<Project, 'metadata' | 'mixerState' | 'operationLog'> & {
  schemaVersion?: number
  metadata?: Partial<ProjectMetadata>
  mixerState?: MixerState
  operationLog?: Partial<ProjectOperationLog>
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
): Project => {
  const normalizedTimeline = normalizeTimeline(timeline)

  return {
    id,
    name,
    metadata: createProjectMetadata(),
    timeline: normalizedTimeline,
    mixerState: reconcileMixerStateWithTracks(normalizedTimeline.tracks, mixerState),
    operationLog: createEmptyProjectOperationLog(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

const CLIP_FADE_CURVE_TYPES = new Set(['linear', 'slow', 'fast', 'equal-power'])
const DEFAULT_MARKER_COLOR = '#f1be32'

const normalizeMidiNote = (note: NonNullable<Clip['notes']>[number]) => ({
  ...note,
  probability:
    Number.isFinite(note.probability) && note.probability !== undefined
      ? Math.max(0, Math.min(100, Math.round(note.probability)))
      : 100,
})

export const normalizeClip = (clip: Clip): Clip => {
  const normalizedClip = {
    ...clip,
    clipGain: Number.isFinite(clip.clipGain) ? Math.max(0, Math.min(2, clip.clipGain ?? 1)) : 1,
    fadeInBeats: Number.isFinite(clip.fadeInBeats) ? Math.max(0, clip.fadeInBeats ?? 0) : 0,
    fadeOutBeats: Number.isFinite(clip.fadeOutBeats) ? Math.max(0, clip.fadeOutBeats ?? 0) : 0,
    fadeInCurve: CLIP_FADE_CURVE_TYPES.has(String(clip.fadeInCurve)) ? clip.fadeInCurve : 'linear',
    fadeOutCurve: CLIP_FADE_CURVE_TYPES.has(String(clip.fadeOutCurve))
      ? clip.fadeOutCurve
      : 'linear',
  }

  if (clip.type === 'midi') {
    return {
      ...normalizedClip,
      type: 'midi',
      notes: (clip.notes ?? []).map(normalizeMidiNote),
    }
  }

  return {
    ...normalizedClip,
    type: 'audio',
    notes: undefined,
  }
}

const normalizeTimelineMarker = (
  marker: TimelineMarker,
  timeSignature: TimelineState['timeSignature'],
  index: number
): TimelineMarker => {
  const beat = Number.isFinite(marker.beat) ? Math.max(0, marker.beat ?? 0) : undefined

  return {
    id: marker.id || `marker-${index + 1}`,
    name: marker.name?.trim() || `Marker ${index + 1}`,
    time: clampTimePositionToTimelineStart(marker.time, timeSignature),
    ...(beat === undefined ? {} : { beat }),
    color: marker.color || DEFAULT_MARKER_COLOR,
  }
}

const normalizeTempoEvent = (event: TempoEvent, index: number): TempoEvent => ({
  id: event.id || `tempo-${index + 1}`,
  beat: Number.isFinite(event.beat) ? Math.max(0, event.beat) : 0,
  bpm: Number.isFinite(event.bpm) ? Math.max(20, Math.min(300, event.bpm)) : 120,
})

const normalizeMeterEvent = (event: MeterEvent, index: number): MeterEvent => ({
  id: event.id || `meter-${index + 1}`,
  beat: Number.isFinite(event.beat) ? Math.max(0, event.beat) : 0,
  timeSignature: sanitizeTimeSignature(event.timeSignature),
})

export const normalizeTimeline = (timeline: TimelineState): TimelineState => ({
  ...timeline,
  timeSelection: null,
  ...(timeline.tempoEvents
    ? { tempoEvents: timeline.tempoEvents.map((event, index) => normalizeTempoEvent(event, index)) }
    : {}),
  ...(timeline.meterEvents
    ? { meterEvents: timeline.meterEvents.map((event, index) => normalizeMeterEvent(event, index)) }
    : {}),
  markers: (timeline.markers ?? []).map((marker, index) =>
    normalizeTimelineMarker(marker, timeline.timeSignature, index)
  ),
  tracks: sanitizeTrackFolderAssignments(
    timeline.tracks.map((track) => {
      const { pianoRollEditorMode: _legacyEditorMode, ...trackWithoutEditorMode } = track as typeof track & {
        pianoRollEditorMode?: unknown
      }
      const trackType =
        track.type ??
        (track.clips.length > 0 &&
        track.clips.every((clip) => clip.type === 'midi') &&
        !track.clips.some((clip) => clip.type !== 'midi')
          ? 'midi'
          : 'audio')

      return {
        ...trackWithoutEditorMode,
        type: trackType,
        parentFolderId: track.parentFolderId ?? null,
        folderCollapsed: Boolean(track.folderCollapsed),
        instrument:
          trackType === 'folder'
            ? undefined
            : {
                ...createDefaultInstrumentSettings(),
                ...(track.instrument ?? {}),
              },
        clips: trackType === 'folder' ? [] : track.clips.map(normalizeClip),
      }
    })
  ),
})

export const migrateProject = (project: PersistedProject): Project => {
  const sourceVersion = project.metadata?.schemaVersion ?? project.schemaVersion ?? 1
  const timeline = normalizeTimeline(project.timeline)

  return {
    ...project,
    metadata: createProjectMetadata({
      ...project.metadata,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      migratedFromVersion:
        sourceVersion < PROJECT_SCHEMA_VERSION
          ? sourceVersion
          : project.metadata?.migratedFromVersion,
    }),
    timeline,
    mixerState: reconcileMixerStateWithTracks(timeline.tracks, project.mixerState),
    operationLog: {
      ...createEmptyProjectOperationLog(),
      ...project.operationLog,
      operations: project.operationLog?.operations ?? [],
    },
  }
}

export const normalizeProject = (project: PersistedProject): Project => migrateProject(project)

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
): string =>
  serializeDeterministicJson(
    exportMetadata ? { ...normalizeProject(project), exportMetadata } : normalizeProject(project)
  )

export const getProjectJsonFilename = (name: string): string => {
  const safeName =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-project'

  return `${safeName}.waveforge.json`
}

export const getPortableProjectFilename = (name: string): string =>
  getProjectJsonFilename(name).replace(/\.json$/, '')
