import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

import App from './App'

describe('App file menu save with playable project content', () => {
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
