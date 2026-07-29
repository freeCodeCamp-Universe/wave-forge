import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  saveRecoverySnapshot: vi.fn(),
  getRecoverableSnapshot: vi.fn(),
  deleteRecoverySnapshot: vi.fn(),
  cleanupRecoverySnapshots: vi.fn(),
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

const formatProjectModifiedDate = (timestamp: number): string =>
  new Date(timestamp).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

describe('App startup project modal', () => {
  beforeEach(() => {
    sessionStorage.removeItem(STARTUP_PROJECT_MODAL_SESSION_KEY)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    storageMocks.saveProject.mockReset()
    storageMocks.saveProject.mockImplementation(
      async (
        id: string,
        name: string,
        timeline: Project['timeline'],
        mixerState: Project['mixerState'],
        metadata: Project['metadata']
      ) => ({
        id,
        name,
        timeline,
        mixerState,
        metadata,
        operationLog: createEmptyProjectOperationLog(),
        createdAt: 1,
        updatedAt: 2,
      })
    )
    storageMocks.loadProjectFromFile.mockReset()
    storageMocks.listProjects.mockReset()
    storageMocks.loadSavedProject.mockReset()
    storageMocks.deleteSavedProject.mockReset()
    storageMocks.downloadProjectJson.mockReset()
    storageMocks.saveRecoverySnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockResolvedValue(null)
    storageMocks.deleteRecoverySnapshot.mockReset()
    storageMocks.deleteRecoverySnapshot.mockResolvedValue(true)
    storageMocks.cleanupRecoverySnapshots.mockReset()
    storageMocks.cleanupRecoverySnapshots.mockResolvedValue(true)
    storageMocks.clearError.mockReset()
    storageMocks.useStorage.mockReturnValue({
      status: 'idle' as StorageStatus,
      error: null,
      lastSaved: null,
      clearError: storageMocks.clearError,
      saveProject: storageMocks.saveProject,
      downloadProjectJson: storageMocks.downloadProjectJson,
      loadProjectFromFile: storageMocks.loadProjectFromFile,
      listProjects: storageMocks.listProjects,
      loadSavedProject: storageMocks.loadSavedProject,
      deleteSavedProject: storageMocks.deleteSavedProject,
      loadAudioAssetBlob: vi.fn(),
      listProjectAudioAssets: vi.fn().mockResolvedValue([]),
      deleteAudioAssets: vi.fn().mockResolvedValue(true),
      saveRecoverySnapshot: storageMocks.saveRecoverySnapshot,
      getRecoverableSnapshot: storageMocks.getRecoverableSnapshot,
      deleteRecoverySnapshot: storageMocks.deleteRecoverySnapshot,
      cleanupRecoverySnapshots: storageMocks.cleanupRecoverySnapshots,
    })
  })

  it('shows create and open options on a fresh app load and autofocuses the name input', async () => {
    render(<App />)

    expect(await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })).toBeInTheDocument()
    expect(screen.queryByText('Create a New Project')).not.toBeInTheDocument()
    expect(screen.queryByText('Name your project to get started.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Start Untitled' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create New Project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open Saved Project/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open From Computer/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Portable Project/i })).not.toBeInTheDocument()
  })

  it('creates a named project and updates the header title', async () => {
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: '  Neon Session  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create New Project' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('Neon Session')).toBeInTheDocument()
    expect(screen.queryByText('Neon Session *')).not.toBeInTheDocument()
  })

  it('shows a required error for empty project names', async () => {
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: '   ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create New Project' }))

    expect(screen.getByRole('dialog', { name: 'Welcome to WaveForge' })).toBeInTheDocument()
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toBeRequired()
    expect(screen.getByLabelText('Project name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('reappears after a page refresh and clears the stored completion flag', async () => {
    const { unmount } = render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Session One' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create New Project' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
    )
    expect(sessionStorage.getItem(STARTUP_PROJECT_MODAL_SESSION_KEY)).toBe('true')

    window.dispatchEvent(new Event('beforeunload'))
    expect(sessionStorage.getItem(STARTUP_PROJECT_MODAL_SESSION_KEY)).toBeNull()
    unmount()
    render(<App />)

    expect(await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })).toBeInTheDocument()
  })

  it('opens the project file picker from startup', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(createLoadedProject('Imported Session'))
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.click(screen.getByRole('button', { name: /Open From Computer/ }))

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Imported Session')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
  })

  it('opens the saved project browser from startup', async () => {
    storageMocks.listProjects.mockResolvedValueOnce([])
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.click(screen.getByRole('button', { name: /Open Saved Project/ }))

    expect(await screen.findByRole('dialog', { name: 'Projects' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
    expect(storageMocks.listProjects).toHaveBeenCalledTimes(1)
  })

  it('can bypass new project creation by opening a saved project', async () => {
    storageMocks.listProjects.mockResolvedValueOnce([
      {
        id: 'saved-project',
        name: 'Saved Browser Session',
        updatedAt: 2,
        trackCount: 1,
        clipCount: 0,
        durationSeconds: 0,
        bpm: 120,
        timeSignature: [4, 4],
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValueOnce(
      createLoadedProject('Saved Browser Session')
    )
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.click(screen.getByRole('button', { name: /Open Saved Project/ }))

    const projectsDialog = await screen.findByRole('dialog', { name: 'Projects' })
    fireEvent.click(
      within(projectsDialog).getAllByRole('button', { name: /Saved Browser Session/ })[0]
    )
    fireEvent.click(within(projectsDialog).getByRole('button', { name: 'Open' }))

    expect(await screen.findByText('Saved Browser Session')).toBeInTheDocument()
    expect(storageMocks.loadSavedProject).toHaveBeenCalledWith('saved-project')
    expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
  })

  it('preserves header renaming after startup naming', async () => {
    render(<App />)

    await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'First Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create New Project' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
    )
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Renamed Session' },
    })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Enter' })

    expect(screen.getByText('Renamed Session *')).toBeInTheDocument()
  })

  it('shows a user-focused recovery prompt when newer unsaved work exists', async () => {
    const savedProject = createLoadedProject('Midnight Jam', 'k')
    savedProject.updatedAt = 60_000
    const recoveryProject = createLoadedProject('Recovered Session', 'k')
    recoveryProject.updatedAt = 300_000
    storageMocks.getRecoverableSnapshot.mockResolvedValue({
      snapshot: {
        id: 'recovery:k',
        projectId: 'k',
        project: recoveryProject,
        createdAt: 150,
        updatedAt: 300_000,
      },
      savedProject,
    })

    render(<App />)

    expect(
      await screen.findByRole('dialog', { name: 'Recover Unsaved Changes?' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Welcome to WaveForge' })).not.toBeInTheDocument()
    expect(
      screen.getByText('WaveForge found unsaved work from your previous session.')
    ).toBeInTheDocument()
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(screen.getByText('Midnight Jam')).toBeInTheDocument()
    expect(screen.getByText('Last Saved')).toBeInTheDocument()
    expect(screen.getByText(formatProjectModifiedDate(60_000))).toBeInTheDocument()
    expect(screen.getByText('Recovered Version')).toBeInTheDocument()
    expect(screen.getByText(formatProjectModifiedDate(300_000))).toBeInTheDocument()
    expect(
      screen.getByText('The recovered version contains changes made after your last save.')
    ).toBeInTheDocument()
    expect(screen.getByText('Recovered 4 minutes after your last save.')).toBeInTheDocument()
    expect(screen.queryByText('recovery snapshot')).not.toBeInTheDocument()
    expect(screen.queryByText('k')).not.toBeInTheDocument()
    expect(screen.queryByText('recovery:k')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Recover Unsaved Work' }))

    expect(screen.getByText('Recovered Session *')).toBeInTheDocument()
    expect(storageMocks.deleteRecoverySnapshot).not.toHaveBeenCalled()
  })

  it('opens the saved version and discards the recovery snapshot', async () => {
    const savedProject = createLoadedProject('Saved Session', 'project-1')
    savedProject.updatedAt = 100
    const recoveryProject = createLoadedProject('Recovered Session', 'project-1')
    recoveryProject.updatedAt = 200
    storageMocks.getRecoverableSnapshot.mockResolvedValue({
      snapshot: {
        id: 'recovery:project-1',
        projectId: 'project-1',
        project: recoveryProject,
        createdAt: 150,
        updatedAt: 200,
      },
      savedProject,
    })

    render(<App />)

    await screen.findByRole('dialog', { name: 'Recover Unsaved Changes?' })
    fireEvent.click(screen.getByRole('button', { name: 'Open Last Saved Version' }))

    expect(screen.getByText('Saved Session')).toBeInTheDocument()
    expect(screen.queryByText('Saved Session *')).not.toBeInTheDocument()
    expect(storageMocks.deleteRecoverySnapshot).toHaveBeenCalledWith('recovery:project-1')
  })

  it('discards recovery and returns to normal startup', async () => {
    const recoveryProject = createLoadedProject('Recovered Session', 'project-1')
    recoveryProject.updatedAt = 200
    storageMocks.getRecoverableSnapshot.mockResolvedValue({
      snapshot: {
        id: 'recovery:project-1',
        projectId: 'project-1',
        project: recoveryProject,
        createdAt: 150,
        updatedAt: 200,
      },
      savedProject: null,
    })

    render(<App />)

    await screen.findByRole('dialog', { name: 'Recover Unsaved Changes?' })
    expect(screen.getByRole('button', { name: 'Open Last Saved Version' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Discard Recovery' }))

    expect(storageMocks.deleteRecoverySnapshot).toHaveBeenCalledWith('recovery:project-1')
    expect(await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })).toBeInTheDocument()
  })

  it('skips recovery when saved and recovered timestamps are identical', async () => {
    const savedProject = createLoadedProject('Midnight Jam', 'project-1')
    savedProject.updatedAt = 200
    const recoveryProject = createLoadedProject('Midnight Jam', 'project-1')
    recoveryProject.updatedAt = 200
    storageMocks.getRecoverableSnapshot.mockResolvedValue({
      snapshot: {
        id: 'recovery:project-1',
        projectId: 'project-1',
        project: recoveryProject,
        createdAt: 150,
        updatedAt: 200,
      },
      savedProject,
    })

    render(<App />)

    expect(await screen.findByRole('dialog', { name: 'Welcome to WaveForge' })).toBeInTheDocument()
    expect(
      screen.queryByRole('dialog', { name: 'Recover Unsaved Changes?' })
    ).not.toBeInTheDocument()
    await waitFor(() => {
      expect(storageMocks.deleteRecoverySnapshot).toHaveBeenCalledWith('recovery:project-1')
    })
  })
})
