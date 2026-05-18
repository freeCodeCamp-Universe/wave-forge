import { useEffect, useRef, useState, useCallback, type RefObject } from 'react'
import {
  HEADER_HEIGHT,
  TimelineCanvas,
  TRACK_HEIGHT,
  useTimelineScroll,
  getDefaultViewport,
  getFitTimelineViewport,
  getFollowPlayheadScrollX,
} from './TimelineCanvas'
import { RecordingWaveformPreview } from './RecordingWaveformPreview'
import type { TimelineState, TimePosition } from '../types'
import { moveClipInTrack, moveClipToTrack, resizeClipInTrack } from '../operations'
import type { RecordingStateName } from '../../ui/hooks/useRecording'
import { TrackControlButtons } from '../../ui/components/TrackList'

const DEFAULT_BEATS_PER_BAR = 4

export type TimelineViewCommandAction = 'zoom-in' | 'zoom-out' | 'fit'

export interface TimelineViewCommand {
  id: number
  action: TimelineViewCommandAction
}

interface TimelineProps {
  timeline: TimelineState
  playheadBeat?: number
  selectedClipId: string | null
  onSelectedClipChange: (clipId: string | null) => void
  onTimelineChange?: (timeline: TimelineState) => void
  onCreateMidiClip?: () => void
  onSeek?: (beat: number) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onSelectTrack?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  selectedTrackId?: string | null
  recordingPreviewWaveformsRef?: RefObject<Map<string, Float32Array>>
  recordingState?: RecordingStateName
  mediaRecorder?: MediaRecorder | null
  viewCommand?: TimelineViewCommand | null
  isPlayheadFollowActive?: boolean
  playheadFollowResetKey?: number
}

export const Timeline = ({
  timeline,
  playheadBeat,
  selectedClipId,
  onSelectedClipChange,
  onTimelineChange,
  onCreateMidiClip,
  onSeek,
  onVolumeChange,
  onSelectTrack,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
  selectedTrackId: externalSelectedTrackId,
  recordingPreviewWaveformsRef,
  recordingState = 'idle',
  mediaRecorder = null,
  viewCommand = null,
  isPlayheadFollowActive = false,
  playheadFollowResetKey = 0,
}: TimelineProps) => {
  const { viewport, handleWheel, setZoom, setScrollX, setViewport } = useTimelineScroll(
    getDefaultViewport(DEFAULT_BEATS_PER_BAR)
  )
  const [isFollowPlayheadEnabled, setIsFollowPlayheadEnabled] = useState(true)
  const [localSelectedTrackId, setLocalSelectedTrackId] = useState<string | null>(null)
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const handledViewCommandIdRef = useRef<number | null>(null)
  const selectedTrackId = externalSelectedTrackId ?? localSelectedTrackId

  const handleZoomIn = useCallback(() => {
    setZoom(viewport.zoom * 1.25)
  }, [viewport.zoom, setZoom])

  const handleZoomOut = useCallback(() => {
    setZoom(viewport.zoom / 1.25)
  }, [viewport.zoom, setZoom])

  useEffect(() => {
    if (!viewCommand) return
    if (handledViewCommandIdRef.current === viewCommand.id) return
    handledViewCommandIdRef.current = viewCommand.id

    if (viewCommand.action === 'zoom-in') {
      setZoom(viewport.zoom * 1.25)
      return
    }

    if (viewCommand.action === 'zoom-out') {
      setZoom(viewport.zoom / 1.25)
      return
    }

    const width = canvasAreaRef.current?.getBoundingClientRect().width ?? 0
    setViewport(getFitTimelineViewport(timeline, viewport, width))
  }, [setViewport, setZoom, timeline, viewCommand, viewport])

  useEffect(() => {
    setScrollX(0)
  }, [playheadFollowResetKey, setScrollX])

  useEffect(() => {
    if (!isFollowPlayheadEnabled || !isPlayheadFollowActive) return
    if (playheadBeat === undefined) return

    const width = canvasAreaRef.current?.getBoundingClientRect().width ?? 0
    if (width <= 0) return

    // Manual wheel scrolling stays simple: follow remains enabled and resumes on the next
    // transport tick, matching DAW-style "always follow while enabled" behavior.
    setScrollX(getFollowPlayheadScrollX(playheadBeat, viewport, width))
  }, [isFollowPlayheadEnabled, isPlayheadFollowActive, playheadBeat, setScrollX, viewport])

  const handleClipSelect = useCallback(
    (clipId: string | null) => {
      onSelectedClipChange(clipId)
    },
    [onSelectedClipChange]
  )

  const handleTrackSelect = useCallback(
    (trackId: string) => {
      setLocalSelectedTrackId(trackId)
      onSelectTrack?.(trackId)
    },
    [onSelectTrack]
  )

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
    (clipId: string, newDuration: TimePosition, newStartTime?: TimePosition) => {
      if (!onTimelineChange) return

      const trackIndex = timeline.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId))
      if (trackIndex === -1) return

      const newTimeline = {
        ...timeline,
        tracks: timeline.tracks.map((track, i) =>
          i === trackIndex
            ? resizeClipInTrack(
                newStartTime ? moveClipInTrack(track, clipId, newStartTime) : track,
                clipId,
                newDuration
              )
            : track
        ),
      }

      onTimelineChange(newTimeline)
    },
    [timeline, onTimelineChange]
  )

  const handleSeek = useCallback(
    (beat: number) => {
      if (!onSeek) return
      onSeek(Number.isFinite(beat) ? Math.max(0, beat) : 0)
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
        <button type="button" onClick={onCreateMidiClip} className="timeline__toolbar-command">
          New MIDI Clip
        </button>
        <button
          type="button"
          className={`timeline__toolbar-command timeline__toolbar-command--follow${isFollowPlayheadEnabled ? ' timeline__toolbar-command--active' : ''}`}
          aria-pressed={isFollowPlayheadEnabled}
          onClick={() => setIsFollowPlayheadEnabled((current) => !current)}
        >
          Follow
        </button>
      </div>
      <div className="timeline__canvas-area" ref={canvasAreaRef}>
        <div className="timeline-track-controls" aria-label="Timeline track controls">
          {timeline.tracks.map((track, index) => (
            <div
              className={`timeline-track-controls__row${track.isArmed ? ' timeline-track-controls__row--armed' : ''}${selectedTrackId === track.id ? ' timeline-track-controls__row--selected' : ''}`}
              key={track.id}
              style={{ top: HEADER_HEIGHT + index * TRACK_HEIGHT }}
              onClick={() => handleTrackSelect(track.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  handleTrackSelect(track.id)
                }
              }}
            >
              <TrackControlButtons
                track={track}
                onToggleArm={onToggleArm}
                onToggleMute={onToggleMute}
                onToggleSolo={onToggleSolo}
              />
            </div>
          ))}
        </div>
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
export { getDefaultViewport }
