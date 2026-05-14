import { useState, useCallback, type RefObject } from 'react'
import { TimelineCanvas, useTimelineScroll, getDefaultViewport } from './TimelineCanvas'
import { RecordingWaveformPreview } from './RecordingWaveformPreview'
import type { TimelineState, TimePosition } from '../types'
import { moveClipInTrack, moveClipToTrack, resizeClipInTrack } from '../operations'
import type { RecordingStateName } from '../../ui/hooks/useRecording'

const DEFAULT_BEATS_PER_BAR = 4

interface TimelineProps {
  timeline: TimelineState
  playheadBeat?: number
  onTimelineChange?: (timeline: TimelineState) => void
  onSeek?: (beat: number) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  recordingPreviewWaveformsRef?: RefObject<Map<string, Float32Array>>
  recordingState?: RecordingStateName
  mediaRecorder?: MediaRecorder | null
}

export const Timeline = ({
  timeline,
  playheadBeat,
  onTimelineChange,
  onSeek,
  onVolumeChange,
  recordingPreviewWaveformsRef,
  recordingState = 'idle',
  mediaRecorder = null,
}: TimelineProps) => {
  const { viewport, handleWheel, setZoom } = useTimelineScroll(
    getDefaultViewport(DEFAULT_BEATS_PER_BAR)
  )
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null)
  const [selectedTrackId] = useState<string | null>(null)

  const handleZoomIn = useCallback(() => {
    setZoom(viewport.zoom * 1.25)
  }, [viewport.zoom, setZoom])

  const handleZoomOut = useCallback(() => {
    setZoom(viewport.zoom / 1.25)
  }, [viewport.zoom, setZoom])

  const handleClipSelect = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId)
  }, [])

  const handleClipMove = useCallback(
    (clipId: string, newStartTime: TimePosition, trackIndex: number) => {
      if (!onTimelineChange) return

      const sourceTrackIndex = timeline.tracks.findIndex((t) =>
        t.clips.some((c) => c.id === clipId)
      )
      if (sourceTrackIndex === -1) return

      if (sourceTrackIndex === trackIndex) {
        const newTimeline = {
          ...timeline,
          tracks: timeline.tracks.map((track, i) =>
            i === sourceTrackIndex ? moveClipInTrack(track, clipId, newStartTime) : track
          ),
        }
        onTimelineChange(newTimeline)
      } else {
        const newTimeline = moveClipToTrack(timeline, clipId, newStartTime, trackIndex)
        onTimelineChange(newTimeline)
      }
    },
    [timeline, onTimelineChange]
  )

  const handleClipResize = useCallback(
    (clipId: string, newDuration: TimePosition) => {
      if (!onTimelineChange) return

      const trackIndex = timeline.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId))
      if (trackIndex === -1) return

      const newTimeline = {
        ...timeline,
        tracks: timeline.tracks.map((track, i) =>
          i === trackIndex ? resizeClipInTrack(track, clipId, newDuration) : track
        ),
      }

      onTimelineChange(newTimeline)
    },
    [timeline, onTimelineChange]
  )

  const handleSeek = useCallback(
    (beat: number) => {
      if (!onSeek) return
      onSeek(beat)
    },
    [onSeek]
  )

  return (
    <div className="timeline">
      <div className="timeline__toolbar">
        <span className="timeline__toolbar-label">Zoom:</span>
        <button onClick={handleZoomOut} className="timeline__toolbar-btn">
          −
        </button>
        <span className="timeline__toolbar-value">{Math.round(viewport.zoom * 100)}%</span>
        <button onClick={handleZoomIn} className="timeline__toolbar-btn">
          +
        </button>
        <span className="timeline__toolbar-label timeline__toolbar-label--spaced">
          BPM: {timeline.bpm}
        </span>
        <span className="timeline__toolbar-label timeline__toolbar-label--spaced">
          Tracks: {timeline.tracks.length}
        </span>
      </div>
      <div className="timeline__canvas-area">
        <TimelineCanvas
          timeline={timeline}
          viewport={viewport}
          selectedClipId={selectedClipId}
          selectedTrackId={selectedTrackId}
          playheadBeat={playheadBeat}
          onWheel={handleWheel}
          onClipSelect={handleClipSelect}
          onClipMove={handleClipMove}
          onClipResize={handleClipResize}
          onSeek={handleSeek}
          onVolumeChange={onVolumeChange}
          onSnapEnabled={true}
          recordingPreviewWaveformsRef={recordingPreviewWaveformsRef}
        />
        <RecordingWaveformPreview
          timeline={timeline}
          viewport={viewport}
          recordingState={recordingState}
          mediaRecorder={mediaRecorder}
        />
      </div>
    </div>
  )
}

export type { TimelineProps }
export { getDefaultViewport } from './TimelineCanvas'
