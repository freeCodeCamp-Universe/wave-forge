import { useCallback, useEffect, useRef, useState } from 'react'
import type { MultiTrackPlaybackEngine } from '../engine/MultiTrackPlaybackEngine'

export function useTrackLevels(
  engine: MultiTrackPlaybackEngine | null,
  trackIds: string[],
  isPlaying: boolean
): Record<string, number> {
  const [levels, setLevels] = useState<Record<string, number>>({})
  const prevLevels = useRef<Record<string, number>>({})
  const rafRef = useRef<number>(0)

  const updateLevels = useCallback(() => {
    if (!engine) return

    const newLevels: Record<string, number> = {}
    let changed = false

    for (const id of trackIds) {
      const rawLevel = engine.getTrackLevel(id)
      const prev = prevLevels.current[id] ?? 0
      // Smoothing: 80% previous + 20% current
      const smoothed = prev * 0.8 + rawLevel * 0.2
      newLevels[id] = smoothed
      prevLevels.current[id] = smoothed

      if (Math.abs(smoothed - prev) > 0.01) {
        changed = true
      }
    }

    if (changed) {
      setLevels({ ...newLevels })
    }
  }, [engine, trackIds])

  useEffect(() => {
    if (!isPlaying || !engine) {
      setLevels({})
      prevLevels.current = {}
      return
    }

    const animate = () => {
      updateLevels()
      rafRef.current = requestAnimationFrame(animate)
    }

    rafRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [isPlaying, engine, updateLevels])

  return levels
}
