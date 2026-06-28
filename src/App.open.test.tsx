import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from './features/storage'
import { createMixerStateFromTracks } from './features/mixer'
import { createEmptyProjectOperationLog, createProjectMetadata } from './features/project'
import {
  RECENT_PROJECTS_STORAGE_KEY,
  addBrowserRecentProject,
  writeRecentProjects,
} from './features/recent/recentProjects'
import type { StorageStatus } from './features/ui/hooks/useStorage'
import App from './App'

class MemoryStorage {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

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

const createProjectWithMissingAudio = (): Project => {
  const project = createLoadedProject('Missing Audio Project', 'missing-audio')
  project.timeline.tracks[0].clips = [
    {
      id: 'clip-1',
      name: 'Missing Recording',
      type: 'audio',
      startTime: { bars: 1, beats: 0, sixteenths: 0 },
      duration: { bars: 1, beats: 1, sixteenths: 0 },
      color: '#ffadad',
      audioAssetId: 'asset-missing',
      audioMissing: true,
    },
  ]
  return project
}

describe('App file menu open project', () => {
  let recentStorage: MemoryStorage

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    recentStorage = new MemoryStorage()
    Object.defineProperty(window, 'localStorage', {
      value: recentStorage,
      configurable: true,
    })
    recentStorage.removeItem(RECENT_PROJECTS_STORAGE_KEY)
    storageMocks.saveProject.mockReset()
    storageMocks.loadProjectFromFile.mockReset()
    storageMocks.listProjects.mockReset()
    storageMocks.loadSavedProject.mockReset()
    storageMocks.deleteSavedProject.mockReset()
    storageMocks.downloadProjectJson.mockReset()
    storageMocks.downloadPortableProject.mockReset()
    storageMocks.loadPortableProjectFromFile.mockReset()
    storageMocks.saveRecoverySnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockResolvedValue(null)
    storageMocks.deleteRecoverySnapshot.mockReset()
    storageMocks.deleteRecoverySnapshot.mockResolvedValue(true)
    storageMocks.cleanupRecoverySnapshots.mockReset()
    storageMocks.cleanupRecoverySnapshots.mockResolvedValue(true)
    storageMocks.clearError.mockReset()
    storageMocks.deleteSavedProject.mockResolvedValue(true)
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
      loadAudioAssetBlob: vi.fn(),
      listProjectAudioAssets: vi.fn().mockResolvedValue([]),
      deleteAudioAssets: vi.fn().mockResolvedValue(true),
      saveRecoverySnapshot: storageMocks.saveRecoverySnapshot,
      getRecoverableSnapshot: storageMocks.getRecoverableSnapshot,
      deleteRecoverySnapshot: storageMocks.deleteRecoverySnapshot,
      cleanupRecoverySnapshots: storageMocks.cleanupRecoverySnapshots,
    })
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const clickOpen = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Open Project… ⌘O' }))
    fireEvent.click(screen.getByRole('button', { name: /Open From Computer/ }))
  }

  const clickOpenSavedProject = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))
  }

  const clickImportPortableProject = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Import Portable Project…' }))
  }

  const makeProjectDirty = () => {
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    )
  }

  it('asks for confirmation before opening the file picker when dirty', () => {
    render(<App />)
    makeProjectDirty()

    clickOpen()

    expect(screen.getByRole('dialog', { name: 'Open project?' })).toBeInTheDocument()
    expect(
      screen.getByText('You have unsaved changes. Opening another project will discard them.')
    ).toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
  })

  it('cancels opening and preserves the current dirty project', () => {
    render(<App />)
    makeProjectDirty()
    clickOpen()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Open project?' })).not.toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()
  })

  it('opens the file picker only after confirming a dirty project', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(createLoadedProject())
    render(<App />)
    makeProjectDirty()
    clickOpen()

    fireEvent.click(screen.getByRole('button', { name: 'Open Project' }))

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Loaded Project')).toBeInTheDocument()
    expect(screen.queryByText('Loaded Project *')).not.toBeInTheDocument()
  })

  it('opens immediately when the current project is clean', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(createLoadedProject('Clean Load'))
    render(<App />)

    clickOpen()

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Clean Load')).toBeInTheDocument()
  })

  it('imports a portable project through the file menu', async () => {
    storageMocks.loadPortableProjectFromFile.mockResolvedValue(
      createLoadedProject('Portable Load', 'portable-project-id')
    )
    render(<App />)

    clickImportPortableProject()

    await waitFor(() => expect(storageMocks.loadPortableProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Portable Load')).toBeInTheDocument()
    expect(screen.queryByText(/recorded audio .* missing/)).not.toBeInTheDocument()
  })

  it('adds imported project files to Open Recent', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(createLoadedProject('Recent JSON', 'recent-json'))
    render(<App />)

    clickOpen()
    await screen.findByText('Recent JSON')

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Open Recent' }))

    expect(screen.getByRole('button', { name: 'Recent JSON Project JSON' })).toBeInTheDocument()
  })

  it('removes missing browser projects from Open Recent automatically', async () => {
    writeRecentProjects(
      addBrowserRecentProject(
        [],
        {
          id: 'missing-project',
          name: 'Missing Browser Project',
          updatedAt: 10,
        },
        20
      )
    )
    storageMocks.listProjects.mockResolvedValue([])
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Open Recent' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open Recent' })).toBeDisabled()
    )
    expect(screen.queryByText('Missing Browser Project')).not.toBeInTheDocument()
  })

  it('does nothing when the file picker is canceled', async () => {
    storageMocks.loadProjectFromFile.mockResolvedValue(null)
    render(<App />)

    clickOpen()

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Untitled Project')).toBeInTheDocument()
  })

  it('shows load failures from storage', () => {
    storageMocks.useStorage.mockReturnValue({
      status: 'error' as StorageStatus,
      error: 'Failed to parse project file. Make sure it is a valid WaveForge JSON file.',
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
      loadAudioAssetBlob: vi.fn(),
      listProjectAudioAssets: vi.fn().mockResolvedValue([]),
      deleteAudioAssets: vi.fn().mockResolvedValue(true),
      saveRecoverySnapshot: storageMocks.saveRecoverySnapshot,
      getRecoverableSnapshot: storageMocks.getRecoverableSnapshot,
      deleteRecoverySnapshot: storageMocks.deleteRecoverySnapshot,
      cleanupRecoverySnapshots: storageMocks.cleanupRecoverySnapshots,
    })

    render(<App />)

    expect(
      screen.getByText('Failed to parse project file. Make sure it is a valid WaveForge JSON file.')
    ).toBeInTheDocument()
  })

  it('renders saved projects in the project picker', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Session One',
        updatedAt: Date.UTC(2026, 0, 2, 3, 4),
        trackCount: 2,
        clipCount: 3,
      },
      {
        id: 'project-2',
        name: 'Session Two',
        updatedAt: Date.UTC(2026, 0, 1, 3, 4),
        trackCount: 1,
        clipCount: 0,
      },
    ])
    render(<App />)

    clickOpenSavedProject()

    expect(await screen.findByRole('dialog', { name: 'Projects' })).toBeInTheDocument()
    expect((await screen.findAllByText('Session One')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Session Two').length).toBeGreaterThan(0)
    const projectList = screen.getByRole('region', { name: 'Project list' })
    const detailsPanel = screen.getByRole('region', { name: 'Selected project details' })
    expect(within(detailsPanel).getByText('Track Count')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('2')).toBeInTheDocument()
    expect(within(projectList).queryByText(/2 tracks/)).not.toBeInTheDocument()
    expect(screen.queryByText(/3 clips/)).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no saved projects', async () => {
    storageMocks.listProjects.mockResolvedValue([])
    render(<App />)

    clickOpenSavedProject()

    expect(await screen.findByText('No saved projects yet')).toBeInTheDocument()
  })

  it('deletes a saved project after confirmation and refreshes the project picker', async () => {
    storageMocks.listProjects
      .mockResolvedValueOnce([
        {
          id: 'project-1',
          name: 'Session One',
          updatedAt: 10,
          trackCount: 2,
          clipCount: 3,
        },
      ])
      .mockResolvedValueOnce([])
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'More actions for Session One' }))
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Session One actions' })).getByRole('menuitem', {
        name: 'Delete',
      })
    )
    expect(screen.getByRole('dialog', { name: 'Delete this saved project?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }))

    await waitFor(() => expect(storageMocks.deleteSavedProject).toHaveBeenCalledWith('project-1'))
    await waitFor(() => expect(storageMocks.listProjects).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('No saved projects yet')).toBeInTheDocument()
  })

  it('cancels saved project deletion without deleting or refreshing', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Session One',
        updatedAt: 10,
        trackCount: 2,
        clipCount: 3,
      },
    ])
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'More actions for Session One' }))
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Session One actions' })).getByRole('menuitem', {
        name: 'Delete',
      })
    )
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete this saved project?' })).getByRole(
        'button',
        { name: 'Cancel' }
      )
    )

    expect(storageMocks.deleteSavedProject).not.toHaveBeenCalled()
    expect(storageMocks.listProjects).toHaveBeenCalledTimes(1)
    expect(
      screen.queryByRole('dialog', { name: 'Delete this saved project?' })
    ).not.toBeInTheDocument()
    expect(screen.getAllByText('Session One').length).toBeGreaterThan(0)
  })

  it('loads a selected saved project and updates the current project metadata', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Saved Session',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 0,
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValue(
      createLoadedProject('Saved Session', 'project-1')
    )
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    await waitFor(() => expect(storageMocks.loadSavedProject).toHaveBeenCalledWith('project-1'))
    expect(await screen.findByText('Saved Session')).toBeInTheDocument()
    expect(screen.queryByText('Saved Session *')).not.toBeInTheDocument()
  })

  it('loads a saved project with a renamed track intact', async () => {
    const renamedProject = createLoadedProject('Saved Session', 'project-1')
    renamedProject.timeline.tracks[0].name = 'Lead Synth'
    renamedProject.mixerState = createMixerStateFromTracks(renamedProject.timeline.tracks)
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Saved Session',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 0,
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValue(renamedProject)

    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    await waitFor(() => expect(storageMocks.loadSavedProject).toHaveBeenCalledWith('project-1'))
    expect(
      await screen.findByRole('button', { name: 'Select track: Lead Synth' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Lead Synth' }))

    expect(screen.getByLabelText('Track name')).toHaveValue('Lead Synth')
  })

  it('keeps the current session open and detaches it when deleting the currently open project', async () => {
    const projectWithClip = createLoadedProject('Saved Session', 'project-1')
    projectWithClip.timeline.tracks[0].clips = [
      {
        id: 'clip-1',
        name: 'MIDI Clip',
        type: 'midi',
        startTime: { bars: 1, beats: 0, sixteenths: 0 },
        duration: { bars: 1, beats: 0, sixteenths: 0 },
        color: '#dbb8ff',
        notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }],
      },
    ]
    storageMocks.listProjects
      .mockResolvedValueOnce([
        {
          id: 'project-1',
          name: 'Saved Session',
          updatedAt: 10,
          trackCount: 1,
          clipCount: 1,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'project-1',
          name: 'Saved Session',
          updatedAt: 10,
          trackCount: 1,
          clipCount: 1,
        },
      ])
      .mockResolvedValueOnce([])
    storageMocks.loadSavedProject.mockResolvedValue(projectWithClip)
    storageMocks.saveProject.mockResolvedValue({
      ...projectWithClip,
      id: 'new-project-id',
      updatedAt: 20,
    })
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    await screen.findByText('Saved Session')

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'More actions for Saved Session' }))
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Saved Session actions' })).getByRole('menuitem', {
        name: 'Delete',
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }))

    await waitFor(() => expect(storageMocks.deleteSavedProject).toHaveBeenCalledWith('project-1'))
    expect(await screen.findByText('Saved Session *')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close Projects' }))

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Save ⌘S' }))

    await waitFor(() => expect(storageMocks.saveProject).toHaveBeenCalled())
    expect(storageMocks.saveProject.mock.calls[0][0]).not.toBe('project-1')
  })

  it('shows a clear warning when loaded audio assets are missing', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'missing-audio',
        name: 'Missing Audio Project',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 1,
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValue(createProjectWithMissingAudio())
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(
      await screen.findByText(
        '1 recorded audio asset is missing. Affected clips will stay visible but cannot play.'
      )
    ).toBeInTheDocument()
  })

  it('shows the clip inspector when selecting an audio clip on the timeline', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'missing-audio',
        name: 'Missing Audio Project',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 1,
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValue(createProjectWithMissingAudio())
    render(<App />)

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    await screen.findByText('Missing Audio Project')

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 205,
      clientY: 57,
    })

    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Missing Recording')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Clip details')).getByText('Audio')).toBeInTheDocument()
    expect(
      within(screen.getByLabelText('Clip details')).getByText('Loaded Track')
    ).toBeInTheDocument()
  })

  it('asks for confirmation before loading a saved project when dirty', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Saved Session',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 0,
      },
    ])
    render(<App />)
    makeProjectDirty()

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(screen.getByRole('dialog', { name: 'Open project?' })).toBeInTheDocument()
    expect(storageMocks.loadSavedProject).not.toHaveBeenCalled()
  })

  it('cancels saved project replacement and preserves the current dirty project', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Saved Session',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 0,
      },
    ])
    render(<App />)
    makeProjectDirty()

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(storageMocks.loadSavedProject).not.toHaveBeenCalled()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()
  })

  it('confirms saved project replacement and loads the selected project', async () => {
    storageMocks.listProjects.mockResolvedValue([
      {
        id: 'project-1',
        name: 'Saved Session',
        updatedAt: 10,
        trackCount: 1,
        clipCount: 0,
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValue(
      createLoadedProject('Saved Session', 'project-1')
    )
    render(<App />)
    makeProjectDirty()

    clickOpenSavedProject()
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Project' }))

    await waitFor(() => expect(storageMocks.loadSavedProject).toHaveBeenCalledWith('project-1'))
    expect(await screen.findByText('Saved Session')).toBeInTheDocument()
    expect(screen.queryByText('Saved Session *')).not.toBeInTheDocument()
  })
})
