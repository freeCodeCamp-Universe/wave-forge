import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useMemo,
  useRef,
  useState,
} from 'react'

const MIN_LINEAR_VOLUME = 0
const UNITY_LINEAR_VOLUME = 1
const DEFAULT_MAX_LINEAR_VOLUME = 1

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

export const linearVolumeToDb = (value: number): number =>
  value <= 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(value)

export const formatFaderDb = (volumeDb: number): string => {
  if (!Number.isFinite(volumeDb)) return '-∞ dB'
  if (Math.abs(volumeDb) < 0.05) return '0 dB'
  return `${volumeDb.toFixed(1)} dB`
}

export const getFaderPercent = (value: number, max = DEFAULT_MAX_LINEAR_VOLUME): number =>
  (clamp(value, MIN_LINEAR_VOLUME, max) / max) * 100

interface MixerFaderProps {
  label: string
  value: number
  volumeDb?: number
  max?: number
  disabled?: boolean
  variant?: 'track' | 'bus' | 'master'
  onChange: (value: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
}

export function MixerFader({
  label,
  value,
  volumeDb,
  max = DEFAULT_MAX_LINEAR_VOLUME,
  disabled = false,
  variant = 'track',
  onChange,
  onContinuousChangeStart,
  onContinuousChangeEnd,
}: MixerFaderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)
  const [isDragging, setIsDragging] = useState(false)
  const safeMax = Math.max(UNITY_LINEAR_VOLUME, max)
  const displayDb = volumeDb ?? linearVolumeToDb(value)
  const valueText = formatFaderDb(displayDb)
  const faderPercent = getFaderPercent(value, safeMax)
  const unityPercent = getFaderPercent(UNITY_LINEAR_VOLUME, safeMax)
  const tickPercents = useMemo(() => {
    const ticks = [0, 0.25, 0.5, 0.75, 1]
    if (safeMax > UNITY_LINEAR_VOLUME) ticks.push(unityPercent / 100)
    return Array.from(new Set(ticks)).sort((a, b) => a - b)
  }, [safeMax, unityPercent])

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (!track || disabled) return

    const rect = track.getBoundingClientRect()
    const height = rect.height || 1
    const percent = clamp(1 - (event.clientY - rect.top) / height, 0, 1)
    const nextValue = clamp(percent * safeMax, MIN_LINEAR_VOLUME, safeMax)
    onChange(Number(nextValue.toFixed(3)))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    event.stopPropagation()
    isDraggingRef.current = true
    setIsDragging(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onContinuousChangeStart?.()
    updateFromPointer(event)
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    event.stopPropagation()
    isDraggingRef.current = false
    setIsDragging(false)
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    onContinuousChangeEnd?.()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return

    const fineStep = event.shiftKey || event.altKey ? 0.001 : 0.01
    let nextValue: number | null = null

    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      nextValue = value + fineStep
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      nextValue = value - fineStep
    } else if (event.key === 'Home') {
      nextValue = MIN_LINEAR_VOLUME
    } else if (event.key === 'End') {
      nextValue = UNITY_LINEAR_VOLUME
    }

    if (nextValue === null) return

    event.preventDefault()
    event.stopPropagation()
    onChange(Number(clamp(nextValue, MIN_LINEAR_VOLUME, safeMax).toFixed(3)))
  }

  const resetToUnity = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    event.stopPropagation()
    onChange(UNITY_LINEAR_VOLUME)
  }

  return (
    <div
      className={`mixer-fader mixer-fader--${variant}${isDragging ? ' mixer-fader--dragging' : ''}${disabled ? ' mixer-fader--disabled' : ''}`}
      style={
        {
          '--fader-percent': `${faderPercent}%`,
          '--unity-percent': `${unityPercent}%`,
        } as CSSProperties
      }
    >
      <div className="mixer-fader__value" aria-hidden="true">
        {valueText}
      </div>
      <div
        ref={trackRef}
        className="mixer-fader__rail"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} volume`}
        aria-valuemin={MIN_LINEAR_VOLUME}
        aria-valuemax={safeMax}
        aria-valuenow={Number(clamp(value, MIN_LINEAR_VOLUME, safeMax).toFixed(3))}
        aria-valuetext={valueText}
        aria-disabled={disabled || undefined}
        title={`${label} volume: ${valueText}`}
        onPointerDown={handlePointerDown}
        onPointerMove={(event) => {
          if (!isDraggingRef.current) return
          event.stopPropagation()
          updateFromPointer(event)
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={resetToUnity}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="mixer-fader__ticks" aria-hidden="true">
          {tickPercents.map((tick) => (
            <span key={tick} style={{ bottom: `${tick * 100}%` }} />
          ))}
        </span>
        <span className="mixer-fader__track" aria-hidden="true" />
        <span className="mixer-fader__fill" aria-hidden="true" />
        <span className="mixer-fader__unity" aria-hidden="true" />
        <span className="mixer-fader__cap" aria-hidden="true" />
        <span className="mixer-fader__tooltip" aria-hidden="true">
          {valueText}
        </span>
      </div>
    </div>
  )
}
