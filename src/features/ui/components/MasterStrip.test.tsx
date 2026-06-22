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
  })
})
