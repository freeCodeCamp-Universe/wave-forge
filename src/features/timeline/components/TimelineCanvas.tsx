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

const timePositionToBeats = (time: TimePosition, timeSignature: [number, number]): number => {
  const beatsPerBar = timeSignature[0]
  return (time.bars - 1) * beatsPerBar + time.beats + time.sixteenths / 4
}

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

const snapToGrid = (time: TimePosition, timeSignature: [number, number]): TimePosition => {
  const totalBeats = timePositionToBeats(time, timeSignature)
  const snappedBeats = Math.round(totalBeats / SNAP_RESOLUTION) * SNAP_RESOLUTION
  return beatsToTimePosition(snappedBeats, timeSignature)
}

const beatsToTimePosition = (beats: number, timeSignature: [number, number]): TimePosition => {
  const beatsPerBar = timeSignature[0]
  const fullBars = Math.floor(beats / beatsPerBar) + 1
  const remainingBeats = Math.floor(beats % beatsPerBar)
  const sixteenths = Math.floor((beats % 1) * 4)
  return { bars: fullBars, beats: remainingBeats, sixteenths }
}

export const hitTestClip = (
  x: number,
  y: number,
  timeline: TimelineState,
  viewport: TimelineViewport,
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

export interface DragState {
  clipId: string
  edge: 'left' | 'right' | 'body'
  startX: number
  originalStartBeats: number
  originalDurationBeats: number
  originalTrackIndex: number
  currentTrackIndex: number
  dragOffsetPixels: number
}

interface RenderData {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedTrackId: string | null
  playheadBeat: number
  dragState: DragState | null
  scrubBeats: number | null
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

  // Beat subdivision ticks between bar lines
  for (let bar = startBar - 1; bar <= startBar + 22; bar++) {
    for (let beat = 1; beat < viewport.beatsPerBar; beat++) {
      const beatNumber = (bar - 1) * viewport.beatsPerBar + beat
      const x = (beatNumber - startBeat) * pixelsPerBeat
      if (x < 0 || x > width) continue
      ctx.strokeStyle = 'rgba(75, 75, 95, 0.7)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, HEADER_HEIGHT - 6)
      ctx.lineTo(x, HEADER_HEIGHT)
      ctx.stroke()
    }
  }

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
  dragState: DragState | null,
): void => {
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom

  let clipStartBeats = timePositionToBeats(clip.startTime, [viewport.beatsPerBar, 4])

  if (dragState && dragState.clipId === clip.id && dragState.edge === 'body') {
    clipStartBeats = dragState.originalStartBeats + dragState.dragOffsetPixels / pixelsPerBeat
  }

  const clipDurationBeats = timePositionToBeats(clip.duration, [viewport.beatsPerBar, 4])

  const x = (clipStartBeats - startBeat) * pixelsPerBeat + TRACK_HEADER_WIDTH
  const y = trackIndex * TRACK_HEIGHT + HEADER_HEIGHT + 4
  const width = clipDurationBeats * pixelsPerBeat
  const height = TRACK_HEIGHT - 8

  if (x + width < TRACK_HEADER_WIDTH && x < TRACK_HEADER_WIDTH) return

  ctx.fillStyle = '#ffffff20'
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
  dragState: DragState | null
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
      const isDragging = dragState?.clipId === clip.id
      const displayTrackIndex = isDragging ? dragState.currentTrackIndex : index

      drawClip(
        ctx,
        clip,
        displayTrackIndex,
        viewport,
        startBeat,
        clip.id === selectedClipId,
        dragState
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
  ctx.moveTo(x, 0)
  ctx.lineTo(x + 5, 5)
  ctx.lineTo(x, 10)
  ctx.lineTo(x - 5, 5)
  ctx.closePath()
  ctx.fill()
}

const renderTimeline = (ctx: CanvasRenderingContext2D, data: RenderData): void => {
  const { timeline, viewport, dragState, playheadBeat, scrubBeats } = data
  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  drawRuler(ctx, viewport, ctx.canvas.width, startBeat)
  drawTrackHeaders(ctx, timeline.tracks, data.selectedTrackId)
  drawTracks(ctx, timeline.tracks, viewport, startBeat, data.selectedClipId, dragState)

  const currentBeat =
    scrubBeats !== null ? scrubBeats :
    playheadBeat !== undefined
      ? playheadBeat
      : ((timeline.currentTime.bars - 1) * timeline.timeSignature[0] +
          timeline.currentTime.beats +
          timeline.currentTime.sixteenths / 4)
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

    setViewport((prev: TimelineViewport) => {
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
    setViewport((prev: TimelineViewport) => ({
      ...prev,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
    }))
  }, [])

  const setScrollX = useCallback((scrollX: number) => {
    setViewport((prev: TimelineViewport) => ({ ...prev, scrollX: Math.max(0, scrollX) }))
  }, [])

  return { viewport, handleWheel, setZoom, setScrollX }
}

interface TimelineCanvasProps {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedTrackId: string | null
  playheadBeat?: number
  onWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
  onClipSelect: (clipId: string | null) => void
  onClipMove: (clipId: string, newStartTime: TimePosition, trackIndex: number) => void
  onClipResize: (clipId: string, newDuration: TimePosition) => void
  onSeek?: (beat: number) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onSnapEnabled?: boolean
}

export const TimelineCanvas = ({
  timeline,
  viewport,
  selectedClipId,
  selectedTrackId,
  playheadBeat,
  onWheel,
  onClipSelect,
  onClipMove,
  onClipResize,
  onSeek,
  onSnapEnabled = true,
}: TimelineCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const dprRef = useRef(1)

  const dragRef = useRef<DragState | null>(null)
  const scrubBeatsRef = useRef<number | null>(null)
  const isScrubbingRef = useRef(false)

  const timelineRef = useRef(timeline)
  const viewportRef = useRef(viewport)
  const selectedClipIdRef = useRef(selectedClipId)
  const selectedTrackIdRef = useRef(selectedTrackId)
  const playheadBeatRef = useRef(playheadBeat)
  const rafRef = useRef<number>(0)

  timelineRef.current = timeline
  viewportRef.current = viewport
  selectedClipIdRef.current = selectedClipId
  selectedTrackIdRef.current = selectedTrackId
  playheadBeatRef.current = playheadBeat

  const commitDrag = useCallback(() => {
    const drag = dragRef.current
    if (!drag) return

    if (drag.edge === 'body') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const newStartBeats = drag.originalStartBeats + drag.dragOffsetPixels / pixelsPerBeat
      const snapped = onSnapEnabled
        ? snapToGrid(beatsToTimePosition(newStartBeats, [viewportRef.current.beatsPerBar, 4]), [viewportRef.current.beatsPerBar, 4])
        : beatsToTimePosition(newStartBeats, [viewportRef.current.beatsPerBar, 4])

      if (snapped.bars >= 1) {
        onClipMove(drag.clipId, snapped, drag.currentTrackIndex)
      }
    } else if (drag.edge === 'right') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const newDurationBeats = drag.originalDurationBeats + drag.dragOffsetPixels / pixelsPerBeat
      const snapped = onSnapEnabled
        ? snapToGrid(beatsToTimePosition(newDurationBeats, [viewportRef.current.beatsPerBar, 4]), [viewportRef.current.beatsPerBar, 4])
        : beatsToTimePosition(newDurationBeats, [viewportRef.current.beatsPerBar, 4])

      if (snapped.bars > 0 || snapped.beats > 0 || snapped.sixteenths > 0) {
        onClipResize(drag.clipId, snapped)
      }
    }

    dragRef.current = null
  }, [onClipMove, onClipResize, onSnapEnabled])

  const getMousePos = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [])

  const pixelsToBeats = useCallback((pixels: number): number => {
    const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
    return viewportRef.current.scrollX + pixels / pixelsPerBeat
  }, [])

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(e)
      if (!pos) return

      if (pos.y <= HEADER_HEIGHT && pos.x > TRACK_HEADER_WIDTH) {
        isScrubbingRef.current = true
        const beats = pixelsToBeats(pos.x - TRACK_HEADER_WIDTH)
        scrubBeatsRef.current = Math.max(0, beats)
        canvasRef.current!.style.cursor = 'ew-resize'
        if (onSeek) onSeek(Math.max(0, beats))
        return
      }

      const hit = hitTestClip(pos.x, pos.y, timelineRef.current, viewportRef.current)
      if (hit) {
        onClipSelect(hit.clip.id)

        const originalStartBeats = timePositionToBeats(hit.clip.startTime, [viewportRef.current.beatsPerBar, 4])
        const originalDurationBeats = timePositionToBeats(hit.clip.duration, [viewportRef.current.beatsPerBar, 4])

        dragRef.current = {
          clipId: hit.clip.id,
          edge: hit.edge || 'body',
          startX: pos.x,
          originalStartBeats,
          originalDurationBeats,
          originalTrackIndex: hit.trackIndex,
          currentTrackIndex: hit.trackIndex,
          dragOffsetPixels: 0,
        }
      } else {
        onClipSelect(null)
        dragRef.current = null
      }
    },
    [getMousePos, pixelsToBeats, onClipSelect, onSeek]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(e)
      if (!pos) return

      if (isScrubbingRef.current) {
        const beats = pixelsToBeats(pos.x - TRACK_HEADER_WIDTH)
        scrubBeatsRef.current = Math.max(0, beats)
        if (onSeek) onSeek(Math.max(0, beats))
        return
      }

      if (!dragRef.current) {
        const hit = hitTestClip(pos.x, pos.y, timelineRef.current, viewportRef.current)
        if (hit?.edge) {
          canvasRef.current!.style.cursor = hit.edge === 'body' ? 'move' : 'ew-resize'
        } else if (hit) {
          canvasRef.current!.style.cursor = 'move'
        } else {
          canvasRef.current!.style.cursor = 'default'
        }
        return
      }

      const drag = dragRef.current
      const deltaPixels = pos.x - drag.startX

      if (drag.edge === 'body') {
        drag.dragOffsetPixels = deltaPixels
        drag.currentTrackIndex = Math.max(0,
          Math.min(timelineRef.current.tracks.length - 1, Math.floor((pos.y - HEADER_HEIGHT) / TRACK_HEIGHT))
        )
      } else if (drag.edge === 'right') {
        drag.dragOffsetPixels = deltaPixels
      }
    },
    [getMousePos, pixelsToBeats, handleMouseDown]
  )

  const handleMouseUp = useCallback(() => {
    if (isScrubbingRef.current) {
      const finalBeat = scrubBeatsRef.current
      isScrubbingRef.current = false
      scrubBeatsRef.current = null
      canvasRef.current!.style.cursor = 'default'

      if (finalBeat !== null && onSeek) {
        onSeek(finalBeat)
        playheadBeatRef.current = finalBeat
      }
      return
    }

    if (dragRef.current) {
      commitDrag()
    }
  }, [commitDrag, onSeek])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctxRef.current = ctx
    const dpr = window.devicePixelRatio || 1
    dprRef.current = dpr

    const rect = canvas.getBoundingClientRect()
    const newWidth = rect.width * dpr
    const newHeight = rect.height * dpr

    if (canvas.width !== newWidth || canvas.height !== newHeight) {
      canvas.width = newWidth
      canvas.height = newHeight
    }

    const renderLoop = () => {
      const ctx = ctxRef.current
      if (!ctx) return

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      renderTimeline(ctx, {
        timeline: timelineRef.current,
        viewport: viewportRef.current,
        selectedClipId: selectedClipIdRef.current,
        selectedTrackId: selectedTrackIdRef.current,
        playheadBeat: playheadBeatRef.current ?? 0,
        dragState: dragRef.current,
        scrubBeats: scrubBeatsRef.current,
      })

      rafRef.current = requestAnimationFrame(renderLoop)
    }

    renderLoop()

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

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
