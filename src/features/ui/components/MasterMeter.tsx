import { useRef, useEffect, useCallback, useState } from 'react'
import {
  getMeterChannels,
  isStereoMeterLevel,
  PEAK_HOLD_MS,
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
const DECAY_RATE = 0.02
const CLIP_THRESHOLD = 0.98

const getThemeColor = (name: string, fallback: string) => {
  if (typeof document === 'undefined') return fallback

  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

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

    const meterBackground = getThemeColor('--wf-mixer-meter-background', 'CanvasText')
    const meterLow = getThemeColor('--wf-mixer-meter-low', 'green')
    const meterMid = getThemeColor('--wf-mixer-meter-mid', 'gold')
    const meterHigh = getThemeColor('--wf-mixer-meter-high', 'orange')
    const meterClip = getThemeColor('--wf-mixer-meter-clip', 'red')
    const meterPeak = getThemeColor('--wf-mixer-meter-peak', 'Canvas')
    const meterClipFill = getThemeColor('--wf-mixer-meter-clip-fill', 'red')
    const meterGrid = getThemeColor('--wf-mixer-meter-grid', 'Canvas')

    ctx.fillStyle = meterBackground
    ctx.fillRect(0, 0, width, height)

    const channelWidth = isStereo ? BAR_WIDTH : width

    channels.forEach((currentLevel, channelIndex) => {
      if (currentLevel > peakRef.current[channelIndex]) {
        peakRef.current[channelIndex] = currentLevel
        peakTimeRef.current[channelIndex] = now
      } else {
        const timeSincePeak = now - peakTimeRef.current[channelIndex]
        if (timeSincePeak > PEAK_HOLD_MS) {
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
        gradient.addColorStop(0, meterLow)
        gradient.addColorStop(0.6, meterMid)
        gradient.addColorStop(0.8, meterHigh)
        gradient.addColorStop(1, meterClip)

        ctx.fillStyle = gradient
        ctx.fillRect(x, fillY, channelWidth, fillHeight)
      }

      if (peakRef.current[channelIndex] > 0) {
        const peakY = height - peakRef.current[channelIndex] * height
        ctx.fillStyle = meterPeak
        ctx.fillRect(x, peakY - 1, channelWidth, 2)
      }

      if (clipRef.current || (currentLevel >= CLIP_THRESHOLD && !suppressNextClipRef.current)) {
        ctx.fillStyle = meterClipFill
        ctx.fillRect(x, 0, channelWidth, height * 0.1)
      }

      ctx.fillStyle = meterGrid
      for (let i = 1; i <= 4; i++) {
        const y = height - (i / 5) * height
        ctx.fillRect(x, y, channelWidth, 1)
      }
    })

    suppressNextClipRef.current = false
  }, [updateClipState])

  useEffect(() => {
    levelRef.current = smoothMeterLevel(levelRef.current, level)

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

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return

    const observer = new MutationObserver(() => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
      }
      animFrameRef.current = requestAnimationFrame(draw)
    })

    observer.observe(document.documentElement, {
      attributeFilter: ['data-theme'],
      attributes: true,
    })

    return () => {
      observer.disconnect()
    }
  }, [draw])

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
    </div>
  )
}
