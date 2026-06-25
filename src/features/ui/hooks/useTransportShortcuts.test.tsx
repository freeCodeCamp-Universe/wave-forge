import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTransportShortcuts } from './useTransportShortcuts'

const dispatchTransportKey = (
  key: string,
  options: Partial<KeyboardEventInit> = {},
  target: EventTarget = window
) => {
  const event = new KeyboardEvent('keydown', {
    code: key === ' ' ? 'Space' : options.code,
    key,
    bubbles: true,
    cancelable: true,
    ...options,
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

    const event = dispatchTransportKey(' ')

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

    dispatchTransportKey(' ')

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

    const event = dispatchTransportKey(' ', {}, input)

    expect(onPlay).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('stops recording with Space while recording is active', () => {
    const onPlay = vi.fn()
    const onPause = vi.fn()
    const onStopRecording = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'recording',
        onPlay,
        onPause,
        onStopRecording,
      })
    )

    const event = dispatchTransportKey(' ')

    expect(onPlay).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
    expect(onStopRecording).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('runs expanded transport navigation shortcuts', () => {
    const onPlay = vi.fn()
    const onPlayFromSelection = vi.fn()
    const onPause = vi.fn()
    const onGoToStart = vi.fn()
    const onGoToEnd = vi.fn()
    const onStopAndReturnToPlayStart = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'idle',
        onPlay,
        onPlayFromSelection,
        onPause,
        onGoToStart,
        onGoToEnd,
        onStopAndReturnToPlayStart,
      })
    )

    expect(dispatchTransportKey('Enter').defaultPrevented).toBe(true)
    expect(onGoToStart).toHaveBeenCalledTimes(1)

    expect(dispatchTransportKey('Home').defaultPrevented).toBe(true)
    expect(onGoToStart).toHaveBeenCalledTimes(2)

    expect(dispatchTransportKey('End').defaultPrevented).toBe(true)
    expect(onGoToEnd).toHaveBeenCalledTimes(1)

    expect(dispatchTransportKey('.').defaultPrevented).toBe(true)
    expect(onStopAndReturnToPlayStart).toHaveBeenCalledTimes(1)

    expect(dispatchTransportKey(' ', { shiftKey: true }).defaultPrevented).toBe(true)
    expect(onPlayFromSelection).toHaveBeenCalledTimes(1)
    expect(onPlay).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
  })

  it('ignores expanded transport shortcuts in editable fields', () => {
    const onGoToStart = vi.fn()
    const textarea = document.createElement('textarea')
    document.body.append(textarea)

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'idle',
        onPlay: vi.fn(),
        onPause: vi.fn(),
        onGoToStart,
      })
    )

    const event = dispatchTransportKey('Home', {}, textarea)

    expect(onGoToStart).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    textarea.remove()
  })

  it('prevents expanded transport shortcuts without moving transport while recording is active', () => {
    const onGoToEnd = vi.fn()
    const onStopAndReturnToPlayStart = vi.fn()
    const onStopRecording = vi.fn()

    renderHook(() =>
      useTransportShortcuts({
        isPlaying: false,
        recordingState: 'countdown',
        onPlay: vi.fn(),
        onPause: vi.fn(),
        onStopRecording,
        onGoToEnd,
        onStopAndReturnToPlayStart,
      })
    )

    expect(dispatchTransportKey(' ').defaultPrevented).toBe(true)
    expect(dispatchTransportKey('End').defaultPrevented).toBe(true)
    expect(dispatchTransportKey('.').defaultPrevented).toBe(true)
    expect(onStopRecording).not.toHaveBeenCalled()
    expect(onGoToEnd).not.toHaveBeenCalled()
    expect(onStopAndReturnToPlayStart).not.toHaveBeenCalled()
  })
})
