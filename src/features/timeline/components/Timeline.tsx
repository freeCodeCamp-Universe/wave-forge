import { useState, useCallback } from 'react'
import { TimelineCanvas, useTimelineScroll, getDefaultViewport } from './TimelineCanvas'
import type { TimelineState, TimePosition } from '../types'
import { moveClipInTrack, moveClipToTrack, resizeClipInTrack } from '../operations'

const DEFAULT_BEATS_PER_BAR = 4

interface TimelineProps {
  timeline: TimelineState
  playheadBeat?: number
  onTimelineChange?: (timeline: TimelineState) => void
  onSeek?: (beat: number) => void
  onVolumeChange?: (trackId: string, volume: number) => void
}

export const Timeline = ({ timeline, playheadBeat, onTimelineChange, onSeek, onVolumeChange }: TimelineProps) => {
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
            i === sourceTrackIndex
              ? moveClipInTrack(track, clipId, newStartTime)
              : track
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
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        background: '#0a0a23',
        fontFamily: '"Fira Mono", monospace',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 12px',
          background: '#1b1b32',
          borderBottom: '1px solid #3b3b4f',
        }}
      >
        <span style={{ color: '#858591', fontSize: '12px' }}>Zoom:</span>
        <button onClick={handleZoomOut} style={buttonStyle}>
          −
        </button>
        <span style={{ color: '#dfdfe2', fontSize: '11px', minWidth: '50px', textAlign: 'center' }}>
          {Math.round(viewport.zoom * 100)}%
        </span>
        <button onClick={handleZoomIn} style={buttonStyle}>
          +
        </button>
        <span style={{ color: '#858591', fontSize: '12px', marginLeft: '16px' }}>
          BPM: {timeline.bpm}
        </span>
        <span style={{ color: '#858591', fontSize: '12px', marginLeft: '16px' }}>
          Tracks: {timeline.tracks.length}
        </span>
      </div>
      <div style={{ flex: 1, position: 'relative' }}>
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
        />
      </div>
    </div>
  )
}

const buttonStyle: React.CSSProperties = {
  background: '#2a2a40',
  border: '1px solid #3b3b4f',
  color: '#dfdfe2',
  width: '24px',
  height: '24px',
  borderRadius: '3px',
  cursor: 'pointer',
  fontSize: '14px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

export type { TimelineProps }
export { getDefaultViewport } from './TimelineCanvas'
