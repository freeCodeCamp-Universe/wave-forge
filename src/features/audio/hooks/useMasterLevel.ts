import { useEffect, useRef, useState } from 'react'
import {
  METER_UPDATE_FPS,
  meterLevelChanged,
  smoothMeterLevel,
  type MeterLevel,
} from './meterLevel'

const METER_UPDATE_INTERVAL_MS = 1000 / METER_UPDATE_FPS

export interface MasterLevelSource {
  getMasterLevel(): number
  getMasterStereoLevel?(): MeterLevel | null
}

export function useMasterLevel(engine: MasterLevelSource | null, isPlaying: boolean): MeterLevel {
  const [level, setLevel] = useState<MeterLevel>(0)
  const prevLevel = useRef<MeterLevel>(0)
  const rafRef = useRef(0)
  const levelRef = useRef<MeterLevel>(0)
  const lastUpdateTimeRef = useRef(0)

  useEffect(() => {
    if (!isPlaying || !engine) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      setLevel(0)
      prevLevel.current = 0
      levelRef.current = 0
      lastUpdateTimeRef.current = 0
      return
    }

    const animate = () => {
      if (!engine) return
      const now = performance.now()
      if (now - lastUpdateTimeRef.current < METER_UPDATE_INTERVAL_MS) {
        rafRef.current = requestAnimationFrame(animate)
        return
      }
      lastUpdateTimeRef.current = now

      const rawLevel = engine.getMasterStereoLevel?.() ?? engine.getMasterLevel()
      const smoothed = smoothMeterLevel(prevLevel.current, rawLevel)
      const previous = levelRef.current
      prevLevel.current = smoothed
      levelRef.current = smoothed

      // Only update state if change is significant
      if (meterLevelChanged(smoothed, previous)) {
        setLevel(smoothed)
      }

      rafRef.current = requestAnimationFrame(animate)
    }

    // Cancel any existing RAF before starting new one
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
    }

    lastUpdateTimeRef.current = performance.now() - METER_UPDATE_INTERVAL_MS
    rafRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [isPlaying, engine])

  return level
}
