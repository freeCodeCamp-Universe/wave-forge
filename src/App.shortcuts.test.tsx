import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  saveRecoverySnapshot: vi.fn(),
  getRecoverableSnapshot: vi.fn(),
  deleteRecoverySnapshot: vi.fn(),
  cleanupRecoverySnapshots: vi.fn(),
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

const createMeterChangeProject = (): Project => {
  const timeline: TimelineState = {
    tracks: [
      {
        id: 'track-1',
        name: 'Track 1',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-1',
            name: 'Clip 1',
            type: 'midi',
            startTime: { bars: 2, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 2, sixteenths: 0 },
            color: '#dbb8ff',
            notes: [{ id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 0.8 }],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
        automationLanes: [
          {
            id: 'automation-1',
            target: { type: 'track-volume', trackId: 'track-1' },
            points: [{ id: 'point-1', beat: 4, value: 0.5 }],
          },
        ],
      },
    ],
    bpm: 120,
    timeSignature: [4, 4],
    currentTime: { bars: 1, beats: 0, sixteenths: 0 },
    loopEnabled: true,
    loopStart: { bars: 2, beats: 0, sixteenths: 0 },
    loopEnd: { bars: 3, beats: 0, sixteenths: 0 },
    markers: [
      {
        id: 'marker-1',
        name: 'Marker 1',
        time: { bars: 2, beats: 0, sixteenths: 0 },
        color: '#f1be32',
      },
    ],
  }

  return {
    id: 'meter-project',
    name: 'Meter Project',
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
    storageMocks.saveRecoverySnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockReset()
    storageMocks.getRecoverableSnapshot.mockResolvedValue(null)
    storageMocks.deleteRecoverySnapshot.mockReset()
    storageMocks.deleteRecoverySnapshot.mockResolvedValue(true)
    storageMocks.cleanupRecoverySnapshots.mockReset()
    storageMocks.cleanupRecoverySnapshots.mockResolvedValue(true)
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
      loadAudioAssetBlob: vi.fn(),
      listProjectAudioAssets: vi.fn().mockResolvedValue([]),
      deleteAudioAssets: vi.fn().mockResolvedValue(true),
      saveRecoverySnapshot: storageMocks.saveRecoverySnapshot,
      getRecoverableSnapshot: storageMocks.getRecoverableSnapshot,
      deleteRecoverySnapshot: storageMocks.deleteRecoverySnapshot,
      cleanupRecoverySnapshots: storageMocks.cleanupRecoverySnapshots,
    })
  })

  const makeProjectDirty = () => {
    fireEvent.click(
      screen.getAllByRole('button', { name: /Arm track for recording: .*Track 1/ })[0]
    )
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

  const saveAndGetMetadata = async () => {
    dispatchFileShortcut('s')
    await waitFor(() => expect(storageMocks.saveProject).toHaveBeenCalled())
    return storageMocks.saveProject.mock.calls[
      storageMocks.saveProject.mock.calls.length - 1
    ][4] as Project['metadata']
  }

  const openProjectFromFile = async (project: Project) => {
    storageMocks.loadProjectFromFile.mockResolvedValueOnce(project)
    dispatchFileShortcut('o')
    fireEvent.click(screen.getByRole('button', { name: /Open From Computer/ }))
    await screen.findByText(project.name)
    storageMocks.saveProject.mockClear()
  }

  const requestTimeSignatureChange = (numerator: string) => {
    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: numerator },
    })
    fireEvent.blur(screen.getByLabelText('Time signature numerator'))
  }

  const openProjectSettings = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    return screen.getByRole('dialog', { name: 'Project Settings' })
  }

  it('switches workspaces with number key shortcuts', () => {
    render(<App />)

    let event = dispatchShortcut('2')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')

    event = dispatchShortcut('3')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')

    event = dispatchShortcut('4')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')

    event = dispatchShortcut('1')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
  })

  it('ignores workspace switching shortcuts while editing text', () => {
    render(<App />)

    dispatchShortcut('4')
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')

    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.contentEditable = 'true'

    document.body.append(input, textarea, editable)

    for (const target of [input, textarea, editable]) {
      target.focus()
      const event = new KeyboardEvent('keydown', {
        key: '1',
        bubbles: true,
        cancelable: true,
      })

      act(() => {
        target.dispatchEvent(event)
      })

      expect(event.defaultPrevented).toBe(false)
      expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')
    }

    input.remove()
    textarea.remove()
    editable.remove()
  })

  it('shows keyboard shortcut hints while Shift is held briefly', () => {
    vi.useFakeTimers()

    try {
      render(<App />)

      const event = dispatchShortcut('Shift')

      expect(event.defaultPrevented).toBe(false)
      expect(screen.queryByTestId('keyboard-shortcut-overlay')).not.toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(280)
      })

      const overlay = screen.getByTestId('keyboard-shortcut-overlay')

      expect(overlay).toBeInTheDocument()
      expect(
        within(overlay).getByText('Transport', {
          selector: '.keyboard-shortcut-overlay__title',
        })
      ).toBeInTheDocument()
      expect(
        within(overlay).getByText('Timeline', {
          selector: '.keyboard-shortcut-overlay__title',
        })
      ).toBeInTheDocument()
      expect(
        within(overlay).getByText('Mixer', {
          selector: '.keyboard-shortcut-overlay__title',
        })
      ).toBeInTheDocument()
      expect(
        within(overlay).getByText('Piano Roll', {
          selector: '.keyboard-shortcut-overlay__title',
        })
      ).toBeInTheDocument()

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
      })

      expect(screen.queryByTestId('keyboard-shortcut-overlay')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not show keyboard shortcut hints for a quick Shift tap', () => {
    vi.useFakeTimers()

    try {
      render(<App />)

      dispatchShortcut('Shift')

      act(() => {
        vi.advanceTimersByTime(120)
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
        vi.advanceTimersByTime(280)
      })

      expect(screen.queryByTestId('keyboard-shortcut-overlay')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores keyboard shortcut hints while editing text', () => {
    vi.useFakeTimers()

    try {
      render(<App />)

      const input = document.createElement('input')
      document.body.append(input)
      input.focus()

      const event = new KeyboardEvent('keydown', {
        key: 'Shift',
        bubbles: true,
        cancelable: true,
      })

      act(() => {
        input.dispatchEvent(event)
        vi.advanceTimersByTime(280)
      })

      expect(event.defaultPrevented).toBe(false)
      expect(screen.queryByTestId('keyboard-shortcut-overlay')).not.toBeInTheDocument()
      input.remove()
    } finally {
      vi.useRealTimers()
    }
  })

  it('arms the selected track with R', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))

    const event = dispatchShortcut('r')

    expect(event.defaultPrevented).toBe(true)
    expect(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('starts recording with Shift+R', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: MIDI Track 1' }))
    dispatchShortcut('r')

    const event = dispatchShortcut('R', { shiftKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Recording starts in' })).toBeInTheDocument()
    expect(screen.getByText('Target: MIDI Track 1')).toBeInTheDocument()
  })

  it('ignores recording shortcuts while editing text', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))

    const input = document.createElement('input')
    document.body.append(input)
    input.focus()

    const event = new KeyboardEvent('keydown', {
      key: 'r',
      bubbles: true,
      cancelable: true,
    })

    act(() => {
      input.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(false)
    expect(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'false')
    input.remove()
  })

  it('Cmd/Ctrl+N triggers New Project and prevents browser default', () => {
    render(<App />)
    makeProjectDirty()

    const event = dispatchFileShortcut('n')

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Create new project?' })).toBeInTheDocument()
  })

  it('Cmd/Ctrl+O opens the Open Project chooser and prevents browser default', () => {
    render(<App />)

    const event = dispatchFileShortcut('o')

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Open Project' })).toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
  })

  it('File > Open Project opens the Open Project chooser', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Project… ⌘O' }))

    expect(screen.getByRole('dialog', { name: 'Open Project' })).toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
  })

  it('Open From Computer opens the project file picker', async () => {
    render(<App />)

    dispatchFileShortcut('o')
    fireEvent.click(screen.getByRole('button', { name: /Open From Computer/ }))

    await waitFor(() => expect(storageMocks.loadProjectFromFile).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Opened Project')).toBeInTheDocument()
  })

  it('Open Saved Project opens the browser project picker', async () => {
    storageMocks.listProjects.mockResolvedValueOnce([])
    render(<App />)

    dispatchFileShortcut('o')
    fireEvent.click(screen.getByRole('button', { name: /Open Saved Project/ }))

    expect(await screen.findByRole('dialog', { name: 'Projects' })).toBeInTheDocument()
    expect(storageMocks.listProjects).toHaveBeenCalledTimes(1)
  })

  it('Open From Computer respects the dirty confirmation flow before opening', () => {
    render(<App />)
    makeProjectDirty()

    const event = dispatchFileShortcut('o')

    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Open Project' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Open project?' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Open From Computer/ }))

    expect(screen.getByRole('dialog', { name: 'Open project?' })).toBeInTheDocument()
    expect(storageMocks.loadProjectFromFile).not.toHaveBeenCalled()
  })

  it('Open Saved Project preserves dirty confirmation before replacing current project', async () => {
    storageMocks.listProjects.mockResolvedValueOnce([
      {
        id: 'saved-project',
        name: 'Saved Session',
        updatedAt: 2,
        trackCount: 1,
        clipCount: 0,
        durationSeconds: 0,
        bpm: 120,
        timeSignature: [4, 4],
      },
    ])
    storageMocks.loadSavedProject.mockResolvedValueOnce(createSavedProject('Saved Session'))
    render(<App />)
    makeProjectDirty()

    dispatchFileShortcut('o')
    fireEvent.click(screen.getByRole('button', { name: /Open Saved Project/ }))

    const projectDialog = await screen.findByRole('dialog', { name: 'Projects' })
    fireEvent.click(within(projectDialog).getAllByRole('button', { name: /Saved Session/ })[0])
    fireEvent.click(within(projectDialog).getByRole('button', { name: 'Open' }))

    expect(screen.getByRole('dialog', { name: 'Open project?' })).toBeInTheDocument()
    expect(storageMocks.loadSavedProject).not.toHaveBeenCalled()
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

  it('opens Project Settings from the File menu', () => {
    render(<App />)

    const dialog = openProjectSettings()

    expect(within(dialog).getByLabelText('Project name')).toHaveValue('Untitled Project')
    expect(within(dialog).getByLabelText('Project Author')).toHaveValue('')
    expect(within(dialog).getByLabelText('Genre')).toHaveValue('')
    expect(within(dialog).getByLabelText('Notes')).toHaveValue('')
    expect(within(dialog).getByText('Created Date')).toBeInTheDocument()
    expect(within(dialog).getByText('Last Modified')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('BPM')).toHaveValue('120')
    expect(within(dialog).getByLabelText('Time signature numerator')).toHaveValue('4')
    expect(within(dialog).getByLabelText('Time signature denominator')).toHaveValue('4')
    expect(within(dialog).getByLabelText('Count-in default')).toHaveValue('off')
    expect(within(dialog).getByRole('checkbox', { name: /Metronome default/ })).not.toBeChecked()
  })

  it('edits project metadata from Project Settings', async () => {
    render(<App />)

    const dialog = openProjectSettings()
    fireEvent.change(within(dialog).getByLabelText('Project Author'), {
      target: { value: 'Jessica Wilkins' },
    })
    fireEvent.change(within(dialog).getByLabelText('Genre'), {
      target: { value: 'Ambient' },
    })
    fireEvent.change(within(dialog).getByLabelText('Notes'), {
      target: { value: 'Opening sketch for the EP.' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    const metadata = await saveAndGetMetadata()
    expect(metadata).toEqual(
      expect.objectContaining({
        author: 'Jessica Wilkins',
        genre: 'Ambient',
        notes: 'Opening sketch for the EP.',
        bpm: 120,
        timeSignature: [4, 4],
      })
    )
  })

  it('edits BPM from Project Settings', async () => {
    render(<App />)

    const dialog = openProjectSettings()
    fireEvent.change(within(dialog).getByLabelText('Project name'), {
      target: { value: 'Settings Project' },
    })
    fireEvent.change(within(dialog).getByLabelText('BPM'), { target: { value: '128.5' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    expect(screen.queryByRole('dialog', { name: 'Project Settings' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename project' })).toHaveTextContent(
      'Settings Project'
    )
    const timeline = await saveAndGetTimeline()
    expect(timeline.bpm).toBe(128.5)
  })

  it('edits meter from Project Settings', async () => {
    render(<App />)

    const dialog = openProjectSettings()
    fireEvent.change(within(dialog).getByLabelText('Time signature numerator'), {
      target: { value: '6' },
    })
    fireEvent.change(within(dialog).getByLabelText('Time signature denominator'), {
      target: { value: '8' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    const timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([6, 8])
  })

  it('cancels Project Settings edits without changing project values', async () => {
    render(<App />)

    const dialog = openProjectSettings()
    fireEvent.change(within(dialog).getByLabelText('Project name'), {
      target: { value: 'Canceled Settings' },
    })
    fireEvent.change(within(dialog).getByLabelText('BPM'), { target: { value: '90' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Project Settings' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename project' })).toHaveTextContent(
      'Untitled Project'
    )
    const timeline = await saveAndGetTimeline()
    expect(timeline.bpm).toBe(120)
  })

  it('shows Project Settings validation before confirming invalid values', () => {
    render(<App />)

    const dialog = openProjectSettings()
    fireEvent.change(within(dialog).getByLabelText('BPM'), { target: { value: '500' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent('BPM must be between 20 and 300')
    expect(screen.getByRole('dialog', { name: 'Project Settings' })).toBeInTheDocument()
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

  it('clears the current selection with Escape', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    let inspector = screen.getByRole('complementary', { name: 'Inspector' })
    expect(inspector).toBeInTheDocument()
    expect(within(inspector).getByText('Audio Track 1')).toBeInTheDocument()

    let event = dispatchShortcut('Escape')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.queryByRole('complementary', { name: 'Inspector' })).not.toBeInTheDocument()

    createSelectedMidiClip()
    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()

    event = dispatchShortcut('Escape')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.queryByText('Clip Inspector')).not.toBeInTheDocument()
  })

  it('deselects all with Cmd/Ctrl+Shift+A while preserving editable fields', () => {
    render(<App />)

    createSelectedMidiClip()
    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()

    let event = dispatchFileShortcut('A', { shiftKey: true })
    expect(event.defaultPrevented).toBe(true)
    expect(screen.queryByText('Clip Inspector')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    const inspector = screen.getByRole('complementary', { name: 'Inspector' })
    expect(inspector).toBeInTheDocument()
    expect(within(inspector).getByText('Audio Track 1')).toBeInTheDocument()

    const input = document.createElement('input')
    document.body.append(input)
    input.focus()

    event = new KeyboardEvent('keydown', {
      key: 'A',
      metaKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })

    act(() => {
      input.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(false)
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument()
    input.remove()
  })

  it('toggles loop and timeline snap from keyboard shortcuts', async () => {
    render(<App />)

    let event = dispatchShortcut('l')
    expect(event.defaultPrevented).toBe(true)

    let timeline = await saveAndGetTimeline()
    expect(timeline.loopEnabled).toBe(true)

    event = dispatchShortcut('s')
    expect(event.defaultPrevented).toBe(true)

    timeline = await saveAndGetTimeline()
    expect(timeline.loopEnabled).toBe(true)
  })

  it('opens the shortcut cheat sheet from the Help menu and ? key', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard Shortcuts ?' }))

    let dialog = screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })
    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Search shortcuts')).toBeInTheDocument()

    for (const sectionName of [
      'General',
      'Project',
      'Transport',
      'Timeline',
      'Markers',
      'Automation',
      'Piano Roll',
      'Drum Editor',
      'Mixer',
      'Track Inspector',
      'Project Browser',
    ]) {
      expect(within(dialog).getByText(sectionName)).toBeInTheDocument()
    }

    expect(within(dialog).getByText('Cmd/Ctrl+S')).toBeInTheDocument()
    expect(within(dialog).getByText('Save project')).toBeInTheDocument()
    expect(within(dialog).getByText('Duplicate selected clips')).toBeInTheDocument()
    expect(within(dialog).getByText('PRE/POST ArrowLeft')).toBeInTheDocument()

    fireEvent.change(within(dialog).getByLabelText('Search shortcuts'), {
      target: { value: 'marker' },
    })

    expect(within(dialog).getByText('Markers')).toBeInTheDocument()
    expect(within(dialog).getByText('Create marker at playhead')).toBeInTheDocument()
    expect(within(dialog).queryByText('Mixer')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Keyboard Shortcuts' })).not.toBeInTheDocument()

    const event = dispatchShortcut('?')
    expect(event.defaultPrevented).toBe(true)
    dialog = screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })
    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Search shortcuts')).toHaveValue('')
  })

  it('opens the Quick Start Guide from the Help menu', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quick Start Guide' }))

    const dialog = screen.getByRole('dialog', { name: 'Quick Start Guide' })

    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByText('Creating a project')).toBeInTheDocument()
    expect(within(dialog).getByText('Recording audio')).toBeInTheDocument()
    expect(within(dialog).getByText('Recording MIDI')).toBeInTheDocument()
    expect(within(dialog).getByText('Creating drum tracks')).toBeInTheDocument()
    expect(within(dialog).getByText('Using the mixer')).toBeInTheDocument()
    expect(within(dialog).getByText('Exporting audio')).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Use File > New Project to start clean, or rename the current project from the header.'
      )
    ).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

    expect(screen.queryByRole('dialog', { name: 'Quick Start Guide' })).not.toBeInTheDocument()
  })

  it('opens the About WaveForge dialog from the Help menu', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    fireEvent.click(screen.getByRole('button', { name: 'About WaveForge' }))

    const dialog = screen.getByRole('dialog', { name: 'About WaveForge' })

    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByText('>')).toBeInTheDocument()
    expect(within(dialog).getByText('Version')).toBeInTheDocument()
    expect(within(dialog).getByText('0.0.1')).toBeInTheDocument()
    expect(within(dialog).getByText('Build date')).toBeInTheDocument()
    expect(within(dialog).getByText('Tech stack')).toBeInTheDocument()
    expect(within(dialog).getByText('React')).toBeInTheDocument()
    expect(within(dialog).getByText('TypeScript')).toBeInTheDocument()
    expect(within(dialog).getByText('Vite')).toBeInTheDocument()
    expect(within(dialog).getByText('Web Audio API')).toBeInTheDocument()
    expect(within(dialog).getByText(/Copyright © .* freeCodeCamp\./)).toBeInTheDocument()
    expect(within(dialog).queryByRole('link', { name: 'GitHub' })).not.toBeInTheDocument()

    fireEvent.click(dialog.parentElement!)

    expect(screen.queryByRole('dialog', { name: 'About WaveForge' })).not.toBeInTheDocument()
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

  it('changes meter immediately on an empty project', async () => {
    render(<App />)

    requestTimeSignatureChange('3')

    expect(screen.queryByRole('dialog', { name: 'Change time signature?' })).not.toBeInTheDocument()
    const timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([3, 4])
  })

  it('preserves musical positions when changing meter on an arranged project', async () => {
    render(<App />)
    await openProjectFromFile(createMeterChangeProject())

    requestTimeSignatureChange('3')

    expect(screen.getByRole('dialog', { name: 'Change time signature?' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Changing the time signature changes bar and beat layout for the whole project.'
      )
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Preserve Musical Positions' }))

    const timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([3, 4])
    expect(timeline.tracks[0].clips[0].startTime).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    expect(timeline.markers?.[0].time).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    expect(timeline.loopStart).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    expect(timeline.tracks[0].automationLanes?.[0].points[0].beat).toBe(4)
    expect(timeline.tracks[0].clips[0].notes?.[0].startBeat).toBe(1)
  })

  it('preserves absolute seconds when changing meter on an arranged project', async () => {
    render(<App />)
    await openProjectFromFile(createMeterChangeProject())

    requestTimeSignatureChange('3')
    fireEvent.click(screen.getByRole('button', { name: 'Preserve Absolute Time' }))

    const timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([3, 4])
    expect(timeline.tracks[0].clips[0].startTime).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    expect(timeline.markers?.[0].time).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    expect(timeline.loopStart).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    expect(timeline.loopEnd).toEqual({ bars: 3, beats: 2, sixteenths: 0 })
    expect(timeline.tracks[0].automationLanes?.[0].points[0].beat).toBe(4)
    expect(timeline.tracks[0].clips[0].notes?.[0].startBeat).toBe(1)
  })

  it('cancels a meter change and keeps the previous meter', async () => {
    render(<App />)
    await openProjectFromFile(createMeterChangeProject())

    requestTimeSignatureChange('3')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Change time signature?' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Time signature numerator')).toHaveValue(4)
    const timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([4, 4])
  })

  it('adds confirmed meter changes to undo history', async () => {
    render(<App />)
    await openProjectFromFile(createMeterChangeProject())

    requestTimeSignatureChange('3')
    fireEvent.click(screen.getByRole('button', { name: 'Preserve Musical Positions' }))

    let timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([3, 4])

    storageMocks.saveProject.mockClear()
    dispatchFileShortcut('z')

    timeline = await saveAndGetTimeline()
    expect(timeline.timeSignature).toEqual([4, 4])
  })
})
