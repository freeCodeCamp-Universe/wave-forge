import type { RefObject } from 'react'
import type { TimelineState } from '../../timeline/types'
import { Timeline } from '../../timeline/components'
import type { RecordingStateName } from '../hooks/useRecording'

export interface TimelineContainerProps {
  timeline: TimelineState
  onTimelineChange?: (timeline: TimelineState) => void
  emptyHint?: string
  /** Live playhead position in seconds from the audio transport */
  playheadSeconds?: number
  onSeek?: (beat: number) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  recordingPreviewWaveformsRef?: RefObject<Map<string, Float32Array>>
  recordingState?: RecordingStateName
  mediaRecorder?: MediaRecorder | null
}

export const TimelineContainer = ({
  timeline,
  onTimelineChange,
  emptyHint = 'Add tracks to begin',
  playheadSeconds,
  onSeek,
  onVolumeChange,
  recordingPreviewWaveformsRef,
  recordingState,
  mediaRecorder,
}: TimelineContainerProps) => {
  const playheadBeat =
    playheadSeconds !== undefined ? playheadSeconds * (timeline.bpm / 60) : undefined

  if (timeline.tracks.length === 0) {
    return (
      <div className="daw-timeline-panel">
        <div className="timeline-empty">
          <span className="timeline-hint">{emptyHint}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="daw-timeline-panel daw-timeline-panel--canvas">
      <Timeline
        timeline={timeline}
        playheadBeat={playheadBeat}
        onTimelineChange={onTimelineChange}
        onSeek={onSeek}
        onVolumeChange={onVolumeChange}
        recordingPreviewWaveformsRef={recordingPreviewWaveformsRef}
        recordingState={recordingState}
        mediaRecorder={mediaRecorder}
      />
    </div>
  )
}
