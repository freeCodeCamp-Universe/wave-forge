import { useEffect, useRef, useState } from 'react'
import type { MultiTrackPlaybackEngine } from '../engine/MultiTrackPlaybackEngine'

export function useMasterLevel(
  engine: MultiTrackPlaybackEngine | null,
  isPlaying: boolean
): number {
  const [level, setLevel] = useState(0)
  const prevLevel = useRef(0)
  const rafRef = useRef(0)
  const levelRef = useRef(0)

  useEffect(() => {
    if (!isPlaying || !engine) {
      setLevel(0)
      prevLevel.current = 0
      levelRef.current = 0
      return
    }

    const animate = () => {
      if (!engine) return

      const rawLevel = engine.getMasterLevel()
      // Smoothing: 85% previous + 15% current
      const smoothed = prevLevel.current * 0.85 + rawLevel * 0.15
      prevLevel.current = smoothed
      levelRef.current = smoothed

      // Only update state if change is significant
      if (Math.abs(smoothed - levelRef.current) > 0.01) {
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
