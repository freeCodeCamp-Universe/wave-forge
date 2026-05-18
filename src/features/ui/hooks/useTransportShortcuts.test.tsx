import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTransportShortcuts } from './useTransportShortcuts'

const dispatchSpacebar = (target: EventTarget = window) => {
  const event = new KeyboardEvent('keydown', {
    code: 'Space',
    key: ' ',
    bubbles: true,
    cancelable: true,
  })

  target.dispatchEvent(event)

  return event
}

describe('useTransportShortcuts', () => {
  it('starts playback with Space when stopped or paused', () => {
    const onPlay = vi.fn()
    const onPause = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'idle',
        onPlay,
        onPause,
      })
    )

    const event = dispatchSpacebar()

    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPause).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it('pauses playback with Space when playing', () => {
    const onPlay = vi.fn()
    const onPause = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: true,
        recordingState: 'idle',
        onPlay,
        onPause,
      })
    )

    dispatchSpacebar()

    expect(onPause).toHaveBeenCalledTimes(1)
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('ignores Space in input fields', () => {
    const onPlay = vi.fn()
    const onPause = vi.fn()
    const input = document.createElement('input')
    document.body.append(input)

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'idle',
        onPlay,
        onPause,
      })
    )

    const event = dispatchSpacebar(input)

    expect(onPlay).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not toggle playback while recording is active', () => {
    const onPlay = vi.fn()
    const onPause = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'recording',
        onPlay,
        onPause,
      })
    )

    const event = dispatchSpacebar()

    expect(onPlay).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })
})
