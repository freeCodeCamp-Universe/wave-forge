import { useRef, useEffect, useCallback, useState } from 'react'
import {
  getMeterChannels,
  isStereoMeterLevel,
  smoothMeterLevel,
  type MeterLevel,
} from '../../audio/hooks/meterLevel'

interface MasterMeterProps {
  level: MeterLevel
  label?: string
  variant?: 'aux' | 'master'
}

const BAR_WIDTH = 10
const BAR_HEIGHT = 118
const BAR_GAP = 4
const HOLD_DURATION = 600
const DECAY_RATE = 0.02
const CLIP_THRESHOLD = 0.98

export function MasterMeter({ level, label = 'Master', variant = 'master' }: MasterMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const levelRef = useRef<MeterLevel>(level)
  const peakRef = useRef<number[]>([0, 0])
  const peakTimeRef = useRef<number[]>([0, 0])
  const clipRef = useRef(false)
  const clipStateRef = useRef(false)
  const suppressNextClipRef = useRef(false)
  const animFrameRef = useRef(0)
  const [isClipped, setIsClipped] = useState(false)

  const updateClipState = useCallback((nextIsClipped: boolean) => {
    if (clipStateRef.current === nextIsClipped) return
    clipStateRef.current = nextIsClipped
    setIsClipped(nextIsClipped)
  }, [])

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const channels = getMeterChannels(levelRef.current)
    const isStereo = channels.length > 1
    const width = canvas.width
    const height = canvas.height
    const now = Date.now()

    ctx.clearRect(0, 0, width, height)

    ctx.fillStyle = '#100e0f'
    ctx.fillRect(0, 0, width, height)

    const channelWidth = isStereo ? BAR_WIDTH : width

    channels.forEach((currentLevel, channelIndex) => {
      if (currentLevel > peakRef.current[channelIndex]) {
        peakRef.current[channelIndex] = currentLevel
        peakTimeRef.current[channelIndex] = now
      } else {
        const timeSincePeak = now - peakTimeRef.current[channelIndex]
        if (timeSincePeak > HOLD_DURATION) {
          peakRef.current[channelIndex] -= DECAY_RATE
          if (peakRef.current[channelIndex] < currentLevel) {
            peakRef.current[channelIndex] = currentLevel
          }
        }
      }

      if (currentLevel >= CLIP_THRESHOLD && !suppressNextClipRef.current) {
        clipRef.current = true
        updateClipState(true)
      }

      const x = channelIndex * (channelWidth + BAR_GAP)
      const fillHeight = Math.min(height, currentLevel * height)
      const fillY = height - fillHeight

      if (fillHeight > 0) {
        const gradient = ctx.createLinearGradient(0, height, 0, 0)
        gradient.addColorStop(0, '#51cf66')
        gradient.addColorStop(0.6, '#ffd43b')
        gradient.addColorStop(0.8, '#ff922b')
        gradient.addColorStop(1, '#ff6b6b')

        ctx.fillStyle = gradient
        ctx.fillRect(x, fillY, channelWidth, fillHeight)
      }

      if (peakRef.current[channelIndex] > 0) {
        const peakY = height - peakRef.current[channelIndex] * height
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.fillRect(x, peakY - 1, channelWidth, 2)
      }

      if (clipRef.current || (currentLevel >= CLIP_THRESHOLD && !suppressNextClipRef.current)) {
        ctx.fillStyle = 'rgba(255, 107, 107, 0.4)'
        ctx.fillRect(x, 0, channelWidth, height * 0.1)
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
      for (let i = 1; i <= 4; i++) {
        const y = height - (i / 5) * height
        ctx.fillRect(x, y, channelWidth, 1)
      }
    })

    suppressNextClipRef.current = false
  }, [updateClipState])

  useEffect(() => {
    levelRef.current = smoothMeterLevel(levelRef.current, level, 0.15, 0.85)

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

  const handleResetClip = () => {
    clipRef.current = false
    suppressNextClipRef.current = true
    updateClipState(false)
    draw()
  }

  const isStereo = isStereoMeterLevel(level)
  const canvasWidth = isStereo ? BAR_WIDTH * 2 + BAR_GAP : BAR_WIDTH
  const clipLabel = variant === 'master' ? 'Master Clip' : 'Clip'

  return (
    <div
      className={`master-meter master-meter--${variant}${isClipped ? ' master-meter--clipped' : ''}`}
    >
      <canvas
        ref={canvasRef}
        width={canvasWidth}
        height={BAR_HEIGHT}
        aria-label={`${label} ${isStereo ? 'stereo' : 'mono'} meter`}
        className="master-meter__canvas"
        style={{ width: canvasWidth, height: BAR_HEIGHT }}
      />
      <button
        className="master-meter__clip-reset"
        type="button"
        disabled={!isClipped}
        aria-label={`Reset clip indicator for ${label}`}
        onClick={handleResetClip}
      >
        {isClipped ? clipLabel : 'Peak'}
      </button>
      <div className="master-meter__label">{label}</div>
    </div>
  )
}
