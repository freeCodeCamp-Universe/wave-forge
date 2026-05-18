import { useCallback, useRef, useState } from 'react'
import { StorageService } from '../../storage/storage'
import type { Project } from '../../storage/types'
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
      input.accept = '.json'

      input.onchange = () => {
        const file = input.files?.[0]
        if (!file) {
          resolve(null)
          return
        }

        const reader = new FileReader()

        reader.onload = (e) => {
          try {
            const parsed: unknown = JSON.parse(e.target?.result as string)
            if (
              parsed !== null &&
              typeof parsed === 'object' &&
              'timeline' in parsed &&
              typeof (parsed as Project).timeline === 'object'
            ) {
              resolve(normalizeProject(parsed as Project))
            } else {
              setError('Invalid project file: missing timeline data.')
              setStatus('error')
              resolve(null)
            }
          } catch {
            setError('Failed to parse project file. Make sure it is a valid WaveForge JSON file.')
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

      input.click()
    })
  }, [])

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
  }
}
