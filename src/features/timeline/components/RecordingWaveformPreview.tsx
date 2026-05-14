import { LiveAudioVisualizer } from 'react-audio-visualize'
import type { RecordingStateName } from '../../ui/hooks/useRecording'
import type { Clip, TimelineState } from '../types'
import type { TimelineViewport } from './TimelineCanvas'
import { HEADER_HEIGHT, TRACK_HEADER_WIDTH, TRACK_HEIGHT } from './TimelineCanvas'

interface RecordingWaveformPreviewProps {
  timeline: TimelineState
  viewport: TimelineViewport
  recordingState: RecordingStateName
  mediaRecorder: MediaRecorder | null
}

const timePositionToBeats = (
  time: Clip['startTime'],
  beatsPerBar: number,
  includeLeadingBar = true
): number => {
  const barOffset = includeLeadingBar ? time.bars - 1 : Math.max(0, time.bars - 1)
  return barOffset * beatsPerBar + time.beats + time.sixteenths / 4
}

export const RecordingWaveformPreview = ({
  timeline,
  viewport,
  recordingState,
  mediaRecorder,
}: RecordingWaveformPreviewProps) => {
  if (recordingState !== 'recording' || !mediaRecorder) {
    return null
  }

  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat
  const previewClips = timeline.tracks.flatMap((track, trackIndex) =>
    track.clips
      .filter((clip) => clip.isRecordingPreview === true)
      .map((clip) => ({ clip, trackIndex }))
  )

  if (previewClips.length === 0) {
    return null
  }

  return (
    <div className="recording-waveform-preview-layer" aria-hidden="true">
      {previewClips.map(({ clip, trackIndex }) => {
        const clipStartBeats = timePositionToBeats(clip.startTime, viewport.beatsPerBar)
        const clipDurationBeats = timePositionToBeats(clip.duration, viewport.beatsPerBar, false)
        const x = (clipStartBeats - startBeat) * pixelsPerBeat + TRACK_HEADER_WIDTH
        const y = trackIndex * TRACK_HEIGHT + HEADER_HEIGHT + 4
        const width = Math.max(1, clipDurationBeats * pixelsPerBeat)
        const height = TRACK_HEIGHT - 8

        if (x + width < TRACK_HEADER_WIDTH) {
          return null
        }

        return (
          <div
            className="recording-waveform-preview"
            data-testid="recording-waveform-preview"
            key={clip.id}
            style={{
              left: x,
              top: y,
              width,
              height,
            }}
          >
            <LiveAudioVisualizer
              mediaRecorder={mediaRecorder}
              width={width}
              height={height}
              barWidth={2}
              gap={1}
              smoothingTimeConstant={0.55}
              backgroundColor="transparent"
              barColor="rgba(255, 173, 173, 0.92)"
            />
          </div>
        )
      })}
    </div>
  )
}
