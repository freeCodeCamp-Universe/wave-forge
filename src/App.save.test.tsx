import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  const clickExportPortableProject = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Export Portable Project Bundle' }))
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

    await screen.findByText(/^Saved at /)
  }

  const makeProjectDirty = () => {
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    )
  }

  it('creates a new project entry when saving without a project id', async () => {
    render(<App />)
    makeProjectDirty()

    clickSave()

    expect(await screen.findByText(/^Saved at /)).toBeInTheDocument()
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

    await screen.findByText(/^Saved at /)
    const firstProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[0][0]

    makeProjectDirty()
    clickSave()

    await screen.findByText(/^Saved at /)
    const secondProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[1][0]

    expect(secondProject.id).toBe(firstProject.id)
  })

  it('does not trigger a JSON download', async () => {
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    render(<App />)
    makeProjectDirty()

    clickSave()

    await screen.findByText(/^Saved at /)
    expect(anchorClick).not.toHaveBeenCalled()
  })

  it('clears dirty state after saving', async () => {
    render(<App />)
    makeProjectDirty()
    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    clickSave()

    expect(await screen.findByText(/^Saved at /)).toBeInTheDocument()
    expect(screen.queryByText('Untitled Project *')).not.toBeInTheDocument()
    expect(screen.getByText('Untitled Project')).toBeInTheDocument()
  })

  it('creates a new project id from Save As', async () => {
    render(<App />)
    makeProjectDirty()
    clickSave()

    await screen.findByText(/^Saved at /)
    const originalProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[0][0]

    await saveAs('Session Copy')

    const copiedProject = vi.mocked(StorageService.prototype.saveProject).mock.calls[1][0]
    expect(copiedProject.id).not.toBe(originalProject.id)
    expect(copiedProject.name).toBe('Session Copy')

    makeProjectDirty()
    clickSave()

    await screen.findByText(/^Saved at /)
    const savedAfterCopy = vi.mocked(StorageService.prototype.saveProject).mock.calls[2][0]
    expect(savedAfterCopy.id).toBe(copiedProject.id)
  })

  it('does not overwrite the previous project when using Save As', async () => {
    render(<App />)
    makeProjectDirty()
    clickSave()

    await screen.findByText(/^Saved at /)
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
    fireEvent.change(screen.getByLabelText('Project Author'), {
      target: { value: 'Jessica Wilkins' },
    })
    fireEvent.change(screen.getByLabelText('Genre'), { target: { value: 'Techno' } })
    fireEvent.change(screen.getByLabelText('Notes'), {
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

  it('exports a portable project bundle with a .waveforge filename', async () => {
    const { anchorClick, createdAnchors, createObjectURL } = setupDownloadMock()
    render(<App />)

    clickExportPortableProject()

    expect(
      screen.getByRole('dialog', { name: 'Export Portable Project Bundle' })
    ).toBeInTheDocument()
    expect(screen.getByText('Includes recordings')).toBeInTheDocument()
    expect(screen.getByText('Includes samples')).toBeInTheDocument()
    expect(screen.getByText('Fully portable')).toBeInTheDocument()
    expect(anchorClick).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Export Bundle' }))

    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1))
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    expect(createdAnchors[0].download).toBe('untitled-project.waveforge')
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
    expect(screen.queryByText(/^Saved at /)).not.toBeInTheDocument()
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
    expect(screen.getByText('Auto Saved')).toBeInTheDocument()
    expect(screen.queryByText('Untitled Project *')).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    expect(screen.queryByText('Auto Saved')).not.toBeInTheDocument()
  })

  it('does not auto-save clean projects', async () => {
    vi.useFakeTimers()
    render(<App />)

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })

    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
    expect(screen.queryByText('Auto Saved')).not.toBeInTheDocument()
  })

  it('allows auto-save to be turned off from Project Settings', async () => {
    vi.useFakeTimers()
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    fireEvent.change(screen.getByLabelText('Auto-save interval'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    makeProjectDirty()

    await act(async () => {
      vi.advanceTimersByTime(300_000)
    })

    expect(StorageService.prototype.saveProject).not.toHaveBeenCalled()
    expect(screen.queryByText('Auto Saved')).not.toBeInTheDocument()
  })

  it('uses the selected 30 second auto-save interval', async () => {
    vi.useFakeTimers()
    render(<App />)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    fireEvent.change(screen.getByLabelText('Auto-save interval'), {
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
    expect(screen.getByText('Auto Saved')).toBeInTheDocument()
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
