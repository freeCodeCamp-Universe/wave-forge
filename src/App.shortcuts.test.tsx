import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMixerStateFromTracks } from './features/mixer'
import { createEmptyProjectOperationLog, createProjectMetadata } from './features/project'
import type { Project } from './features/storage'
import type { TimelineState } from './features/timeline/types'
import type { StorageStatus } from './features/ui/hooks/useStorage'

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
    metadata: createProjectMetadata(),
    timeline,
    mixerState: createMixerStateFromTracks(timeline.tracks),
    operationLog: createEmptyProjectOperationLog(),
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

const dispatchShortcut = (key: string, options: Partial<KeyboardEventInit> = {}) => {
  const event = new KeyboardEvent('keydown', {
    key,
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
    storageMocks.downloadPortableProject.mockReset()
    storageMocks.loadPortableProjectFromFile.mockReset()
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
      downloadPortableProject: storageMocks.downloadPortableProject,
      loadProjectFromFile: storageMocks.loadProjectFromFile,
      loadPortableProjectFromFile: storageMocks.loadPortableProjectFromFile,
      listProjects: storageMocks.listProjects,
      loadSavedProject: storageMocks.loadSavedProject,
      deleteSavedProject: storageMocks.deleteSavedProject,
    })
  })

  const makeProjectDirty = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
  }

  const createSelectedMidiClip = () => {
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
  }

  const saveAndGetTimeline = async () => {
    dispatchFileShortcut('s')
    await waitFor(() => expect(storageMocks.saveProject).toHaveBeenCalled())
    return storageMocks.saveProject.mock.calls[
      storageMocks.saveProject.mock.calls.length - 1
    ][2] as TimelineState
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

  it('creates and renames markers from professional marker shortcuts', async () => {
    render(<App />)

    let event = dispatchShortcut('m')
    expect(event.defaultPrevented).toBe(true)
    let timeline = await saveAndGetTimeline()
    expect(timeline.markers?.[0]).toEqual(
      expect.objectContaining({
        name: 'Marker 1',
        time: { bars: 1, beats: 0, sixteenths: 0 },
      })
    )

    event = dispatchShortcut('M', { shiftKey: true })
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByLabelText('Marker name for Marker 1')).toHaveValue('Marker 1')
  })

  it('jumps to next and previous markers from marker shortcuts', async () => {
    render(<App />)

    dispatchShortcut('m')
    fireEvent.doubleClick(document.querySelector('canvas')!, { clientX: 280, clientY: 8 })

    let event = dispatchShortcut(']')
    expect(event.defaultPrevented).toBe(true)
    let timeline = await saveAndGetTimeline()
    expect(timeline.currentTime).toEqual(timeline.markers?.[1].time)

    event = dispatchShortcut('[')
    expect(event.defaultPrevented).toBe(true)
    timeline = await saveAndGetTimeline()
    expect(timeline.currentTime).toEqual(timeline.markers?.[0].time)
  })

  it('does not fire marker shortcuts while typing in inputs', async () => {
    render(<App />)

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))
    const input = screen.getByLabelText('Project name')

    fireEvent.keyDown(input, { key: 'm' })
    fireEvent.keyDown(input, { key: 'M', shiftKey: true })
    fireEvent.keyDown(input, { key: ']' })

    const timeline = await saveAndGetTimeline()
    expect(timeline.markers).toBeUndefined()
    expect(screen.queryByLabelText(/Marker name for/)).not.toBeInTheDocument()
  })

  it('duplicates, nudges, and deletes selected clips from timeline shortcuts', async () => {
    render(<App />)
    createSelectedMidiClip()

    let event = dispatchFileShortcut('d')
    expect(event.defaultPrevented).toBe(true)

    let timeline = await saveAndGetTimeline()
    expect(timeline.tracks.flatMap((track) => track.clips)).toHaveLength(2)

    event = dispatchShortcut('ArrowRight')
    expect(event.defaultPrevented).toBe(true)

    timeline = await saveAndGetTimeline()
    const duplicatedClip = timeline.tracks.flatMap((track) => track.clips)[1]
    expect(duplicatedClip.startTime).toEqual({ bars: 1, beats: 1, sixteenths: 1 })

    event = dispatchShortcut('Delete')
    expect(event.defaultPrevented).toBe(true)

    timeline = await saveAndGetTimeline()
    expect(timeline.tracks.flatMap((track) => track.clips)).toHaveLength(1)
  })

  it('toggles loop and timeline snap from keyboard shortcuts', async () => {
    render(<App />)

    let event = dispatchShortcut('l')
    expect(event.defaultPrevented).toBe(true)

    let timeline = await saveAndGetTimeline()
    expect(timeline.loopEnabled).toBe(true)

    expect(screen.getByText('Snap: On')).toBeInTheDocument()
    event = dispatchShortcut('s')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByText('Snap: Off')).toBeInTheDocument()

    timeline = await saveAndGetTimeline()
    expect(timeline.loopEnabled).toBe(true)
  })

  it('opens the shortcut cheat sheet from the Help menu and ? key', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard Shortcuts ?' }))

    expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeInTheDocument()
    expect(screen.getByText('Duplicate selected clips')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Keyboard Shortcuts' })).not.toBeInTheDocument()

    const event = dispatchShortcut('?')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeInTheDocument()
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
