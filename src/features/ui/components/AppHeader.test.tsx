import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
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
})
