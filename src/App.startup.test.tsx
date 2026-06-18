import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createMixerStateFromTracks } from './features/mixer'
import { createEmptyProjectOperationLog, createProjectMetadata } from './features/project'
import type { Project } from './features/storage'
import type { StorageStatus } from './features/ui/hooks/useStorage'

const STARTUP_PROJECT_MODAL_SESSION_KEY = 'waveforge-startup-project-modal-complete'

const storageMocks = vi.hoisted(() => ({
  useStorage: vi.fn(),
  saveProject: vi.fn(),
  loadProjectFromFile: vi.fn(),
  listProjects: vi.fn(),
  loadSavedProject: vi.fn(),
  deleteSavedProject: vi.fn(),
  downloadProjectJson: vi.fn(),
  downloadPortableProject: vi.fn(),
  loadPortableProjectFromFile: vi.fn(),
  clearError: vi.fn(),
}))

vi.mock('./features/ui/hooks/useStorage', () => ({
  useStorage: storageMocks.useStorage,
}))

const createLoadedProject = (name = 'Loaded Project', id = 'loaded-id'): Project => {
  const timeline = {
    tracks: [
      {
        id: 'loaded-track',
        name: 'Loaded Track',
        type: 'audio' as const,
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ],
    bpm: 120,
    timeSignature: [4, 4] as [number, number],
    currentTime: { bars: 1, beats: 0, sixteenths: 0 },
    loopEnabled: false,
    loopStart: { bars: 1, beats: 0, sixteenths: 0 },
    loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
  }

  return {
    id,
    name,
    metadata: createProjectMetadata(),
    timeline,
    mixerState: createMixerStateFromTracks(timeline.tracks),
    operationLog: createEmptyProjectOperationLog(),
    createdAt: 1,
    updatedAt: 2,
  }
}

describe('App startup project modal', () => {
  beforeEach(() => {
    sessionStorage.removeItem(STARTUP_PROJECT_MODAL_SESSION_KEY)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    storageMocks.saveProject.mockReset()
    storageMocks.loadProjectFromFile.mockReset()
    storageMocks.listProjects.mockReset()
    storageMocks.loadSavedProject.mockReset()
    storageMocks.deleteSavedProject.mockReset()
    storageMocks.downloadProjectJson.mockReset()
    storageMocks.downloadPortableProject.mockReset()
    storageMocks.loadPortableProjectFromFile.mockReset()
    storageMocks.clearError.mockReset()
    storageMocks.useStorage.mockReturnValue({
      status: 'idle' as StorageStatus,
      error: null,
      lastSaved: null,
      clearError: storageMocks.clearError,
      saveProject: storageMocks.saveProject,
      downloadProjectJson: storageMocks.downloadProjectJson,
      downloadPortableProject: storageMocks.downloadPortableProject,
      loadProjectFromFile: storageMocks.loadProjectFromFile,
      loadPortableProjectFromFile: storageMocks.loadPortableProjectFromFile,
      listProjects: storageMocks.listProjects,
      loadSavedProject: storageMocks.loadSavedProject,
      deleteSavedProject: storageMocks.deleteSavedProject,
    })
  })

  it('appears on a fresh app load and autofocuses the name input', () => {
    render(<App />)

    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
    expect(screen.queryByText('Create a New Project')).not.toBeInTheDocument()
    expect(screen.queryByText('Name your project to get started.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Start Untitled' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Saved Project' })).not.toBeInTheDocument()
  })

  it('creates a named project and updates the header title', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: '  Neon Session  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    expect(screen.getByText('Neon Session')).toBeInTheDocument()
    expect(screen.queryByText('Neon Session *')).not.toBeInTheDocument()
  })

  it('shows a required error for empty project names', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: '   ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toBeRequired()
    expect(screen.getByLabelText('Project name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('reappears after a page refresh and clears the stored completion flag', () => {
    const { unmount } = render(<App />)

    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Session One' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    expect(sessionStorage.getItem(STARTUP_PROJECT_MODAL_SESSION_KEY)).toBe('true')

    window.dispatchEvent(new Event('beforeunload'))
    expect(sessionStorage.getItem(STARTUP_PROJECT_MODAL_SESSION_KEY)).toBeNull()
    unmount()
    render(<App />)

    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
  })

  it('does not reappear after opening an existing project file from startup', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(createLoadedProject('Imported Session'))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Open Project File' }))

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Imported Session')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
  })

  it('preserves header renaming after startup naming', () => {
    render(<App />)

    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'First Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Renamed Session' },
    })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Enter' })

    expect(screen.getByText('Renamed Session *')).toBeInTheDocument()
  })
})
