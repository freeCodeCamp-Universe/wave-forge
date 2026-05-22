import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultProject } from './features/audio/types'
import App from './App'
import { StorageService } from './features/storage'

describe('audio types', () => {
  it('creates a default project', () => {
    const project = createDefaultProject()
    expect(project.name).toBe('Untitled Project')
    expect(project.bpm).toBe(120)
    expect(project.tracks).toHaveLength(0)
  })
})

describe('App file menu new project', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const clickNewProject = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'New Project ⌘N' }))
  }

  const makeProjectDirty = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
  }

  it('opens the project naming modal when the current project is clean', () => {
    render(<App />)

    clickNewProject()

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Create a New Project' })).toBeInTheDocument()
  })

  it('creates a named new project from the File menu', () => {
    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Menu Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(screen.queryByRole('dialog', { name: 'Create a New Project' })).not.toBeInTheDocument()
    expect(screen.getByText('Menu Session')).toBeInTheDocument()
  })

  it('asks for confirmation when the current project is dirty', () => {
    render(<App />)
    makeProjectDirty()

    clickNewProject()

    expect(screen.getByRole('dialog', { name: 'Create new project?' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'You have unsaved changes. Creating a new project will discard them unless you export your current project first.'
      )
    ).toBeInTheDocument()
  })

  it('cancels new project creation and preserves the current project', () => {
    render(<App />)
    makeProjectDirty()
    clickNewProject()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('confirms new project creation, asks for a name, and resets dirty state', () => {
    render(<App />)
    makeProjectDirty()
    clickNewProject()

    fireEvent.click(screen.getByRole('button', { name: 'New Project' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Fresh Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Create a New Project' })).not.toBeInTheDocument()
    expect(screen.getByText('Fresh Session')).toBeInTheDocument()
    expect(screen.queryByText('Fresh Session *')).not.toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('App file menu save', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    vi.spyOn(StorageService.prototype, 'saveProject').mockResolvedValue(undefined)
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const clickSave = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Save ⌘S' }))
  }

  const clickSaveAs = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: /^Save As/ }))
  }

  it('shows an empty-project message when saving with no project content', () => {
    render(<App />)

    clickSave()

    expect(
      screen.getByText('Nothing to save. Add clips or recordings to the project first.')
    ).toBeInTheDocument()
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })

  it('shows an empty-project message when using Save As with no project content', () => {
    render(<App />)

    clickSaveAs()

    expect(
      screen.getByText('Nothing to save. Add clips or recordings to the project first.')
    ).toBeInTheDocument()
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })
})

describe('App project rename', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  it('updates the displayed project title and marks the project dirty', () => {
    render(<App />)

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Renamed Session' },
    })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Enter' })

    expect(screen.getByText('Renamed Session *')).toBeInTheDocument()
  })
})

describe('App MIDI recording countdown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the countdown before recording a MIDI-only target', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: MIDI Track 1' })[0]
    )
    fireEvent.click(screen.getByTitle('Record'))

    expect(screen.getByRole('dialog', { name: 'Recording starts in' })).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Target: MIDI Track 1')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByText('2')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.queryByRole('dialog', { name: 'Recording starts in' })).not.toBeInTheDocument()
    expect(screen.getByTitle('Recording')).toBeInTheDocument()
  })
})

describe('App undo and redo history', () => {
  let originalGetBoundingClientRect: typeof HTMLElement.prototype.getBoundingClientRect

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    vi.spyOn(StorageService.prototype, 'saveProject').mockResolvedValue(undefined)
    originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 600,
          width: 1200,
          height: 600,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )
  })

  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    vi.restoreAllMocks()
  })

  const createMidiClipWithNote = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: 64,
      clientY: 10,
    })
  }

  const saveProject = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save ⌘S' }))
    await waitFor(() => {
      expect(StorageService.prototype.saveProject).toHaveBeenCalled()
    })
  }

  const getLastSavedProject = () => {
    const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
    return calls[calls.length - 1][0]
  }

  const getFirstSavedClip = () =>
    getLastSavedProject().timeline.tracks.flatMap((track) => track.clips)[0]

  it('wires View menu tab commands and timeline zoom commands', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Mixer' })[0])
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Piano Roll' })[0])
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Timeline' })[0])
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')

    expect(screen.getByText('100%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Zoom In/ }))
    expect(screen.getByText('125%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Zoom Out/ }))
    expect(screen.getByText('100%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Fit to Window/ }))
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('edits selected clip metadata from the clip inspector', async () => {
    render(<App />)
    createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))

    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()
    expect(screen.getAllByText('MIDI Track 1').length).toBeGreaterThan(0)

    fireEvent.change(screen.getByDisplayValue('MIDI Clip'), { target: { value: 'Hook Notes' } })
    fireEvent.change(screen.getAllByLabelText('Bar')[0], { target: { value: '2' } })
    fireEvent.change(screen.getAllByLabelText('Bar')[1], { target: { value: '1' } })
    fireEvent.change(screen.getAllByLabelText('Beat')[1], { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Color'), { target: { value: '#99c9ff' } })

    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    await saveProject()
    const clip = getFirstSavedClip()

    expect(clip.name).toBe('Hook Notes')
    expect(clip.startTime).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    expect(clip.duration).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
    expect(clip.color).toBe('#99c9ff')
  })

  it('undoes and redoes a clip move', async () => {
    render(<App />)
    createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 205, clientY: 300 })
    fireEvent.mouseMove(canvas, { clientX: 255, clientY: 300 })
    fireEvent.mouseUp(canvas)

    await saveProject()
    expect(getFirstSavedClip().startTime).toEqual({
      bars: 1,
      beats: 1,
      sixteenths: 0,
    })

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    await saveProject()
    expect(getFirstSavedClip().startTime).toEqual({
      bars: 1,
      beats: 0,
      sixteenths: 0,
    })

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })
    await saveProject()
    expect(getFirstSavedClip().startTime).toEqual({
      bars: 1,
      beats: 1,
      sixteenths: 0,
    })
  })

  it('undoes MIDI note creation', () => {
    render(<App />)
    createMidiClipWithNote()

    expect(screen.getByText('1 notes')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByText('0 notes')).toBeInTheDocument()
    expect(screen.getByText('No notes yet. Click in the grid to add one.')).toBeInTheDocument()
  })

  it('undoes a velocity change', () => {
    render(<App />)
    createMidiClipWithNote()

    fireEvent.change(screen.getByLabelText('Velocity'), { target: { value: '72' } })
    expect(screen.getByTitle('Velocity 72')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByTitle('Velocity 100')).toBeInTheDocument()
  })

  it('does not create history entries for playhead movement', () => {
    render(<App />)

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 10 })
    fireEvent.mouseUp(canvas)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(screen.getByRole('button', { name: 'Undo ⌘Z' })).toBeDisabled()
  })
})

describe('App track menu actions', () => {
  let originalGetBoundingClientRect: typeof HTMLElement.prototype.getBoundingClientRect

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    vi.spyOn(StorageService.prototype, 'saveProject').mockResolvedValue(undefined)
    originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 600,
          width: 1200,
          height: 600,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )
  })

  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    vi.restoreAllMocks()
  })

  const openTrackMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
  }

  const saveProject = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save ⌘S' }))
    await waitFor(() => {
      expect(StorageService.prototype.saveProject).toHaveBeenCalled()
    })
  }

  const getLastSavedProject = () => {
    const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
    return calls[calls.length - 1][0]
  }

  const addNoteToSelectedMidiClip = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: 64,
      clientY: 10,
    })
  }

  it('adds audio and MIDI tracks with clear type labels and reconciled mixer channels', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Audio Track' }))
    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    addNoteToSelectedMidiClip()
    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))

    expect(screen.getAllByText('Audio').length).toBeGreaterThan(0)
    expect(screen.getAllByText('MIDI').length).toBeGreaterThan(0)

    await saveProject()
    const saved = getLastSavedProject()

    expect(saved.timeline.tracks.map((track) => track.type)).toEqual([
      'audio',
      'audio',
      'audio',
      'audio',
      'midi',
    ])
    expect(saved.timeline.tracks.map((track) => track.name)).toEqual([
      'Track 1',
      'Track 2',
      'Track 3',
      'Track 4',
      'MIDI Track 1',
    ])
    expect(saved.mixerState.trackChannels).toHaveLength(saved.timeline.tracks.length)
  })

  it('creates MIDI clips on MIDI tracks and not audio tracks', async () => {
    render(<App />)

    fireEvent.click(document.querySelector('.timeline-track-controls__row')!)
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))

    expect(
      screen.getByText(
        'Selected track is an audio track. Use Track > Convert to MIDI Track, or add/select a MIDI track.'
      )
    ).toBeInTheDocument()

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    addNoteToSelectedMidiClip()

    await saveProject()
    const saved = getLastSavedProject()
    const midiTrack = saved.timeline.tracks.find((track) => track.type === 'midi')

    expect(midiTrack?.clips).toHaveLength(1)
    expect(midiTrack?.clips[0].type).toBe('midi')
  })

  it('duplicates the selected track with new track and clip ids', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    addNoteToSelectedMidiClip()
    await saveProject()
    const beforeDuplicate = getLastSavedProject()
    const sourceTrack = beforeDuplicate.timeline.tracks.find((track) => track.type === 'midi')!
    const sourceClip = sourceTrack.clips[0]

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Track' }))
    await saveProject()
    const afterDuplicate = getLastSavedProject()
    const midiTracks = afterDuplicate.timeline.tracks.filter((track) => track.type === 'midi')
    const duplicate = midiTracks.find((track) => track.id !== sourceTrack.id)!

    expect(duplicate.name).toBe(`${sourceTrack.name} Copy`)
    expect(duplicate.id).not.toBe(sourceTrack.id)
    expect(duplicate.clips[0].id).not.toBe(sourceClip.id)
    expect(duplicate.clips[0].type).toBe('midi')
    expect(afterDuplicate.mixerState.trackChannels).toHaveLength(
      afterDuplicate.timeline.tracks.length
    )
  })

  it('confirms before deleting a track with clips and reconciles mixer channels', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    addNoteToSelectedMidiClip()

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))

    expect(screen.getByRole('dialog', { name: 'Delete track?' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))
    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    addNoteToSelectedMidiClip()
    await saveProject()
    const saved = getLastSavedProject()

    expect(saved.timeline.tracks).toHaveLength(4)
    expect(saved.timeline.tracks.filter((track) => track.type === 'midi')).toHaveLength(1)
    expect(saved.mixerState.trackChannels).toHaveLength(saved.timeline.tracks.length)
  })

  it('selects the next remaining track after deleting the selected track', () => {
    render(<App />)

    fireEvent.click(document.querySelector('.timeline-track-controls__row')!)
    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))

    expect(screen.getByText('Tracks: 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))

    expect(
      screen.getByText(
        'Selected track is an audio track. Use Track > Convert to MIDI Track, or add/select a MIDI track.'
      )
    ).toBeInTheDocument()
  })
})
