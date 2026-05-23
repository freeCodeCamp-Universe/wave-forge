import { useCallback, useRef, useState } from 'react'
import { StorageService } from '../../storage/storage'
import type { Project, ProjectListItem } from '../../storage/types'
import {
  getProjectJsonFilename,
  normalizeProject,
  serializeProjectToJson,
} from '../../storage/types'
import type { TimelineState } from '../../timeline/types'
import type { MixerState } from '../../mixer/types'

export type StorageStatus = 'idle' | 'saving' | 'error'

const JSON_AUDIO_ASSET_WARNING =
  'Recorded audio assets are stored in this browser and are not included in project JSON exports.'

const isObjectUrl = (value: string | undefined): value is string =>
  typeof value === 'string' && value.startsWith('blob:')

const getClipAudioAssetId = (
  clip: TimelineState['tracks'][number]['clips'][number]
): string | null =>
  clip.audioAssetId ??
  (clip.audioBufferId && !isObjectUrl(clip.audioBufferId) ? clip.audioBufferId : null)

const getInstrumentSampleAssetId = (
  instrument: TimelineState['tracks'][number]['instrument']
): string | null =>
  instrument?.sampleAssetId ??
  (instrument?.sampleBufferId && !isObjectUrl(instrument.sampleBufferId)
    ? instrument.sampleBufferId
    : null)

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
      track.instrument?.kind === 'sampler' &&
      track.instrument.sampleBufferId &&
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
          track.instrument?.kind === 'sampler' && getInstrumentSampleAssetId(track.instrument)
            ? (() => {
                const sampleAssetId = getInstrumentSampleAssetId(track.instrument)!
                const record = recordsById.get(sampleAssetId)

                if (!record) {
                  return {
                    ...track.instrument,
                    sampleAssetId,
                    sampleBufferId: undefined,
                    sampleMissing: true,
                  }
                }

                return {
                  ...track.instrument,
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
        track.instrument?.kind === 'sampler' && getInstrumentSampleAssetId(track.instrument)
          ? {
              ...track.instrument,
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
    mixerState: MixerState
  ) => Promise<Project | null>
  downloadProjectJson: (project: Project) => void
  loadProjectFromFile: () => Promise<Project | null>
  listProjects: () => Promise<ProjectListItem[] | null>
  loadSavedProject: (projectId: string) => Promise<Project | null>
  deleteSavedProject: (projectId: string) => Promise<boolean>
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
  const [status, setStatus] = useState<StorageStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [lastSaved, setLastSaved] = useState<number | null>(null)

  const getService = useCallback(async (): Promise<StorageService> => {
    if (!serviceRef.current) {
      serviceRef.current = new StorageService()
      await serviceRef.current.initialize()
    }
    return serviceRef.current
  }, [])

  const saveProject = useCallback(
    async (
      projectId: string,
      name: string,
      timeline: TimelineState,
      mixerState: MixerState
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
  }
}
