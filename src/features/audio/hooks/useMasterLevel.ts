import { useCallback, useEffect, useRef, useState } from 'react'
import type { MultiTrackPlaybackEngine } from '../engine/MultiTrackPlaybackEngine'

export function useMasterLevel(
  engine: MultiTrackPlaybackEngine | null,
  isPlaying: boolean
): number {
  const [level, setLevel] = useState(0)
  const prevLevel = useRef(0)
  const rafRef = useRef(0)

  const updateLevel = useCallback(() => {
    if (!engine) return

    const rawLevel = engine.getMasterLevel()
    // Smoothing: 85% previous + 15% current
    const smoothed = prevLevel.current * 0.85 + rawLevel * 0.15
    prevLevel.current = smoothed

    setLevel(smoothed)
  }, [engine])

  useEffect(() => {
    if (!isPlaying || !engine) {
      setLevel(0)
      prevLevel.current = 0
      return
    }

    const animate = () => {
      updateLevel()
      rafRef.current = requestAnimationFrame(animate)
    }

    rafRef.current = requestAnimationFrame(animate)

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [isPlaying, engine, updateLevel])

  return level
}
