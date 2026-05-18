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
}

export const downloadProjectJson = (project: Project): void => {
  const json = serializeProjectToJson(project)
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
    return normalizeProject(parsed)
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
          timeline,
          mixerState,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        })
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
        return await service.loadProject(projectId)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load saved project'
        setError(msg)
        setStatus('error')
        return null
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
  }
}
