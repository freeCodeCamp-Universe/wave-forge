import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultProject } from './features/audio/types'
import App from './App'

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
