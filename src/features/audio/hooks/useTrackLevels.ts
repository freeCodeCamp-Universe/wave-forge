import { useEffect, useRef, useState } from 'react'
import {
  METER_UPDATE_FPS,
  meterLevelChanged,
  smoothMeterLevel,
  type MeterLevel,
} from './meterLevel'

const METER_UPDATE_INTERVAL_MS = 1000 / METER_UPDATE_FPS

export interface TrackLevelSource {
  getTrackLevel(trackId: string): number
  getTrackStereoLevel?(trackId: string): MeterLevel | null
}

export function useTrackLevels(
  engine: TrackLevelSource | null,
  trackIds: string[],
  isPlaying: boolean
): Record<string, MeterLevel> {
  const [levels, setLevels] = useState<Record<string, MeterLevel>>({})
  const prevLevels = useRef<Record<string, MeterLevel>>({})
  const rafRef = useRef<number>(0)
  const lastUpdateTimeRef = useRef(0)

  // Use a ref to track the current trackIds to avoid dependency changes
  const trackIdsRef = useRef<string[]>([])
  trackIdsRef.current = trackIds

  useEffect(() => {
    if (!isPlaying || !engine) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      setLevels({})
      prevLevels.current = {}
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

      const ids = trackIdsRef.current
      const newLevels: Record<string, MeterLevel> = {}
      let changed = false

      for (const id of ids) {
        const rawLevel = engine.getTrackStereoLevel?.(id) ?? engine.getTrackLevel(id)
        const prev = prevLevels.current[id] ?? 0
        const smoothed = smoothMeterLevel(prev, rawLevel)
        newLevels[id] = smoothed
        prevLevels.current[id] = smoothed

        if (meterLevelChanged(smoothed, prev)) {
          changed = true
        }
      }

      if (changed) {
        setLevels({ ...newLevels })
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

  return levels
}
