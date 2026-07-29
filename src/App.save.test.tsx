import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageService } from './features/storage'

vi.mock('./features/timeline/playbackEligibility', async () => {
  const actual = await vi.importActual<typeof import('./features/timeline/playbackEligibility')>(
    './features/timeline/playbackEligibility'
  )

  return {
    ...actual,
    timelineHasPlayableContent: vi.fn(() => true),
  }
})

import App, { canAutoSaveProject } from './App'

describe('App file menu save with playable project content', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    vi.spyOn(StorageService.prototype, 'saveProject').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProjectAudioBuffers').mockResolvedValue([])
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([])
    vi.spyOn(StorageService.prototype, 'saveRecoverySnapshot').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'listRecoverySnapshots').mockResolvedValue([])
    vi.spyOn(StorageService.prototype, 'deleteRecoverySnapshot').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'cleanupRecoverySnapshots').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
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

  const clickExportProjectFile = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Export Project JSON' }))
  }

  const openProjectSettings = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    return screen.getByRole('dialog', { name: 'Project Settings' })
  }

  const setupDownloadMock = () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const createdAnchors: HTMLAnchorElement[] = []
    const createObjectURL = vi.fn(() => 'blob:waveforge-json')
    const revokeObjectURL = vi.fn()
    const realCreateElement = document.createElement.bind(document)

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    })
    vi.spyOn(document, 'createElement').mockImplementation((tagName, options) => {
      const element = realCreateElement(tagName, options)
      if (tagName === 'a') {
        createdAnchors.push(element as HTMLAnchorElement)
      }
      return element
    })

    return { anchorClick, createdAnchors, createObjectURL, revokeObjectURL }
  }

  const saveAs = async (name: string, downloadJson = false) => {
    clickSaveAs()

    const input = screen.getByLabelText('Project name')
    fireEvent.change(input, { target: { value: name } })

    if (downloadJson) {
      fireEvent.click(screen.getByLabelText('Download JSON copy'))
    }

    fireEvent.click(screen.getByRole('button', { name: 'Save Copy' }))

    await screen.findByText('Saved')
  }

  const makeProjectDirty = () => {
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    )
  }

  const flushStatusEffects = async () => {
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  const createNewProject = async (name: string) => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'New Project ⌘N' }))

    if (screen.queryByRole('dialog', { name: 'Create new project?' })) {
      fireEvent.click(screen.getByRole('button', { name: 'New Project' }))
    }

    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: name },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    await flushStatusEffects()
    expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
  }

  it('creates a new project entry when saving without a project id', async () => {
    render(<App />)
    makeProjectDirty()

    clickSave()

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(StorageService.prototype.saveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        name: 'Untitled Project',
      })
    )
  })

  it('updates the existing project on later saves', async () => {
    render(<App />)
    makeProjectDirty()
    clickSave()

    await screen.findByText('Saved')
    const firstProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[0][0]

    makeProjectDirty()
    clickSave()

    await screen.findByText('Saved')
    const secondProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[1][0]

    expect(secondProject.id).toBe(firstProject.id)
  })

  it('does not trigger a JSON download', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    render(<App />)
    makeProjectDirty()

    clickSave()

    await screen.findByText('Saved')
    expect(anchorClick).not.toHaveBeenCalled()
  })

  it('clears dirty state after saving', async () => {
    render(<App />)
    makeProjectDirty()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    clickSave()

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(screen.queryByText('Untitled Project *')).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project')).toBeInTheDocument()
  })

  it('creates a new project id from Save As', async () => {
    render(<App />)
    makeProjectDirty()
    clickSave()

    await screen.findByText('Saved')
    const originalProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[0][0]

    await saveAs('Session Copy')

    const copiedProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[1][0]
    expect(copiedProject.id).not.toBe(originalProject.id)
    expect(copiedProject.name).toBe('Session Copy')

    makeProjectDirty()
    clickSave()

    await screen.findByText('Saved')
    const savedAfterCopy = vi.mocked(StorageService.prototype.saveProject).mock.calls[2][0]
    expect(savedAfterCopy.id).toBe(copiedProject.id)
  })

  it('does not overwrite the previous project when using Save As', async () => {
    render(<App />)
    makeProjectDirty()
    clickSave()

    await screen.findByText('Saved')
    const originalProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[0][0]

    await saveAs('Separate Copy')

    expect(StorageService.prototype.saveProject).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ id: originalProject.id })
    )
    expect(StorageService.prototype.saveProject).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: expect.not.stringMatching(originalProject.id),
        name: 'Separate Copy',
      })
    )
  })

  it('updates the current project name after Save As', async () => {
    render(<App />)
    makeProjectDirty()

    await saveAs('Renamed Copy')

    expect(screen.getByText('Renamed Copy')).toBeInTheDocument()
    expect(screen.queryByText('Renamed Copy *')).not.toBeInTheDocument()
  })

  it('downloads a JSON copy only when selected', async () => {
    const { anchorClick, createdAnchors, createObjectURL, revokeObjectURL } = setupDownloadMock()

    render(<App />)
    makeProjectDirty()

    await saveAs('No Download')

    expect(anchorClick).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()

    await saveAs('My Song / Final?', true)

    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:waveforge-json')
    expect(createdAnchors[0].download).toBe('my-song-final.waveforge.json')
  })

  it('exports a project JSON file without saving to IndexedDB', () => {
    const { anchorClick, createObjectURL } = setupDownloadMock()
    render(<App />)

    const settingsDialog = openProjectSettings()
    fireEvent.change(screen.getByRole('textbox', { name: /Project Author/ }), {
      target: { value: 'Jessica Wilkins' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: /Genre/ }), {
      target: { value: 'Techno' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: /Notes/ }), {
      target: { value: 'Export-ready arrangement.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(settingsDialog).not.toBeInTheDocument()

    clickExportProjectFile()

    expect(screen.getByRole('dialog', { name: 'Export Project JSON' })).toBeInTheDocument()
    expect(screen.getByText('Small')).toBeInTheDocument()
    expect(screen.getByText('Structure only')).toBeInTheDocument()
    expect(screen.getByText('Does not include recordings/samples')).toBeInTheDocument()
    expect(screen.getByText('Jessica Wilkins')).toBeInTheDocument()
    expect(screen.getByText('Techno')).toBeInTheDocument()
    expect(screen.getByText('Export-ready arrangement.')).toBeInTheDocument()
    expect(screen.getByText('120')).toBeInTheDocument()
    expect(screen.getByText('4/4')).toBeInTheDocument()
    expect(anchorClick).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))

    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })

  it('does not show Portable Project export in the File menu', () => {
    render(<App />)

    openFileMenu()

    expect(screen.queryByRole('button', { name: /Portable Project/i })).not.toBeInTheDocument()
  })

  it('uses a sanitized .waveforge.json filename when exporting a project file', async () => {
    const { createdAnchors } = setupDownloadMock()
    render(<App />)
    makeProjectDirty()

    await saveAs('My Song / Final?')
    clickExportProjectFile()
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))

    expect(createdAnchors[0].download).toBe('my-song-final.waveforge.json')
  })

  it('keeps dirty state unchanged when exporting a project file', async () => {
    setupDownloadMock()
    render(<App />)
    makeProjectDirty()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    clickExportProjectFile()
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))

    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })

  it('cancels the export preview without downloading', () => {
    const { anchorClick, createObjectURL } = setupDownloadMock()
    render(<App />)

    clickExportProjectFile()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(anchorClick).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Export Project JSON' })).not.toBeInTheDocument()
  })

  it('auto-saves dirty projects after the default interval', async () => {
    vi.useFakeTimers()
    render(<App />)
    makeProjectDirty()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.queryByText('Untitled Project *')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('does not show unsaved changes immediately when the project becomes dirty', async () => {
    vi.useFakeTimers()
    render(<App />)

    makeProjectDirty()
    await flushStatusEffects()

    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()
  })

  it('shows unsaved changes only after the project remains dirty past the delay', async () => {
    vi.useFakeTimers()
    render(<App />)

    makeProjectDirty()
    await flushStatusEffects()

    act(() => {
      vi.advanceTimersByTime(8999)
    })
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  })

  it('does not show delayed unsaved changes after saving before the delay finishes', async () => {
    vi.useFakeTimers()
    render(<App />)

    makeProjectDirty()
    await flushStatusEffects()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    clickSave()
    await flushStatusEffects()
    expect(screen.getByText('Saved')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(9000)
    })

    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('shows unsaved changes immediately when auto-save is disabled', async () => {
    vi.useFakeTimers()
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Auto-save interval/ }), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    makeProjectDirty()
    await flushStatusEffects()

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  })

  it('groups multiple edits into one dirty session without stacking duplicates', async () => {
    vi.useFakeTimers()
    render(<App />)

    makeProjectDirty()
    await flushStatusEffects()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(5000)
    })

    makeProjectDirty()
    await flushStatusEffects()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getAllByText('Unsaved changes')).toHaveLength(1)

    act(() => {
      vi.advanceTimersByTime(9000)
    })
    expect(screen.getAllByText('Unsaved changes')).toHaveLength(1)
  })

  it('replaces unsaved changes with saving while auto-save is running', async () => {
    vi.useFakeTimers()
    let resolveSave: (() => void) | null = null
    vi.mocked(StorageService.prototype.saveProject).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve
        })
    )

    render(<App />)
    makeProjectDirty()
    await flushStatusEffects()
    act(() => {
      vi.advanceTimersByTime(9000)
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
    })

    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    expect(screen.getByText('Saving...')).toBeInTheDocument()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()

    const finishSave = resolveSave as (() => void) | null
    expect(finishSave).toBeTypeOf('function')
    await act(async () => {
      finishSave?.()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('Saved')).toBeInTheDocument()
  })

  it('shows saved briefly after a successful auto-save', async () => {
    vi.useFakeTimers()
    render(<App />)
    makeProjectDirty()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('Saved')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1999)
    })
    expect(screen.getByText('Saved')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('keeps save failed visible until a later successful save resolves it', async () => {
    vi.useFakeTimers()
    vi.mocked(StorageService.prototype.saveProject)
      .mockRejectedValueOnce(new Error('IndexedDB is unavailable'))
      .mockResolvedValue(undefined)

    render(<App />)
    makeProjectDirty()

    clickSave()
    await flushStatusEffects()

    expect(screen.getByText('Save failed')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByText('Save failed')).toBeInTheDocument()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    clickSave()
    await flushStatusEffects()

    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.queryByText('Save failed')).not.toBeInTheDocument()
  })

  it('cleans up pending unsaved timers when changing projects', async () => {
    vi.useFakeTimers()
    render(<App />)

    makeProjectDirty()
    await flushStatusEffects()
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(5000)
    })

    await createNewProject('Timer Reset Session')
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(9000)
    })

    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    expect(screen.getByText('Timer Reset Session')).toBeInTheDocument()
  })

  it('does not auto-save clean projects', async () => {
    vi.useFakeTimers()
    render(<App />)

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })

    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('allows auto-save to be turned off from Project Settings', async () => {
    vi.useFakeTimers()
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Auto-save interval/ }), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    makeProjectDirty()

    await act(async () => {
      vi.advanceTimersByTime(300_000)
    })

    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('uses the selected 30 second auto-save interval', async () => {
    vi.useFakeTimers()
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Auto-save interval/ }), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    makeProjectDirty()

    await act(async () => {
      vi.advanceTimersByTime(29_999)
      await Promise.resolve()
    })
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()

    await act(async () => {
      vi.advanceTimersByTime(1)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })

  it('does not auto-save while MIDI recording is running', async () => {
    vi.useFakeTimers()
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: MIDI Track 1' })[0]
    )
    fireEvent.change(screen.getByLabelText('Count-in'), {
      target: { value: '1-bar' },
    })
    fireEvent.click(screen.getByTitle('Record'))
    expect(screen.getByRole('dialog', { name: 'Recording starts in' })).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(3_000)
      await Promise.resolve()
    })
    expect(screen.getByTitle('Recording')).toBeInTheDocument()

    await act(async () => {
      await Promise.resolve()
    })
    vi.mocked(StorageService.prototype.saveProject).mockClear()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      await Promise.resolve()
    })

    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })

  it('requires dirty, non-exporting, non-recording state before auto-save can run', () => {
    expect(
      canAutoSaveProject({
        isDirty: true,
        isExporting: false,
        isRecording: false,
        intervalSeconds: 60,
      })
    ).toBe(true)
    expect(
      canAutoSaveProject({
        isDirty: false,
        isExporting: false,
        isRecording: false,
        intervalSeconds: 60,
      })
    ).toBe(false)
    expect(
      canAutoSaveProject({
        isDirty: true,
        isExporting: true,
        isRecording: false,
        intervalSeconds: 60,
      })
    ).toBe(false)
    expect(
      canAutoSaveProject({
        isDirty: true,
        isExporting: false,
        isRecording: true,
        intervalSeconds: 60,
      })
    ).toBe(false)
    expect(
      canAutoSaveProject({
        isDirty: true,
        isExporting: false,
        isRecording: false,
        intervalSeconds: 0,
      })
    ).toBe(false)
  })

  it('saves recovery snapshots periodically while the project is dirty', async () => {
    vi.useFakeTimers()
    render(<App />)
    makeProjectDirty()

    await act(async () => {
      vi.advanceTimersByTime(30_000)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(StorageService.prototype.saveRecoverySnapshot).toHaveBeenCalledTimes(1)
    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
  })
})
