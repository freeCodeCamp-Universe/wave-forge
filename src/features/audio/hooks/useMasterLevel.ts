import { useEffect, useRef, useState } from 'react'

const METER_UPDATE_INTERVAL_MS = 1000 / 30

export interface MasterLevelSource {
  getMasterLevel(): number
}

export function useMasterLevel(engine: MasterLevelSource | null, isPlaying: boolean): number {
  const [level, setLevel] = useState(0)
  const prevLevel = useRef(0)
  const rafRef = useRef(0)
  const levelRef = useRef(0)
  const lastUpdateTimeRef = useRef(0)

  useEffect(() => {
    if (!isPlaying || !engine) {
      setLevel(0)
      prevLevel.current = 0
      levelRef.current = 0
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

      const rawLevel = engine.getMasterLevel()
      // Smoothing: 85% previous + 15% current
      const smoothed = prevLevel.current * 0.85 + rawLevel * 0.15
      const previous = levelRef.current
      prevLevel.current = smoothed
      levelRef.current = smoothed

      // Only update state if change is significant
      if (Math.abs(smoothed - previous) > 0.01) {
        setLevel(smoothed)
      }

      rafRef.current = requestAnimationFrame(animate)
    }

    // Cancel any existing RAF before starting new one
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
    }

    rafRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [isPlaying, engine])

  return level
}
