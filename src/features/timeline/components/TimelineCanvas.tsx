import { useCallback, useEffect, useRef, useState } from 'react'
import type { TimelineState, TimePosition, Clip, Track } from '../types'

const TRACK_HEIGHT = 80
const TRACK_HEADER_WIDTH = 180
const HEADER_HEIGHT = 30
const MIN_ZOOM = 0.1
const MAX_ZOOM = 10
const RESIZE_HANDLE_WIDTH = 8
const SNAP_RESOLUTION = 0.25

export interface TimelineViewport {
  scrollX: number
  zoom: number
  pixelsPerBeat: number
  beatsPerBar: number
}

export interface ClipHitResult {
  clip: Clip
  trackIndex: number
  edge: 'left' | 'right' | 'body' | null
}

export const getDefaultViewport = (beatsPerBar = 4): TimelineViewport => ({
  scrollX: 0,
  zoom: 1,
  pixelsPerBeat: 50,
  beatsPerBar,
})

export const timePositionToPixels = (time: TimePosition, viewport: TimelineViewport): number => {
  const totalBeats = (time.bars - 1) * viewport.beatsPerBar + time.beats + time.sixteenths / 4
  return totalBeats * viewport.pixelsPerBeat * viewport.zoom
}

export const pixelsToTimePosition = (pixels: number, viewport: TimelineViewport): TimePosition => {
  const totalBeats = pixels / (viewport.pixelsPerBeat * viewport.zoom)
  const bars = Math.floor(totalBeats / viewport.beatsPerBar) + 1
  const remainingBeats = Math.floor(totalBeats % viewport.beatsPerBar)
  const sixteenths = Math.floor((totalBeats % 1) * 4)

  return { bars, beats: remainingBeats, sixteenths }
}

export const snapToGrid = (time: TimePosition): TimePosition => {
  const totalBeats = (time.bars - 1) * 4 + time.beats + time.sixteenths / 4
  const snappedBeats = Math.round(totalBeats / SNAP_RESOLUTION) * SNAP_RESOLUTION
  return beatsToTimePosition(snappedBeats, [4, 4])
}

const beatsToTimePosition = (beats: number, timeSignature: [number, number]): TimePosition => {
  const beatsPerBar = timeSignature[0]
  const fullBars = Math.floor(beats / beatsPerBar) + 1
  const remainingBeats = Math.floor(beats % beatsPerBar)
  const sixteenths = Math.floor((beats % 1) * 4)
  return { bars: fullBars, beats: remainingBeats, sixteenths }
}

const addTimePositions = (a: TimePosition, b: TimePosition): TimePosition => {
  const totalSixteenths = a.sixteenths + b.sixteenths
  const newSixteenths = totalSixteenths % 4
  const carryBeats = Math.floor(totalSixteenths / 4)

  const totalBeats = a.beats + b.beats + carryBeats
  const newBeats = totalBeats % 4
  const carryBars = Math.floor(totalBeats / 4)

  return {
    bars: a.bars + b.bars + carryBars,
    beats: newBeats,
    sixteenths: newSixteenths,
  }
}

export const hitTestClip = (
  x: number,
  y: number,
  timeline: TimelineState,
  viewport: TimelineViewport
): ClipHitResult | null => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat

  const trackIndex = Math.floor((y - HEADER_HEIGHT) / TRACK_HEIGHT)
  if (trackIndex < 0 || trackIndex >= timeline.tracks.length) {
    return null
  }

  const track = timeline.tracks[trackIndex]
  const xInTimeline = x - TRACK_HEADER_WIDTH

  if (xInTimeline < 0) {
    return { clip: track.clips[0], trackIndex, edge: null }
  }

  for (const clip of track.clips) {
    const clipStartBeats =
      (clip.startTime.bars - 1) * viewport.beatsPerBar +
      clip.startTime.beats +
      clip.startTime.sixteenths / 4
    const clipDurationBeats =
      (clip.duration.bars - 1) * viewport.beatsPerBar +
      clip.duration.beats +
      clip.duration.sixteenths / 4

    const clipX = (clipStartBeats - startBeat) * pixelsPerBeat
    const clipWidth = clipDurationBeats * pixelsPerBeat

    if (xInTimeline >= clipX && xInTimeline <= clipX + clipWidth) {
      let edge: 'left' | 'right' | 'body' | null = 'body'

      if (xInTimeline <= clipX + RESIZE_HANDLE_WIDTH) {
        edge = 'left'
      } else if (xInTimeline >= clipX + clipWidth - RESIZE_HANDLE_WIDTH) {
        edge = 'right'
      }

      return { clip, trackIndex, edge }
    }
  }

  return null
}

const drawRuler = (
  ctx: CanvasRenderingContext2D,
  viewport: TimelineViewport,
  width: number,
  startBeat: number
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBar = Math.floor(startBeat / viewport.beatsPerBar) + 1

  ctx.fillStyle = '#1b1b32'
  ctx.fillRect(0, 0, width, HEADER_HEIGHT)

  ctx.fillStyle = '#858591'
  ctx.font = '11px "Fira Mono", monospace'
  ctx.textAlign = 'center'

  for (let bar = startBar; bar <= startBar + 20; bar++) {
    const beat = (bar - 1) * viewport.beatsPerBar
    const x = (beat - startBeat) * pixelsPerBeat

    if (x < -50 || x > width + 50) continue

    ctx.fillText(String(bar), x, 18)

    ctx.strokeStyle = '#4b4b5f'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, 20)
    ctx.lineTo(x, HEADER_HEIGHT)
    ctx.stroke()
  }
}

const drawClip = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  trackIndex: number,
  viewport: TimelineViewport,
  startBeat: number,
  isSelected: boolean,
  isDragging: boolean
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const clipStartBeats =
    (clip.startTime.bars - 1) * viewport.beatsPerBar +
    clip.startTime.beats +
    clip.startTime.sixteenths / 4
  const clipDurationBeats =
    (clip.duration.bars - 1) * viewport.beatsPerBar +
    clip.duration.beats +
    clip.duration.sixteenths / 4

  const x = (clipStartBeats - startBeat) * pixelsPerBeat + TRACK_HEADER_WIDTH
  const y = trackIndex * TRACK_HEIGHT + HEADER_HEIGHT + 4
  const width = clipDurationBeats * pixelsPerBeat
  const height = TRACK_HEIGHT - 8

  if (x + width < TRACK_HEADER_WIDTH || x > ctx.canvas.width) return

  ctx.fillStyle = isDragging ? clip.color + '60' : clip.color + '40'
  ctx.strokeStyle = isSelected ? '#ffffff' : clip.color
  ctx.lineWidth = isSelected ? 2 : 1

  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.fill()
  ctx.stroke()

  if (clip.waveformData && clip.waveformData.length > 0 && width > 8) {
    const centerY = y + height / 2
    const drawableWidth = Math.max(1, width - 12)
    const stepX = drawableWidth / Math.max(1, clip.waveformData.length - 1)
    const amplitudeScale = (height - 24) / 2

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, 4)
    ctx.clip()

    ctx.strokeStyle = '#f5f6f7'
    ctx.lineWidth = 1
    ctx.beginPath()

    clip.waveformData.forEach((amplitude, index) => {
      const sampleX = x + 6 + index * stepX
      const sampleHeight = Math.max(1, amplitude * amplitudeScale)

      ctx.moveTo(sampleX, centerY - sampleHeight)
      ctx.lineTo(sampleX, centerY + sampleHeight)
    })

    ctx.stroke()
    ctx.restore()
  }

  if (width > 40) {
    ctx.fillStyle = '#ffffff'
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(clip.name, x + 6, y + 20)
  }

  if (isSelected && width > 20) {
    ctx.fillStyle = '#ffffff80'
    ctx.fillRect(x, y, RESIZE_HANDLE_WIDTH, height)
    ctx.fillRect(x + width - RESIZE_HANDLE_WIDTH, y, RESIZE_HANDLE_WIDTH, height)
  }
}

const drawTrackHeaders = (
  ctx: CanvasRenderingContext2D,
  tracks: Track[],
  selectedTrackId: string | null
): void => {
  ctx.fillStyle = '#1b1b32'
  ctx.fillRect(0, 0, TRACK_HEADER_WIDTH, ctx.canvas.height)

  tracks.forEach((track, index) => {
    const y = index * TRACK_HEIGHT + HEADER_HEIGHT
    const isSelected = track.id === selectedTrackId

    if (isSelected) {
      ctx.fillStyle = '#2a2a40'
      ctx.fillRect(0, y, TRACK_HEADER_WIDTH, TRACK_HEIGHT)
    }

    ctx.fillStyle = isSelected ? '#f5f6f7' : '#dfdfe2'
    ctx.font = '13px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(track.name, 8, y + 30)

    ctx.fillStyle = '#858591'
    ctx.font = '10px "Fira Mono", monospace'
    const status = track.muted ? 'M' : track.solo ? 'S' : ''
    if (status) {
      ctx.fillText(status, 8, y + 50)
    }
  })
}

const drawTracks = (
  ctx: CanvasRenderingContext2D,
  tracks: Track[],
  viewport: TimelineViewport,
  startBeat: number,
  selectedClipId: string | null,
  draggingClipId: string | null
): void => {
  ctx.fillStyle = '#1b1b32'
  ctx.fillRect(
    TRACK_HEADER_WIDTH,
    HEADER_HEIGHT,
    ctx.canvas.width - TRACK_HEADER_WIDTH,
    ctx.canvas.height - HEADER_HEIGHT
  )

  tracks.forEach((track, index) => {
    const y = index * TRACK_HEIGHT + HEADER_HEIGHT + TRACK_HEIGHT

    ctx.strokeStyle = '#3b3b4f'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(TRACK_HEADER_WIDTH, y)
    ctx.lineTo(ctx.canvas.width, y)
    ctx.stroke()

    track.clips.forEach((clip) => {
      drawClip(
        ctx,
        clip,
        index,
        viewport,
        startBeat,
        clip.id === selectedClipId,
        clip.id === draggingClipId
      )
    })
  })
}

const drawPlayhead = (
  ctx: CanvasRenderingContext2D,
  currentBeat: number,
  viewport: TimelineViewport,
  startBeat: number
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const x = (currentBeat - startBeat) * pixelsPerBeat + TRACK_HEADER_WIDTH

  ctx.strokeStyle = '#acd157'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, 0)
  ctx.lineTo(x, ctx.canvas.height)
  ctx.stroke()

  ctx.fillStyle = '#acd157'
  ctx.beginPath()
  ctx.moveTo(x - 6, 0)
  ctx.lineTo(x + 6, 0)
  ctx.lineTo(x, 10)
  ctx.closePath()
  ctx.fill()
}

export interface TimelineRendererConfig {
  width: number
  height: number
}

export interface TimelineRenderOptions {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedTrackId: string | null
  draggingClipId: string | null
  /** Live playhead position in beats, overrides timeline.currentTime when provided */
  playheadBeat?: number
}

export const renderTimeline = (
  ctx: CanvasRenderingContext2D,
  options: TimelineRenderOptions
): void => {
  const { timeline, viewport, draggingClipId, playheadBeat } = options
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  drawRuler(ctx, viewport, ctx.canvas.width, startBeat)
  drawTrackHeaders(ctx, timeline.tracks, options.selectedTrackId)
  drawTracks(ctx, timeline.tracks, viewport, startBeat, options.selectedClipId, draggingClipId)

  const currentBeat =
    playheadBeat !== undefined
      ? playheadBeat
      : (timeline.currentTime.bars - 1) * timeline.timeSignature[0] +
        timeline.currentTime.beats +
        timeline.currentTime.sixteenths / 4
  drawPlayhead(ctx, currentBeat, viewport, startBeat)
}

interface UseTimelineScrollReturn {
  viewport: TimelineViewport
  handleWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
  setZoom: (zoom: number) => void
  setScrollX: (scrollX: number) => void
}

export const useTimelineScroll = (initialViewport?: TimelineViewport): UseTimelineScrollReturn => {
  const [viewport, setViewport] = useState(initialViewport ?? getDefaultViewport())

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()

    setViewport((prev) => {
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY > 0 ? 0.9 : 1.1
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * delta))
        return { ...prev, zoom: newZoom }
      }

      const newScrollX = Math.max(0, prev.scrollX + e.deltaX + e.deltaY)
      return { ...prev, scrollX: newScrollX }
    })
  }, [])

  const setZoom = useCallback((zoom: number) => {
    setViewport((prev) => ({
      ...prev,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
    }))
  }, [])

  const setScrollX = useCallback((scrollX: number) => {
    setViewport((prev) => ({ ...prev, scrollX: Math.max(0, scrollX) }))
  }, [])

  return { viewport, handleWheel, setZoom, setScrollX }
}

interface TimelineCanvasProps {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedTrackId: string | null
  draggingClipId: string | null
  playheadBeat?: number
  onWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
  onClipSelect: (clipId: string | null) => void
  onClipMove: (clipId: string, newStartTime: TimePosition, trackIndex: number) => void
  onClipResize: (clipId: string, newDuration: TimePosition) => void
  onSnapEnabled?: boolean
}

export const TimelineCanvas = ({
  timeline,
  viewport,
  selectedClipId,
  selectedTrackId,
  draggingClipId,
  playheadBeat,
  onWheel,
  onClipSelect,
  onClipMove,
  onClipResize,
  onSnapEnabled = true,
}: TimelineCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [dragState, setDragState] = useState<{
    clipId: string
    edge: 'left' | 'right' | 'body'
    startX: number
    originalStart: TimePosition
    originalDuration: TimePosition
    originalTrackIndex: number
  } | null>(null)

  const getMousePos = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [])

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(e)
      if (!pos) return

      const hit = hitTestClip(pos.x, pos.y, timeline, viewport)
      if (hit) {
        onClipSelect(hit.clip.id)
        setDragState({
          clipId: hit.clip.id,
          edge: hit.edge || 'body',
          startX: pos.x,
          originalStart: hit.clip.startTime,
          originalDuration: hit.clip.duration,
          originalTrackIndex: hit.trackIndex,
        })
        setIsDragging(true)
      } else {
        onClipSelect(null)
      }
    },
    [timeline, viewport, getMousePos, onClipSelect]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(e)
      if (!pos) return

      if (!isDragging || !dragState) {
        const hit = hitTestClip(pos.x, pos.y, timeline, viewport)
        if (hit?.edge) {
          canvasRef.current!.style.cursor = hit.edge === 'body' ? 'move' : 'ew-resize'
        } else if (hit) {
          canvasRef.current!.style.cursor = 'move'
        } else {
          canvasRef.current!.style.cursor = 'default'
        }
        return
      }

      const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
      const deltaPixels = pos.x - dragState.startX
      const deltaBeats = deltaPixels / pixelsPerBeat
      const deltaTime = beatsToTimePosition(deltaBeats, [4, 4])

      if (dragState.edge === 'body') {
        const newStart = addTimePositions(dragState.originalStart, deltaTime)
        const snapped = onSnapEnabled ? snapToGrid(newStart) : newStart
        onClipMove(dragState.clipId, snapped, dragState.originalTrackIndex)
      } else if (dragState.edge === 'right') {
        const newDuration = addTimePositions(dragState.originalDuration, deltaTime)
        const snapped = onSnapEnabled ? snapToGrid(newDuration) : newDuration
        if (newDuration.bars > 0 || newDuration.beats > 0 || newDuration.sixteenths > 0) {
          onClipResize(dragState.clipId, snapped)
        }
      }
    },
    [
      isDragging,
      dragState,
      timeline,
      viewport,
      getMousePos,
      onClipMove,
      onClipResize,
      onSnapEnabled,
    ]
  )

  const handleMouseUp = useCallback(() => {
    setIsDragging(false)
    setDragState(null)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()

    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    ctx.scale(dpr, dpr)

    renderTimeline(ctx, {
      timeline,
      viewport,
      selectedClipId,
      selectedTrackId,
      draggingClipId: isDragging ? draggingClipId : null,
      playheadBeat,
    })
  }, [
    timeline,
    viewport,
    selectedClipId,
    selectedTrackId,
    isDragging,
    draggingClipId,
    playheadBeat,
  ])

  useEffect(() => {
    const handleGlobalMouseUp = () => handleMouseUp()
    window.addEventListener('mouseup', handleGlobalMouseUp)
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp)
  }, [handleMouseUp])

  return (
    <canvas
      ref={canvasRef}
      onWheel={onWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        cursor: 'default',
        background: '#0a0a23',
      }}
    />
  )
}

export { TRACK_HEIGHT, TRACK_HEADER_WIDTH, HEADER_HEIGHT }
