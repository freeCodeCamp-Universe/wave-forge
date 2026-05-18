import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from './features/storage'
import { createMixerStateFromTracks } from './features/mixer'
import type { StorageStatus } from './features/ui/hooks/useStorage'
import App from './App'

const storageMocks = vi.hoisted(() => ({
  useStorage: vi.fn(),
  saveProject: vi.fn(),
  loadProjectFromFile: vi.fn(),
  downloadProjectJson: vi.fn(),
  clearError: vi.fn(),
}))

vi.mock('./features/ui/hooks/useStorage', () => ({
  useStorage: storageMocks.useStorage,
}))

const createLoadedProject = (name = 'Loaded Project'): Project => {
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
    id: 'loaded-id',
    name,
    timeline,
    mixerState: createMixerStateFromTracks(timeline.tracks),
    createdAt: 1,
    updatedAt: 2,
  }
}

describe('App file menu open project', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    storageMocks.saveProject.mockReset()
    storageMocks.loadProjectFromFile.mockReset()
    storageMocks.downloadProjectJson.mockReset()
    storageMocks.clearError.mockReset()
    storageMocks.useStorage.mockReturnValue({
      status: 'idle' as StorageStatus,
      error: null,
      lastSaved: null,
      clearError: storageMocks.clearError,
      saveProject: storageMocks.saveProject,
      downloadProjectJson: storageMocks.downloadProjectJson,
      loadProjectFromFile: storageMocks.loadProjectFromFile,
    })
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const clickOpen = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Open ⌘O' }))
  }

  const makeProjectDirty = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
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
      loadProjectFromFile: storageMocks.loadProjectFromFile,
    })

    render(<App />)

    expect(
      screen.getByText('Failed to parse project file. Make sure it is a valid WaveForge JSON file.')
    ).toBeInTheDocument()
  })
})
