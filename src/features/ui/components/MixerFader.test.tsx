import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { formatFaderDb, linearVolumeToDb, MixerFader } from './MixerFader'

const mockFaderRect = (element: HTMLElement) => {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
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
}

describe('MixerFader', () => {
  it('formats linear volume as dB labels', () => {
    expect(formatFaderDb(linearVolumeToDb(1))).toBe('0 dB')
    expect(formatFaderDb(linearVolumeToDb(0.5))).toBe('-6.0 dB')
    expect(formatFaderDb(linearVolumeToDb(0))).toBe('-∞ dB')
  })

  it('drags vertically to update volume and groups continuous changes', () => {
    const onChange = vi.fn()
    const onContinuousChangeStart = vi.fn()
    const onContinuousChangeEnd = vi.fn()

    render(
      <MixerFader
        label="Lead"
        value={0.5}
        onChange={onChange}
        onContinuousChangeStart={onContinuousChangeStart}
        onContinuousChangeEnd={onContinuousChangeEnd}
      />
    )

    const fader = screen.getByRole('slider', { name: 'Lead volume' })
    mockFaderRect(fader)

    fireEvent(fader, new MouseEvent('pointerdown', { bubbles: true, clientY: 90 }))
    fireEvent(fader, new MouseEvent('pointermove', { bubbles: true, clientY: 20 }))
    fireEvent(fader, new MouseEvent('pointerup', { bubbles: true }))

    expect(onContinuousChangeStart).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith(0.8)
    expect(onContinuousChangeEnd).toHaveBeenCalledTimes(1)
  })

  it('double-click resets to unity', () => {
    const onChange = vi.fn()

    render(<MixerFader label="Lead" value={0.42} onChange={onChange} />)

    fireEvent.doubleClick(screen.getByRole('slider', { name: 'Lead volume' }))

    expect(onChange).toHaveBeenCalledWith(1)
  })

  it('supports keyboard volume changes', () => {
    const onChange = vi.fn()

    render(<MixerFader label="Lead" value={0.5} onChange={onChange} />)

    const fader = screen.getByRole('slider', { name: 'Lead volume' })

    fireEvent.keyDown(fader, { key: 'ArrowUp' })
    expect(onChange).toHaveBeenLastCalledWith(0.51)

    fireEvent.keyDown(fader, { key: 'ArrowUp', shiftKey: true })
    expect(onChange).toHaveBeenLastCalledWith(0.55)

    fireEvent.keyDown(fader, { key: 'ArrowDown', altKey: true })
    expect(onChange).toHaveBeenLastCalledWith(0.499)

    fireEvent.keyDown(fader, { key: 'Home' })
    expect(onChange).toHaveBeenLastCalledWith(0)

    fireEvent.keyDown(fader, { key: 'End' })
    expect(onChange).toHaveBeenLastCalledWith(1)
  })
})
