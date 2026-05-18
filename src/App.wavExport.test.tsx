import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createClip,
  createMidiClip,
  createTimePosition,
  createTrack,
  type TimelineState,
} from './features/timeline/types'
import {
  MIDI_ONLY_WAV_EXPORT_UNSUPPORTED,
  MIDI_WAV_EXPORT_WARNING,
} from './features/timeline/wavExportReadiness'

const exportMocks = vi.hoisted(() => ({
  exportWAV: vi.fn(),
  clearError: vi.fn(),
  resetExport: vi.fn(),
}))

vi.mock('./features/ui/hooks/useExport', () => ({
  useExport: () => ({
    status: 'idle',
    phase: null,
    progress: 0,
    error: null,
    clearError: exportMocks.clearError,
    resetExport: exportMocks.resetExport,
    exportWAV: exportMocks.exportWAV,
  }),
}))

vi.mock('./features/ui/components', async () => {
  const actual = await vi.importActual<typeof import('./features/ui/components')>(
    './features/ui/components'
  )

  return {
    ...actual,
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
  }
})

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

describe('App WAV export with MIDI clips', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    exportMocks.exportWAV.mockReset()
    exportMocks.exportWAV.mockResolvedValue(true)
    exportMocks.clearError.mockReset()
    exportMocks.resetExport.mockReset()
  })

  const clickExportWav = () => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export WAV' }))
  }

  it('exports audio-only timelines without a MIDI warning', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Audio Timeline' }))

    clickExportWav()

    await waitFor(() => expect(exportMocks.exportWAV).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(MIDI_WAV_EXPORT_WARNING)).not.toBeInTheDocument()
  })

  it('warns that MIDI is omitted for mixed audio and MIDI timelines', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use Mixed Timeline' }))

    clickExportWav()

    expect(screen.getByText(MIDI_WAV_EXPORT_WARNING)).toBeInTheDocument()
    await waitFor(() => expect(exportMocks.exportWAV).toHaveBeenCalledTimes(1))
  })

  it('blocks MIDI-only WAV export with an unsupported message', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Use MIDI Timeline' }))

    clickExportWav()

    expect(screen.getByText(MIDI_ONLY_WAV_EXPORT_UNSUPPORTED)).toBeInTheDocument()
    expect(exportMocks.exportWAV).not.toHaveBeenCalled()
  })
})
