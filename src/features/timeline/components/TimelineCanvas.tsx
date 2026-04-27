import { useCallback, useEffect, useRef, useState } from 'react'
import type { TimelineState, TimePosition, Clip, Track } from '../types'

const TRACK_HEIGHT = 80
const TRACK_HEADER_WIDTH = 180
const HEADER_HEIGHT = 30
const MIN_ZOOM = 0.1
const MAX_ZOOM = 10

export interface TimelineViewport {
  scrollX: number
  zoom: number
  pixelsPerBeat: number
  beatsPerBar: number
}

export const getDefaultViewport = (beatsPerBar = 4): TimelineViewport => ({
  scrollX: 0,
  zoom: 1,
  pixelsPerBeat: 50,
  beatsPerBar,
})

export const timePositionToPixels = (
  time: TimePosition,
  viewport: TimelineViewport,
): number => {
  const totalBeats = (time.bars - 1) * viewport.beatsPerBar + time.beats + time.sixteenths / 4
  return totalBeats * viewport.pixelsPerBeat * viewport.zoom
}

export const pixelsToTimePosition = (
  pixels: number,
  viewport: TimelineViewport,
): TimePosition => {
  const totalBeats = pixels / (viewport.pixelsPerBeat * viewport.zoom)
  const bars = Math.floor(totalBeats / viewport.beatsPerBar) + 1
  const remainingBeats = Math.floor(totalBeats % viewport.beatsPerBar)
  const sixteenths = Math.floor((totalBeats % 1) * 4)

  return { bars, beats: remainingBeats, sixteenths }
}

const drawRuler = (
  ctx: CanvasRenderingContext2D,
  viewport: TimelineViewport,
  width: number,
  startBeat: number,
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
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const clipStartBeats = (clip.startTime.bars - 1) * viewport.beatsPerBar + clip.startTime.beats + clip.startTime.sixteenths / 4
  const clipDurationBeats = (clip.duration.bars - 1) * viewport.beatsPerBar + clip.duration.beats + clip.duration.sixteenths / 4

  const x = (clipStartBeats - startBeat) * pixelsPerBeat
  const y = trackIndex * TRACK_HEIGHT + 4
  const width = clipDurationBeats * pixelsPerBeat
  const height = TRACK_HEIGHT - 8

  if (x + width < 0 || x > ctx.canvas.width) return

  ctx.fillStyle = clip.color + '40'
  ctx.strokeStyle = isSelected ? '#ffffff' : clip.color
  ctx.lineWidth = isSelected ? 2 : 1

  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.fill()
  ctx.stroke()

  if (width > 40) {
    ctx.fillStyle = '#ffffff'
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(clip.name, x + 6, y + 20)
  }
}

const drawTrackHeaders = (
  ctx: CanvasRenderingContext2D,
  tracks: Track[],
  selectedTrackId: string | null,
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
): void => {
  ctx.fillStyle = '#1b1b32'
  ctx.fillRect(TRACK_HEADER_WIDTH, HEADER_HEIGHT, ctx.canvas.width - TRACK_HEADER_WIDTH, ctx.canvas.height - HEADER_HEIGHT)

  tracks.forEach((track, index) => {
    const y = index * TRACK_HEIGHT + HEADER_HEIGHT + TRACK_HEIGHT

    ctx.strokeStyle = '#3b3b4f'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(TRACK_HEADER_WIDTH, y)
    ctx.lineTo(ctx.canvas.width, y)
    ctx.stroke()

    track.clips.forEach(clip => {
      drawClip(ctx, clip, index, viewport, startBeat, clip.id === selectedClipId)
    })
  })
}

const drawPlayhead = (
  ctx: CanvasRenderingContext2D,
  currentBeat: number,
  viewport: TimelineViewport,
  startBeat: number,
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const x = (currentBeat - startBeat) * pixelsPerBeat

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
}

export const renderTimeline = (
  ctx: CanvasRenderingContext2D,
  options: TimelineRenderOptions,
): void => {
  const { timeline, viewport } = options
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  drawRuler(ctx, viewport, ctx.canvas.width, startBeat)
  drawTrackHeaders(ctx, timeline.tracks, options.selectedTrackId)
  drawTracks(ctx, timeline.tracks, viewport, startBeat, options.selectedClipId)

  const currentBeat = (timeline.currentTime.bars - 1) * timeline.timeSignature[0] + timeline.currentTime.beats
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
    
    setViewport(prev => {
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
    setViewport(prev => ({
      ...prev,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
    }))
  }, [])

  const setScrollX = useCallback((scrollX: number) => {
    setViewport(prev => ({ ...prev, scrollX: Math.max(0, scrollX) }))
  }, [])

  return { viewport, handleWheel, setZoom, setScrollX }
}

interface TimelineCanvasProps {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedTrackId: string | null
  onWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
}

export const TimelineCanvas = ({
  timeline,
  viewport,
  selectedClipId,
  selectedTrackId,
  onWheel,
}: TimelineCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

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
    })
  }, [timeline, viewport, selectedClipId, selectedTrackId])

  return (
    <canvas
      ref={canvasRef}
      onWheel={onWheel}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        cursor: 'grab',
        background: '#0a0a23',
      }}
    />
  )
}

export { TRACK_HEIGHT, TRACK_HEADER_WIDTH, HEADER_HEIGHT }