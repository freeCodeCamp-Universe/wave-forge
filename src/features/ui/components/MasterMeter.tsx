import { useRef, useEffect, useCallback } from 'react'

interface MasterMeterProps {
  level: number
}

const BAR_WIDTH = 8
const BAR_HEIGHT = 100

export function MasterMeter({ level }: MasterMeterProps) {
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

    // Calculate fill height (bottom to top)
    const fillHeight = Math.min(height, currentLevel * height)
    const fillY = height - fillHeight

    // Gradient: green → yellow → red (bottom to top)
    if (fillHeight > 0) {
      const gradient = ctx.createLinearGradient(0, height, 0, 0)
      gradient.addColorStop(0, '#51cf66')
      gradient.addColorStop(0.6, '#ffd43b')
      gradient.addColorStop(0.8, '#ff922b')
      gradient.addColorStop(1, '#ff6b6b')

      ctx.fillStyle = gradient
      ctx.fillRect(0, fillY, width, fillHeight)
    }

    // Clipping indicator (top 10%)
    if (currentLevel > 0.95) {
      ctx.fillStyle = 'rgba(255, 107, 107, 0.3)'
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
