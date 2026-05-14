import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RecordingWaveformPreview } from './RecordingWaveformPreview'
import { getDefaultViewport } from './TimelineCanvas'
import type { TimelineState } from '../types'
import type { RecordingStateName } from '../../ui/hooks/useRecording'

vi.mock('react-audio-visualize', () => ({
  LiveAudioVisualizer: ({ mediaRecorder }: { mediaRecorder: MediaRecorder }) => (
    <canvas
      data-media-recorder={mediaRecorder ? 'present' : 'missing'}
      data-testid="live-audio-visualizer"
    />
  ),
}))

const mediaRecorder = {} as MediaRecorder

const createTimeline = (isRecordingPreview = true): TimelineState => ({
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
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      clips: [
        {
          id: 'clip-1',
          name: 'Recording...',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 1, beats: 1, sixteenths: 0 },
          color: '#ffadad',
          isRecordingPreview,
        },
      ],
    },
  ],
})

describe('RecordingWaveformPreview', () => {
  it('renders the live visualizer while actively recording a temporary preview clip', () => {
    render(
      <RecordingWaveformPreview
        timeline={createTimeline()}
        viewport={getDefaultViewport()}
        recordingState="recording"
        mediaRecorder={mediaRecorder}
      />
    )

    expect(screen.getByTestId('recording-waveform-preview')).toBeInTheDocument()
    expect(screen.getByTestId('live-audio-visualizer')).toHaveAttribute(
      'data-media-recorder',
      'present'
    )
  })

  it.each<RecordingStateName>(['idle', 'requesting-permission', 'countdown', 'stopping', 'error'])(
    'does not render during %s',
    (recordingState) => {
      render(
        <RecordingWaveformPreview
          timeline={createTimeline()}
          viewport={getDefaultViewport()}
          recordingState={recordingState}
          mediaRecorder={mediaRecorder}
        />
      )

      expect(screen.queryByTestId('recording-waveform-preview')).not.toBeInTheDocument()
      expect(screen.queryByTestId('live-audio-visualizer')).not.toBeInTheDocument()
    }
  )

  it('does not render without a MediaRecorder or a temporary live clip', () => {
    const { rerender } = render(
      <RecordingWaveformPreview
        timeline={createTimeline()}
        viewport={getDefaultViewport()}
        recordingState="recording"
        mediaRecorder={null}
      />
    )

    expect(screen.queryByTestId('live-audio-visualizer')).not.toBeInTheDocument()

    rerender(
      <RecordingWaveformPreview
        timeline={createTimeline(false)}
        viewport={getDefaultViewport()}
        recordingState="recording"
        mediaRecorder={mediaRecorder}
      />
    )

    expect(screen.queryByTestId('live-audio-visualizer')).not.toBeInTheDocument()
  })
})
