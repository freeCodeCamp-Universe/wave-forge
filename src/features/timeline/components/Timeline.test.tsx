import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

const dispatchPointerLikeEvent = (
  element: Element,
  type: string,
  options: { clientX: number; pointerId?: number }
) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: options.clientX,
  })
  Object.defineProperty(event, 'pointerId', {
    configurable: true,
    value: options.pointerId ?? 1,
  })
  act(() => {
    element.dispatchEvent(event)
  })
}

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

  it('keeps output routing details out of compact track headers', () => {
    render(
      <Timeline timeline={createTimeline()} selectedClipId={null} onSelectedClipChange={vi.fn()} />
    )

    expect(screen.getByRole('button', { name: 'Select track: Track 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select track: Track 2' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Output:/)).not.toBeInTheDocument()
  })

  it('opens quick send controls from the track header', () => {
    const onSelectTrack = vi.fn()
    const onQuickSendCreate = vi.fn()
    const onQuickSendLevelChange = vi.fn()
    const onQuickSendModeChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onSelectTrack={onSelectTrack}
        quickSendControlsByTrackId={{
          'track-1': {
            sends: [
              {
                id: 'send-reverb',
                destinationChannelId: 'aux-reverb',
                destinationName: 'Reverb',
                destinationColor: '#dbb8ff',
                level: 0.25,
                mode: 'post',
              },
            ],
            destinations: [
              { id: 'aux-reverb', name: 'Reverb', color: '#dbb8ff' },
              { id: 'aux-delay', name: 'Delay', color: '#99c9ff' },
            ],
          },
        }}
        onQuickSendCreate={onQuickSendCreate}
        onQuickSendLevelChange={onQuickSendLevelChange}
        onQuickSendModeChange={onQuickSendModeChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Quick sends for Track 1' }))

    const popover = screen.getByRole('dialog', { name: 'Quick sends for Track 1' })
    expect(onSelectTrack).not.toHaveBeenCalled()
    expect(within(popover).getByLabelText('Quick send bus for Track 1')).toHaveValue('aux-reverb')
    expect(within(popover).getByText('Send Level')).toBeInTheDocument()
    expect(popover.querySelector('.timeline-quick-send__level-head strong')).toHaveTextContent(
      '25%'
    )
    const slider = within(popover).getByRole('slider', { name: 'Send level to Reverb' })
    const setPointerCapture = vi.fn()
    const releasePointerCapture = vi.fn()
    Object.defineProperty(slider, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 100,
        right: 300,
        top: 0,
        bottom: 34,
        width: 200,
        height: 34,
        x: 100,
        y: 0,
        toJSON: () => {},
      }),
    })
    Object.defineProperty(slider, 'setPointerCapture', {
      configurable: true,
      value: setPointerCapture,
    })
    Object.defineProperty(slider, 'hasPointerCapture', {
      configurable: true,
      value: () => true,
    })
    Object.defineProperty(slider, 'releasePointerCapture', {
      configurable: true,
      value: releasePointerCapture,
    })

    expect(slider).toHaveAttribute('aria-valuenow', '25')

    dispatchPointerLikeEvent(slider, 'pointerdown', { clientX: 220, pointerId: 1 })
    dispatchPointerLikeEvent(slider, 'pointermove', { clientX: 340, pointerId: 1 })
    dispatchPointerLikeEvent(slider, 'pointerup', { clientX: 340, pointerId: 1 })
    expect(screen.getByRole('dialog', { name: 'Quick sends for Track 1' })).toBeInTheDocument()
    expect(setPointerCapture).toHaveBeenCalledWith(1)
    expect(releasePointerCapture).toHaveBeenCalledWith(1)

    const dragData = new Map<string, string>()
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      items: [],
      setData: vi.fn((type: string, value: string) => dragData.set(type, value)),
      getData: vi.fn((type: string) => dragData.get(type) ?? ''),
    }
    fireEvent.dragStart(slider, { dataTransfer })
    expect(dataTransfer.setData).not.toHaveBeenCalled()

    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true })
    fireEvent.keyDown(slider, { key: 'ArrowRight', altKey: true })
    fireEvent.keyDown(slider, { key: 'Home' })
    fireEvent.keyDown(slider, { key: 'End' })
    fireEvent.click(within(popover).getByRole('button', { name: '50%' }))
    fireEvent.click(within(popover).getByRole('button', { name: 'Pre' }))
    fireEvent.change(within(popover).getByLabelText('Quick send bus for Track 1'), {
      target: { value: 'aux-delay' },
    })

    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0.6)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 1)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0.3)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0.15)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0.26)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0)
    expect(onQuickSendLevelChange).toHaveBeenCalledWith('track-1', 'send-reverb', 0.5)
    expect(onQuickSendModeChange).toHaveBeenCalledWith('track-1', 'send-reverb', 'pre')
    expect(onQuickSendCreate).toHaveBeenCalledWith('track-1', 'aux-delay')
    expect(onSelectTrack).not.toHaveBeenCalled()
  })

  it('selects tracks from timeline headers without entering rename mode', () => {
    const onSelectTrack = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onSelectTrack={onSelectTrack}
      />
    )

    const trackHeader = screen.getByRole('button', { name: 'Select track: Track 1' })
    const trackName = within(trackHeader).getByText('Track 1')
    const trackTop = trackHeader.querySelector('.timeline-track-controls__top')

    expect(trackName).toBeInTheDocument()
    expect(trackName.tagName).toBe('SPAN')
    expect(within(trackHeader).queryByRole('textbox')).not.toBeInTheDocument()

    fireEvent.click(trackName)
    expect(onSelectTrack).toHaveBeenCalledWith('track-1')

    fireEvent.click(trackTop as HTMLElement)
    expect(onSelectTrack).toHaveBeenCalledWith('track-1')

    fireEvent.doubleClick(trackHeader)
    expect(onSelectTrack).toHaveBeenCalledWith('track-1')
    expect(screen.queryByLabelText('Track name for Track 1')).not.toBeInTheDocument()
  })

  it('marks the selected track header as active', () => {
    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        selectedTrackId="track-2"
      />
    )

    const selectedRow = screen
      .getByRole('button', { name: 'Select track: Track 2' })
      .closest('.timeline-track-controls__row')

    expect(selectedRow).toHaveClass('timeline-track-controls__row--selected')
    expect(screen.getByRole('button', { name: 'Select track: Track 2' })).toHaveAttribute(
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

  it('does not duplicate drum labels in the track header for drum kit tracks', () => {
    const timeline = createTimeline()
    timeline.tracks[1] = {
      ...timeline.tracks[1],
      name: 'Drum Track 1',
      type: 'midi',
      instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
    }

    render(<Timeline timeline={timeline} selectedClipId={null} onSelectedClipChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Select track: Drum Track 1' })).toBeInTheDocument()
    expect(screen.queryByText('DRUM')).not.toBeInTheDocument()
  })

  it('assigns a dropped audio sample to a MIDI track', () => {
    const onSampleDrop = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[1] = {
      ...timeline.tracks[1],
      type: 'midi',
    }
    const sample = new File(['sample'], 'Kick.wav', { type: 'audio/wav' })

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onSampleDrop={onSampleDrop}
      />
    )

    const row = screen
      .getByRole('button', { name: 'Select track: Track 2' })
      .closest('.timeline-track-controls__row')

    expect(row).not.toBeNull()
    fireEvent.drop(row!, {
      dataTransfer: {
        files: [sample],
      },
    })

    expect(onSampleDrop).toHaveBeenCalledWith('track-2', sample)
  })

  it('reorders tracks by dragging track headers', () => {
    const onTimelineChange = vi.fn()
    const data = new Map<string, string>()
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      items: [],
      setData: vi.fn((type: string, value: string) => data.set(type, value)),
      getData: vi.fn((type: string) => data.get(type) ?? ''),
    }

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    const firstRow = screen
      .getByRole('button', { name: 'Select track: Track 1' })
      .closest('.timeline-track-controls__row')
    const secondRow = screen
      .getByRole('button', { name: 'Select track: Track 2' })
      .closest('.timeline-track-controls__row')

    expect(firstRow).not.toBeNull()
    expect(secondRow).not.toBeNull()
    vi.spyOn(secondRow!, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 80,
      top: 80,
      left: 0,
      bottom: 160,
      right: 180,
      width: 180,
      height: 80,
      toJSON: () => ({}),
    })

    fireEvent.dragStart(firstRow!, { dataTransfer })
    fireEvent.dragOver(secondRow!, { dataTransfer, clientY: 140 })
    fireEvent.drop(secondRow!, { dataTransfer, clientY: 140 })

    expect(onTimelineChange).toHaveBeenCalledTimes(1)
    expect(
      onTimelineChange.mock.calls[0][0].tracks.map((track: { id: string }) => track.id)
    ).toEqual(['track-2', 'track-1'])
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

  it('adds a marker at the playhead from the toolbar command', () => {
    const onTimelineChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        playheadBeat={6}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Marker' }))

    expect(onTimelineChange).toHaveBeenCalledTimes(1)
    expect(onTimelineChange.mock.calls[0][0].markers).toEqual([
      expect.objectContaining({
        name: 'Marker 1',
        time: { bars: 2, beats: 2, sixteenths: 0 },
        color: '#f1be32',
      }),
    ])
  })

  it('adds a marker where the ruler is double-clicked', () => {
    const onTimelineChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.doubleClick(canvas, { clientX: 280, clientY: 8 })

    expect(onTimelineChange).toHaveBeenCalledTimes(1)
    expect(onTimelineChange.mock.calls[0][0].markers[0].time).toEqual({
      bars: 1,
      beats: 2,
      sixteenths: 0,
    })
  })

  it('keeps marker navigation in the marker lane without a list panel', () => {
    const onSeek = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onSeek={onSeek}
      />
    )

    expect(screen.queryByLabelText('Marker list')).not.toBeInTheDocument()

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })
    fireEvent.mouseUp(document.querySelector('canvas')!)

    expect(onSeek).toHaveBeenCalledWith(4)
  })

  it('delegates marker context menu requests from marker lane hits', () => {
    const onMarkerContextMenu = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onMarkerContextMenu={onMarkerContextMenu}
      />
    )

    fireEvent.contextMenu(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })

    expect(onMarkerContextMenu).toHaveBeenCalledWith(expect.any(Object), 'marker-1')
  })

  it('drags markers horizontally with snapping enabled without moving the playhead', () => {
    const onTimelineChange = vi.fn()
    const onSeek = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
        onSeek={onSeek}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 380, clientY: 8 })
    fireEvent.mouseMove(canvas, { clientX: 435, clientY: 8 })

    expect(onSeek).not.toHaveBeenCalled()

    fireEvent.mouseUp(canvas)

    expect(onTimelineChange).toHaveBeenCalledWith(
      expect.objectContaining({
        markers: [
          expect.objectContaining({
            id: 'marker-1',
            time: { bars: 2, beats: 1, sixteenths: 0 },
            beat: undefined,
          }),
        ],
      })
    )
    expect(onSeek).not.toHaveBeenCalled()
  })

  it('drags markers freely when snapping is disabled', () => {
    const onTimelineChange = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
        snapEnabled={false}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 380, clientY: 8 })
    fireEvent.mouseMove(canvas, { clientX: 435, clientY: 8 })
    fireEvent.mouseUp(canvas)

    expect(onTimelineChange).toHaveBeenCalledWith(
      expect.objectContaining({
        markers: [
          expect.objectContaining({
            id: 'marker-1',
            beat: 5.1,
          }),
        ],
      })
    )
  })

  it('renames a marker inline with Enter', () => {
    const onTimelineChange = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Marker 1',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })
    const input = screen.getByLabelText('Marker name for Marker 1')
    expect(input).toHaveAttribute('list', 'timeline-marker-section-names')
    expect(
      Array.from(
        document.querySelectorAll<HTMLOptionElement>('#timeline-marker-section-names option')
      ).map((option) => option.value)
    ).toEqual(['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro'])
    fireEvent.change(input, { target: { value: 'Verse' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onTimelineChange).toHaveBeenCalledWith(
      expect.objectContaining({
        markers: [expect.objectContaining({ id: 'marker-1', name: 'Verse', color: '#99c9ff' })],
      })
    )
  })

  it('cancels marker inline rename with Escape', () => {
    const onTimelineChange = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Marker 1',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })
    const input = screen.getByLabelText('Marker name for Marker 1')
    fireEvent.change(input, { target: { value: 'Verse' } })
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(screen.queryByLabelText('Marker name for Marker 1')).not.toBeInTheDocument()
    expect(onTimelineChange).not.toHaveBeenCalled()
  })

  it('commits marker inline rename on blur and keeps existing name when empty', () => {
    const onTimelineChange = vi.fn()
    const timeline = {
      ...createTimeline(),
      markers: [
        {
          id: 'marker-1',
          name: 'Marker 1',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ],
    }

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })
    const input = screen.getByLabelText('Marker name for Marker 1')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.blur(input)

    expect(onTimelineChange).not.toHaveBeenCalled()

    fireEvent.doubleClick(document.querySelector('canvas')!, {
      clientX: 380,
      clientY: 8,
    })
    const renamedInput = screen.getByLabelText('Marker name for Marker 1')
    fireEvent.change(renamedInput, { target: { value: 'Bridge' } })
    fireEvent.blur(renamedInput)

    expect(onTimelineChange).toHaveBeenCalledWith(
      expect.objectContaining({
        markers: [expect.objectContaining({ id: 'marker-1', name: 'Bridge', color: '#dbb8ff' })],
      })
    )
  })

  it('keeps the toolbar visible without a selected track or clip', () => {
    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        selectedClipIds={[]}
        selectedTrackId={null}
        onSelectedClipChange={vi.fn()}
      />
    )

    expect(document.querySelector('.timeline__toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()
  })

  it('keeps the toolbar visible when clicking an empty canvas lane', () => {
    const onSelectedClipChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        selectedClipIds={[]}
        selectedTrackId={null}
        onSelectedClipChange={onSelectedClipChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 340, clientY: 72 })
    fireEvent.mouseUp(canvas)

    expect(document.querySelector('.timeline__toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()
    expect(onSelectedClipChange).toHaveBeenCalledWith(null)
  })

  it('keeps the toolbar visible when clicking near the track header boundary', () => {
    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        selectedClipIds={[]}
        selectedTrackId={null}
        onSelectedClipChange={vi.fn()}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 181, clientY: 31 })
    fireEvent.mouseUp(canvas)

    expect(document.querySelector('.timeline__toolbar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New MIDI Clip' })).toBeInTheDocument()
  })

  it('toggles automation mode from the timeline toolbar', () => {
    const onAutomationToggle = vi.fn()

    const { rerender } = render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={false}
        onAutomationToggle={onAutomationToggle}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show Automation' }))

    expect(onAutomationToggle).toHaveBeenCalledTimes(1)

    rerender(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationToggle={onAutomationToggle}
      />
    )

    expect(screen.getByRole('button', { name: 'Hide Automation' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('renders automation targets as lane rows without overlay controls', () => {
    const onAutomationLaneCollapseToggle = vi.fn()

    const { container } = render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationLaneCollapseToggle={onAutomationLaneCollapseToggle}
      />
    )

    const firstTrackGroup = screen
      .getByRole('button', { name: 'Select track: Track 1' })
      .closest('.timeline-track-controls__track')
    const volumeRow = within(firstTrackGroup as HTMLElement)
      .getByRole('button', { name: /Volume/ })
      .closest('.timeline-track-controls__automation-lane')
    const panRow = within(firstTrackGroup as HTMLElement)
      .getByRole('button', { name: /Pan/ })
      .closest('.timeline-track-controls__automation-lane')

    expect(screen.queryByRole('group', { name: 'Automation View' })).not.toBeInTheDocument()
    expect(container.querySelector('.timeline__automation-view')).toBeNull()
    expect(volumeRow).toHaveClass('timeline-track-controls__automation-lane')
    expect(panRow).toHaveClass('timeline-track-controls__automation-lane')
    expect(volumeRow).not.toBe(panRow)
    expect(container.querySelector('.timeline-track-controls__automation-overlays')).toBeNull()
    expect(container.querySelector('.timeline-track-controls__automation-mode select')).toBeNull()
    expect(container.querySelector('.timeline-track-controls__automation-lane select')).toBeNull()
    expect(container.querySelector('.timeline-track-controls__automation-mode-toggle')).toBeNull()

    fireEvent.click(within(firstTrackGroup as HTMLElement).getByRole('button', { name: /Pan/ }))

    expect(onAutomationLaneCollapseToggle).toHaveBeenCalledWith({
      type: 'track-pan',
      trackId: 'track-1',
    })
  })

  it('keeps the automation picker in the track header above lane rows', () => {
    const { container } = render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
      />
    )

    const firstTrackGroup = screen
      .getByRole('button', { name: 'Select track: Track 1' })
      .closest('.timeline-track-controls__track')
    const stack = firstTrackGroup?.querySelector('.timeline-track-controls__automation-stack')
    const picker = firstTrackGroup?.querySelector(
      '.timeline-track-controls__automation-picker-wrap'
    )
    const laneRows = firstTrackGroup?.querySelectorAll('.timeline-track-controls__automation-lane')

    expect(stack).toHaveClass('timeline-track-controls__automation-stack')
    expect(stack).toContainElement(picker as HTMLElement)
    expect(stack?.querySelector('.timeline-track-controls__automation-lane')).toBeNull()
    expect(laneRows).toHaveLength(2)
    expect(container.querySelector('.timeline-track-controls__automation-overlays')).toBeNull()
  })

  it('keeps multiple automation lane rows separate in the gutter', () => {
    const { container } = render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
      />
    )

    const stack = container.querySelector('.timeline-track-controls__automation-stack')
    const laneRows = Array.from(
      container.querySelectorAll('.timeline-track-controls__automation-lane')
    )

    expect(stack).toContainElement(
      container.querySelector('.timeline-track-controls__automation-picker-wrap') as HTMLElement
    )
    expect(stack).not.toContainElement(laneRows[0] as HTMLElement)
    expect(laneRows).toHaveLength(4)
    expect(laneRows[0]).not.toBe(laneRows[1])
    expect(laneRows[0]).toHaveTextContent('Volume')
    expect(laneRows[1]).toHaveTextContent('Pan')
  })

  it('groups and searches automation parameter picker targets', () => {
    const onAutomationTargetAdd = vi.fn()

    const { container } = render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        automationParameterTargetsByTrack={{
          'track-1': [
            { type: 'eq-band', trackId: 'track-1', band: 'low', label: 'EQ Low' },
            {
              type: 'effect-param',
              trackId: 'track-1',
              effectId: 'track-1-insert-1',
              effectName: 'delay',
              parameterId: 'feedback',
              parameterName: 'Feedback',
            },
            {
              type: 'effect-param',
              trackId: 'track-1',
              effectId: 'track-1-insert-2',
              effectName: 'filter',
              parameterId: 'cutoff',
              parameterName: 'Cutoff',
            },
            {
              type: 'effect-param',
              trackId: 'track-1',
              effectId: 'track-1-insert-3',
              effectName: 'compressor',
              parameterId: 'ratio',
              parameterName: 'Ratio',
            },
          ],
        }}
        automationLaneTargetsByTrack={{
          'track-1': [
            {
              type: 'send-level',
              trackId: 'track-1',
              sendId: 'send-1',
              sendName: 'Send 1',
            },
          ],
        }}
        onAutomationTargetAdd={onAutomationTargetAdd}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add automation parameter for Track 1' }))

    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    const picker = screen.getByRole('dialog', {
      name: 'Automation parameter picker for Track 1',
    })
    expect(picker).toHaveClass('timeline-automation-picker--track-param')
    expect(within(picker).getByRole('region', { name: 'Track' })).toBeInTheDocument()
    expect(within(picker).getByRole('region', { name: 'EQ' })).toBeInTheDocument()
    expect(within(picker).getByRole('region', { name: 'Devices' })).toBeInTheDocument()
    const sendRegion = within(picker).getByRole('region', { name: 'Sends' })
    expect(sendRegion).toBeInTheDocument()
    expect(
      within(sendRegion).getByRole('button', {
        name: 'Open Sends automation submenu for Track 1',
      })
    ).toHaveAttribute('aria-haspopup', 'menu')
    expect(within(sendRegion).getByRole('menu', { name: 'Sends automation options' })).toHaveClass(
      'timeline-automation-picker__submenu--right'
    )

    const addedVolume = within(picker).getByRole('button', {
      name: 'Volume automation already added for Track 1',
    })
    expect(addedVolume).toBeDisabled()
    expect(addedVolume).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(addedVolume)
    expect(onAutomationTargetAdd).not.toHaveBeenCalled()

    fireEvent.change(within(picker).getByLabelText('Search automation parameters for Track 1'), {
      target: { value: 'cutoff' },
    })

    expect(within(picker).queryByRole('region', { name: 'Sends' })).not.toBeInTheDocument()
    fireEvent.click(
      within(picker).getByRole('button', { name: 'Add Filter Cutoff automation for Track 1' })
    )

    expect(onAutomationTargetAdd).toHaveBeenCalledWith({
      type: 'effect-param',
      trackId: 'track-1',
      effectId: 'track-1-insert-2',
      effectName: 'filter',
      parameterId: 'cutoff',
      parameterName: 'Cutoff',
    })
    expect(
      screen.queryByRole('dialog', { name: 'Automation parameter picker for Track 1' })
    ).not.toBeInTheDocument()
  })

  it('creates, moves, and deletes automation points from the lane canvas', () => {
    const onAutomationChange = vi.fn()
    const onAutomationEditStart = vi.fn()
    const onAutomationEditEnd = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationChange={onAutomationChange}
        onAutomationEditStart={onAutomationEditStart}
        onAutomationEditEnd={onAutomationEditEnd}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 130 })
    fireEvent.mouseMove(canvas, { clientX: 330, clientY: 122 })
    fireEvent.mouseUp(canvas)
    fireEvent.keyDown(canvas, { key: 'Delete' })

    const createdTimeline = onAutomationChange.mock.calls[0]?.[0] as TimelineState
    const movedTimeline = onAutomationChange.mock.calls[1]?.[0] as TimelineState
    const deletedTimeline = onAutomationChange.mock.calls[2]?.[0] as TimelineState

    expect(createdTimeline.tracks[0].automationLanes?.[0].points).toHaveLength(1)
    expect(movedTimeline.tracks[0].automationLanes?.[0].points[0].beat).toBeGreaterThan(
      createdTimeline.tracks[0].automationLanes![0].points[0].beat
    )
    expect(deletedTimeline.tracks[0].automationLanes?.[0].points).toEqual([])
    expect(onAutomationEditStart).toHaveBeenCalled()
    expect(onAutomationEditEnd).toHaveBeenCalled()
  })

  it('creates editable volume automation points in lane mode', () => {
    const onAutomationChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationChange={onAutomationChange}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, { clientX: 280, clientY: 143 })

    const createdTimeline = onAutomationChange.mock.calls[0]?.[0] as TimelineState
    const lane = createdTimeline.tracks[0].automationLanes?.find(
      (item) => item.target.type === 'track-volume'
    )

    expect(lane?.points).toHaveLength(1)
  })

  it('uses Alt/Option for fine automation point dragging', () => {
    const onAutomationChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationChange={onAutomationChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 130 })
    fireEvent.mouseMove(canvas, { clientX: 360, clientY: 122, altKey: true })
    fireEvent.mouseUp(canvas)

    const createdTimeline = onAutomationChange.mock.calls[0]?.[0] as TimelineState
    const movedTimeline = onAutomationChange.mock.calls[1]?.[0] as TimelineState
    const createdPoint = createdTimeline.tracks[0].automationLanes?.[0].points[0]
    const movedPoint = movedTimeline.tracks[0].automationLanes?.[0].points[0]

    expect(movedPoint!.beat - createdPoint!.beat).toBeGreaterThan(0)
    expect(movedPoint!.beat - createdPoint!.beat).toBeLessThanOrEqual(0.5)
  })

  it('drags automation curve handles between points', () => {
    const onAutomationChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-volume:track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        points: [
          { id: 'volume-a', beat: 0, value: 0 },
          { id: 'volume-b', beat: 4, value: 1 },
        ],
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationChange={onAutomationChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 143 })
    fireEvent.mouseMove(canvas, { clientX: 280, clientY: 130 })
    fireEvent.mouseUp(canvas)

    const curvedTimeline = onAutomationChange.mock.calls[
      onAutomationChange.mock.calls.length - 1
    ]?.[0] as TimelineState
    const point = curvedTimeline.tracks[0].automationLanes?.[0].points[0]

    expect(point?.curveAmount).toBeGreaterThan(0)
    expect(point?.curveType).toBeDefined()
  })

  it('shows and hides automation value tooltips when hovering points', () => {
    const timeline = createTimeline()
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-volume:track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        points: [{ id: 'volume-a', beat: 2, value: 0.69 }],
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseMove(canvas, { clientX: 280, clientY: 135 })

    expect(screen.getByRole('tooltip')).toHaveTextContent('Volume: -3.2 dB')
    expect(screen.getByRole('tooltip')).toHaveAttribute('aria-hidden', 'false')

    fireEvent.mouseLeave(canvas)

    expect(screen.getByRole('tooltip', { hidden: true })).toHaveTextContent('')
    expect(screen.getByRole('tooltip', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
  })

  it('updates automation value tooltip while dragging points and hides on release', () => {
    const timeline = createTimeline()
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-pan:track-1',
        target: { type: 'track-pan', trackId: 'track-1' },
        points: [{ id: 'pan-a', beat: 2, value: -0.2 }],
        collapsed: false,
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationChange={vi.fn()}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 189 })
    fireEvent.mouseMove(canvas, { clientX: 280, clientY: 189 })

    expect(screen.getByRole('tooltip')).toHaveTextContent('Pan: L 31%')
    expect(screen.getByRole('tooltip')).toHaveClass('timeline-automation-tooltip--dragging')

    fireEvent.mouseUp(canvas)

    expect(screen.getByRole('tooltip', { hidden: true })).toHaveTextContent('')
    expect(screen.getByRole('tooltip', { hidden: true })).toHaveAttribute('aria-hidden', 'true')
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
      clientY: 57,
    })

    expect(onSelectedClipChange).toHaveBeenCalledWith('clip-1')
  })

  it('delegates clip context menu requests from the canvas', () => {
    const onClipContextMenu = vi.fn()
    const onSelectedClipIdsChange = vi.fn()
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
        selectedClipIds={[]}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
        onClipContextMenu={onClipContextMenu}
      />
    )

    fireEvent.contextMenu(document.querySelector('canvas')!, {
      clientX: 205,
      clientY: 57,
    })

    expect(onSelectedClipIdsChange).toHaveBeenCalledWith(['clip-1'])
    expect(onClipContextMenu).toHaveBeenCalledWith(expect.any(Object), 'clip-1')
  })

  it('delegates automation point context menu requests from the canvas', () => {
    const onAutomationPointContextMenu = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-volume:track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        points: [{ id: 'volume-a', beat: 2, value: 0.5 }],
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationPointContextMenu={onAutomationPointContextMenu}
      />
    )

    fireEvent.contextMenu(document.querySelector('canvas')!, {
      clientX: 280,
      clientY: 143,
    })

    expect(onAutomationPointContextMenu).toHaveBeenCalledWith(
      expect.any(Object),
      { type: 'track-volume', trackId: 'track-1' },
      'volume-a'
    )
  })

  it('opens the automation point context menu from the keyboard', () => {
    const onAutomationPointContextMenu = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].automationLanes = [
      {
        id: 'track-volume:track-1',
        target: { type: 'track-volume', trackId: 'track-1' },
        points: [{ id: 'volume-a', beat: 2, value: 0.5 }],
      },
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        automationVisible={true}
        onAutomationPointContextMenu={onAutomationPointContextMenu}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, { clientX: 280, clientY: 143 })
    fireEvent.mouseUp(canvas)
    fireEvent.keyDown(canvas, { key: 'F10', shiftKey: true })

    expect(onAutomationPointContextMenu).toHaveBeenCalledWith(
      expect.any(Object),
      { type: 'track-volume', trackId: 'track-1' },
      'volume-a'
    )
  })

  it('delegates track context menu requests from track controls', () => {
    const onTrackContextMenu = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTrackContextMenu={onTrackContextMenu}
      />
    )

    const row = screen
      .getByRole('button', { name: 'Select track: Track 1' })
      .closest('.timeline-track-controls__row')

    fireEvent.contextMenu(row!)

    expect(onTrackContextMenu).toHaveBeenCalledWith(expect.any(Object), 'track-1')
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

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 280,
      clientY: 45,
    })
    fireEvent.mouseUp(canvas)

    expect(onSeek).toHaveBeenCalledWith(2)
  })

  it('selects multiple clips with a marquee drag', () => {
    const onSelectedClipIdsChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      createClip(
        'clip-1',
        'Clip 1',
        { bars: 1, beats: 0, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
      createClip(
        'clip-2',
        'Clip 2',
        { bars: 1, beats: 2, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId={null}
        selectedClipIds={[]}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 360,
      clientY: 70,
    })
    fireEvent.mouseMove(canvas, {
      clientX: 175,
      clientY: 32,
    })
    fireEvent.mouseUp(canvas)

    expect(onSelectedClipIdsChange).toHaveBeenLastCalledWith(['clip-1', 'clip-2'])
  })

  it('adds clips to the current selection with shift-click', () => {
    const onSelectedClipIdsChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      createClip(
        'clip-1',
        'Clip 1',
        { bars: 1, beats: 0, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
      createClip(
        'clip-2',
        'Clip 2',
        { bars: 1, beats: 2, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId="clip-1"
        selectedClipIds={['clip-1']}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 305,
      clientY: 57,
      shiftKey: true,
    })

    expect(onSelectedClipIdsChange).toHaveBeenCalledWith(['clip-1', 'clip-2'])
  })

  it('toggles clips in the current selection with command-click', () => {
    const onSelectedClipIdsChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      createClip(
        'clip-1',
        'Clip 1',
        { bars: 1, beats: 0, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
      createClip(
        'clip-2',
        'Clip 2',
        { bars: 1, beats: 2, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
    ]

    const { rerender } = render(
      <Timeline
        timeline={timeline}
        selectedClipId="clip-2"
        selectedClipIds={['clip-1', 'clip-2']}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 305,
      clientY: 57,
      metaKey: true,
    })

    expect(onSelectedClipIdsChange).toHaveBeenLastCalledWith(['clip-1'])

    rerender(
      <Timeline
        timeline={timeline}
        selectedClipId="clip-1"
        selectedClipIds={['clip-1']}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
      />
    )

    fireEvent.mouseDown(document.querySelector('canvas')!, {
      clientX: 305,
      clientY: 57,
      ctrlKey: true,
    })

    expect(onSelectedClipIdsChange).toHaveBeenLastCalledWith(['clip-1', 'clip-2'])
  })

  it('moves selected clips together as a group', () => {
    const onTimelineChange = vi.fn()
    const timeline = createTimeline()
    timeline.tracks[0].clips = [
      createClip(
        'clip-1',
        'Clip 1',
        { bars: 1, beats: 0, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
      createClip(
        'clip-2',
        'Clip 2',
        { bars: 1, beats: 2, sixteenths: 0 },
        { bars: 0, beats: 1, sixteenths: 0 },
        '#99c9ff'
      ),
    ]

    render(
      <Timeline
        timeline={timeline}
        selectedClipId="clip-1"
        selectedClipIds={['clip-1', 'clip-2']}
        onSelectedClipChange={vi.fn()}
        onSelectedClipIdsChange={vi.fn()}
        onTimelineChange={onTimelineChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 205,
      clientY: 57,
    })
    fireEvent.mouseMove(canvas, {
      clientX: 255,
      clientY: 57,
    })
    fireEvent.mouseUp(canvas)

    const nextTimeline = onTimelineChange.mock.calls[
      onTimelineChange.mock.calls.length - 1
    ]?.[0] as TimelineState
    expect(nextTimeline.tracks[0].clips.find((clip) => clip.id === 'clip-1')?.startTime).toEqual({
      bars: 1,
      beats: 1,
      sixteenths: 0,
    })
    expect(nextTimeline.tracks[0].clips.find((clip) => clip.id === 'clip-2')?.startTime).toEqual({
      bars: 1,
      beats: 3,
      sixteenths: 0,
    })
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

  it('creates a transient time selection by dragging across the ruler', () => {
    const onTimeSelectionChange = vi.fn()

    render(
      <Timeline
        timeline={createTimeline()}
        selectedClipId={null}
        onSelectedClipChange={vi.fn()}
        onTimeSelectionChange={onTimeSelectionChange}
      />
    )

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 230,
      clientY: 32,
    })
    fireEvent.mouseMove(canvas, {
      clientX: 330,
      clientY: 32,
    })
    fireEvent.mouseUp(canvas)

    expect(onTimeSelectionChange).toHaveBeenCalledTimes(1)
    const nextTimeline = onTimeSelectionChange.mock.calls[0][0] as TimelineState
    expect(nextTimeline.timeSelection).toEqual({
      start: { bars: 1, beats: 1, sixteenths: 0 },
      end: { bars: 1, beats: 3, sixteenths: 0 },
    })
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

    const canvas = document.querySelector('canvas')!
    fireEvent.mouseDown(canvas, {
      clientX: 205,
      clientY: 45,
    })
    fireEvent.mouseUp(canvas)

    expect(onSelectedClipChange).toHaveBeenCalledWith(null)
    expect(onSeek).toHaveBeenCalledWith(0.5)
  })
})
