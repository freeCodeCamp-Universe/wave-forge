import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createClip,
  createMidiClip,
  createTimePosition,
  createTrack,
  type TimelineState,
} from './features/timeline/types'

const exportMocks = vi.hoisted(() => ({
  exportWAV: vi.fn(),
  exportStems: vi.fn(),
  clearError: vi.fn(),
  resetExport: vi.fn(),
  cancelExport: vi.fn(),
}))

vi.mock('./features/ui/hooks/useExport', () => ({
  useExport: () => ({
    status: 'idle',
    phase: null,
    progress: 0,
    error: null,
    clearError: exportMocks.clearError,
    resetExport: exportMocks.resetExport,
    cancelExport: exportMocks.cancelExport,
    exportWAV: exportMocks.exportWAV,
    exportStems: exportMocks.exportStems,
  }),
}))

vi.mock('./features/ui/components/TimelineContainer', () => ({
  TimelineContainer: ({
    onTimelineChange,
  }: {
    onTimelineChange: (timeline: TimelineState) => void
  }) => (
    <div>
      <button type="button" onClick={() => onTimelineChange(createExportTimeline('audio'))}>
        Use Audio Timeline
      </button>
      <button type="button" onClick={() => onTimelineChange(createExportTimeline('mixed'))}>
        Use Mixed Timeline
      </button>
      <button type="button" onClick={() => onTimelineChange(createExportTimeline('midi'))}>
        Use MIDI Timeline
      </button>
    </div>
  ),
}))

import App from './App'

const note = { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }

const audioClip = createClip(
  'audio-clip',
  'Audio Clip',
  createTimePosition(),
  createTimePosition(1),
  '#99c9ff',
  'audio-buffer-1'
)

const midiClip = createMidiClip(
  'midi-clip',
  'MIDI Clip',
  createTimePosition(),
  createTimePosition(1),
  '#dbb8ff',
  [note]
)

const createExportTimeline = (kind: 'audio' | 'mixed' | 'midi'): TimelineState => ({
  tracks: [
    {
      ...createTrack('track-1', 'Track 1'),
      clips: kind === 'audio' ? [audioClip] : kind === 'mixed' ? [audioClip, midiClip] : [midiClip],
    },
  ],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: createTimePosition(),
  loopEnabled: false,
  loopStart: createTimePosition(),
  loopEnd: createTimePosition(5),
})

describe('App WAV export with MIDI rendering support', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    exportMocks.exportWAV.mockReset()
    exportMocks.exportWAV.mockResolvedValue(true)
    exportMocks.exportStems.mockReset()
    exportMocks.exportStems.mockResolvedValue(true)
    exportMocks.clearError.mockReset()
    exportMocks.resetExport.mockReset()
    exportMocks.cancelExport.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const clickExportWav = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export WAV' }))
  }

  const clickExportStems = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export Stems' }))
  }

  it('exports audio-only timelines', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Audio Timeline' }))

    clickExportWav()

    await waitFor(() => expect(exportMocks.exportWAV).toHaveBeenCalledTimes(1))
  })

  it('requires playable content before exporting WAV', () => {
    vi.useFakeTimers()
    render(<App />)

    clickExportWav()

    expect(screen.getByText('Add a recording or MIDI notes to start playback.')).toBeInTheDocument()
    expect(exportMocks.exportWAV).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    expect(
      screen.queryByText('Add a recording or MIDI notes to start playback.')
    ).not.toBeInTheDocument()
  })

  it('resets the playback warning timer when the same transient message repeats', () => {
    vi.useFakeTimers()
    render(<App />)

    clickExportWav()

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    clickExportWav()

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByText('Add a recording or MIDI notes to start playback.')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3000)
    })

    expect(
      screen.queryByText('Add a recording or MIDI notes to start playback.')
    ).not.toBeInTheDocument()
  })

  it('exports mixed audio and MIDI timelines', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Mixed Timeline' }))

    clickExportWav()

    await waitFor(() => expect(exportMocks.exportWAV).toHaveBeenCalledTimes(1))
  })

  it('exports MIDI-only timelines', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use MIDI Timeline' }))

    clickExportWav()

    await waitFor(() => expect(exportMocks.exportWAV).toHaveBeenCalledTimes(1))
  })

  it('exports stems from the file menu', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Mixed Timeline' }))

    clickExportStems()

    await waitFor(() => expect(exportMocks.exportStems).toHaveBeenCalledTimes(1))
    expect(exportMocks.exportStems.mock.calls[0][2]).toBe('Untitled Project')
  })

  it('requires playable content before exporting stems', () => {
    vi.useFakeTimers()
    render(<App />)

    clickExportStems()

    expect(screen.getByText('Add a recording or MIDI notes to start playback.')).toBeInTheDocument()
    expect(exportMocks.exportStems).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    expect(
      screen.queryByText('Add a recording or MIDI notes to start playback.')
    ).not.toBeInTheDocument()
  })

  it('shows completed WAV export jobs in the Render Manager', async () => {
    exportMocks.exportWAV.mockImplementation(async (...args) => {
      const onProgress = args[5] as
        | ((progress: { phase: 'rendering' | 'complete'; progress: number }) => void)
        | undefined
      onProgress?.({ phase: 'rendering', progress: 0.5 })
      onProgress?.({ phase: 'complete', progress: 1 })
      return true
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Mixed Timeline' }))

    clickExportWav()

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Render Manager' })).toBeInTheDocument()
    )
    expect(screen.getByText('WAV Export')).toBeInTheDocument()
    expect(screen.getByText('Export Untitled Project WAV')).toBeInTheDocument()
    expect(screen.getByText('0 active · 1 complete')).toBeInTheDocument()
  })
})
