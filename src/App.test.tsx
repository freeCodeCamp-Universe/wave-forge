import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  it('resets immediately when the current project is clean', () => {
    render(<App />)

    clickNewProject()

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project')).toBeInTheDocument()
  })

  it('asks for confirmation when the current project is dirty', () => {
    render(<App />)
    makeProjectDirty()

    clickNewProject()

    expect(screen.getByRole('dialog', { name: 'Create new project?' })).toBeInTheDocument()
    expect(
      screen.getByText('You have unsaved changes. Creating a new project will discard them.')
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

  it('confirms new project creation and resets dirty state', () => {
    render(<App />)
    makeProjectDirty()
    clickNewProject()

    fireEvent.click(screen.getByRole('button', { name: 'New Project' }))

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project')).toBeInTheDocument()
    expect(screen.queryByText('Untitled Project *')).not.toBeInTheDocument()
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
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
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

  it('undoes and redoes a clip move', async () => {
    render(<App />)
    createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 205, clientY: 45 })
    fireEvent.mouseMove(canvas, { clientX: 255, clientY: 45 })
    fireEvent.mouseUp(canvas)

    await saveProject()
    expect(getLastSavedProject().timeline.tracks[0].clips[0].startTime).toEqual({
      bars: 1,
      beats: 1,
      sixteenths: 0,
    })

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    await saveProject()
    expect(getLastSavedProject().timeline.tracks[0].clips[0].startTime).toEqual({
      bars: 1,
      beats: 0,
      sixteenths: 0,
    })

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })
    await saveProject()
    expect(getLastSavedProject().timeline.tracks[0].clips[0].startTime).toEqual({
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
