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

  it('shows a DRUM badge for drum kit MIDI tracks', () => {
    render(
      <TrackControlButtons
        track={createTrack({
          type: 'midi',
          instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
        })}
      />
    )

    expect(screen.getByLabelText('DRUM track')).toHaveTextContent('DRUM')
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

  it('labels drum kit tracks as DRUM in the track list', () => {
    render(
      <TrackList
        tracks={[
          createTrack({
            type: 'midi',
            instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
          }),
        ]}
      />
    )

    expect(screen.getAllByText('DRUM').length).toBeGreaterThan(0)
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
