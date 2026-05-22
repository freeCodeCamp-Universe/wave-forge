import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMixerStateFromTracks } from './features/mixer'
import type { Project } from './features/storage'
import type { StorageStatus } from './features/ui/hooks/useStorage'

const storageMocks = vi.hoisted(() => ({
  useStorage: vi.fn(),
  saveProject: vi.fn(),
  loadProjectFromFile: vi.fn(),
  listProjects: vi.fn(),
  loadSavedProject: vi.fn(),
  deleteSavedProject: vi.fn(),
  downloadProjectJson: vi.fn(),
  clearError: vi.fn(),
}))

vi.mock('./features/ui/hooks/useStorage', () => ({
  useStorage: storageMocks.useStorage,
}))

vi.mock('./features/timeline/playbackEligibility', async () => {
  const actual = await vi.importActual<typeof import('./features/timeline/playbackEligibility')>(
    './features/timeline/playbackEligibility'
  )

  return {
    ...actual,
    timelineHasPlayableContent: vi.fn(() => true),
  }
})

import App from './App'

const createSavedProject = (name = 'Shortcut Project'): Project => {
  const timeline = {
    tracks: [
      {
        id: 'track-1',
        name: 'Track 1',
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
    id: 'shortcut-project',
    name,
    timeline,
    mixerState: createMixerStateFromTracks(timeline.tracks),
    createdAt: 1,
    updatedAt: 2,
  }
}

const dispatchFileShortcut = (key: string, options: Partial<KeyboardEventInit> = {}) => {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    ...options,
  })

  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

describe('App file menu keyboard shortcuts', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    storageMocks.saveProject.mockReset()
    storageMocks.loadProjectFromFile.mockReset()
    storageMocks.listProjects.mockReset()
    storageMocks.loadSavedProject.mockReset()
    storageMocks.deleteSavedProject.mockReset()
    storageMocks.downloadProjectJson.mockReset()
    storageMocks.clearError.mockReset()
    storageMocks.saveProject.mockResolvedValue(createSavedProject())
    storageMocks.loadProjectFromFile.mockResolvedValue(createSavedProject('Opened Project'))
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
    })
  })

  const makeProjectDirty = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
  }

  it('Cmd/Ctrl+N triggers New Project and prevents browser default', () => {
    render(<App />)
    makeProjectDirty()

    const event = dispatchFileShortcut('n')

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Create new project?' })).toBeInTheDocument()
  })

  it('Cmd/Ctrl+O triggers Open JSON project and prevents browser default', async () => {
    render(<App />)

    const event = dispatchFileShortcut('o')

    expect(event.defaultPrevented).toBe(true)
    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Opened Project')).toBeInTheDocument()
  })

  it('Cmd/Ctrl+O respects the dirty confirmation flow before opening', () => {
    render(<App />)
    makeProjectDirty()

    const event = dispatchFileShortcut('o')

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Open project?' })).toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
  })

  it('Cmd/Ctrl+S triggers Save and prevents browser default', async () => {
    render(<App />)

    const event = dispatchFileShortcut('s')

    expect(event.defaultPrevented).toBe(true)
    await waitFor(() => expect(storageMocks.saveProject).toHaveBeenCalledTimes(1))
  })

  it('Cmd/Ctrl+Shift+S triggers Save As and prevents browser default', () => {
    render(<App />)

    const event = dispatchFileShortcut('s', { shiftKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Save project copy' })).toBeInTheDocument()
  })

  it('Cmd/Ctrl+=, Cmd/Ctrl+-, and Cmd/Ctrl+0 drive timeline zoom commands', () => {
    render(<App />)

    let event = dispatchFileShortcut('=')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByText('125%')).toBeInTheDocument()

    event = dispatchFileShortcut('-')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByText('100%')).toBeInTheDocument()

    event = dispatchFileShortcut('0')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('ignores file shortcuts from inputs', () => {
    render(<App />)
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    const event = new KeyboardEvent('keydown', {
      key: 's',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })

    act(() => {
      input.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(false)
    expect(storageMocks.saveProject).not.toHaveBeenCalled()
    input.remove()
  })
})
