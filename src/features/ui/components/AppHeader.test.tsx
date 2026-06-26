import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  it('opens the first menu on click', () => {
    render(<AppHeader projectName="Session One" />)

    const fileMenu = screen.getByRole('button', { name: 'File' })

    expect(fileMenu).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(fileMenu)

    expect(fileMenu).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^New Project/ })).toBeInTheDocument()
  })

  it('switches menus on hover while menu mode is active', () => {
    render(<AppHeader projectName="Session One" />)

    const fileMenu = screen.getByRole('button', { name: 'File' })
    const editMenu = screen.getByRole('button', { name: 'Edit' })

    fireEvent.click(fileMenu)
    fireEvent.mouseEnter(editMenu)

    expect(fileMenu).toHaveAttribute('aria-expanded', 'false')
    expect(editMenu).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: /^New Project/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Undo/ })).toBeInTheDocument()
  })

  it('switches menus on pointer movement over another trigger while menu mode is active', async () => {
    render(<AppHeader projectName="Session One" />)

    const fileMenu = screen.getByRole('button', { name: 'File' })
    const viewMenu = screen.getByRole('button', { name: 'View' })

    vi.spyOn(viewMenu, 'getBoundingClientRect').mockReturnValue({
      x: 60,
      y: 8,
      width: 50,
      height: 30,
      top: 8,
      right: 110,
      bottom: 38,
      left: 60,
      toJSON: () => undefined,
    })

    fireEvent.click(fileMenu)
    await waitFor(() => expect(fileMenu).toHaveAttribute('aria-expanded', 'true'))
    fireEvent(document, new MouseEvent('pointermove', { clientX: 72, clientY: 18 }))

    await waitFor(() => expect(viewMenu).toHaveAttribute('aria-expanded', 'true'))
    expect(fileMenu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /^New Project/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
  })

  it('does not open a menu on hover when menu mode is inactive', () => {
    render(<AppHeader projectName="Session One" />)

    const viewMenu = screen.getByRole('button', { name: 'View' })

    fireEvent.mouseEnter(viewMenu)

    expect(viewMenu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Timeline' })).not.toBeInTheDocument()
  })

  it('closes open menus on Escape', () => {
    render(<AppHeader projectName="Session One" />)

    const fileMenu = screen.getByRole('button', { name: 'File' })

    fireEvent.click(fileMenu)
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(fileMenu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /^New Project/ })).not.toBeInTheDocument()
  })

  it('closes open menus on outside click', () => {
    render(<AppHeader projectName="Session One" />)

    const fileMenu = screen.getByRole('button', { name: 'File' })

    fireEvent.click(fileMenu)
    fireEvent.mouseDown(document.body)

    expect(fileMenu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /^New Project/ })).not.toBeInTheDocument()
  })

  it('renames Open Saved Project to Projects in the File menu', () => {
    const onOpenSavedProjects = vi.fn()
    render(<AppHeader projectName="Session One" onOpenSavedProjects={onOpenSavedProjects} />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Projects' }))

    expect(onOpenSavedProjects).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Open Saved Project' })).not.toBeInTheDocument()
  })

  it('labels the file open action as Open Project', () => {
    const onLoadProject = vi.fn()
    render(<AppHeader projectName="Session One" onLoadProject={onLoadProject} />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open Project… ⌘O' }))

    expect(onLoadProject).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
  })

  it('labels project export formats clearly in the File menu', () => {
    const onExportProjectFile = vi.fn()
    const onExportPortableProject = vi.fn()
    render(
      <AppHeader
        projectName="Session One"
        onExportProjectFile={onExportProjectFile}
        onExportPortableProject={onExportPortableProject}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    const jsonExport = screen.getByRole('button', { name: 'Export Project JSON' })
    const portableExport = screen.getByRole('button', {
      name: 'Export Portable Project Bundle',
    })

    expect(jsonExport.querySelector('svg')).toBeInTheDocument()
    expect(portableExport.querySelector('svg')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export Project File' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Export Portable Project' })
    ).not.toBeInTheDocument()

    fireEvent.click(jsonExport)
    expect(onExportProjectFile).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export Portable Project Bundle' }))
    expect(onExportPortableProject).toHaveBeenCalledTimes(1)
  })

  it('opens Project Assets from the File menu', () => {
    const onShowAssetManager = vi.fn()
    render(<AppHeader projectName="Session One" onShowAssetManager={onShowAssetManager} />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Project Assets' }))

    expect(onShowAssetManager).toHaveBeenCalledTimes(1)
  })

  it('shows Open Recent projects from the File menu', () => {
    const onOpenRecentProject = vi.fn()
    const onRefreshRecentProjects = vi.fn()
    render(
      <AppHeader
        projectName="Session One"
        recentProjects={[
          { id: 'browser:project-1', name: 'Browser Session', detail: 'Browser project' },
          { id: 'imported:project-2', name: 'Imported Session', detail: 'Project JSON' },
        ]}
        onOpenRecentProject={onOpenRecentProject}
        onRefreshRecentProjects={onRefreshRecentProjects}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    expect(onRefreshRecentProjects).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open Recent' }))
    expect(onRefreshRecentProjects).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Browser Session Browser project' }))

    expect(onOpenRecentProject).toHaveBeenCalledWith('browser:project-1')
  })

  it('disables Open Recent when no recent projects exist', () => {
    render(<AppHeader projectName="Session One" recentProjects={[]} />)

    fireEvent.click(screen.getByRole('button', { name: 'File' }))

    expect(screen.getByRole('button', { name: 'Open Recent' })).toBeDisabled()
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
    const onShowBusManager = vi.fn()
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
        onShowBusManager={onShowBusManager}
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
    fireEvent.click(screen.getByRole('button', { name: 'Bus Manager' }))
    expect(onShowBusManager).toHaveBeenCalledTimes(1)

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

  it('opens bus templates from Track > Add Bus Track', () => {
    const onAddBusTrack = vi.fn()

    render(<AppHeader onAddBusTrack={onAddBusTrack} />)

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))

    expect(screen.getByRole('button', { name: 'Empty Bus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reverb Bus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delay Bus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drum Bus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Parallel Compression Bus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vocal Bus' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Reverb Bus' }))

    expect(onAddBusTrack).toHaveBeenCalledWith('reverb')
  })

  it('opens bus presets from Track > Add Bus Track', () => {
    const onAddBusPreset = vi.fn()

    render(
      <AppHeader
        onAddBusTrack={vi.fn()}
        busPresets={[
          {
            id: 'factory-hall-reverb',
            name: 'Hall Reverb',
            outputChannelId: 'master',
            inserts: [],
          },
        ]}
        onAddBusPreset={onAddBusPreset}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Track' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Bus Track ›' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hall Reverb' }))

    expect(onAddBusPreset).toHaveBeenCalledWith('factory-hall-reverb')
  })
})
