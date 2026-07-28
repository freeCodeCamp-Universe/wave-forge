import { useCallback, useRef, useState } from 'react'
import { StorageService } from '../../storage/storage'
import type {
  AudioBufferRecord,
  Project,
  ProjectListItem,
  ProjectRecoverySnapshot,
} from '../../storage/types'
import type { ProjectMetadata } from '../../project/state'
import {
  getProjectJsonFilename,
  normalizeProject,
  serializeProjectToJson,
} from '../../storage/types'
import type { TimelineState } from '../../timeline/types'
import { createDefaultInstrumentSettings } from '../../timeline/types'
import type { MixerState } from '../../mixer/types'
import {
  getClipAudioAssetId,
  getInstrumentSampleAssetId,
  isObjectUrl,
} from '../../audio/export/audioAssetResolver'
import { getTrackInstrumentId } from '../../audio/instruments'

export type StorageStatus = 'idle' | 'saving' | 'error'

const JSON_AUDIO_ASSET_WARNING =
  'Recorded audio assets are stored in this browser and are not included in project JSON exports.'

const RECOVERY_SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const RECOVERY_SNAPSHOT_MAX_COUNT = 10

const createPersistentTimeline = (timeline: TimelineState): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => ({
    ...track,
    instrument:
      track.instrument?.sampleBufferId && track.instrument.kind === 'sampler'
        ? {
            ...track.instrument,
            sampleAssetId:
              getInstrumentSampleAssetId(track.instrument) ?? track.instrument.sampleBufferId,
            sampleBufferId:
              getInstrumentSampleAssetId(track.instrument) ?? track.instrument.sampleBufferId,
            sampleMissing: undefined,
          }
        : track.instrument,
    clips: track.clips.map((clip) => {
      const audioAssetId = getClipAudioAssetId(clip) ?? clip.id

      if ((clip.type ?? 'audio') !== 'audio' || !clip.audioBufferId) {
        return clip
      }

      return {
        ...clip,
        audioAssetId,
        audioBufferId: audioAssetId,
        audioMissing: undefined,
      }
    }),
  })),
})

const persistTimelineAudioAssets = async (
  service: StorageService,
  projectId: string,
  timeline: TimelineState,
  createdAt: number
): Promise<void> => {
  const savedAssetIds = new Set<string>()

  for (const track of timeline.tracks) {
    if (
      getTrackInstrumentId(track) === 'sampler' &&
      track.instrument?.sampleBufferId &&
      isObjectUrl(track.instrument.sampleBufferId)
    ) {
      const sampleAssetId = getInstrumentSampleAssetId(track.instrument) ?? track.id
      if (!savedAssetIds.has(sampleAssetId)) {
        const response = await fetch(track.instrument.sampleBufferId)
        const blob = await response.blob()
        await service.saveAudioBuffer({
          id: sampleAssetId,
          projectId,
          blob,
          duration: 0,
          sampleRate: 0,
          createdAt,
        })
        savedAssetIds.add(sampleAssetId)
      }
    }

    for (const clip of track.clips) {
      if ((clip.type ?? 'audio') !== 'audio' || !isObjectUrl(clip.audioBufferId)) continue

      const audioAssetId = getClipAudioAssetId(clip) ?? clip.id
      if (savedAssetIds.has(audioAssetId)) continue

      const response = await fetch(clip.audioBufferId)
      const blob = await response.blob()
      await service.saveAudioBuffer({
        id: audioAssetId,
        projectId,
        blob,
        duration: 0,
        sampleRate: 0,
        createdAt,
      })
      savedAssetIds.add(audioAssetId)
    }
  }
}

export const restoreProjectAudioAssets = async (
  service: Pick<StorageService, 'loadProjectAudioBuffers'>,
  project: Project
): Promise<Project> => {
  const records = await service.loadProjectAudioBuffers(project.id)
  const recordsById = new Map(records.map((record) => [record.id, record]))

  return {
    ...project,
    timeline: {
      ...project.timeline,
      tracks: project.timeline.tracks.map((track) => ({
        ...track,
        instrument:
          getTrackInstrumentId(track) === 'sampler' && getInstrumentSampleAssetId(track.instrument)
            ? (() => {
                const instrument = {
                  ...createDefaultInstrumentSettings(),
                  ...(track.instrument ?? {}),
                }
                const sampleAssetId = getInstrumentSampleAssetId(track.instrument)!
                const record = recordsById.get(sampleAssetId)

                if (!record) {
                  return {
                    ...instrument,
                    sampleAssetId,
                    sampleBufferId: undefined,
                    sampleMissing: true,
                  }
                }

                return {
                  ...instrument,
                  sampleAssetId,
                  sampleBufferId: URL.createObjectURL(record.blob),
                  sampleMissing: false,
                }
              })()
            : track.instrument,
        clips: track.clips.map((clip) => {
          if ((clip.type ?? 'audio') !== 'audio') return clip

          const audioAssetId = getClipAudioAssetId(clip)
          if (!audioAssetId) return clip

          const record = recordsById.get(audioAssetId)
          if (!record) {
            return {
              ...clip,
              audioAssetId,
              audioBufferId: undefined,
              audioMissing: true,
            }
          }

          return {
            ...clip,
            audioAssetId,
            audioBufferId: URL.createObjectURL(record.blob),
            audioMissing: false,
          }
        }),
      })),
    },
  }
}

export const markMissingAudioAssetReferences = (project: Project): Project => ({
  ...project,
  timeline: {
    ...project.timeline,
    tracks: project.timeline.tracks.map((track) => ({
      ...track,
      instrument:
        getTrackInstrumentId(track) === 'sampler' && getInstrumentSampleAssetId(track.instrument)
          ? {
              ...createDefaultInstrumentSettings(),
              ...(track.instrument ?? {}),
              sampleAssetId: getInstrumentSampleAssetId(track.instrument) ?? undefined,
              sampleBufferId: undefined,
              sampleMissing: true,
            }
          : track.instrument,
      clips: track.clips.map((clip) => {
        const audioAssetId = getClipAudioAssetId(clip)

        if ((clip.type ?? 'audio') !== 'audio' || !audioAssetId) return clip

        return {
          ...clip,
          audioAssetId,
          audioBufferId: undefined,
          audioMissing: true,
        }
      }),
    })),
  },
})

interface UseStorageReturn {
  status: StorageStatus
  error: string | null
  lastSaved: number | null
  clearError: () => void
  saveProject: (
    projectId: string,
    name: string,
    timeline: TimelineState,
    mixerState: MixerState,
    metadata?: Partial<ProjectMetadata>
  ) => Promise<Project | null>
  downloadProjectJson: (project: Project) => void
  loadProjectFromFile: () => Promise<Project | null>
  listProjects: () => Promise<ProjectListItem[] | null>
  loadSavedProject: (projectId: string) => Promise<Project | null>
  deleteSavedProject: (projectId: string) => Promise<boolean>
  loadAudioAssetBlob: (assetId: string) => Promise<Blob | null>
  listProjectAudioAssets: (projectId: string) => Promise<AudioBufferRecord[]>
  deleteAudioAssets: (assetIds: string[]) => Promise<boolean>
  saveRecoverySnapshot: (
    projectId: string,
    name: string,
    timeline: TimelineState,
    mixerState: MixerState,
    metadata?: Partial<ProjectMetadata>
  ) => Promise<ProjectRecoverySnapshot | null>
  getRecoverableSnapshot: () => Promise<ProjectRecoveryPrompt | null>
  deleteRecoverySnapshot: (snapshotId: string) => Promise<boolean>
  cleanupRecoverySnapshots: () => Promise<boolean>
}

export interface ProjectRecoveryPrompt {
  snapshot: ProjectRecoverySnapshot
  savedProject: Project | null
}

const createJsonExportProject = (project: Project): Project =>
  normalizeProject({
    ...project,
    timeline: createPersistentTimeline(project.timeline),
  })

export const downloadProjectJson = (project: Project): void => {
  const json = serializeProjectToJson(createJsonExportProject(project), {
    audioAssetsIncluded: false,
    audioAssetWarning: JSON_AUDIO_ASSET_WARNING,
  })
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = getProjectJsonFilename(project.name)
  anchor.click()
  URL.revokeObjectURL(url)
}

const isProjectFileShape = (value: unknown): value is Project =>
  value !== null &&
  typeof value === 'object' &&
  'timeline' in value &&
  typeof (value as Project).timeline === 'object' &&
  (value as Project).timeline !== null &&
  Array.isArray((value as Project).timeline.tracks)

export const parseProjectJson = (contents: string): Project => {
  let parsed: unknown

  try {
    parsed = JSON.parse(contents)
  } catch {
    throw new Error('Failed to parse project file. Make sure it is a valid WaveForge JSON file.')
  }

  if (!isProjectFileShape(parsed)) {
    throw new Error('Invalid project file: missing timeline data.')
  }

  try {
    return markMissingAudioAssetReferences(normalizeProject(parsed))
  } catch {
    throw new Error('Invalid project file: project data could not be normalized.')
  }
}

export const useStorage = (): UseStorageReturn => {
  const serviceRef = useRef<StorageService | null>(null)
  const serviceInitializationRef = useRef<Promise<StorageService> | null>(null)
  const [status, setStatus] = useState<StorageStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [lastSaved, setLastSaved] = useState<number | null>(null)

  const getService = useCallback(async (): Promise<StorageService> => {
    if (serviceRef.current) {
      return serviceRef.current
    }

    if (!serviceInitializationRef.current) {
      serviceInitializationRef.current = (async () => {
        const service = new StorageService()
        await service.initialize()
        serviceRef.current = service
        return service
      })()
    }

    try {
      return await serviceInitializationRef.current
    } catch (err) {
      serviceInitializationRef.current = null
      throw err
    }
  }, [])

  const saveProject = useCallback(
    async (
      projectId: string,
      name: string,
      timeline: TimelineState,
      mixerState: MixerState,
      metadata?: Partial<ProjectMetadata>
    ): Promise<Project | null> => {
      setStatus('saving')
      setError(null)
      try {
        const service = await getService()
        const existing = await service.loadProject(projectId).catch(() => null)
        const now = Date.now()
        const project: Project = normalizeProject({
          id: projectId,
          name,
          timeline: createPersistentTimeline(timeline),
          mixerState,
          metadata: {
            ...existing?.metadata,
            ...metadata,
          },
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        })
        await persistTimelineAudioAssets(service, projectId, timeline, now)
        await service.saveProject(project)

        setLastSaved(now)
        setStatus('idle')
        return project
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save project'
        setError(msg)
        setStatus('error')
        return null
      }
    },
    [getService]
  )

  const saveRecoverySnapshot = useCallback(
    async (
      projectId: string,
      name: string,
      timeline: TimelineState,
      mixerState: MixerState,
      metadata?: Partial<ProjectMetadata>
    ): Promise<ProjectRecoverySnapshot | null> => {
      setError(null)
      try {
        const service = await getService()
        const existingProject = await service.loadProject(projectId).catch(() => null)
        const existingSnapshots = await service.listRecoverySnapshots().catch(() => [])
        const existingSnapshot = existingSnapshots.find(
          (snapshot) => snapshot.projectId === projectId
        )
        const now = Date.now()
        const project = normalizeProject({
          id: projectId,
          name,
          timeline: createPersistentTimeline(timeline),
          mixerState,
          metadata: {
            ...existingProject?.metadata,
            ...existingSnapshot?.project.metadata,
            ...metadata,
          },
          createdAt: existingProject?.createdAt ?? existingSnapshot?.project.createdAt ?? now,
          updatedAt: now,
        })
        const snapshot: ProjectRecoverySnapshot = {
          id: `recovery:${projectId}`,
          projectId,
          project,
          createdAt: existingSnapshot?.createdAt ?? now,
          updatedAt: now,
        }

        await persistTimelineAudioAssets(service, projectId, timeline, now)
        await service.saveRecoverySnapshot(snapshot)
        await service.cleanupRecoverySnapshots({
          maxAgeMs: RECOVERY_SNAPSHOT_MAX_AGE_MS,
          maxSnapshots: RECOVERY_SNAPSHOT_MAX_COUNT,
        })

        return snapshot
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save recovery snapshot'
        setError(msg)
        setStatus('error')
        return null
      }
    },
    [getService]
  )

  const getRecoverableSnapshot = useCallback(async (): Promise<ProjectRecoveryPrompt | null> => {
    setError(null)
    try {
      const service = await getService()
      await service.cleanupRecoverySnapshots({
        maxAgeMs: RECOVERY_SNAPSHOT_MAX_AGE_MS,
        maxSnapshots: RECOVERY_SNAPSHOT_MAX_COUNT,
      })
      const [snapshot] = await service.listRecoverySnapshots()
      if (!snapshot) return null

      const savedProject = await service.loadProject(snapshot.projectId).catch(() => null)
      if (savedProject && savedProject.updatedAt >= snapshot.updatedAt) {
        await service.deleteRecoverySnapshot(snapshot.id).catch(() => undefined)
        return null
      }

      return {
        snapshot: {
          ...snapshot,
          project: await restoreProjectAudioAssets(service, snapshot.project),
        },
        savedProject: savedProject ? await restoreProjectAudioAssets(service, savedProject) : null,
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load recovery snapshot'
      setError(msg)
      setStatus('error')
      return null
    }
  }, [getService])

  const deleteRecoverySnapshot = useCallback(
    async (snapshotId: string): Promise<boolean> => {
      setError(null)
      try {
        const service = await getService()
        await service.deleteRecoverySnapshot(snapshotId)
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete recovery snapshot'
        setError(msg)
        setStatus('error')
        return false
      }
    },
    [getService]
  )

  const cleanupRecoverySnapshots = useCallback(async (): Promise<boolean> => {
    try {
      const service = await getService()
      await service.cleanupRecoverySnapshots({
        maxAgeMs: RECOVERY_SNAPSHOT_MAX_AGE_MS,
        maxSnapshots: RECOVERY_SNAPSHOT_MAX_COUNT,
      })
      return true
    } catch {
      return false
    }
  }, [getService])

  const loadProjectFromFile = useCallback((): Promise<Project | null> => {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.json,.waveforge.json'

      input.onchange = () => {
        const file = input.files?.[0]
        if (!file) {
          resolve(null)
          return
        }

        const reader = new FileReader()

        reader.onload = (e) => {
          try {
            resolve(parseProjectJson(e.target?.result as string))
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to load project file.'
            setError(msg)
            setStatus('error')
            resolve(null)
          }
        }

        reader.onerror = () => {
          setError('Failed to read project file.')
          setStatus('error')
          resolve(null)
        }

        reader.readAsText(file)
      }

      input.addEventListener(
        'cancel',
        () => {
          resolve(null)
        },
        { once: true }
      )

      input.click()
    })
  }, [])

  const listProjects = useCallback(async (): Promise<ProjectListItem[] | null> => {
    setError(null)
    try {
      const service = await getService()
      return await service.listProjects()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list saved projects'
      setError(msg)
      setStatus('error')
      return null
    }
  }, [getService])

  const loadSavedProject = useCallback(
    async (projectId: string): Promise<Project | null> => {
      setError(null)
      try {
        const service = await getService()
        const project = await service.loadProject(projectId)
        return project ? await restoreProjectAudioAssets(service, project) : null
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load saved project'
        setError(msg)
        setStatus('error')
        return null
      }
    },
    [getService]
  )

  const deleteSavedProject = useCallback(
    async (projectId: string): Promise<boolean> => {
      setError(null)
      try {
        const service = await getService()
        await service.deleteProject(projectId)
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete saved project'
        setError(msg)
        setStatus('error')
        return false
      }
    },
    [getService]
  )

  const loadAudioAssetBlob = useCallback(
    async (assetId: string): Promise<Blob | null> => {
      try {
        const service = await getService()
        const record = await service.loadAudioBuffer(assetId)
        return record?.blob ?? null
      } catch {
        return null
      }
    },
    [getService]
  )

  const listProjectAudioAssets = useCallback(
    async (projectId: string): Promise<AudioBufferRecord[]> => {
      try {
        const service = await getService()
        return await service.loadProjectAudioBuffers(projectId)
      } catch {
        return []
      }
    },
    [getService]
  )

  const deleteAudioAssets = useCallback(
    async (assetIds: string[]): Promise<boolean> => {
      try {
        const service = await getService()
        await service.deleteAudioBuffers(assetIds)
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete audio assets'
        setError(msg)
        setStatus('error')
        return false
      }
    },
    [getService]
  )

  return {
    status,
    error,
    lastSaved,
    clearError: () => {
      setError(null)
      setStatus('idle')
    },
    saveProject,
    downloadProjectJson,
    loadProjectFromFile,
    listProjects,
    loadSavedProject,
    deleteSavedProject,
    loadAudioAssetBlob,
    listProjectAudioAssets,
    deleteAudioAssets,
    saveRecoverySnapshot,
    getRecoverableSnapshot,
    deleteRecoverySnapshot,
    cleanupRecoverySnapshots,
  }
}
