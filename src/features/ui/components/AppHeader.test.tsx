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

  it('wires View menu commands to handlers', () => {
    const onShowTimeline = vi.fn()
    const onShowMixer = vi.fn()
    const onShowPianoRoll = vi.fn()
    const onShowDrumEditor = vi.fn()
    const onShowMarkerManager = vi.fn()
    const onShowAssetManager = vi.fn()
    const onTimelineZoomIn = vi.fn()
    const onTimelineZoomOut = vi.fn()
    const onTimelineFitToWindow = vi.fn()

    render(
      <AppHeader
        onShowTimeline={onShowTimeline}
        onShowMixer={onShowMixer}
        onShowPianoRoll={onShowPianoRoll}
        onShowDrumEditor={onShowDrumEditor}
        onShowMarkerManager={onShowMarkerManager}
        onShowAssetManager={onShowAssetManager}
        onTimelineZoomIn={onTimelineZoomIn}
        onTimelineZoomOut={onTimelineZoomOut}
        onTimelineFitToWindow={onTimelineFitToWindow}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(onShowTimeline).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mixer' }))
    expect(onShowMixer).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Piano Roll' }))
    expect(onShowPianoRoll).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Drum Editor' }))
    expect(onShowDrumEditor).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Markers/ }))
    expect(onShowMarkerManager).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Project Assets' }))
    expect(onShowAssetManager).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Zoom In/ }))
    expect(onTimelineZoomIn).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Zoom Out/ }))
    expect(onTimelineZoomOut).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: /Fit to Window/ }))
    expect(onTimelineFitToWindow).toHaveBeenCalledTimes(1)
  })

  it('wires time selection edit commands to handlers', () => {
    const onLoopFromSelection = vi.fn()
    const onDuplicateSelection = vi.fn()
    const onDeleteTime = vi.fn()
    const onBounceSelection = vi.fn()

    render(
      <AppHeader
        canUseTimeSelection
        onLoopFromSelection={onLoopFromSelection}
        onDuplicateSelection={onDuplicateSelection}
        onDeleteTime={onDeleteTime}
        onBounceSelection={onBounceSelection}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Loop From Selection' }))
    expect(onLoopFromSelection).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Selection' }))
    expect(onDuplicateSelection).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Time' }))
    expect(onDeleteTime).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bounce Selection' }))
    expect(onBounceSelection).toHaveBeenCalledTimes(1)
  })

  it('wires Track > Add Drum Track to its handler', () => {
    const onAddDrumTrack = vi.fn()

    render(<AppHeader onAddDrumTrack={onAddDrumTrack} />)

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Drum Track' }))

    expect(onAddDrumTrack).toHaveBeenCalledTimes(1)
  })
})
