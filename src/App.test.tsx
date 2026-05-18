import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

  const makeProjectDirty = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Arm track for recording: Track 1' })[0])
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
})
