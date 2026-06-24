import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MasterMeter } from './MasterMeter'
import { TrackMeter } from './TrackMeter'

const canvasContext = {
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  createLinearGradient: vi.fn(() => ({
    addColorStop: vi.fn(),
  })),
}

describe('meter components', () => {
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

  it('shows a persistent bus clip indicator with a reset control', async () => {
    render(<MasterMeter level={1} label="Reverb" variant="aux" />)

    const resetButton = await screen.findByRole('button', {
      name: 'Reset clip indicator for Reverb',
    })
    await waitFor(() => expect(resetButton).toHaveTextContent('Clip'))
    expect(resetButton).toBeEnabled()

    fireEvent.click(resetButton)

    expect(resetButton).toHaveTextContent('Peak')
    expect(resetButton).toBeDisabled()
  })

  it('uses a stronger master clip warning label', async () => {
    render(<MasterMeter level={1} label="Master" variant="master" />)

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Reset clip indicator for Master' })
      ).toHaveTextContent('Master Clip')
    })
  })

  it('renders stereo-aware bus meters when stereo levels are provided', () => {
    render(<MasterMeter level={{ left: 0.4, right: 0.7 }} label="Delay" variant="aux" />)

    const meter = screen.getByLabelText('Delay stereo meter')

    expect(meter).toHaveAttribute('width', '24')
  })

  it('keeps track meters compatible with stereo level input', () => {
    render(<TrackMeter level={{ left: 0.25, right: 0.5 }} />)

    const meter = screen.getByLabelText('Track stereo meter')

    expect(meter).toHaveAttribute('height', '16')
  })
})
