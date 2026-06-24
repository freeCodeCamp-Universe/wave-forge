import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MasterStrip } from './MasterStrip'

const canvasContext = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  createLinearGradient: vi.fn(() => ({
    addColorStop: vi.fn(),
  })),
}

describe('MasterStrip send visualization', () => {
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

  it('shows send visualization when a hovered track feeds the bus', () => {
    const { container } = render(
      <MasterStrip
        name="Reverb"
        busId="aux-reverb"
        color="#dbb8ff"
        level={0}
        volume={1}
        sendVisualization={{ amount: 0.42, color: '#dbb8ff', label: 'Lead' }}
        onVolumeChange={vi.fn()}
      />
    )

    const strip = container.querySelector('[data-bus-id="aux-reverb"]')

    expect(strip).toHaveClass('master-strip--send-highlight')
    expect(strip).toHaveClass('master-strip--send-destination')
    expect(strip).toHaveAttribute('data-send-role', 'destination')
    expect(strip).toHaveStyle({ '--send-amount': '42%', '--send-color': '#dbb8ff' })
    expect(screen.getByLabelText('Lead send to Reverb: 42%')).toHaveTextContent('42%')
  })

  it('reports bus hover changes', () => {
    const onHoverChange = vi.fn()

    const { container } = render(
      <MasterStrip
        name="Delay"
        busId="aux-delay"
        level={0}
        volume={1}
        onHoverChange={onHoverChange}
        onVolumeChange={vi.fn()}
      />
    )

    const strip = container.querySelector('[data-bus-id="aux-delay"]')
    expect(strip).not.toBeNull()

    fireEvent.mouseEnter(strip as HTMLElement)
    fireEvent.mouseLeave(strip as HTMLElement)

    expect(onHoverChange).toHaveBeenNthCalledWith(1, true)
    expect(onHoverChange).toHaveBeenNthCalledWith(2, false)
  })

  it('gives aux bus strips distinct identity and keeps routing in the routing controls', () => {
    const { container } = render(
      <MasterStrip
        name="Room"
        busId="aux-room"
        color="#dbb8ff"
        level={0}
        volume={1}
        outputChannelId="master"
        outputDestinations={[{ id: 'master', name: 'Master', disabled: false }]}
        onVolumeChange={vi.fn()}
      />
    )

    const strip = container.querySelector('[data-bus-id="aux-room"]')

    expect(strip).toHaveClass('master-strip--aux')
    expect(strip).toHaveStyle({ '--bus-color': '#dbb8ff' })
    expect(screen.queryByLabelText('Output: Master')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Room output routing')).toHaveDisplayValue('Master')
    expect(container.querySelector('.master-strip__routing')).toBeInTheDocument()
  })

  it('does not render an aux bus badge on the master strip', () => {
    render(
      <MasterStrip name="Master" variant="master" level={0} volume={1} onVolumeChange={vi.fn()} />
    )

    expect(screen.queryByText('Aux Bus')).not.toBeInTheDocument()
  })

  it('renders bus mute and solo controls', () => {
    const onToggleMute = vi.fn()
    const onToggleSolo = vi.fn()

    render(
      <MasterStrip
        name="Drum Bus"
        busId="aux-drum"
        level={0}
        volume={1}
        muted
        soloed
        onToggleMute={onToggleMute}
        onToggleSolo={onToggleSolo}
        onVolumeChange={vi.fn()}
      />
    )

    const mute = screen.getByRole('button', { name: 'Mute Drum Bus' })
    const solo = screen.getByRole('button', { name: 'Solo Drum Bus' })

    expect(mute).toHaveAttribute('aria-pressed', 'true')
    expect(solo).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(mute)
    fireEvent.click(solo)

    expect(onToggleMute).toHaveBeenCalledTimes(1)
    expect(onToggleSolo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Arm track for recording/i })).toBeNull()
  })

  it('renders master mute and solo controls without record arm', () => {
    render(
      <MasterStrip
        name="Master"
        variant="master"
        level={0}
        volume={1}
        onToggleMute={vi.fn()}
        onToggleSolo={vi.fn()}
        onVolumeChange={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Mute Master' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solo Master' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Arm track for recording/i })).toBeNull()
  })

  it('renders compact bus strips with meter, volume, mute, and solo only', () => {
    const { container } = render(
      <MasterStrip
        name="Room"
        busId="aux-room"
        displayMode="compact"
        level={0}
        volume={1}
        inserts={[{ id: 'insert-1', effectType: 'reverb', enabled: true, params: {} }]}
        outputChannelId="master"
        outputDestinations={[{ id: 'master', name: 'Master', disabled: false }]}
        onToggleMute={vi.fn()}
        onToggleSolo={vi.fn()}
        onVolumeChange={vi.fn()}
      />
    )

    expect(screen.getAllByText('Room').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Room mono meter')).toBeInTheDocument()
    expect(screen.getByLabelText('Room volume')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mute Room' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solo Room' })).toBeInTheDocument()
    expect(container.querySelector('.master-strip--compact .master-strip__control')).not.toBeNull()
    expect(
      container.querySelector('.master-strip--compact .master-strip__control .mixer-fader')
    ).not.toBeNull()
    expect(screen.queryByRole('button', { name: /Arm track for recording/i })).toBeNull()

    expect(screen.queryByRole('button', { name: 'Expand Verb insert on Room' })).toBeNull()
    expect(screen.queryByLabelText('Room output routing')).toBeNull()
  })

  it('expands bus insert controls without taking over the context menu workflow', () => {
    const onInsertParamsChange = vi.fn()
    const onToggleInsertEnabled = vi.fn()

    render(
      <MasterStrip
        name="Delay"
        busId="aux-delay"
        level={0}
        volume={1}
        inserts={[
          {
            id: 'insert-1',
            effectType: 'delay',
            enabled: true,
            params: { delayTime: 0.25, feedback: 0.3, wet: 0.5 },
          },
        ]}
        onVolumeChange={vi.fn()}
        onToggleInsertEnabled={onToggleInsertEnabled}
        onInsertParamsChange={onInsertParamsChange}
      />
    )

    expect(screen.queryByLabelText('Delay mix')).not.toBeInTheDocument()

    const insert = screen.getByRole('button', { name: 'Expand Delay insert on Delay' })
    fireEvent.click(insert)
    fireEvent.change(screen.getByLabelText('Delay mix'), { target: { value: '0.35' } })

    expect(onInsertParamsChange).toHaveBeenCalledWith('insert-1', { wet: 0.35 })

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Collapse Delay insert on Delay' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bypass' }))

    expect(onToggleInsertEnabled).toHaveBeenCalledWith('insert-1')
  })
})
