import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultProject } from './features/audio/types'
import App from './App'
import { StorageService, createProject, createProjectListItem } from './features/storage'
import { createClip, createTimePosition, createTrack } from './features/timeline/types'

const dispatchPointerLikeEvent = (
  element: Element,
  type: string,
  options: { clientX: number; pointerId?: number }
) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: options.clientX,
  })
  Object.defineProperty(event, 'pointerId', {
    configurable: true,
    value: options.pointerId ?? 1,
  })
  act(() => {
    element.dispatchEvent(event)
  })
}

const mockHorizontalSliderRect = (element: Element, width = 200) => {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: 0,
      right: width,
      top: 0,
      bottom: 24,
      width,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => {},
    }),
  })
  Object.defineProperty(element, 'setPointerCapture', { configurable: true, value: vi.fn() })
  Object.defineProperty(element, 'releasePointerCapture', { configurable: true, value: vi.fn() })
}

describe('audio types', () => {
  it('creates a default project', () => {
    const project = createDefaultProject()
    expect(project.name).toBe('Untitled Project')
    expect(project.bpm).toBe(120)
    expect(project.tracks).toHaveLength(0)
  })
})

describe('App file menu new project', () => {
  let savedProjects: Map<string, ReturnType<typeof createProject>>

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    savedProjects = new Map()
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockImplementation(async (projectId) => {
      return savedProjects.get(projectId) ?? null
    })
    vi.spyOn(StorageService.prototype, 'listProjects').mockImplementation(async () =>
      Array.from(savedProjects.values()).map((project) => createProjectListItem(project))
    )
    vi.spyOn(StorageService.prototype, 'saveAudioBuffer').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'saveProject').mockImplementation(async (project) => {
      savedProjects.set(project.id, project)
    })
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const clickNewProject = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'New Project ⌘N' }))
  }

  const makeProjectDirty = () => {
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    )
  }

  it('opens the project naming modal when the current project is clean', () => {
    render(<App />)

    clickNewProject()

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
  })

  it('creates a named new project from the File menu', async () => {
    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Menu Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('Menu Session')).toBeInTheDocument()
    expect(StorageService.prototype.saveProject).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.any(String), name: 'Menu Session' })
    )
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
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('confirms new project creation, asks for a name, and resets dirty state', async () => {
    render(<App />)
    makeProjectDirty()
    clickNewProject()

    fireEvent.click(screen.getByRole('button', { name: 'New Project' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Fresh Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(screen.queryByRole('dialog', { name: 'Create new project?' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('Fresh Session')).toBeInTheDocument()
    expect(screen.queryByText('Fresh Session *')).not.toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the new project in Projects immediately without waiting for autosave', async () => {
    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Immediate Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    await waitFor(() => expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(1))
    expect(savedProjects.size).toBe(1)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))

    const projectsDialog = await screen.findByRole('dialog', { name: 'Projects' })
    expect(within(projectsDialog).getAllByText('Immediate Session').length).toBeGreaterThan(0)
    await waitFor(() => expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(1))
  })

  it('persists rapidly created projects with unique stable ids', async () => {
    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    )

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'test 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    await waitFor(() => expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(2))

    const persistedProjects = Array.from(savedProjects.values())
    expect(persistedProjects.map((project) => project.name)).toEqual(
      expect.arrayContaining(['test', 'test 2'])
    )
    expect(new Set(persistedProjects.map((project) => project.id)).size).toBe(2)

    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))
    const projectsDialog = await screen.findByRole('dialog', { name: 'Projects' })
    expect(within(projectsDialog).getAllByText('test').length).toBeGreaterThan(0)
    expect(within(projectsDialog).getAllByText('test 2').length).toBeGreaterThan(0)
  })

  it('disables creation while the initial project save is running', async () => {
    let resolveSave: (() => void) | null = null
    vi.mocked(StorageService.prototype.saveProject).mockImplementation(
      (project) =>
        new Promise<void>((resolve) => {
          resolveSave = () => {
            savedProjects.set(project.id, project)
            resolve()
          }
        })
    )

    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Slow Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    fireEvent.click(screen.getByRole('button', { name: 'Creating...' }))

    expect(screen.getByRole('button', { name: 'Creating...' })).toBeDisabled()
    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
    await waitFor(() => expect(StorageService.prototype.saveProject).toHaveBeenCalledTimes(1))

    const finishInitialSave = resolveSave as (() => void) | null
    expect(finishInitialSave).toBeTypeOf('function')
    finishInitialSave?.()

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    )
  })

  it('keeps the project creation form open when persistence fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(StorageService.prototype.saveProject).mockRejectedValueOnce(new Error('blocked'))

    render(<App />)

    clickNewProject()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Failure Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    expect(
      await screen.findByText("WaveForge couldn't create this project. Please try again.")
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Create project' })).toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toHaveValue('Failure Session')
    expect(screen.getByRole('button', { name: 'Create Project' })).not.toBeDisabled()
    expect(savedProjects.size).toBe(0)
    expect(screen.queryByText('Failure Session')).not.toBeInTheDocument()
    expect(consoleError).toHaveBeenCalled()

    consoleError.mockRestore()
  })
})

describe('App file menu save', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([])
    vi.spyOn(StorageService.prototype, 'saveAudioBuffer').mockResolvedValue(undefined)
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

  const openProjectSettings = () => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Project Settings…' }))
    return screen.getByRole('dialog', { name: 'Project Settings' })
  }

  it('saves empty projects with project settings and track layout', async () => {
    render(<App />)

    const settingsDialog = openProjectSettings()
    fireEvent.change(within(settingsDialog).getByLabelText('Project name'), {
      target: { value: 'Empty Sketch' },
    })
    fireEvent.change(within(settingsDialog).getByLabelText('BPM'), {
      target: { value: '96' },
    })
    fireEvent.change(within(settingsDialog).getByLabelText('Time signature numerator'), {
      target: { value: '7' },
    })
    fireEvent.change(within(settingsDialog).getByLabelText('Time signature denominator'), {
      target: { value: '8' },
    })
    fireEvent.click(within(settingsDialog).getByRole('button', { name: 'Confirm' }))
    expect(settingsDialog).not.toBeInTheDocument()

    clickSave()

    await screen.findByText(/^Saved at /)
    expect(StorageService.prototype.saveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Empty Sketch',
        timeline: expect.objectContaining({
          bpm: 96,
          timeSignature: [7, 8],
          tracks: [
            expect.objectContaining({ name: 'Audio Track 1', type: 'audio', clips: [] }),
            expect.objectContaining({
              name: 'MIDI Track 1',
              type: 'midi',
              instrument: expect.objectContaining({ kind: 'simple-synth' }),
              clips: [],
            }),
            expect.objectContaining({
              name: 'Drum Track 1',
              type: 'midi',
              instrument: expect.objectContaining({ kind: 'drumKit' }),
              clips: [],
            }),
          ],
        }),
      })
    )
  })

  it('allows Save As for empty projects', async () => {
    render(<App />)

    clickSaveAs()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Empty Copy' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Copy' }))

    await screen.findByText(/^Saved at /)
    expect(StorageService.prototype.saveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Empty Copy',
        timeline: expect.objectContaining({
          bpm: 120,
          timeSignature: [4, 4],
          tracks: [
            expect.objectContaining({ name: 'Audio Track 1', type: 'audio', clips: [] }),
            expect.objectContaining({
              name: 'MIDI Track 1',
              type: 'midi',
              instrument: expect.objectContaining({ kind: 'simple-synth' }),
              clips: [],
            }),
            expect.objectContaining({
              name: 'Drum Track 1',
              type: 'midi',
              instrument: expect.objectContaining({ kind: 'drumKit' }),
              clips: [],
            }),
          ],
        }),
      })
    )
  })

  it('detects duplicate names during Save As and saves with the next suffix', async () => {
    const existingProject = createProject('existing-id', 'My Song', {
      tracks: [],
      bpm: 120,
      timeSignature: [4, 4],
      currentTime: createTimePosition(1, 0, 0),
      loopEnabled: false,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(5, 0, 0),
    })
    const suffixedProject = { ...existingProject, id: 'suffix-id', name: 'My Song (2)' }
    vi.mocked(StorageService.prototype.listProjects).mockResolvedValue([
      createProjectListItem(existingProject),
      createProjectListItem(suffixedProject),
    ])

    render(<App />)

    clickSaveAs()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'My Song' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Copy' }))

    expect(
      await screen.findByRole('dialog', { name: 'Project name already exists:' })
    ).toBeInTheDocument()
    expect(screen.getByText('"My Song"')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save As New Project' }))

    await waitFor(() => {
      const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
      expect(calls[calls.length - 1]?.[0]).toEqual(expect.objectContaining({ name: 'My Song (3)' }))
      expect(calls[calls.length - 1]?.[0]).not.toEqual(
        expect.objectContaining({ id: 'existing-id' })
      )
    })
  })

  it('can replace an existing project during Save As while preserving its id', async () => {
    const existingProject = createProject('existing-id', 'My Song', {
      tracks: [],
      bpm: 120,
      timeSignature: [4, 4],
      currentTime: createTimePosition(1, 0, 0),
      loopEnabled: false,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(5, 0, 0),
    })
    vi.mocked(StorageService.prototype.listProjects).mockResolvedValue([
      createProjectListItem(existingProject),
    ])

    render(<App />)

    clickSaveAs()
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'My Song' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save Copy' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Replace Existing Project' }))

    await waitFor(() => {
      const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
      expect(calls[calls.length - 1]?.[0]).toEqual(
        expect.objectContaining({ id: 'existing-id', name: 'My Song' })
      )
    })
  })
})

describe('App audio import', () => {
  let createdInputs: HTMLInputElement[]
  let decodeAudioDataMock: ReturnType<typeof vi.fn>

  class MockAudioContext {
    decodeAudioData(arrayBuffer: ArrayBuffer) {
      return decodeAudioDataMock(arrayBuffer)
    }
  }

  beforeEach(() => {
    createdInputs = []
    decodeAudioDataMock = vi.fn().mockResolvedValue({
      duration: 2.5,
      getChannelData: () => new Float32Array([0, 0.25, -0.5, 1]),
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:imported-audio')
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    })
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    })

    const createElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((
      tagName: string,
      options?: ElementCreationOptions
    ) => {
      const element = createElement(tagName, options)
      if (tagName.toLowerCase() === 'input') {
        createdInputs.push(element as HTMLInputElement)
      }
      return element
    }) as typeof document.createElement)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const openFileMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
  }

  const importAudio = async (file: File, confirm = true) => {
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Import Audio…' }))

    const input = createdInputs[createdInputs.length - 1]
    expect(input.type).toBe('file')
    expect(input.multiple).toBe(true)
    expect(input.accept).toContain('.wav')
    expect(input.accept).toContain('.mp3')
    expect(input.accept).toContain('.m4a')
    Object.defineProperty(file, 'arrayBuffer', {
      configurable: true,
      value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    })
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [file],
    })

    await act(async () => {
      input.onchange?.(new Event('change'))
    })

    if (confirm) {
      expect(
        await screen.findByRole('dialog', { name: 'Preview Audio Import' })
      ).toBeInTheDocument()
      expect(screen.getByText(file.name)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Create Clips' }))
    }
  }

  const addTrack = (label: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: label }))
  }

  it('creates an imported audio clip on the selected audio track', async () => {
    render(<App />)
    addTrack('Add Audio Track')

    await importAudio(new File([new Uint8Array([1, 2, 3])], 'drums.wav', { type: 'audio/wav' }))

    expect(await screen.findByDisplayValue('drums.wav')).toBeInTheDocument()
    const clipDetails = screen.getByRole('region', { name: 'Clip details' })
    expect(within(clipDetails).getByText('Audio Track 2')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Audio clip details' })).getByText('Available')
    ).toBeInTheDocument()
    expect(URL.createObjectURL).toHaveBeenCalled()
  })

  it('uses an armed audio track when the selected track is MIDI', async () => {
    render(<App />)
    addTrack('Add MIDI Track')
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Arm track for recording: Audio Track 1' })[0]
    )

    await importAudio(new File([new Uint8Array([4, 5, 6])], 'bass.mp3', { type: 'audio/mpeg' }))

    expect(await screen.findByDisplayValue('bass.mp3')).toBeInTheDocument()
    const clipDetails = screen.getByRole('region', { name: 'Clip details' })
    expect(within(clipDetails).getByText('Audio Track 1')).toBeInTheDocument()
  })

  it('shows a clear message when the selected file cannot decode', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    decodeAudioDataMock.mockRejectedValueOnce(new Error('Unsupported audio'))
    render(<App />)

    await importAudio(
      new File([new Uint8Array([7, 8, 9])], 'broken.ogg', { type: 'audio/ogg' }),
      false
    )

    expect(
      await screen.findByText(
        'Could not import audio file. Choose a browser-supported WAV, MP3, M4A, or OGG file.'
      )
    ).toBeInTheDocument()
    expect(screen.queryByDisplayValue('broken.ogg')).not.toBeInTheDocument()
  })

  it('previews and imports multiple audio files as multiple clips', async () => {
    render(<App />)
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Import Audio…' }))

    const files = [
      new File([new Uint8Array([1, 2, 3])], 'loop-a.wav', { type: 'audio/wav' }),
      new File([new Uint8Array([4, 5, 6])], 'loop-b.wav', { type: 'audio/wav' }),
    ]
    for (const file of files) {
      Object.defineProperty(file, 'arrayBuffer', {
        configurable: true,
        value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
      })
    }

    const input = createdInputs[createdInputs.length - 1]
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files,
    })

    await act(async () => {
      input.onchange?.(new Event('change'))
    })

    expect(await screen.findByText('loop-a.wav')).toBeInTheDocument()
    expect(screen.getByText('loop-b.wav')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create Clips' }))

    expect(await screen.findByDisplayValue('loop-b.wav')).toBeInTheDocument()
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
  })

  it('shows import progress while audio files are decoding', async () => {
    let resolveDecode:
      | ((value: { duration: number; getChannelData: () => Float32Array }) => void)
      | undefined
    decodeAudioDataMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecode = resolve
        })
    )
    render(<App />)
    openFileMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Import Audio…' }))

    const file = new File([new Uint8Array([1, 2, 3])], 'slow.wav', { type: 'audio/wav' })
    Object.defineProperty(file, 'arrayBuffer', {
      configurable: true,
      value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    })
    const input = createdInputs[createdInputs.length - 1]
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [file],
    })

    await act(async () => {
      input.onchange?.(new Event('change'))
      await Promise.resolve()
    })

    expect(screen.getByText('Importing audio 1/1')).toBeInTheDocument()

    await act(async () => {
      resolveDecode?.({
        duration: 2.5,
        getChannelData: () => new Float32Array([0, 0.25, -0.5, 1]),
      })
      await Promise.resolve()
    })

    expect(await screen.findByRole('dialog', { name: 'Preview Audio Import' })).toBeInTheDocument()
  })

  it('previews dropped audio files and imports them onto the dropped timeline track', async () => {
    render(<App />)
    const file = new File([new Uint8Array([1, 2, 3])], 'drop.wav', { type: 'audio/wav' })
    Object.defineProperty(file, 'arrayBuffer', {
      configurable: true,
      value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    })

    const dataTransfer = {
      files: [file],
      items: [{ type: 'audio/wav' }],
      dropEffect: 'none',
    }
    const canvas = document.querySelector('canvas')!

    fireEvent.dragOver(canvas, {
      clientX: 230,
      clientY: 64,
      dataTransfer,
    })
    fireEvent.drop(canvas, {
      clientX: 230,
      clientY: 64,
      dataTransfer,
    })

    expect(await screen.findByRole('dialog', { name: 'Preview Audio Import' })).toBeInTheDocument()
    expect(screen.getByText('drop.wav')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create Clips' }))

    expect(await screen.findByDisplayValue('drop.wav')).toBeInTheDocument()
    const clipDetails = screen.getByRole('region', { name: 'Clip details' })
    expect(within(clipDetails).getByText('Audio Track 1')).toBeInTheDocument()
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
    fireEvent.change(screen.getByLabelText('Count-in'), {
      target: { value: '1-bar' },
    })
    fireEvent.click(screen.getByTitle('Record'))

    const countdownDialog = screen.getByRole('dialog', { name: 'Recording starts in' })
    expect(countdownDialog).toBeInTheDocument()
    expect(countdownDialog).toHaveTextContent('4')
    expect(countdownDialog).toHaveTextContent('Target: MIDI Track 1')
    expect(screen.getByText('Count-in: 4').closest('.status-bar')).toHaveAttribute(
      'data-status-category',
      'contextual'
    )

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(countdownDialog).toHaveTextContent('2')

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.queryByRole('dialog', { name: 'Recording starts in' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Count-in:/)).not.toBeInTheDocument()
    expect(screen.getByTitle('Recording')).toBeInTheDocument()
  })

  it('shows the arm-track hint only after recording without an armed track', () => {
    render(<App />)

    expect(
      screen.queryByText('No track armed. Click R on a track to arm it.')
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Record'))

    expect(
      screen.getByText('No track armed for recording. Click R on a track to arm it.')
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveClass('status-bar')

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    expect(
      screen.getByText('No track armed for recording. Click R on a track to arm it.')
    ).toBeInTheDocument()
  })
})

describe('App Project Browser', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProjectAudioBuffers').mockResolvedValue([])
    vi.spyOn(StorageService.prototype, 'deleteProject').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'saveProject').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const createSavedProject = (id: string, name: string, updatedAt: number) => {
    const track = {
      ...createTrack(`track-${id}`, 'Track 1', 'audio'),
      clips: [
        createClip(`clip-${id}`, 'Clip', createTimePosition(1, 0, 0), createTimePosition(0, 2, 0)),
      ],
    }

    return {
      ...createProject(id, name, {
        tracks: [track],
        bpm: 120,
        timeSignature: [4, 4],
        currentTime: createTimePosition(1, 0, 0),
        loopEnabled: false,
        loopStart: createTimePosition(1, 0, 0),
        loopEnd: createTimePosition(5, 0, 0),
      }),
      updatedAt,
    }
  }

  const openProjectBrowser = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'Projects' })).toBeInTheDocument()
    )
  }

  it('closes the project browser without a footer cancel button', async () => {
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([])

    render(<App />)
    await openProjectBrowser()

    let dialog = screen.getByRole('dialog', { name: 'Projects' })
    expect(within(dialog).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Projects' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Projects' })).not.toBeInTheDocument()
    )

    await openProjectBrowser()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Projects' })).not.toBeInTheDocument()
    )

    await openProjectBrowser()
    dialog = screen.getByRole('dialog', { name: 'Projects' })
    fireEvent.click(dialog.parentElement as HTMLElement)
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Projects' })).not.toBeInTheDocument()
    )
  })

  it('shows a compact project browser with selected project details and search', async () => {
    const alpha = createSavedProject('alpha', 'Alpha Session', 1000)
    const beta = createSavedProject('beta', 'Beta Session', 2000)
    beta.metadata = {
      ...beta.metadata,
      author: 'Jessica Wilkins',
      genre: 'House',
      notes: 'Main room arrangement.',
      bpm: 128,
      timeSignature: [3, 4],
      createdDate: '2026-06-20T12:00:00.000Z',
      lastModified: '2026-06-21T12:00:00.000Z',
    }
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([
      createProjectListItem(beta),
      createProjectListItem(alpha),
    ])

    render(<App />)
    await openProjectBrowser()

    const projectList = screen.getByRole('region', { name: 'Project list' })
    expect(within(projectList).getByText('Beta Session')).toBeInTheDocument()
    expect(within(projectList).getByText('Alpha Session')).toBeInTheDocument()
    expect(screen.queryByText('Recent')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Sort')).not.toBeInTheDocument()
    expect(within(projectList).queryByText(/1 track · 0:01/)).not.toBeInTheDocument()
    expect(within(projectList).queryByText('Jessica Wilkins')).not.toBeInTheDocument()
    expect(within(projectList).queryByText('House')).not.toBeInTheDocument()
    expect(within(projectList).queryByText('Main room arrangement.')).not.toBeInTheDocument()
    expect(within(projectList).queryByText('3/4')).not.toBeInTheDocument()

    const detailsPanel = screen.getByRole('region', { name: 'Selected project details' })
    expect(within(detailsPanel).getByText('Details')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('Beta Session')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('Track Count')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('Duration')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('BPM')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('128')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('Time Signature')).toBeInTheDocument()
    expect(within(detailsPanel).getByText('3/4')).toBeInTheDocument()
    expect(within(projectList).queryByText('Jessica Wilkins')).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Search projects'), {
      target: { value: 'Alpha' },
    })

    expect(within(projectList).getByText('Alpha Session')).toBeInTheDocument()
    expect(within(projectList).queryByText('Beta Session')).not.toBeInTheDocument()
    expect(within(detailsPanel).getByText('Alpha Session')).toBeInTheDocument()
  })

  it('renders duplicate project names with distinguishing metadata', async () => {
    const first = createSavedProject('duplicate-a', 'My Song', 1000)
    const second = createSavedProject('duplicate-b', 'My Song', 2000)
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([
      createProjectListItem(second),
      createProjectListItem(first),
    ])

    render(<App />)
    await openProjectBrowser()

    const projectList = screen.getByRole('region', { name: 'Project list' })
    expect(within(projectList).getAllByText('My Song')).toHaveLength(2)
    expect(within(projectList).queryByText(/Modified /)).not.toBeInTheDocument()
    expect(within(projectList).queryByText(/1 track · 0:01/)).not.toBeInTheDocument()
    expect(
      within(projectList).getAllByText('Duplicate', {
        selector: '.app-project-browser__duplicate-badge',
      })
    ).toHaveLength(2)
    expect(within(projectList).queryByText(/Duplicate name · updated/)).not.toBeInTheDocument()

    const detailsPanel = screen.getByRole('region', { name: 'Selected project details' })
    expect(within(detailsPanel).getByText('Duplicate Details')).toBeInTheDocument()
    expect(within(detailsPanel).getByText(/Updated /)).toBeInTheDocument()
    expect(within(detailsPanel).getByText('Project ID')).toBeInTheDocument()
  })

  it('opens, renames, duplicates, and deletes saved projects from the browser', async () => {
    const alpha = createSavedProject('alpha', 'Alpha Session', 1000)
    vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([
      createProjectListItem(alpha),
    ])
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(alpha)

    render(<App />)
    await openProjectBrowser()

    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Project list' }).querySelector('[aria-haspopup="menu"]')).not.toBeInTheDocument()
    expect(document.querySelector('.app-project-picker__row-actions')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByLabelText('Rename project: Alpha Session'), {
      target: { value: 'Renamed Session' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
      expect(calls[calls.length - 1]?.[0]).toEqual(
        expect.objectContaining({ id: 'alpha', name: 'Renamed Session' })
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    await waitFor(() => {
      const calls = vi.mocked(StorageService.prototype.saveProject).mock.calls
      expect(calls[calls.length - 1]?.[0]).toEqual(
        expect.objectContaining({ name: 'Alpha Session Copy' })
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }))

    await waitFor(() => {
      expect(StorageService.prototype.deleteProject).toHaveBeenCalledWith('alpha')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Close Projects' }))
    await openProjectBrowser()
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    await waitFor(() => {
      expect(screen.getByText('Alpha Session')).toBeInTheDocument()
    })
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

  const createMidiClipWithNote = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    await waitFor(() => expect(document.querySelector('.piano-roll__grid')).toBeInTheDocument())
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

  const openEditMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  }

  const getSavedMidiClips = () =>
    getLastSavedProject()
      .timeline.tracks.filter((track) => track.type === 'midi')
      .flatMap((track) => track.clips)

  const seekToBeat = (beat: number) => {
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 180 + beat * 50, clientY: 10 })
    fireEvent.mouseUp(window)
  }

  const setupAudioImport = () => {
    const createdInputs: HTMLInputElement[] = []

    class MockAudioContext {
      decodeAudioData() {
        return Promise.resolve({
          duration: 2.5,
          getChannelData: () => new Float32Array([0, 0.25, -0.5, 1]),
        })
      }
    }

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn().mockReturnValue('audio-buffer-id'),
    })
    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    })
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      value: MockAudioContext,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        blob: vi.fn().mockResolvedValue(new Blob(['audio'], { type: 'audio/mpeg' })),
      })
    )

    const createElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((
      tagName: string,
      options?: ElementCreationOptions
    ) => {
      const element = createElement(tagName, options)
      if (tagName.toLowerCase() === 'input') {
        createdInputs.push(element as HTMLInputElement)
      }
      return element
    }) as typeof document.createElement)

    return async (fileName: string) => {
      fireEvent.click(screen.getByRole('button', { name: 'File' }))
      fireEvent.click(screen.getByRole('button', { name: 'Import Audio…' }))

      const file = new File([new Uint8Array([1, 2, 3])], fileName, { type: 'audio/mpeg' })
      Object.defineProperty(file, 'arrayBuffer', {
        configurable: true,
        value: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
      })

      const input = createdInputs[createdInputs.length - 1]
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [file],
      })

      await act(async () => {
        input.onchange?.(new Event('change'))
      })
      fireEvent.click(await screen.findByRole('button', { name: 'Create Clips' }))
    }
  }

  it('wires View menu tab commands and timeline zoom commands', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Mixer' })[0])
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Piano Roll' })[0])
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Drum Editor' })[0])
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')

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

  it('switches workspace tabs without focus layout controls', async () => {
    render(<App />)

    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mixer' })).toBeInTheDocument()
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()
    expect(screen.queryByText('No clip or track selected')).not.toBeInTheDocument()
    expect(screen.queryByText(/Focus:/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Arrangement Focus' })).not.toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(document.querySelector('.timeline-track-controls__row')).toBeInTheDocument()
    expect(document.querySelector('.piano-roll')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Mixer channels')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')
    await waitFor(() => expect(document.querySelector('.piano-roll')).toBeInTheDocument())
    expect(document.querySelector('.timeline-track-controls__row')).not.toBeInTheDocument()
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')
    await waitFor(() => expect(screen.getByLabelText('Mixer channels')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Expanded' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByLabelText('Add insert to Audio Track 1').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Compact' }))
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Audio Track 1 volume')).toBeInTheDocument()
    expect(screen.getByLabelText('Audio Track 1 pan')).toBeInTheDocument()
    expect(screen.queryByLabelText('Add insert to Audio Track 1')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Expanded' }))
    expect(screen.getAllByLabelText('Add insert to Audio Track 1').length).toBeGreaterThan(0)
    expect(document.querySelector('.timeline-track-controls__row')).not.toBeInTheDocument()
    expect(document.querySelector('.piano-roll')).not.toBeInTheDocument()
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Drum Editor' }))
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')
    expect(screen.getByText('Select a Drum Kit track to use Drum Editor.')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: '1', altKey: true })
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')
  })

  it('orders keyboard navigation by workspace, inspector, mixer, then transport', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))

    const timeline = screen.getByRole('region', { name: 'Timeline' })
    const inspector = screen.getByRole('complementary', { name: 'Inspector' })
    const mixerTab = screen.getByRole('button', { name: 'Mixer' })
    const transport = screen.getByRole('region', { name: 'Transport' })
    const precedes = (before: Element, after: Element) =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING)

    expect(precedes(timeline, inspector)).toBe(true)
    expect(precedes(inspector, mixerTab)).toBe(true)
    expect(precedes(mixerTab, transport)).toBe(true)

    fireEvent.click(mixerTab)
    await waitFor(() => expect(screen.getByRole('region', { name: 'Mixer' })).toBeInTheDocument())

    expect(precedes(screen.getByRole('region', { name: 'Mixer' }), transport)).toBe(true)
  })

  it('shows the right inspector only when a track or clip is selected', async () => {
    render(<App />)

    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()
    expect(screen.queryByText('No clip or track selected')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))

    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'New Project ⌘N' }))
    fireEvent.change(screen.getByLabelText('Project name'), {
      target: { value: 'Inspector Reset' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create project' })).not.toBeInTheDocument()
    )
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()
    expect(screen.queryByText('No clip or track selected')).not.toBeInTheDocument()

    await createMidiClipWithNote()

    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()
    expect(
      screen
        .getByRole('button', { name: 'Select track: MIDI Track 1' })
        .closest('.timeline-track-controls__row')
    ).toHaveClass('timeline-track-controls__row--selected')
  })

  it('hides the inspector by default in the mixer and keeps it in editor workspaces', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))

    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')

    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')
    await waitFor(() => expect(document.querySelector('.piano-roll')).toBeInTheDocument())
    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')

    fireEvent.click(screen.getByRole('button', { name: 'Drum Editor' }))
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')
    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')
    await waitFor(() => expect(screen.getByLabelText('Mixer channels')).toBeInTheDocument())
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()
    expect(document.querySelector('.daw-workspace')).toHaveClass('daw-workspace--full-width')

    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(document.querySelector('.daw-workspace__inspector')).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')
  })

  it('edits selected clip metadata from the clip inspector', async () => {
    render(<App />)
    await createMidiClipWithNote()

    expect(screen.getByText('Clip Inspector')).toBeInTheDocument()
    expect(screen.getAllByText('MIDI Track 1').length).toBeGreaterThan(0)

    fireEvent.change(screen.getByDisplayValue('MIDI Clip'), { target: { value: 'Hook Notes' } })
    fireEvent.change(screen.getAllByLabelText('Bar')[0], { target: { value: '2' } })
    fireEvent.change(screen.getAllByLabelText('Bar')[1], { target: { value: '1' } })
    fireEvent.change(screen.getAllByLabelText('Beat')[1], { target: { value: '2' } })
    expect(screen.queryByLabelText('Color')).not.toBeInTheDocument()

    expect(screen.getByText('Untitled Project *')).toBeInTheDocument()

    await saveProject()
    const clip = getFirstSavedClip()

    expect(clip.name).toBe('Hook Notes')
    expect(clip.startTime).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    expect(clip.duration).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
    expect(clip.color).toBe('#dbb8ff')
  })

  it('matches clip inspector editor launch labels to the selected track editor', async () => {
    render(<App />)
    await createMidiClipWithNote()

    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open in Piano Roll' }))
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Drum Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))

    expect(screen.queryByRole('button', { name: 'Open in Piano Roll' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open in Drum Editor' }))
    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')
  })

  it('renames a timeline clip from a custom context menu modal', async () => {
    const promptSpy = vi.spyOn(window, 'prompt')
    render(<App />)
    await createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    fireEvent.contextMenu(document.querySelector('canvas')!, {
      clientX: 205,
      clientY: 140,
    })
    const menu = screen.getByRole('menu', { name: 'Clip context menu' })
    fireEvent.click(within(menu).getByRole('button', { name: 'Rename' }))

    expect(screen.getByRole('dialog', { name: 'Rename clip' })).toBeInTheDocument()
    expect(promptSpy).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Clip name'), {
      target: { value: 'Verse Pattern' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Rename Clip' }))

    expect(screen.queryByRole('dialog', { name: 'Rename clip' })).not.toBeInTheDocument()

    await saveProject()
    expect(getFirstSavedClip().name).toBe('Verse Pattern')
  })

  it('opens automation point context menu actions from the timeline', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Automation' }))
    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 143 })
    fireEvent.mouseUp(canvas)
    fireEvent.contextMenu(canvas, { clientX: 280, clientY: 143 })

    const menu = screen.getByRole('menu', { name: 'Automation point context menu' })
    expect(within(menu).getByRole('button', { name: 'Delete Point Delete' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Reset Value' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Convert To Curve' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Insert Shape' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Fade In' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Sidechain Duck' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Copy Value' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Paste Value' })).toBeInTheDocument()

    fireEvent.click(within(menu).getByRole('button', { name: 'Fade In' }))
    expect(
      screen.queryByRole('menu', { name: 'Automation point context menu' })
    ).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo ⌘Z' }))
    fireEvent.contextMenu(canvas, { clientX: 480, clientY: 50 })

    expect(
      screen.queryByRole('menu', { name: 'Automation point context menu' })
    ).not.toBeInTheDocument()
  })

  it('renames a track from the inspector and syncs mixer and recording labels', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.change(screen.getByLabelText('Track name'), {
      target: { value: 'Lead Synth' },
    })
    fireEvent.blur(screen.getByLabelText('Track name'))

    expect(screen.getByRole('button', { name: 'Select track: Lead Synth' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Arm track for recording: Lead Synth' }))
    expect(screen.getByText('Ready to record: Lead Synth')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Lead Synth' })
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    await waitFor(() => expect(document.querySelector('.piano-roll__grid')).toBeInTheDocument())
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: 64,
      clientY: 10,
    })
    await saveProject()

    const saved = getLastSavedProject()
    const renamedTrack = saved.timeline.tracks.find((track) => track.name === 'Lead Synth')
    expect(renamedTrack).toBeTruthy()
    expect(
      saved.mixerState.trackChannels.find((channel) => channel.trackId === renamedTrack?.id)?.name
    ).toBe('Lead Synth')
  })

  it('keeps timeline track headers focused on selection while renaming from the inspector', () => {
    render(<App />)

    const trackHeader = screen.getByRole('button', { name: 'Select track: Audio Track 1' })

    fireEvent.doubleClick(trackHeader)

    expect(screen.queryByLabelText('Track name for Audio Track 1')).not.toBeInTheDocument()
    expect(trackHeader.closest('.timeline-track-controls__row')).toHaveClass(
      'timeline-track-controls__row--selected'
    )
    expect(screen.getByLabelText('Track name')).toHaveValue('Audio Track 1')

    const nameInput = screen.getByLabelText('Track name')
    nameInput.focus()
    fireEvent.change(nameInput, {
      target: { value: 'Drums' },
    })
    fireEvent.keyDown(nameInput, { key: 'Enter' })

    expect(screen.getByRole('button', { name: 'Select track: Drums' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Track name'), {
      target: { value: '   ' },
    })
    fireEvent.blur(screen.getByLabelText('Track name'))

    expect(screen.getByRole('button', { name: 'Select track: Drums' })).toBeInTheDocument()
  })

  it('keeps the track context menu Rename command available', () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Bass')
    render(<App />)

    const trackRow = screen
      .getByRole('button', { name: 'Select track: Audio Track 1' })
      .closest('.timeline-track-controls__row')

    fireEvent.contextMenu(trackRow!)
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Track context menu' })).getByRole('button', {
        name: 'Rename',
      })
    )

    expect(promptSpy).toHaveBeenCalledWith('Rename track', 'Audio Track 1')
    expect(screen.getByRole('button', { name: 'Select track: Bass' })).toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Bass')
  })

  it('undoes a track rename', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    const nameInput = screen.getByLabelText('Track name')
    nameInput.focus()
    fireEvent.change(nameInput, {
      target: { value: 'Percussion' },
    })
    fireEvent.keyDown(nameInput, { key: 'Enter' })

    expect(screen.getByRole('button', { name: 'Select track: Percussion' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByRole('button', { name: 'Select track: Audio Track 1' })).toBeInTheDocument()
  })

  it('syncs selected track state between the timeline, inspector, and mixer', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: MIDI Track 1' }))

    expect(screen.getByLabelText('Track name')).toHaveValue('MIDI Track 1')
    expect(
      screen
        .getByRole('button', { name: 'Select track: MIDI Track 1' })
        .closest('.timeline-track-controls__row')
    ).toHaveClass('timeline-track-controls__row--selected')

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))

    await waitFor(() => expect(screen.getByLabelText('Mixer channels')).toBeInTheDocument())
    const mixerChannels = screen.getByLabelText('Mixer channels')
    const midiMixerStrip = within(mixerChannels).getByText('MIDI Track 1').closest('.track-strip')
    expect(midiMixerStrip).toHaveClass('track-strip--selected')
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()

    fireEvent.click(within(mixerChannels).getByText('Drum Track 1').closest('.track-strip')!)

    expect(within(mixerChannels).getByText('Drum Track 1').closest('.track-strip')).toHaveClass(
      'track-strip--selected'
    )
    expect(document.querySelector('.daw-workspace__inspector')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    expect(screen.getByLabelText('Track name')).toHaveValue('Drum Track 1')
  })

  it('creates an undoable delete-time action from a timeline time selection', () => {
    render(<App />)

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 230, clientY: 32 })
    fireEvent.mouseMove(canvas, { clientX: 330, clientY: 32 })
    fireEvent.mouseUp(canvas)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Time' }))

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('button', { name: 'Undo ⌘Z' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Undo ⌘Z' }))

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('button', { name: 'Redo ⌘⇧Z' })).toBeEnabled()
  })

  it('groups fader drags into one undo action', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    let volume = screen.getByRole('slider', { name: 'Audio Track 1 volume' })
    vi.spyOn(volume, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 64,
      bottom: 100,
      width: 64,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent(volume, new MouseEvent('pointerdown', { bubbles: true, clientY: 25 }))
    fireEvent(volume, new MouseEvent('pointermove', { bubbles: true, clientY: 60 }))
    fireEvent(volume, new MouseEvent('pointerup', { bubbles: true }))

    expect(screen.getByRole('slider', { name: 'Audio Track 1 volume' })).toHaveAttribute(
      'aria-valuenow',
      '0.4'
    )

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByRole('slider', { name: 'Audio Track 1 volume' })).toHaveAttribute(
      'aria-valuenow',
      '1'
    )

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })

    volume = screen.getByRole('slider', { name: 'Audio Track 1 volume' })
    expect(volume).toHaveAttribute('aria-valuenow', '0.4')
  })

  it('keeps keyboard pan adjustments as individual undo actions', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    const pan = screen.getByRole('slider', { name: 'Audio Track 1 pan' })

    fireEvent.keyDown(pan, { key: 'ArrowRight' })
    fireEvent.keyDown(pan, { key: 'ArrowRight' })

    expect(screen.getByRole('slider', { name: 'Audio Track 1 pan' })).toHaveAttribute(
      'aria-valuenow',
      '0.1'
    )

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByRole('slider', { name: 'Audio Track 1 pan' })).toHaveAttribute(
      'aria-valuenow',
      '0.05'
    )

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByRole('slider', { name: 'Audio Track 1 pan' })).toHaveAttribute(
      'aria-valuenow',
      '0'
    )
  })

  it('groups EQ drags into one undo action', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    fireEvent.click(within(screen.getByLabelText('Mixer channels')).getAllByText('EQ')[0])
    const eq = screen.getByLabelText('Audio Track 1 mid EQ')

    fireEvent.pointerDown(eq)
    fireEvent.change(eq, { target: { value: '3' } })
    fireEvent.change(eq, { target: { value: '6' } })
    fireEvent.pointerUp(eq)

    expect(screen.getByLabelText('Audio Track 1 mid EQ')).toHaveValue('6')

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByLabelText('Audio Track 1 mid EQ')).toHaveValue('0')
  })

  it('groups track inspector EQ drags into one undo action', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'EQ' }))
    const eq = screen.getByLabelText('EQ mid gain')

    fireEvent.pointerDown(eq)
    fireEvent.change(eq, { target: { value: '3' } })
    fireEvent.change(eq, { target: { value: '6' } })
    fireEvent.pointerUp(eq)

    expect(screen.getByLabelText('EQ mid gain')).toHaveValue('6')

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByLabelText('EQ mid gain')).toHaveValue('0')
  })

  it('opens marker navigation from the marker lane context menu', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))
    expect(screen.queryByLabelText('Marker list')).not.toBeInTheDocument()

    fireEvent.contextMenu(document.querySelector('canvas')!, {
      clientX: 184,
      clientY: 8,
    })

    expect(screen.getByRole('menu', { name: 'Marker context menu' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Name Section' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jump To' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change Color' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('applies marker context menu actions with undoable timeline changes', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Verse')
    render(<App />)

    await createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))
    const canvas = document.querySelector('canvas')!

    fireEvent.contextMenu(canvas, { clientX: 184, clientY: 8 })
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(promptSpy).toHaveBeenCalledWith('Rename marker', 'Marker 1')

    await saveProject()
    expect(getLastSavedProject().timeline.markers?.[0].name).toBe('Verse')

    fireEvent.contextMenu(canvas, { clientX: 184, clientY: 8 })
    fireEvent.click(screen.getByRole('button', { name: 'Green' }))
    await saveProject()
    expect(getLastSavedProject().timeline.markers?.[0].color).toBe('#acd157')

    fireEvent.contextMenu(canvas, { clientX: 184, clientY: 8 })
    fireEvent.click(screen.getByRole('button', { name: 'Chorus' }))
    await saveProject()
    expect(getLastSavedProject().timeline.markers?.[0]).toEqual(
      expect.objectContaining({ name: 'Chorus', color: '#acd157' })
    )

    fireEvent.contextMenu(canvas, { clientX: 184, clientY: 8 })
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    await saveProject()
    expect(getLastSavedProject().timeline.markers?.map((marker) => marker.name)).toEqual([
      'Chorus',
      'Chorus Copy',
    ])

    fireEvent.contextMenu(canvas, { clientX: 184, clientY: 8 })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await saveProject()
    expect(getLastSavedProject().timeline.markers?.map((marker) => marker.name)).toEqual([
      'Chorus Copy',
    ])
  })

  it('opens marker manager from View and manages markers without a timeline panel', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Verse')
    render(<App />)

    await createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))
    fireEvent.doubleClick(document.querySelector('canvas')!, { clientX: 280, clientY: 8 })

    expect(screen.queryByLabelText('Marker list')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Markers/ }))

    expect(screen.getByRole('dialog', { name: 'Marker Manager' })).toBeInTheDocument()
    const markerTable = screen.getByRole('table', { name: 'Markers' })
    expect(within(markerTable).getByText('Marker 1')).toBeInTheDocument()
    expect(within(markerTable).getByText('Marker 2')).toBeInTheDocument()
    expect(within(markerTable).getByText('2.1.1')).toBeInTheDocument()
    expect(within(markerTable).getAllByText('#f1be32')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Rename marker: Marker 1' }))
    expect(promptSpy).toHaveBeenCalledWith('Rename marker', 'Marker 1')
    expect(within(markerTable).getByText('Verse')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Move marker down: Verse' }))
    const reorderedRows = within(markerTable).getAllByRole('row')
    expect(within(reorderedRows[1]).getByText('Marker 2')).toBeInTheDocument()
    expect(within(reorderedRows[2]).getByText('Verse')).toBeInTheDocument()

    await saveProject()
    expect(getLastSavedProject().timeline.markers?.map((marker) => marker.name)).toEqual([
      'Marker 2',
      'Verse',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Delete marker: Marker 2' }))
    expect(within(markerTable).queryByText('Marker 2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Jump to marker: Verse' }))
    expect(screen.queryByRole('dialog', { name: 'Marker Manager' })).not.toBeInTheDocument()
  })

  it('opens marker manager from the keyboard shortcut', () => {
    render(<App />)

    fireEvent.keyDown(window, { key: 'M', metaKey: true, shiftKey: true })

    expect(screen.getByRole('dialog', { name: 'Marker Manager' })).toBeInTheDocument()
    expect(screen.getByText('No markers yet.')).toBeInTheDocument()
  })

  it('undoes and redoes inline marker renames', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))
    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 184,
      clientY: 8,
    })

    const input = screen.getByLabelText('Marker name for Marker 1')
    fireEvent.change(input, { target: { value: 'Verse' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 184,
      clientY: 8,
    })
    expect(screen.getByLabelText('Marker name for Verse')).toHaveValue('Verse')
    fireEvent.keyDown(screen.getByLabelText('Marker name for Verse'), { key: 'Escape' })

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 184,
      clientY: 8,
    })
    expect(screen.getByLabelText('Marker name for Marker 1')).toHaveValue('Marker 1')
    fireEvent.keyDown(screen.getByLabelText('Marker name for Marker 1'), { key: 'Escape' })

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })
    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 184,
      clientY: 8,
    })
    expect(screen.getByLabelText('Marker name for Verse')).toHaveValue('Verse')
  })

  it('undoes and redoes marker drags', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))
    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 184, clientY: 8 })
    fireEvent.mouseMove(canvas, { clientX: 239, clientY: 8 })
    fireEvent.mouseUp(canvas)

    fireEvent.doubleClick(canvas, { clientX: 230, clientY: 8 })
    expect(screen.getByLabelText('Marker name for Marker 1')).toHaveValue('Marker 1')
    fireEvent.keyDown(screen.getByLabelText('Marker name for Marker 1'), { key: 'Escape' })

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    fireEvent.doubleClick(canvas, { clientX: 184, clientY: 8 })
    expect(screen.getByLabelText('Marker name for Marker 1')).toHaveValue('Marker 1')
    fireEvent.keyDown(screen.getByLabelText('Marker name for Marker 1'), { key: 'Escape' })

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })
    fireEvent.doubleClick(canvas, { clientX: 230, clientY: 8 })
    expect(screen.getByLabelText('Marker name for Marker 1')).toHaveValue('Marker 1')
  })

  it('undoes and redoes a clip move', async () => {
    render(<App />)
    await createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 205, clientY: 140 })
    fireEvent.mouseMove(canvas, { clientX: 255, clientY: 140 })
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

  it('copies and pastes the selected clip without stacking overlapping MIDI clips', async () => {
    render(<App />)
    await createMidiClipWithNote()

    await saveProject()
    const originalClip = getFirstSavedClip()

    openEditMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Copy ⌘C' }))
    openEditMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Paste ⌘V' }))

    await saveProject()
    const clips = getSavedMidiClips()

    expect(clips).toHaveLength(1)
    expect(clips[0].id).not.toBe(originalClip.id)
    expect(clips[0].notes?.[0]?.id).not.toBe(originalClip.notes?.[0]?.id)
  })

  it('keeps the New MIDI Clip command visible after repeated overlapping creation', async () => {
    render(<App />)

    const getNewMidiClipButton = () => screen.getByRole('button', { name: 'New MIDI Clip' })

    fireEvent.click(getNewMidiClipButton())
    expect(getNewMidiClipButton()).toBeInTheDocument()

    fireEvent.click(getNewMidiClipButton())
    expect(getNewMidiClipButton()).toBeInTheDocument()

    fireEvent.click(getNewMidiClipButton())
    expect(getNewMidiClipButton()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    await waitFor(() => expect(document.querySelector('.piano-roll__grid')).toBeInTheDocument())
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: 64,
      clientY: 10,
    })

    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(1)
  })

  it('keeps the timeline toolbar visible after empty canvas and boundary clicks', () => {
    render(<App />)

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 340, clientY: 72 })
    fireEvent.mouseUp(canvas)

    expect(document.querySelector('.timeline__toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()

    fireEvent.mouseDown(canvas, { clientX: 181, clientY: 31 })
    fireEvent.mouseUp(canvas)

    expect(document.querySelector('.timeline__toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
  })

  it('cuts the selected clip and undo/redo restores and removes it', async () => {
    render(<App />)
    await createMidiClipWithNote()

    openEditMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Cut ⌘X' }))

    expect(screen.queryByDisplayValue('MIDI Clip')).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(1)

    fireEvent.keyDown(window, { key: 'Z', metaKey: true, shiftKey: true })
    expect(screen.queryByDisplayValue('MIDI Clip')).not.toBeInTheDocument()
  })

  it('selects all clips and pastes them as a group at the playhead', async () => {
    render(<App />)
    await createMidiClipWithNote()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    seekToBeat(5)
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    seekToBeat(0)

    fireEvent.keyDown(window, { key: 'a', metaKey: true })
    openEditMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Copy ⌘C' }))
    openEditMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Paste ⌘V' }))

    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(3)
  })

  it('supports clipboard keyboard shortcuts and ignores them inside editable fields', async () => {
    render(<App />)
    await createMidiClipWithNote()

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))
    const projectNameInput = screen.getByLabelText('Project name')
    fireEvent.keyDown(projectNameInput, { key: 'c', metaKey: true })
    fireEvent.keyDown(projectNameInput, { key: 'Escape' })
    openEditMenu()
    expect(screen.getByRole('button', { name: 'Paste ⌘V' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    fireEvent.keyDown(window, { key: 'c', metaKey: true })
    fireEvent.keyDown(window, { key: 'v', metaKey: true })

    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(1)
  })

  it('splits an audio clip at the playhead and preserves its audio reference', async () => {
    const importAudio = setupAudioImport()
    render(<App />)
    await importAudio('split.mp3')
    seekToBeat(1)

    fireEvent.keyDown(window, { key: 'e', metaKey: true })
    await saveProject()

    const audioClips = getLastSavedProject()
      .timeline.tracks.flatMap((track) => track.clips)
      .filter((clip) => (clip.type ?? 'audio') === 'audio' && clip.audioBufferId)

    expect(audioClips).toHaveLength(2)
    expect(audioClips[0].id).not.toBe(audioClips[1].id)
    expect(audioClips[0].audioBufferId).toBe(audioClips[1].audioBufferId)
    expect(audioClips[0].duration).toEqual({ bars: 1, beats: 1, sixteenths: 0 })
    expect(audioClips[1].startTime).toEqual({ bars: 1, beats: 1, sixteenths: 0 })
    expect(audioClips[1].duration).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
  })

  it('splits a MIDI clip and divides notes crossing the split point', async () => {
    render(<App />)
    await createMidiClipWithNote()
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '2' } })
    seekToBeat(1)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Split Clip ⌘E' }))
    await saveProject()

    const clips = getSavedMidiClips()

    expect(clips).toHaveLength(2)
    expect(clips[0].notes?.[0]).toMatchObject({ startBeat: 0, durationBeats: 1 })
    expect(clips[1].notes?.[0]).toMatchObject({ startBeat: 0, durationBeats: 1 })
    expect(clips[0].notes?.[0]?.id).not.toBe(clips[1].notes?.[0]?.id)
  })

  it('does not split when the playhead is outside the selected clip bounds', async () => {
    render(<App />)
    await createMidiClipWithNote()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('button', { name: 'Split Clip ⌘E' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.keyDown(window, { key: 'e', metaKey: true })
    await saveProject()

    expect(getSavedMidiClips()).toHaveLength(1)
  })

  it('undoes a clip split', async () => {
    render(<App />)
    await createMidiClipWithNote()
    seekToBeat(1)

    fireEvent.keyDown(window, { key: 'e', metaKey: true })
    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(2)

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    await saveProject()
    expect(getSavedMidiClips()).toHaveLength(1)
  })

  it('undoes MIDI note creation', async () => {
    render(<App />)
    await createMidiClipWithNote()

    expect(screen.getByText('1 notes')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByText('0 notes')).toBeInTheDocument()
    expect(screen.getByText('No notes yet. Click in the grid to add one.')).toBeInTheDocument()
  })

  it('undoes a velocity change', async () => {
    render(<App />)
    await createMidiClipWithNote()

    fireEvent.change(screen.getByLabelText('Velocity'), { target: { value: '72' } })
    expect(screen.getByTitle('Velocity 72')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'z', metaKey: true })

    expect(screen.getByTitle('Velocity 100')).toBeInTheDocument()
  })

  it('undoes MIDI note quantize', async () => {
    render(<App />)
    await createMidiClipWithNote()

    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '0.3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Quantize' }))
    await saveProject()

    expect(getFirstSavedClip().notes?.[0]).toMatchObject({
      startBeat: 0,
      pitch: 74,
      velocity: 100,
    })

    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    await saveProject()

    expect(getFirstSavedClip().notes?.[0]).toMatchObject({
      startBeat: 0.3,
      pitch: 74,
      velocity: 100,
    })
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

  const addNoteToSelectedMidiClip = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    await waitFor(() => expect(document.querySelector('.piano-roll__grid')).toBeInTheDocument())
    fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
      clientX: 64,
      clientY: 10,
    })
  }

  it('starts new projects with Audio, MIDI, and Drum tracks', async () => {
    render(<App />)

    expect(screen.getAllByText('Audio Track 1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('MIDI Track 1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Drum Track 1').length).toBeGreaterThan(0)

    await saveProject()
    const saved = getLastSavedProject()

    expect(saved.timeline.tracks).toHaveLength(3)
    expect(saved.timeline.tracks.map((track) => track.name)).toEqual([
      'Audio Track 1',
      'MIDI Track 1',
      'Drum Track 1',
    ])
    expect(saved.timeline.tracks.map((track) => track.type)).toEqual(['audio', 'midi', 'midi'])
    expect(saved.timeline.tracks[1].instrument?.kind).toBe('simple-synth')
    expect(saved.timeline.tracks[2].instrument?.kind).toBe('drumKit')
    expect(saved.mixerState.trackChannels).toHaveLength(3)
  })

  it('adds audio and MIDI tracks with clear type labels and reconciled mixer channels', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Audio Track' }))
    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    await addNoteToSelectedMidiClip()
    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))

    expect(screen.getAllByLabelText('Audio track').length).toBeGreaterThan(0)
    expect(screen.getAllByLabelText('MIDI track').length).toBeGreaterThan(0)

    await saveProject()
    const saved = getLastSavedProject()

    expect(saved.timeline.tracks.map((track) => track.type)).toEqual([
      'audio',
      'midi',
      'midi',
      'audio',
      'midi',
    ])
    expect(saved.timeline.tracks.map((track) => track.name)).toEqual([
      'Audio Track 1',
      'MIDI Track 1',
      'Drum Track 1',
      'Audio Track 2',
      'MIDI Track 2',
    ])
    expect(saved.timeline.tracks[1].instrument?.kind).toBe('simple-synth')
    expect(saved.timeline.tracks[2].instrument?.kind).toBe('drumKit')
    expect(saved.mixerState.trackChannels).toHaveLength(saved.timeline.tracks.length)
  })

  it('adds Drum Track as a Drum Kit MIDI track and opens Drum Editor', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Drum Track' }))

    expect(screen.getByRole('button', { name: 'Drum Editor' })).toHaveClass('workspace-tab--active')
    await waitFor(() =>
      expect(screen.getByText('Select a MIDI clip to edit notes')).toBeInTheDocument()
    )

    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    const drumKitMessage = screen.getByText('This track uses Drum Kit.')
    expect(drumKitMessage).toBeInTheDocument()
    expect(drumKitMessage).toHaveClass('piano-roll__empty')
    expect(screen.queryByText('Kit')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Drum Editor' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Piano Roll' })).toHaveClass('workspace-tab--active')

    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    expect(screen.getByText('This track uses Drum Kit.')).toBeInTheDocument()

    expect(screen.getAllByText('Drum Track 2').length).toBeGreaterThan(0)

    await saveProject()
    const saved = getLastSavedProject()
    const drumTrack = saved.timeline.tracks.find((track) => track.name === 'Drum Track 2')

    expect(drumTrack?.type).toBe('midi')
    expect(drumTrack?.instrument?.kind).toBe('drumKit')
  })

  it('adds a bus track before master and exposes send routing to it', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    await addNoteToSelectedMidiClip()

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Empty Bus' }))

    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')

    const mixerChannels = screen.getByLabelText('Mixer channels')
    const busName = within(mixerChannels)
      .getAllByText('Bus 1')
      .find((element) => element.closest('.master-strip__name'))
    const masterName = within(mixerChannels)
      .getAllByText('Master')
      .find((element) => element.closest('.master-strip__name'))
    expect(busName).toBeTruthy()
    expect(masterName).toBeTruthy()
    expect(
      busName!.compareDocumentPosition(masterName!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    const sendLevel = screen.getByRole('slider', { name: 'Audio Track 1 send to Bus 1' })
    mockHorizontalSliderRect(sendLevel)
    dispatchPointerLikeEvent(sendLevel, 'pointerdown', { clientX: 100, pointerId: 1 })
    dispatchPointerLikeEvent(sendLevel, 'pointerup', { clientX: 100, pointerId: 1 })

    await saveProject()
    const saved = getLastSavedProject()
    const bus = saved.mixerState.auxBusChannels.find((channel) => channel.name === 'Bus 1')
    expect(bus).toBeTruthy()
    expect(saved.mixerState.auxBusChannels[saved.mixerState.auxBusChannels.length - 1]?.name).toBe(
      'Bus 1'
    )
    expect(
      saved.mixerState.trackChannels[0].sends.find((send) => send.destinationChannelId === bus?.id)
        ?.level
    ).toBe(0.5)
  })

  it('adds musical bus templates with names and default inserts', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reverb Bus' }))

    const mixerChannels = screen.getByLabelText('Mixer channels')
    const reverbBusName = within(mixerChannels)
      .getAllByText('Reverb')
      .find((element) => element.closest('.master-strip__name'))
    expect(reverbBusName).toBeTruthy()
    expect(reverbBusName?.closest('.master-strip')).toHaveStyle({ '--bus-color': '#dbb8ff' })

    await saveProject()

    const saved = getLastSavedProject()
    const reverbBuses = saved.mixerState.auxBusChannels.filter(
      (channel) => channel.name === 'Reverb'
    )
    const templatedReverb = reverbBuses[reverbBuses.length - 1]

    expect(templatedReverb).toBeTruthy()
    expect(templatedReverb?.inserts[0]).toMatchObject({
      effectType: 'reverb',
      params: { decay: 1.5, wet: 0.5 },
    })
    expect(templatedReverb?.color).toBe('#dbb8ff')
    expect(
      saved.mixerState.trackChannels.every((channel) =>
        channel.sends.some((send) => send.destinationChannelId === templatedReverb?.id)
      )
    ).toBe(true)
  })

  it('manages buses from View > Bus Manager', () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Room Bus')
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Empty Bus' }))
    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delay Bus' }))
    const sendLevel = screen.getByRole('slider', { name: 'Audio Track 1 send to Bus 1' })
    mockHorizontalSliderRect(sendLevel)
    dispatchPointerLikeEvent(sendLevel, 'pointerdown', { clientX: 100, pointerId: 1 })
    dispatchPointerLikeEvent(sendLevel, 'pointerup', { clientX: 100, pointerId: 1 })

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bus Manager' }))

    const manager = screen.getByRole('dialog', { name: 'Bus Manager' })
    expect(within(manager).getByRole('table', { name: 'Buses' })).toHaveTextContent('Bus 1')
    expect(within(manager).getByRole('table', { name: 'Buses' })).toHaveTextContent('None')
    expect(within(manager).getByRole('table', { name: 'Buses' })).toHaveTextContent('Master')
    expect(within(manager).getByRole('table', { name: 'Buses' })).toHaveTextContent('1')

    fireEvent.click(within(manager).getByRole('button', { name: 'Rename bus: Bus 1' }))
    expect(promptSpy).toHaveBeenCalledWith('Rename bus', 'Bus 1')
    expect(within(manager).getByText('Room Bus')).toBeInTheDocument()

    fireEvent.click(within(manager).getByRole('button', { name: 'Duplicate bus: Room Bus' }))
    expect(within(manager).getByText('Room Bus Copy')).toBeInTheDocument()

    fireEvent.click(within(manager).getByRole('button', { name: 'Delete bus: Room Bus Copy' }))
    const deleteDialog = screen.getByRole('dialog', { name: 'Delete Bus' })
    expect(deleteDialog).toHaveTextContent('Bus Name')
    expect(deleteDialog).toHaveTextContent('Room Bus Copy')
    expect(deleteDialog).toHaveTextContent('Tracks Using Bus')
    expect(deleteDialog).toHaveTextContent('Audio Track 1')
    expect(deleteDialog).toHaveTextContent('Send Count')
    expect(deleteDialog).toHaveTextContent('3')
    expect(within(deleteDialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Delete Bus' })).not.toBeInTheDocument()
    expect(within(manager).getByText('Room Bus Copy')).toBeInTheDocument()

    fireEvent.click(within(manager).getByRole('button', { name: 'Delete bus: Room Bus Copy' }))
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete Bus' })).getByRole('button', {
        name: 'Delete Bus And Sends',
      })
    )
    expect(within(manager).queryByText('Room Bus Copy')).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    expect(within(manager).getByText('Room Bus Copy')).toBeInTheDocument()
    fireEvent.click(within(manager).getByRole('button', { name: 'Delete bus: Room Bus Copy' }))
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete Bus' })).getByRole('button', {
        name: 'Delete Bus And Sends',
      })
    )
    expect(within(manager).queryByText('Room Bus Copy')).not.toBeInTheDocument()

    fireEvent.click(within(manager).getByRole('button', { name: 'Delete bus: Room Bus' }))
    const reassignDialog = screen.getByRole('dialog', { name: 'Delete Bus' })
    fireEvent.change(within(reassignDialog).getByLabelText('Reassign sends target'), {
      target: { value: 'aux-bus-2' },
    })
    fireEvent.click(within(reassignDialog).getByRole('button', { name: 'Reassign Sends' }))

    expect(within(manager).queryByText('Room Bus')).not.toBeInTheDocument()
    expect(
      screen
        .getAllByLabelText('Audio Track 1 send to Delay')
        .some((slider) => slider.getAttribute('aria-valuenow') === '0.5')
    ).toBe(true)

    const delayJumpButtons = within(manager).getAllByRole('button', {
      name: 'Jump to bus strip: Delay',
    })
    fireEvent.click(delayJumpButtons[delayJumpButtons.length - 1])

    expect(screen.queryByRole('dialog', { name: 'Bus Manager' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mixer' })).toHaveClass('workspace-tab--active')
    const jumpedBusStripName = within(screen.getByLabelText('Mixer channels'))
      .getAllByText('Delay')
      .find((element) => element.closest('.master-strip__name'))
    expect(jumpedBusStripName?.closest('.master-strip')).toBeInTheDocument()
  })

  it('edits track inspector EQ and persists added device parameters', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    await addNoteToSelectedMidiClip()
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select track: MIDI Track 1' }))

    fireEvent.click(screen.getByRole('button', { name: 'EQ' }))
    fireEvent.change(screen.getByLabelText('EQ mid gain'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Add device'), { target: { value: 'delay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Expand Delay device' }))
    fireEvent.change(screen.getByLabelText('Delay time'), { target: { value: '0.5' } })
    fireEvent.change(screen.getByLabelText('Delay feedback'), { target: { value: '0.4' } })
    fireEvent.change(screen.getByLabelText('Delay mix'), { target: { value: '0.25' } })

    await saveProject()
    const saved = getLastSavedProject()
    const midiTrack = saved.timeline.tracks.find((track) => track.name === 'MIDI Track 1')
    const mixerChannel = saved.mixerState.trackChannels.find(
      (channel) => channel.trackId === midiTrack?.id
    )

    expect(midiTrack?.eqMid).toBe(4)
    expect(mixerChannel?.inserts[0]).toMatchObject({
      effectType: 'delay',
      params: {
        delayTime: 0.5,
        feedback: 0.4,
        wet: 0.25,
      },
    })
  })

  it('edits track inspector sends and keeps the mixer synchronized', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Empty Bus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    expect(screen.queryByRole('button', { name: 'Sends / Routing' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Routing' }))

    expect(screen.queryByLabelText('Routing graph')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Audio Track 1 output routing')).toHaveDisplayValue('Master')
    expect(screen.getByLabelText('Track sends')).toHaveTextContent('Bus 1')

    fireEvent.click(
      within(screen.getByLabelText('Track sends')).getByRole('button', { name: /Delay\s+0%/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete send to Delay' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add send' }))
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Send destinations' })).getByRole('button', {
        name: 'Delay',
      })
    )
    fireEvent.click(
      within(screen.getByLabelText('Track sends')).getByRole('button', { name: /Delay\s+0%/ })
    )
    fireEvent.change(screen.getByLabelText(/Send \d+ level/), { target: { value: '0.65' } })
    fireEvent.change(screen.getByLabelText(/Send \d+ mode/), { target: { value: 'pre' } })
    fireEvent.change(screen.getByLabelText('Audio Track 1 output routing'), {
      target: { value: 'aux-bus-1' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    const mixerChannels = screen.getByLabelText('Mixer channels')

    expect(within(mixerChannels).getByLabelText('Audio Track 1 send to Delay')).toHaveAttribute(
      'aria-valuenow',
      '0.65'
    )
    expect(
      within(mixerChannels).getByRole('button', {
        name: 'Audio Track 1 Delay pre send mode',
      })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(mixerChannels).getByLabelText('Audio Track 1 output routing')).toHaveValue(
      'aux-bus-1'
    )
  })

  it('edits sends from the timeline quick send popover without opening the mixer', async () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Quick sends for Audio Track 1' }))

    const popover = screen.getByRole('dialog', { name: 'Quick sends for Audio Track 1' })
    fireEvent.change(within(popover).getByLabelText('Quick send bus for Audio Track 1'), {
      target: { value: 'aux-reverb' },
    })
    const slider = within(popover).getByRole('slider', { name: 'Send level to Reverb' })
    Object.defineProperty(slider, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 100,
        right: 300,
        top: 0,
        bottom: 34,
        width: 200,
        height: 34,
        x: 100,
        y: 0,
        toJSON: () => {},
      }),
    })
    Object.defineProperty(slider, 'setPointerCapture', { configurable: true, value: vi.fn() })
    Object.defineProperty(slider, 'hasPointerCapture', {
      configurable: true,
      value: () => true,
    })
    Object.defineProperty(slider, 'releasePointerCapture', { configurable: true, value: vi.fn() })
    dispatchPointerLikeEvent(slider, 'pointerdown', { clientX: 190, pointerId: 1 })
    dispatchPointerLikeEvent(slider, 'pointerup', { clientX: 190, pointerId: 1 })
    fireEvent.click(within(popover).getByRole('button', { name: 'Pre' }))

    await saveProject()

    const saved = getLastSavedProject()
    const audioChannel = saved.mixerState.trackChannels.find(
      (channel) => channel.trackId === 'track-1'
    )
    const reverbSend = audioChannel?.sends.find(
      (send) => send.destinationChannelId === 'aux-reverb'
    )

    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(reverbSend).toMatchObject({
      level: 0.45,
      mode: 'pre',
    })
  })

  it('undoes track inspector device changes', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    fireEvent.change(screen.getByLabelText('Add device'), { target: { value: 'gain' } })
    expect(screen.getByRole('button', { name: 'Bypass Gain' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo ⌘Z' }))

    expect(screen.queryByRole('button', { name: 'Bypass Gain' })).not.toBeInTheDocument()
  })

  it('starts Pan automation collapsed and preserves a user expansion', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Show Automation' }))

    const panLaneToggle = screen.getAllByRole('button', { name: /Pan/ })[0]
    expect(panLaneToggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(panLaneToggle)
    expect(screen.getAllByRole('button', { name: /Pan/ })[0]).toHaveAttribute(
      'aria-expanded',
      'true'
    )

    fireEvent.click(screen.getByRole('button', { name: 'Hide Automation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show Automation' }))

    expect(screen.getAllByRole('button', { name: /Pan/ })[0]).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  it('undoes and redoes adding an automation parameter lane', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Select track: Audio Track 1' }))
    fireEvent.change(screen.getByLabelText('Add device'), { target: { value: 'filter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show Automation' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Add automation parameter for Audio Track 1' })
    )
    fireEvent.change(screen.getByLabelText('Search automation parameters for Audio Track 1'), {
      target: { value: 'cutoff' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Filter Cutoff automation for Audio Track 1' })
    )

    expect(screen.getByRole('button', { name: /Filter Cutoff/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo ⌘Z' }))
    expect(screen.queryByRole('button', { name: /Filter Cutoff/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Redo ⌘⇧Z' }))
    expect(screen.getByRole('button', { name: /Filter Cutoff/ })).toBeInTheDocument()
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
    await addNoteToSelectedMidiClip()

    await saveProject()
    const saved = getLastSavedProject()
    const midiTrack = saved.timeline.tracks.find(
      (track) => track.type === 'midi' && track.clips.length > 0
    )

    expect(midiTrack?.clips).toHaveLength(1)
    expect(midiTrack?.clips[0].type).toBe('midi')
  })

  it('keeps the New MIDI Clip command visible after blocked audio-track attempts', () => {
    render(<App />)

    fireEvent.click(document.querySelector('.timeline-track-controls__row')!)

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Timeline' })).toHaveClass('workspace-tab--active')
    expect(
      screen.getByText(
        'Selected track is an audio track. Use Track > Convert to MIDI Track, or add/select a MIDI track.'
      )
    ).toBeInTheDocument()
  })

  it('duplicates the selected track with new track and clip ids', async () => {
    render(<App />)

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    await addNoteToSelectedMidiClip()
    await saveProject()
    const beforeDuplicate = getLastSavedProject()
    const sourceTrack = beforeDuplicate.timeline.tracks.find(
      (track) => track.type === 'midi' && track.clips.length > 0
    )!
    const sourceClip = sourceTrack.clips[0]

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Track' }))
    await saveProject()
    const afterDuplicate = getLastSavedProject()
    const midiTracks = afterDuplicate.timeline.tracks.filter((track) => track.type === 'midi')
    const duplicate = midiTracks.find((track) => track.name === `${sourceTrack.name} Copy`)!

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
    await addNoteToSelectedMidiClip()

    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))

    expect(screen.getByRole('dialog', { name: 'Delete track?' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))
    openTrackMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Add MIDI Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))
    await addNoteToSelectedMidiClip()
    await saveProject()
    const saved = getLastSavedProject()

    expect(saved.timeline.tracks).toHaveLength(4)
    expect(saved.timeline.tracks.filter((track) => track.type === 'midi')).toHaveLength(3)
    expect(saved.mixerState.trackChannels).toHaveLength(saved.timeline.tracks.length)
  })

  it('selects the next remaining track after deleting the selected track', () => {
    render(<App />)

    fireEvent.click(document.querySelector('.timeline-track-controls__row')!)
    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Track' }))

    expect(
      screen.queryByRole('button', { name: 'Select track: Audio Track 1' })
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))

    expect(
      screen.queryByText(
        'Selected track is an audio track. Use Track > Convert to MIDI Track, or add/select a MIDI track.'
      )
    ).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('MIDI Clip')).toBeInTheDocument()
  })
})
