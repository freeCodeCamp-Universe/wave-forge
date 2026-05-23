import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Timeline } from './Timeline'
import type { TimelineState } from '../types'
import { createClip } from '../types'

const createTimeline = (): TimelineState => ({
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
  tracks: [
    {
      id: 'track-1',
      name: 'Track 1',
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      isArmed: true,
      clips: [],
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
    },
    {
      id: 'track-2',
      name: 'Track 2',
      volume: 1,
      pan: 0,
      muted: true,
      solo: true,
      isArmed: false,
      clips: [],
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
    },
  ],
})

describe('Timeline track controls', () => {
  let originalGetContext: HTMLCanvasElement['getContext']
  let originalRequestAnimationFrame: typeof window.requestAnimationFrame
  let originalCancelAnimationFrame: typeof window.cancelAnimationFrame

  beforeEach(() => {
    originalGetContext = HTMLCanvasElement.prototype.getContext
    originalRequestAnimationFrame = window.requestAnimationFrame
    originalCancelAnimationFrame = window.cancelAnimationFrame
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => null
    ) as unknown as HTMLCanvasElement['getContext']
    window.requestAnimationFrame = vi.fn(() => 1)
    window.cancelAnimationFrame = vi.fn()
  })

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext
    window.requestAnimationFrame = originalRequestAnimationFrame
    window.cancelAnimationFrame = originalCancelAnimationFrame
  })

  it('exposes R, M, and S controls in the timeline view', () => {
    const onToggleArm = vi.fn()
    const onToggleMute = vi.fn()
    const onToggleSolo = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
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

  it('renders timeline controls from the same track state as mixer controls', () => {
    render(
      <Timeline timeline={createTimeline()} selectedClipId={null} onSelectedClipChange={vi.fn()} />
    )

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

  it('exposes recording arm controls for MIDI tracks', () => {
    const timeline = createTimeline()
    timeline.tracks[1] = {
      ...timeline.tracks[1],
      type: 'midi',
      isArmed: true,
    }

    render(<Timeline timeline={timeline} selectedClipId={null} onSelectedClipChange={vi.fn()} />)

    expect(
      screen.getByRole('button', { name: 'Arm track for recording: Track 2' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Mute Track 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Solo Track 2' })).toBeInTheDocument()
  })

  it('exposes a command for creating a MIDI clip', () => {
    const onCreateMidiClip = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onCreateMidiClip={onCreateMidiClip}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'New MIDI Clip' }))

    expect(onCreateMidiClip).toHaveBeenCalledTimes(1)
  })

  it('does not expose a playhead follow toggle', () => {
    render(
      <Timeline timeline={createTimeline()} selectedClipId={null} onSelectedClipChange={vi.fn()} />
    )

    expect(screen.queryByRole('button', { name: 'Follow' })).not.toBeInTheDocument()
  })

  it('delegates clip selection changes to the parent', () => {
    const onSelectedClipChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      createClip(
        'clip-1',
        'Clip 1',
        { bars: 1, beats: 0, sixteenths: 0 },
        { bars: 1, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={onSelectedClipChange}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 205,
      clientY: 45,
    })

    expect(onSelectedClipChange).toHaveBeenCalledWith('clip-1')
  })

  it('moves the playhead when clicking an empty armed track lane', () => {
    const onSeek = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onSeek={onSeek}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 280,
      clientY: 45,
    })

    expect(onSeek).toHaveBeenCalledWith(2)
  })

  it('updates the loop region by dragging a ruler handle', () => {
    const onLoopRegionChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onLoopRegionChange={onLoopRegionChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 980,
      clientY: 12,
    })
    fireEvent.mouseMove(canvas, {
      clientX: 780,
      clientY: 12,
    })
    fireEvent.mouseUp(canvas)

    expect(onLoopRegionChange).toHaveBeenCalledWith(
      { bars: 1, beats: 0, sixteenths: 0 },
      { bars: 4, beats: 0, sixteenths: 0 }
    )
  })

  it('keeps recording preview clips from intercepting playhead moves', () => {
    const onSeek = vi.fn()
    const onSelectedClipChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      {
        ...createClip(
          'recording-preview-1',
          'Recording',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 1, sixteenths: 0 },
          '#ffadad'
        ),
        isRecordingPreview: true,
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={onSelectedClipChange}
        onSeek={onSeek}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 205,
      clientY: 45,
    })

    expect(onSelectedClipChange).toHaveBeenCalledWith(null)
    expect(onSeek).toHaveBeenCalledWith(0.5)
  })
})
