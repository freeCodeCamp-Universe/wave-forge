import { useState, useCallback } from 'react'
import { TimelineCanvas, useTimelineScroll, getDefaultViewport } from './TimelineCanvas'
import type { TimelineState } from '../types'

const DEFAULT_BEATS_PER_BAR = 4

interface TimelineProps {
  timeline: TimelineState
}

export const Timeline = ({ timeline }: TimelineProps) => {
  const { viewport, handleWheel, setZoom } = useTimelineScroll(getDefaultViewport(DEFAULT_BEATS_PER_BAR))
  const [selectedClipId] = useState<string | null>(null)
  const [selectedTrackId] = useState<string | null>(null)

  const handleZoomIn = useCallback(() => {
    setZoom(viewport.zoom * 1.25)
  }, [viewport.zoom, setZoom])

  const handleZoomOut = useCallback(() => {
    setZoom(viewport.zoom / 1.25)
  }, [viewport.zoom, setZoom])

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
        <button
          onClick={handleZoomOut}
          style={buttonStyle}
        >
          −
        </button>
        <span style={{ color: '#dfdfe2', fontSize: '11px', minWidth: '50px', textAlign: 'center' }}>
          {Math.round(viewport.zoom * 100)}%
        </span>
        <button
          onClick={handleZoomIn}
          style={buttonStyle}
        >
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
          onWheel={handleWheel}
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