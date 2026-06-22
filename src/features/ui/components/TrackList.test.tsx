import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TrackControlButtons, TrackList, type TrackListItem } from './TrackList'

const createTrack = (overrides: Partial<TrackListItem> = {}): TrackListItem => ({
  id: 'track-1',
  name: 'Track 1',
  volume: 1,
  volumeDb: 0,
  pan: 0,
  muted: false,
  solo: false,
  isArmed: false,
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  inserts: [],
  sends: [],
  ...overrides,
})

describe('TrackControlButtons', () => {
  it('uses the shared R, M, and S handlers', () => {
    const onToggleArm = vi.fn()
    const onToggleMute = vi.fn()
    const onToggleSolo = vi.fn()
    const track = createTrack({ id: 'track-2', name: 'Track 2' })

    render(
      <TrackControlButtons
        track={track}
        onToggleArm={onToggleArm}
        onToggleMute={onToggleMute}
        onToggleSolo={onToggleSolo}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Arm track for recording: Track 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mute Track 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Solo Track 2' }))

    expect(onToggleArm).toHaveBeenCalledWith('track-2')
    expect(onToggleMute).toHaveBeenCalledWith('track-2')
    expect(onToggleSolo).toHaveBeenCalledWith('track-2')
  })

  it('reflects active arm, mute, and solo state from track props', () => {
    render(<TrackControlButtons track={createTrack({ isArmed: true, muted: true, solo: true })} />)

    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 1' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Mute Track 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Solo Track 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('shows recording arm controls for MIDI tracks', () => {
    render(<TrackControlButtons track={createTrack({ type: 'midi' })} />)

    expect(screen.getByLabelText('MIDI track')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 1' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mute Track 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solo Track 1' })).toBeInTheDocument()
  })

  it('keeps drum kit MIDI tracks labeled by type without a duplicate drum badge', () => {
    render(
      <TrackControlButtons
        track={createTrack({
          name: 'Drum Track 1',
          type: 'midi',
          instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
        })}
      />
    )

    expect(screen.getByLabelText('MIDI track')).toHaveTextContent('MIDI')
    expect(screen.queryByLabelText('DRUM track')).not.toBeInTheDocument()
  })

  it('uses collapse controls instead of recording arm controls for folder tracks', () => {
    const onToggleFolderCollapse = vi.fn()

    render(
      <TrackControlButtons
        track={createTrack({ type: 'folder', folderCollapsed: true })}
        onToggleFolderCollapse={onToggleFolderCollapse}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand folder: Track 1' }))

    expect(screen.getByLabelText('Folder track')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Arm track for recording: Track 1' })).toBeNull()
    expect(onToggleFolderCollapse).toHaveBeenCalledWith('track-1')
  })
})

describe('TrackList', () => {
  it('renders mixer controls from the same track state used by timeline controls', () => {
    const tracks = [
      createTrack({ id: 'track-1', name: 'Track 1', isArmed: true }),
      createTrack({ id: 'track-2', name: 'Track 2', type: 'midi', muted: true, solo: true }),
    ]

    render(<TrackList tracks={tracks} />)

    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 1' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 2' })
    ).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Mute Track 2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Solo Track 2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('does not render a special DRUM badge in the track list', () => {
    render(
      <TrackList
        tracks={[
          createTrack({
            name: 'Drum Track 1',
            type: 'midi',
            instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
          }),
        ]}
      />
    )

    expect(screen.getByText('Drum Track 1')).toBeInTheDocument()
    expect(screen.getAllByText('MIDI').length).toBeGreaterThan(0)
    expect(screen.queryByText('DRUM')).not.toBeInTheDocument()
  })

  it('shows output routing targets in mixer strip headers', () => {
    render(
      <TrackList
        tracks={[
          createTrack({
            outputChannelId: 'aux-drum',
            outputDestinations: [
              { id: 'master', name: 'Master', disabled: false },
              { id: 'aux-drum', name: 'Drum Bus', disabled: false, color: '#f1be32' },
            ],
          }),
        ]}
      />
    )

    const routeIndicator = screen.getByLabelText('Output: Drum Bus')

    expect(screen.getByText('Track 1').closest('.track-strip__name')).toHaveTextContent(
      '\u2192 Drum Bus'
    )
    expect(routeIndicator).toHaveStyle({ color: '#f1be32' })
  })

  it('highlights the selected mixer strip without changing track state controls', () => {
    render(
      <TrackList
        tracks={[
          createTrack({ id: 'track-1', name: 'Track 1', isArmed: true }),
          createTrack({ id: 'track-2', name: 'Track 2', muted: true }),
        ]}
        selectedTrackId="track-2"
      />
    )

    expect(screen.getByText('Track 2').closest('.track-strip')).toHaveClass('track-strip--selected')
    expect(screen.getByText('Track 1').closest('.track-strip')).not.toHaveClass(
      'track-strip--selected'
    )
    expect(screen.getByRole('button', { name: 'Mute Track 2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('shows send visualization when a hovered bus is receiving from a track', () => {
    render(
      <TrackList
        tracks={[createTrack({ id: 'track-1', name: 'Lead' })]}
        sendVisualizationByTrackId={{
          'track-1': { amount: 0.64, color: '#dbb8ff', label: 'Reverb' },
        }}
      />
    )

    const strip = screen.getByText('Lead').closest('.track-strip')

    expect(strip).toHaveClass('track-strip--send-highlight')
    expect(strip).toHaveStyle({ '--send-amount': '64%', '--send-color': '#dbb8ff' })
    expect(screen.getByLabelText('Lead send to Reverb: 64%')).toHaveTextContent('64%')
  })

  it('reports hovered tracks for send visualization', () => {
    const onTrackHover = vi.fn()

    render(
      <TrackList
        tracks={[createTrack({ id: 'track-1', name: 'Lead' })]}
        onTrackHover={onTrackHover}
      />
    )

    const strip = screen.getByText('Lead').closest('.track-strip')
    expect(strip).not.toBeNull()

    fireEvent.mouseEnter(strip as HTMLElement)
    fireEvent.mouseLeave(strip as HTMLElement)

    expect(onTrackHover).toHaveBeenNthCalledWith(1, 'track-1')
    expect(onTrackHover).toHaveBeenNthCalledWith(2, null)
  })

  it('shows when a track is frozen', () => {
    render(<TrackList tracks={[createTrack({ frozen: true })]} />)

    expect(screen.getByText('Frozen')).toBeInTheDocument()
  })

  it('opens mixer insert actions from a right-click menu', () => {
    const onToggleInsertEnabled = vi.fn()
    const onRemoveInsertEffect = vi.fn()
    const onAddInsertEffect = vi.fn()

    render(
      <TrackList
        tracks={[
          createTrack({
            inserts: [{ id: 'insert-1', effectType: 'delay', enabled: true, params: {} }],
          }),
        ]}
        onToggleInsertEnabled={onToggleInsertEnabled}
        onRemoveInsertEffect={onRemoveInsertEffect}
        onAddInsertEffect={onAddInsertEffect}
      />
    )

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Disable delay insert on Track 1' }))

    expect(screen.getByRole('menu', { name: 'Mixer insert context menu' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bypass' }))
    expect(onToggleInsertEnabled).toHaveBeenCalledWith('track-1', 'insert-1')

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Disable delay insert on Track 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onRemoveInsertEffect).toHaveBeenCalledWith('track-1', 'insert-1')

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Disable delay insert on Track 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'ReverbEffect' }))
    expect(onAddInsertEffect).toHaveBeenCalledWith('track-1', 'insert-1', 'reverb')
  })
})
