import { useRef, useEffect, useCallback } from 'react'

interface TrackMeterProps {
  level: number
}

const BAR_HEIGHT = 4
const BAR_WIDTH = 100

export function TrackMeter({ level }: TrackMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const levelRef = useRef(level)
  const animFrameRef = useRef(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const currentLevel = levelRef.current
    const width = canvas.width
    const height = canvas.height

    ctx.clearRect(0, 0, width, height)

    // Background
    ctx.fillStyle = '#100e0f'
    ctx.fillRect(0, 0, width, height)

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

    // Clipping indicator
    if (currentLevel > 0.95) {
      ctx.fillStyle = 'rgba(255, 107, 107, 0.3)'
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
