import { useRef, useEffect, useCallback } from 'react'

interface MasterMeterProps {
  level: number
}

const BAR_WIDTH = 8
const BAR_HEIGHT = 100
const HOLD_DURATION = 600
const DECAY_RATE = 0.02
const CLIP_THRESHOLD = 0.98

export function MasterMeter({ level }: MasterMeterProps) {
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

    // Calculate fill height (bottom to top)
    const fillHeight = Math.min(height, currentLevel * height)
    const fillY = height - fillHeight

    // Gradient: green -> yellow -> red (bottom to top)
    if (fillHeight > 0) {
      const gradient = ctx.createLinearGradient(0, height, 0, 0)
      gradient.addColorStop(0, '#51cf66')
      gradient.addColorStop(0.6, '#ffd43b')
      gradient.addColorStop(0.8, '#ff922b')
      gradient.addColorStop(1, '#ff6b6b')

      ctx.fillStyle = gradient
      ctx.fillRect(0, fillY, width, fillHeight)
    }

    // Draw peak line
    if (peakRef.current > 0) {
      const peakY = height - (peakRef.current * height)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.fillRect(0, peakY - 1, width, 2)
    }

    // Clipping indicator (top 10%)
    if (clipRef.current || currentLevel >= CLIP_THRESHOLD) {
      ctx.fillStyle = 'rgba(255, 107, 107, 0.4)'
      ctx.fillRect(0, 0, width, height * 0.1)
    }

    // Scale markers
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
    for (let i = 1; i <= 4; i++) {
      const y = height - (i / 5) * height
      ctx.fillRect(0, y, width, 1)
    }
  }, [])

  useEffect(() => {
    levelRef.current = level * 0.85 + levelRef.current * 0.15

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
    <div style={{ padding: '0 10px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <canvas
        ref={canvasRef}
        width={BAR_WIDTH}
        height={BAR_HEIGHT}
        style={{
          width: BAR_WIDTH,
          height: BAR_HEIGHT,
          borderRadius: 2,
          display: 'block',
        }}
      />
      <div style={{
        fontSize: '0.5rem',
        color: 'rgba(142, 142, 142, 0.9)',
        marginTop: 4,
        fontFamily: 'var(--font-mono)',
        textTransform: 'uppercase',
      }}>
        Master
      </div>
    </div>
  )
}
