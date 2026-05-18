import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppHeader } from './AppHeader'

describe('AppHeader', () => {
  it('shows the current project name', () => {
    render(<AppHeader projectName="Session One" />)

    expect(screen.getByText('Session One')).toBeInTheDocument()
  })

  it('marks the project name when there are unsaved changes', () => {
    render(<AppHeader projectName="Session One" isDirty />)

    expect(screen.getByText('Session One *')).toBeInTheDocument()
  })

  it('enters rename mode on double click', () => {
    render(<AppHeader projectName="Session One" />)

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))

    expect(screen.getByLabelText('Project name')).toHaveValue('Session One')
  })

  it('opens rename mode from the File menu', () => {
    render(<AppHeader projectName="Session One" />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rename Project…' }))

    expect(screen.getByLabelText('Project name')).toHaveValue('Session One')
  })

  it('commits rename on Enter', () => {
    const onProjectNameChange = vi.fn()
    render(<AppHeader projectName="Session One" onProjectNameChange={onProjectNameChange} />)
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Session Two' } })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Enter' })

    expect(onProjectNameChange).toHaveBeenCalledWith('Session Two')
  })

  it('cancels rename on Escape', () => {
    const onProjectNameChange = vi.fn()
    render(<AppHeader projectName="Session One" onProjectNameChange={onProjectNameChange} />)
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Session Two' } })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Escape' })

    expect(onProjectNameChange).not.toHaveBeenCalled()
    expect(screen.getByText('Session One')).toBeInTheDocument()
  })

  it('commits rename on blur', () => {
    const onProjectNameChange = vi.fn()
    render(<AppHeader projectName="Session One" onProjectNameChange={onProjectNameChange} />)
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Session Three' } })
    fireEvent.blur(screen.getByLabelText('Project name'))

    expect(onProjectNameChange).toHaveBeenCalledWith('Session Three')
  })

  it('falls back safely for empty names', () => {
    const onProjectNameChange = vi.fn()
    render(<AppHeader projectName="Session One" onProjectNameChange={onProjectNameChange} />)
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Rename project' }))

    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: '   ' } })
    fireEvent.keyDown(screen.getByLabelText('Project name'), { key: 'Enter' })

    expect(onProjectNameChange).toHaveBeenCalledWith('Untitled Project')
  })
})
