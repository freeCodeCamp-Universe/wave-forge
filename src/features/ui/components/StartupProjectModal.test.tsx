import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StartupProjectModal } from './StartupProjectModal'

describe('StartupProjectModal', () => {
  it('focuses the project name field and loops focus inside the modal', () => {
    render(
      <StartupProjectModal
        onCreateProject={vi.fn()}
        onOpenSavedProjects={vi.fn()}
        onOpenProjectFile={vi.fn()}
      />
    )

    const dialog = screen.getByRole('dialog', { name: 'Create project' })
    const projectNameInput = screen.getByLabelText('Project name')
    const openFromComputerButton = screen.getByRole('button', { name: /Open From Computer/i })

    expect(projectNameInput).toHaveFocus()

    openFromComputerButton.focus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(projectNameInput).toHaveFocus()

    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(openFromComputerButton).toHaveFocus()
  })

  it('describes the required project name error from the input', () => {
    const onCreateProject = vi.fn()
    render(<StartupProjectModal onCreateProject={onCreateProject} />)

    const projectNameInput = screen.getByLabelText('Project name')

    expect(projectNameInput).toHaveAccessibleDescription('Project name is required.')
    expect(projectNameInput).not.toHaveAttribute('aria-invalid')

    const projectNameForm = projectNameInput.closest('form')
    expect(projectNameForm).not.toBeNull()

    fireEvent.submit(projectNameForm as HTMLFormElement)

    expect(onCreateProject).not.toHaveBeenCalled()
    expect(projectNameInput).toHaveAttribute('aria-invalid', 'true')
    expect(projectNameInput).toHaveAccessibleDescription(
      'Project name is required. Name is required.'
    )
  })
})
