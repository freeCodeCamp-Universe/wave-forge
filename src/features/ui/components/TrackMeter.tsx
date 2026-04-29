import { useRef, useEffect, useCallback } from 'react'

interface TrackMeterProps {
  level: number
}

const BAR_HEIGHT = 4
const BAR_WIDTH = 100
const HOLD_DURATION = 600
const DECAY_RATE = 0.02
const CLIP_THRESHOLD = 0.98

export function TrackMeter({ level }: TrackMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const levelRef = useRef(level)
  const peakRef = useRef(0)
  const peakTimeRef = useRef(0)
  const clipRef = useRef(false)
  const clipTimeRef = useRef(0)
  const animFrameRef = useRef(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const currentLevel = levelRef.current
    const width = canvas.width
    const height = canvas.height
    const now = Date.now()

    ctx.clearRect(0, 0, width, height)

    // Background
    ctx.fillStyle = '#100e0f'
    ctx.fillRect(0, 0, width, height)

    // Update peak
    if (currentLevel > peakRef.current) {
      peakRef.current = currentLevel
      peakTimeRef.current = now
    } else {
      const timeSincePeak = now - peakTimeRef.current
      if (timeSincePeak > HOLD_DURATION) {
        peakRef.current -= DECAY_RATE
        if (peakRef.current < currentLevel) {
          peakRef.current = currentLevel
        }
      }
    }

    // Update clipping
    if (currentLevel >= CLIP_THRESHOLD) {
      clipRef.current = true
      clipTimeRef.current = now
    } else {
      const timeSinceClip = now - clipTimeRef.current
      if (timeSinceClip > 1000) {
        clipRef.current = false
      }
    }

    // Calculate fill width
    const fillWidth = Math.min(width, currentLevel * width)

    // Gradient: green → yellow → red
    if (fillWidth > 0) {
      const gradient = ctx.createLinearGradient(0, 0, width, 0)
      gradient.addColorStop(0, '#51cf66')
      gradient.addColorStop(0.6, '#ffd43b')
      gradient.addColorStop(0.8, '#ff922b')
      gradient.addColorStop(1, '#ff6b6b')

      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, fillWidth, height)
    }

    // Draw peak line
    if (peakRef.current > 0) {
      const peakX = Math.min(width, peakRef.current * width)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.fillRect(peakX - 1, 0, 2, height)
    }

    // Clipping indicator
    if (clipRef.current || currentLevel >= CLIP_THRESHOLD) {
      ctx.fillStyle = 'rgba(255, 107, 107, 0.4)'
      ctx.fillRect(0, 0, width, height)
    }
  }, [])

  useEffect(() => {
    levelRef.current = level * 0.8 + levelRef.current * 0.2

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
    }

    animFrameRef.current = requestAnimationFrame(draw)

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
      }
    }
  }, [level, draw])

  return (
    <canvas
      ref={canvasRef}
      width={BAR_WIDTH}
      height={BAR_HEIGHT}
      style={{
        width: '100%',
        height: BAR_HEIGHT,
        borderRadius: 2,
        display: 'block',
      }}
    />
  )
}
