import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MixerWorkspace from './MixerWorkspace'
import type { MixerState } from '../../mixer/types'
import type { Track } from '../../timeline/types'

const canvasContext = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  createLinearGradient: vi.fn(() => ({
    addColorStop: vi.fn(),
  })),
}

const createTrack = (overrides: Partial<Track> = {}): Track => ({
  id: 'track-1',
  name: 'Lead',
  volume: 1,
  pan: 0,
  muted: false,
  solo: false,
  isArmed: false,
  clips: [],
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  ...overrides,
})

const createMixerState = (): MixerState => ({
  trackChannels: [
    {
      id: 'channel-track-1',
      trackId: 'track-1',
      name: 'Lead',
      color: '#99c9ff',
      volumeDb: 0,
      pan: 0,
      muted: false,
      soloed: false,
      armed: false,
      outputChannelId: 'master',
      inputLevel: 0,
      outputLevel: 0,
      inserts: [],
      sends: [
        {
          id: 'send-1',
          destinationChannelId: 'aux-reverb',
          level: 0.5,
          muted: false,
          mode: 'post',
        },
      ],
    },
    {
      id: 'channel-track-2',
      trackId: 'track-2',
      name: 'Drum Kit',
      color: '#f1be32',
      volumeDb: 0,
      pan: 0,
      muted: false,
      soloed: false,
      armed: false,
      outputChannelId: 'master',
      inputLevel: 0,
      outputLevel: 0,
      inserts: [],
      sends: [],
    },
  ],
  auxBusChannels: [
    {
      id: 'aux-reverb',
      name: 'Reverb',
      color: '#dbb8ff',
      outputChannelId: 'master',
      volumeDb: 0,
      muted: false,
      soloed: false,
      outputLevel: 0,
      inserts: [],
    },
  ],
  masterChannel: {
    id: 'master',
    name: 'Master',
    volumeDb: 0,
    muted: false,
    outputLevel: 0,
    inserts: [],
  },
})

const defaultHandlers = {
  onSelectTrack: vi.fn(),
  onToggleMute: vi.fn(),
  onToggleSolo: vi.fn(),
  onToggleArm: vi.fn(),
  onVolumeChange: vi.fn(),
  onPanChange: vi.fn(),
  onEqLowChange: vi.fn(),
  onEqMidChange: vi.fn(),
  onEqHighChange: vi.fn(),
  onToggleInsertEnabled: vi.fn(),
  onAddInsertEffect: vi.fn(),
  onInsertParamsChange: vi.fn(),
  onRemoveInsertEffect: vi.fn(),
  onSendLevelChange: vi.fn(),
  onSendModeChange: vi.fn(),
  onCreateSend: vi.fn(),
  onChannelOutputChange: vi.fn(),
  getOutputDestinations: vi.fn(() => [
    { id: 'master', name: 'Master', disabled: false },
    { id: 'aux-reverb', name: 'Reverb', disabled: false, color: '#dbb8ff' },
  ]),
  onAuxVolumeChange: vi.fn(),
  onToggleAuxMute: vi.fn(),
  onToggleAuxSolo: vi.fn(),
  onToggleAuxInsertEnabled: vi.fn(),
  onAddAuxInsertEffect: vi.fn(),
  onAuxInsertParamsChange: vi.fn(),
  onRemoveAuxInsertEffect: vi.fn(),
  onMasterVolumeChange: vi.fn(),
  onToggleMasterInsertEnabled: vi.fn(),
  onAddMasterInsertEffect: vi.fn(),
  onMasterInsertParamsChange: vi.fn(),
  onRemoveMasterInsertEffect: vi.fn(),
}

describe('MixerWorkspace send visualization', () => {
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext
  let originalRequestAnimationFrame: typeof window.requestAnimationFrame
  let originalCancelAnimationFrame: typeof window.cancelAnimationFrame

  beforeEach(() => {
    originalGetContext = HTMLCanvasElement.prototype.getContext
    originalRequestAnimationFrame = window.requestAnimationFrame
    originalCancelAnimationFrame = window.cancelAnimationFrame

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      canvasContext as unknown as CanvasRenderingContext2D
    )
    window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    window.cancelAnimationFrame = vi.fn()
  })

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext
    window.requestAnimationFrame = originalRequestAnimationFrame
    window.cancelAnimationFrame = originalCancelAnimationFrame
    vi.restoreAllMocks()
  })

  it('highlights source tracks when hovering a bus and destination buses when hovering a track', () => {
    const { container } = render(
      <MixerWorkspace
        tracks={[createTrack()]}
        mixerState={createMixerState()}
        engine={null}
        isPlaying={false}
        isActive
        selectedTrackId={null}
        masterVolume={1}
        {...defaultHandlers}
      />
    )

    const trackStrip = screen.getByText('Lead').closest('.track-strip')
    const busStrip = container.querySelector('[data-bus-id="aux-reverb"]')

    expect(trackStrip).not.toBeNull()
    expect(busStrip).not.toBeNull()

    fireEvent.mouseEnter(busStrip as HTMLElement)

    expect(trackStrip).toHaveClass('track-strip--send-source')
    expect(trackStrip).toHaveStyle({ '--send-amount': '50%', '--send-color': '#dbb8ff' })

    fireEvent.mouseLeave(busStrip as HTMLElement)
    fireEvent.mouseEnter(trackStrip as HTMLElement)

    expect(busStrip).toHaveClass('master-strip--send-destination')
    expect(busStrip).toHaveStyle({ '--send-amount': '50%', '--send-color': '#dbb8ff' })
  })

  it('filters track strips by search while keeping buses and master visible', () => {
    const { container } = render(
      <MixerWorkspace
        tracks={[createTrack(), createTrack({ id: 'track-2', name: 'Drum Kit' })]}
        mixerState={createMixerState()}
        engine={null}
        isPlaying={false}
        isActive
        selectedTrackId={null}
        masterVolume={1}
        {...defaultHandlers}
      />
    )

    fireEvent.change(screen.getByLabelText('Search mixer tracks'), {
      target: { value: 'lead' },
    })

    expect(screen.getByText('Lead')).toBeInTheDocument()
    expect(container.querySelector('.track-strip__name-match')).toHaveTextContent('Lead')
    expect(screen.queryByText('Drum Kit')).not.toBeInTheDocument()
    expect(container.querySelector('[data-bus-id="aux-reverb"]')).toBeInTheDocument()
    expect(
      screen.getAllByText('Master').some((element) => element.closest('.master-strip__name'))
    ).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Clear mixer search' }))

    expect(screen.getByText('Drum Kit')).toBeInTheDocument()
  })

  it('uses timeline track color for mixer channel strips over mixer fallback color', () => {
    render(
      <MixerWorkspace
        tracks={[createTrack({ color: '#acd157' })]}
        mixerState={createMixerState()}
        engine={null}
        isPlaying={false}
        isActive
        selectedTrackId={null}
        masterVolume={1}
        {...defaultHandlers}
      />
    )

    expect(screen.getByText('Lead').closest('.track-strip')).toHaveStyle({
      '--track-color': '#acd157',
    })
  })
})
