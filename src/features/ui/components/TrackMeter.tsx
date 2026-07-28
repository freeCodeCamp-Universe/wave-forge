import { useRef, useEffect, useCallback } from 'react'
import {
  getMeterChannels,
  PEAK_HOLD_MS,
  smoothMeterLevel,
  type MeterLevel,
} from '../../audio/hooks/meterLevel'

interface TrackMeterProps {
  level: MeterLevel
}

const BAR_HEIGHT = 7
const BAR_WIDTH = 100
const BAR_GAP = 2
const DECAY_RATE = 0.02
const CLIP_THRESHOLD = 0.98

const getThemeColor = (name: string, fallback: string) => {
  if (typeof document === 'undefined') return fallback

  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export function TrackMeter({ level }: TrackMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const levelRef = useRef<MeterLevel>(level)
  const peakRef = useRef<number[]>([0, 0])
  const peakTimeRef = useRef<number[]>([0, 0])
  const clipRef = useRef(false)
  const clipTimeRef = useRef(0)
  const animFrameRef = useRef(0)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const channels = getMeterChannels(levelRef.current)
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

    ctx.fillStyle = meterBackground
    ctx.fillRect(0, 0, width, height)

    const channelHeight =
      channels.length > 1 ? Math.floor((height - BAR_GAP) / channels.length) : height
    let anyChannelClipping = false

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

      if (currentLevel >= CLIP_THRESHOLD) {
        clipRef.current = true
        clipTimeRef.current = now
        anyChannelClipping = true
      }

      const y = channelIndex * (channelHeight + BAR_GAP)
      const fillWidth = Math.min(width, currentLevel * width)

      if (fillWidth > 0) {
        const gradient = ctx.createLinearGradient(0, 0, width, 0)
        gradient.addColorStop(0, meterLow)
        gradient.addColorStop(0.6, meterMid)
        gradient.addColorStop(0.8, meterHigh)
        gradient.addColorStop(1, meterClip)

        ctx.fillStyle = gradient
        ctx.fillRect(0, y, fillWidth, channelHeight)
      }

      if (peakRef.current[channelIndex] > 0) {
        const peakX = Math.min(width, peakRef.current[channelIndex] * width)
        ctx.fillStyle = meterPeak
        ctx.fillRect(peakX - 1, y, 2, channelHeight)
      }

      if (clipRef.current || currentLevel >= CLIP_THRESHOLD) {
        ctx.fillStyle = meterClipFill
        ctx.fillRect(0, y, width, channelHeight)
      }
    })

    if (!anyChannelClipping && now - clipTimeRef.current > 1000) {
      clipRef.current = false
    }
  }, [])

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

  return (
    <canvas
      ref={canvasRef}
      width={BAR_WIDTH}
      height={getMeterChannels(level).length > 1 ? BAR_HEIGHT * 2 + BAR_GAP : BAR_HEIGHT}
      aria-label={`Track ${getMeterChannels(level).length > 1 ? 'stereo' : 'mono'} meter`}
      style={{
        width: '100%',
        height: getMeterChannels(level).length > 1 ? BAR_HEIGHT * 2 + BAR_GAP : BAR_HEIGHT,
        borderRadius: 2,
        display: 'block',
      }}
    />
  )
}
