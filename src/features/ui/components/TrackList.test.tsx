import { fireEvent, render, screen, within } from '@testing-library/react'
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
    expect(screen.getByLabelText('MIDI track')).toHaveTextContent('MIDI')
    expect(screen.queryByText('DRUM')).not.toBeInTheDocument()
  })

  it('renders folder mixer strips as containers with child count and collapse state', () => {
    const onToggleFolderCollapse = vi.fn()

    const { container } = render(
      <TrackList
        tracks={[
          createTrack({
            id: 'folder-1',
            name: 'Drums',
            type: 'folder',
            folderCollapsed: true,
            folderChildCount: 3,
            inserts: [{ id: 'insert-1', effectType: 'delay', enabled: true, params: {} }],
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.5,
                muted: false,
                mode: 'post',
              },
            ],
            outputChannelId: 'master',
            outputDestinations: [{ id: 'master', name: 'Master', disabled: false }],
          }),
        ]}
        onToggleFolderCollapse={onToggleFolderCollapse}
      />
    )

    const strip = screen.getByText('Drums').closest('.track-strip')

    expect(strip).toHaveClass('track-strip--folder')
    expect(strip).toHaveClass('track-strip--folder-collapsed')
    expect(screen.getByLabelText('Folder Drums: 3 tracks, collapsed')).toBeInTheDocument()
    expect(screen.getByLabelText('3 tracks')).toHaveTextContent('3tracks')
    expect(screen.getByText('Collapsed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand folder: Drums' })).toBeInTheDocument()

    expect(container.querySelector('.track-meter')).toBeNull()
    expect(screen.queryByLabelText('Drums pan')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Drums volume')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Expand Delay insert on Drums' })).toBeNull()
    expect(screen.queryByLabelText('Drums send to Reverb')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Drums output routing')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Drums low EQ')).not.toBeInTheDocument()
  })

  it('keeps output routing in the routing controls without duplicating it in the header', () => {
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

    const header = screen.getByText('Track 1').closest('.track-strip__name')
    const routeSelect = screen.getByLabelText('Track 1 output routing')

    expect(header).not.toHaveTextContent('\u2192 Drum Bus')
    expect(routeSelect).toHaveValue('aux-drum')
    expect(routeSelect).toHaveDisplayValue('Drum Bus')
    expect(routeSelect.closest('.mixer-routing-block')).not.toHaveTextContent('→ Drum Bus')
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

  it('navigates mixer strips with Tab and Shift+Tab and selects the focused strip with Enter', () => {
    const onSelectTrack = vi.fn()
    render(
      <TrackList
        tracks={[
          createTrack({ id: 'track-1', name: 'Track 1' }),
          createTrack({ id: 'track-2', name: 'Track 2' }),
          createTrack({ id: 'track-3', name: 'Track 3' }),
        ]}
        onSelectTrack={onSelectTrack}
      />
    )

    const firstStrip = screen.getByText('Track 1').closest('.track-strip') as HTMLElement
    const secondStrip = screen.getByText('Track 2').closest('.track-strip') as HTMLElement
    const thirdStrip = screen.getByText('Track 3').closest('.track-strip') as HTMLElement

    firstStrip.focus()
    fireEvent.keyDown(firstStrip, { key: 'Tab' })
    expect(secondStrip).toHaveFocus()

    fireEvent.keyDown(secondStrip, { key: 'Tab', shiftKey: true })
    expect(firstStrip).toHaveFocus()

    fireEvent.keyDown(firstStrip, { key: 'Tab', shiftKey: true })
    expect(thirdStrip).toHaveFocus()

    fireEvent.keyDown(thirdStrip, { key: 'Enter' })
    expect(onSelectTrack).toHaveBeenCalledWith('track-3')
  })

  it('moves through mixer strip controls with ArrowUp and ArrowDown', () => {
    render(<TrackList tracks={[createTrack({ id: 'track-1', name: 'Track 1' })]} />)

    const strip = screen.getByText('Track 1').closest('.track-strip') as HTMLElement
    const arm = screen.getByRole('button', { name: 'Arm track for recording: Track 1' })
    const mute = screen.getByRole('button', { name: 'Mute Track 1' })

    strip.focus()
    fireEvent.keyDown(strip, { key: 'ArrowDown' })
    expect(arm).toHaveFocus()

    fireEvent.keyDown(arm, { key: 'ArrowDown' })
    expect(mute).toHaveFocus()

    fireEvent.keyDown(mute, { key: 'ArrowUp' })
    expect(arm).toHaveFocus()
  })

  it('preserves slider arrow key behavior inside mixer strips', () => {
    const onVolumeChange = vi.fn()

    render(
      <TrackList
        tracks={[createTrack({ id: 'track-1', name: 'Track 1', volume: 0.5 })]}
        onVolumeChange={onVolumeChange}
      />
    )

    const fader = screen.getByRole('slider', { name: 'Track 1 volume' })

    fader.focus()
    fireEvent.keyDown(fader, { key: 'ArrowUp' })

    expect(fader).toHaveFocus()
    expect(onVolumeChange).toHaveBeenCalledWith('track-1', 0.51)
  })

  it('renders the mixer channel edge color from the track color', () => {
    render(<TrackList tracks={[createTrack({ color: '#acd157' })]} />)

    const strip = screen.getByText('Track 1').closest('.track-strip')
    const headerColor = screen
      .getByText('Track 1')
      .parentElement?.querySelector('.track-strip__color-bar')

    expect(strip).toHaveStyle({ '--track-color': '#acd157' })
    expect(headerColor).toHaveStyle({ backgroundColor: '#acd157' })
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
    expect(strip).toHaveClass('track-strip--send-source')
    expect(strip).toHaveAttribute('data-send-role', 'source')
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

  it('renders compact mixer strips with only core controls', () => {
    const { container } = render(
      <TrackList
        displayMode="compact"
        tracks={[
          createTrack({
            inserts: [{ id: 'insert-1', effectType: 'delay', enabled: true, params: {} }],
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.5,
                muted: false,
                mode: 'post',
              },
            ],
            outputChannelId: 'master',
            outputDestinations: [{ id: 'master', name: 'Master', disabled: false }],
          }),
        ]}
      />
    )

    expect(screen.getByText('Track 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Track 1 pan')).toBeInTheDocument()
    expect(
      container.querySelector('.track-strip--compact .track-pan-control--compact')
    ).not.toBeNull()
    expect(container.querySelector('.track-strip--compact .track-pan-control__value')).toBeNull()
    expect(screen.getByLabelText('Track 1 volume')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 1' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mute Track 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solo Track 1' })).toBeInTheDocument()

    const bodySections = Array.from(
      container.querySelector('.track-strip__body')?.children ?? []
    ).map((element) => element.className)

    expect(bodySections[0]).toContain('track-strip__section--utilities')
    expect(bodySections[1]).toContain('track-strip__section--meter')
    expect(bodySections[2]).toContain('track-strip__section--fader')
    expect(bodySections[3]).toContain('track-strip__section--pan')
    expect(
      container.querySelector('.track-strip--compact .track-strip__section--fader')
    ).not.toBeNull()
    expect(
      container.querySelector('.track-strip--compact .track-strip__section--fader .mixer-fader')
    ).not.toBeNull()

    expect(screen.queryByRole('button', { name: 'Expand Delay insert on Track 1' })).toBeNull()
    expect(screen.queryByLabelText('Track 1 send to Reverb')).toBeNull()
    expect(screen.queryByLabelText('Track 1 output routing')).toBeNull()
    expect(screen.queryByLabelText('Track 1 low EQ')).toBeNull()
  })

  it('updates volume from the mixer fader without selecting the strip', () => {
    const onVolumeChange = vi.fn()
    const onSelectTrack = vi.fn()
    const onContinuousChangeStart = vi.fn()
    const onContinuousChangeEnd = vi.fn()

    render(
      <TrackList
        tracks={[createTrack({ volume: 0.5, volumeDb: -6.02 })]}
        onVolumeChange={onVolumeChange}
        onSelectTrack={onSelectTrack}
        onContinuousChangeStart={onContinuousChangeStart}
        onContinuousChangeEnd={onContinuousChangeEnd}
      />
    )

    const fader = screen.getByRole('slider', { name: 'Track 1 volume' })
    vi.spyOn(fader, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 64,
      bottom: 100,
      width: 64,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    expect(fader).toHaveAttribute('aria-valuetext', '-6.0 dB')

    fireEvent(fader, new MouseEvent('pointerdown', { bubbles: true, clientY: 25 }))
    fireEvent(fader, new MouseEvent('pointerup', { bubbles: true }))
    fireEvent.click(fader)

    expect(onVolumeChange).toHaveBeenCalledWith('track-1', 0.75)
    expect(onContinuousChangeStart).toHaveBeenCalledTimes(1)
    expect(onContinuousChangeEnd).toHaveBeenCalledTimes(1)
    expect(onSelectTrack).not.toHaveBeenCalled()
  })

  it('updates pan from the custom pan control without selecting the strip', () => {
    const onPanChange = vi.fn()
    const onSelectTrack = vi.fn()
    const onContinuousChangeStart = vi.fn()
    const onContinuousChangeEnd = vi.fn()

    render(
      <TrackList
        tracks={[createTrack()]}
        onPanChange={onPanChange}
        onSelectTrack={onSelectTrack}
        onContinuousChangeStart={onContinuousChangeStart}
        onContinuousChangeEnd={onContinuousChangeEnd}
      />
    )

    const pan = screen.getByRole('slider', { name: 'Track 1 pan' })
    vi.spyOn(pan, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(pan, 'setPointerCapture', { configurable: true, value: vi.fn() })
    Object.defineProperty(pan, 'releasePointerCapture', { configurable: true, value: vi.fn() })

    expect(pan).toHaveAttribute('aria-valuetext', 'Center')

    fireEvent(pan, new MouseEvent('pointerdown', { bubbles: true, clientX: 75 }))
    fireEvent(pan, new MouseEvent('pointerup', { bubbles: true }))
    fireEvent.click(pan)

    expect(onPanChange).toHaveBeenCalledWith('track-1', 0.5)
    expect(onContinuousChangeStart).toHaveBeenCalledTimes(1)
    expect(onContinuousChangeEnd).toHaveBeenCalledTimes(1)
    expect(onSelectTrack).not.toHaveBeenCalled()
  })

  it('shows a compact pan value below the control in expanded mixer strips', () => {
    const { container, rerender } = render(<TrackList tracks={[createTrack({ pan: -0.4 })]} />)

    expect(container.querySelector('.track-pan-control__balance')).toBeNull()
    expect(container.querySelector('.track-pan-control__value')).toHaveTextContent('L40')

    rerender(<TrackList tracks={[createTrack({ pan: 0 })]} />)
    expect(container.querySelector('.track-pan-control__value')).toHaveTextContent('Center')

    rerender(<TrackList tracks={[createTrack({ pan: 0.22 })]} />)
    expect(container.querySelector('.track-pan-control__value')).toHaveTextContent('R22')
  })

  it('updates send levels from the custom mixer send control', () => {
    const onSendLevelChange = vi.fn()

    render(
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.2,
                muted: false,
                mode: 'post',
              },
            ],
          }),
        ]}
        onSendLevelChange={onSendLevelChange}
      />
    )

    const sendLevel = screen.getByRole('slider', { name: 'Track 1 send to Reverb' })
    vi.spyOn(sendLevel, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(sendLevel, 'setPointerCapture', { configurable: true, value: vi.fn() })
    Object.defineProperty(sendLevel, 'releasePointerCapture', {
      configurable: true,
      value: vi.fn(),
    })

    expect(sendLevel).toHaveAttribute('aria-valuetext', '20%')

    fireEvent(sendLevel, new MouseEvent('pointerdown', { bubbles: true, clientX: 75 }))
    fireEvent(sendLevel, new MouseEvent('pointerup', { bubbles: true }))

    expect(onSendLevelChange).toHaveBeenCalledWith('track-1', 'send-1', 0.75)
  })

  it('keeps the displayed send amount in sync while dragging', () => {
    let sendLevelValue = 0.35
    const onSendLevelChange = vi.fn((_trackId: string, _sendId: string, level: number) => {
      sendLevelValue = level
    })

    const renderTrackList = () => (
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: sendLevelValue,
                muted: false,
                mode: 'post',
              },
            ],
          }),
        ]}
        onSendLevelChange={onSendLevelChange}
      />
    )

    const { container, rerender } = render(renderTrackList())
    const sendLevel = screen.getByRole('slider', { name: 'Track 1 send to Reverb' })
    vi.spyOn(sendLevel, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(sendLevel, 'setPointerCapture', { configurable: true, value: vi.fn() })

    expect(container.querySelector('.mixer-send__value')).toHaveTextContent('35%')

    fireEvent(sendLevel, new MouseEvent('pointerdown', { bubbles: true, clientX: 18 }))
    rerender(renderTrackList())

    expect(container.querySelector('.mixer-send__value')).toHaveTextContent('18%')
  })

  it('lays out mixer sends as compact cards with destination, value, level, and mode rows', () => {
    const { container } = render(
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                destinationColor: '#dbb8ff',
                level: 0.42,
                muted: false,
                mode: 'pre',
              },
            ],
          }),
        ]}
      />
    )

    const send = container.querySelector('.mixer-send')

    expect(send?.querySelector('.mixer-send__destination')).toHaveTextContent('Reverb')
    expect(send?.querySelector('.mixer-send__destination')).toHaveStyle({
      '--send-destination-color': '#dbb8ff',
    })
    expect(send?.querySelector('.mixer-send__destination-chip')).not.toBeNull()
    expect(send?.querySelector('.mixer-send__value')).toHaveTextContent('42%')
    expect(send?.querySelector('.mixer-send__flow')).toBeNull()
    expect(
      within(send as HTMLElement).getByRole('slider', { name: 'Track 1 send to Reverb' })
    ).toBeInTheDocument()
    expect(
      within(send as HTMLElement).getByRole('button', {
        name: 'Track 1 Reverb pre send mode',
      })
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('updates send mode from the segmented mixer send control', () => {
    const onSendModeChange = vi.fn()

    render(
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.42,
                muted: false,
                mode: 'post',
              },
            ],
          }),
        ]}
        onSendModeChange={onSendModeChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Track 1 Reverb pre send mode' }))

    expect(onSendModeChange).toHaveBeenCalledWith('track-1', 'send-1', 'pre')
  })

  it('supports keyboard control for the PRE/POST mixer send segment', () => {
    const onSendModeChange = vi.fn()
    const renderTrackList = (mode: 'pre' | 'post') => (
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.42,
                muted: false,
                mode,
              },
            ],
          }),
        ]}
        onSendModeChange={onSendModeChange}
      />
    )

    const { rerender } = render(renderTrackList('post'))

    let preMode = screen.getByRole('button', { name: 'Track 1 Reverb pre send mode' })
    let postMode = screen.getByRole('button', { name: 'Track 1 Reverb post send mode' })

    fireEvent.keyDown(postMode, { key: 'ArrowLeft' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'pre')
    expect(preMode).toHaveFocus()

    fireEvent.keyDown(preMode, { key: 'ArrowRight' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'post')
    expect(postMode).toHaveFocus()

    fireEvent.keyDown(postMode, { key: ' ' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'pre')

    fireEvent.keyDown(preMode, { key: 'Enter' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'pre')

    rerender(renderTrackList('pre'))

    preMode = screen.getByRole('button', { name: 'Track 1 Reverb pre send mode' })
    postMode = screen.getByRole('button', { name: 'Track 1 Reverb post send mode' })

    fireEvent.keyDown(preMode, { key: 'Spacebar' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'post')

    fireEvent.keyDown(postMode, { key: 'Enter' })
    expect(onSendModeChange).toHaveBeenLastCalledWith('track-1', 'send-1', 'post')
  })

  it('marks the selected mixer send mode as active for both PRE and POST', () => {
    const renderTrackList = (mode: 'pre' | 'post') => (
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.42,
                muted: false,
                mode,
              },
            ],
          }),
        ]}
      />
    )

    const { rerender } = render(renderTrackList('pre'))

    let preMode = screen.getByRole('button', { name: 'Track 1 Reverb pre send mode' })
    let postMode = screen.getByRole('button', { name: 'Track 1 Reverb post send mode' })

    expect(preMode).toHaveAttribute('aria-pressed', 'true')
    expect(preMode).toHaveClass('mixer-send__mode-option--active')
    expect(postMode).toHaveAttribute('aria-pressed', 'false')
    expect(postMode).not.toHaveClass('mixer-send__mode-option--active')

    rerender(renderTrackList('post'))

    preMode = screen.getByRole('button', { name: 'Track 1 Reverb pre send mode' })
    postMode = screen.getByRole('button', { name: 'Track 1 Reverb post send mode' })

    expect(postMode).toHaveAttribute('aria-pressed', 'true')
    expect(postMode).toHaveClass('mixer-send__mode-option--active')
    expect(preMode).toHaveAttribute('aria-pressed', 'false')
    expect(preMode).not.toHaveClass('mixer-send__mode-option--active')
  })

  it('supports fine send dragging, keyboard adjustment, and double-click reset', () => {
    const onSendLevelChange = vi.fn()

    const { rerender } = render(
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.4,
                muted: false,
                mode: 'post',
              },
            ],
          }),
        ]}
        onSendLevelChange={onSendLevelChange}
      />
    )

    const sendLevel = screen.getByRole('slider', { name: 'Track 1 send to Reverb' })
    vi.spyOn(sendLevel, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(sendLevel, 'setPointerCapture', { configurable: true, value: vi.fn() })

    fireEvent(
      sendLevel,
      new MouseEvent('pointerdown', { bubbles: true, clientX: 50, altKey: true })
    )
    fireEvent(
      sendLevel,
      new MouseEvent('pointermove', { bubbles: true, clientX: 70, altKey: true })
    )

    expect(onSendLevelChange).toHaveBeenLastCalledWith('track-1', 'send-1', 0.47)

    rerender(
      <TrackList
        tracks={[
          createTrack({
            sends: [
              {
                id: 'send-1',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                level: 0.5,
                muted: false,
                mode: 'post',
              },
            ],
          }),
        ]}
        onSendLevelChange={onSendLevelChange}
      />
    )

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 send to Reverb' }), {
      key: 'ArrowRight',
    })
    expect(onSendLevelChange).toHaveBeenLastCalledWith('track-1', 'send-1', 0.55)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 send to Reverb' }), {
      key: 'ArrowLeft',
      shiftKey: true,
    })
    expect(onSendLevelChange).toHaveBeenLastCalledWith('track-1', 'send-1', 0.4)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 send to Reverb' }), {
      key: 'ArrowLeft',
      altKey: true,
    })
    expect(onSendLevelChange).toHaveBeenLastCalledWith('track-1', 'send-1', 0.49)

    fireEvent.doubleClick(screen.getByRole('slider', { name: 'Track 1 send to Reverb' }))
    expect(onSendLevelChange).toHaveBeenLastCalledWith('track-1', 'send-1', 0)
  })

  it('supports fine pan dragging, keyboard commands, and double-click center reset', () => {
    const onPanChange = vi.fn()

    const { rerender } = render(
      <TrackList tracks={[createTrack({ pan: 0.4 })]} onPanChange={onPanChange} />
    )

    const pan = screen.getByRole('slider', { name: 'Track 1 pan' })
    vi.spyOn(pan, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(pan, 'setPointerCapture', { configurable: true, value: vi.fn() })

    fireEvent(pan, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, altKey: true }))
    fireEvent(pan, new MouseEvent('pointermove', { bubbles: true, clientX: 70, altKey: true }))

    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0.5)

    rerender(<TrackList tracks={[createTrack({ pan: 0 })]} onPanChange={onPanChange} />)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 pan' }), { key: 'ArrowRight' })
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0.05)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 pan' }), {
      key: 'ArrowRight',
      shiftKey: true,
    })
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0.1)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 pan' }), {
      key: 'ArrowLeft',
      altKey: true,
    })
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', -0.01)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 pan' }), { key: 'End' })
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 1)

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Track 1 pan' }), { key: 'Home' })
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', -1)

    fireEvent.doubleClick(screen.getByRole('slider', { name: 'Track 1 pan' }))
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0)
  })

  it('snaps pan drags to center and resists movement near the detent', () => {
    const onPanChange = vi.fn()

    render(<TrackList tracks={[createTrack()]} onPanChange={onPanChange} />)

    const pan = screen.getByRole('slider', { name: 'Track 1 pan' })
    vi.spyOn(pan, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      right: 100,
      bottom: 24,
      width: 100,
      height: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    Object.defineProperty(pan, 'setPointerCapture', { configurable: true, value: vi.fn() })

    fireEvent(pan, new MouseEvent('pointerdown', { bubbles: true, clientX: 52 }))
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0)

    fireEvent(pan, new MouseEvent('pointermove', { bubbles: true, clientX: 55 }))
    expect(onPanChange).toHaveBeenLastCalledWith('track-1', 0.08)
  })

  it('keeps expanded mixer EQ controls collapsed until opened', () => {
    render(<TrackList tracks={[createTrack()]} />)

    const eqSummary = screen.getByText('EQ')
    const eqDetails = eqSummary.closest('details')

    expect(eqDetails).not.toHaveAttribute('open')
    expect(screen.getByLabelText('Track 1 low EQ')).not.toBeVisible()
    expect(screen.getByLabelText('Track 1 mid EQ')).not.toBeVisible()
    expect(screen.getByLabelText('Track 1 high EQ')).not.toBeVisible()

    fireEvent.click(eqSummary)

    expect(eqDetails).toHaveAttribute('open')
    expect(screen.getByLabelText('Track 1 low EQ')).toBeVisible()
    expect(screen.getByLabelText('Track 1 mid EQ')).toBeVisible()
    expect(screen.getByLabelText('Track 1 high EQ')).toBeVisible()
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

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Expand Delay insert on Track 1' }))

    expect(screen.getByRole('menu', { name: 'Mixer insert context menu' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bypass' }))
    expect(onToggleInsertEnabled).toHaveBeenCalledWith('track-1', 'insert-1')

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Expand Delay insert on Track 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onRemoveInsertEffect).toHaveBeenCalledWith('track-1', 'insert-1')

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Expand Delay insert on Track 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'ReverbEffect' }))
    expect(onAddInsertEffect).toHaveBeenCalledWith('track-1', 'insert-1', 'reverb')
  })

  it('shows compact insert labels and expands insert controls on click', () => {
    const onInsertParamsChange = vi.fn()

    render(
      <TrackList
        tracks={[
          createTrack({
            inserts: [
              {
                id: 'insert-eq',
                effectType: 'filter',
                enabled: true,
                params: { filterType: 'lowpass', cutoff: 1200, resonance: 1 },
              },
              {
                id: 'insert-comp',
                effectType: 'compressor',
                enabled: true,
                params: { threshold: -24, ratio: 4 },
              },
              {
                id: 'insert-delay',
                effectType: 'delay',
                enabled: true,
                params: { delayTime: 0.25, feedback: 0.3, wet: 0.5 },
              },
            ],
          }),
        ]}
        onInsertParamsChange={onInsertParamsChange}
      />
    )

    expect(screen.getByRole('button', { name: 'Expand EQ insert on Track 1' })).toHaveTextContent(
      'EQ'
    )
    expect(screen.getByRole('button', { name: 'Expand Comp insert on Track 1' })).toHaveTextContent(
      'Comp'
    )
    expect(
      screen.getByRole('button', { name: 'Expand Delay insert on Track 1' })
    ).toHaveTextContent('Delay')
    expect(screen.queryByLabelText('Delay feedback')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Expand Delay insert on Track 1' }))

    expect(screen.getByLabelText('Delay time')).toBeInTheDocument()
    expect(screen.getByLabelText('Delay feedback')).toBeInTheDocument()
    expect(screen.getByLabelText('Delay mix')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Delay feedback'), { target: { value: '0.4' } })

    expect(onInsertParamsChange).toHaveBeenCalledWith('track-1', 'insert-delay', {
      feedback: 0.4,
    })
  })
})
