import { useCallback, useRef, useState } from 'react'
import { OfflineRenderer } from '../../audio/export/OfflineRenderer'
import type { RenderProgress } from '../../audio/export/types'
import type { TimelineState } from '../../timeline/types'

export type ExportStatus = 'idle' | 'exporting' | 'error'
export type ExportPhase = RenderProgress['phase'] | null

interface UseExportReturn {
  status: ExportStatus
  phase: ExportPhase
  progress: number
  error: string | null
  clearError: () => void
  resetExport: () => void
  exportWAV: (
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    filename?: string
  ) => Promise<boolean>
}

/** Compute total timeline duration in seconds across all tracks/clips. */
const computeDuration = (timeline: TimelineState): number => {
  const bps = timeline.bpm / 60
  let maxSixteenths = 0
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      const startS =
        (clip.startTime.bars - 1) * timeline.timeSignature[0] * 4 +
        clip.startTime.beats * 4 +
        clip.startTime.sixteenths
      const durS =
        (clip.duration.bars - 1) * timeline.timeSignature[0] * 4 +
        clip.duration.beats * 4 +
        clip.duration.sixteenths
      maxSixteenths = Math.max(maxSixteenths, startS + durS)
    }
  }
  if (maxSixteenths === 0) return 0
  const totalBeats = maxSixteenths / 4
  return totalBeats / bps
}

export const useExport = (): UseExportReturn => {
  const rendererRef = useRef<OfflineRenderer | null>(null)
  const [status, setStatus] = useState<ExportStatus>('idle')
  const [phase, setPhase] = useState<ExportPhase>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const exportWAV = useCallback(
    async (
      timeline: TimelineState,
      audioBlobs: Map<string, Blob>,
      filename = 'export.wav'
    ): Promise<boolean> => {
      if (status === 'exporting') return false

      const duration = computeDuration(timeline)
      if (duration <= 0) {
        setError('Nothing to export. Add clips to the timeline first.')
        setStatus('error')
        return false
      }

      setStatus('exporting')
      setError(null)
      setPhase('loading')
      setProgress(0)

      try {
        if (!rendererRef.current) {
          rendererRef.current = new OfflineRenderer()
        }
        const renderer = rendererRef.current
        renderer.setProgressCallback((p: RenderProgress) => {
          setPhase(p.phase)
          setProgress(p.progress)
        })

        const result = await renderer.render(timeline, audioBlobs, {
          sampleRate: 44100,
          startTime: 0,
          duration,
        })

        const url = URL.createObjectURL(result.blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = filename
        anchor.click()
        URL.revokeObjectURL(url)

        setStatus('idle')
        setPhase(null)
        setProgress(0)
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Export failed'
        setError(msg)
        setStatus('error')
        setPhase(null)
        return false
      }
    },
    [status]
  )

  return {
    status,
    phase,
    progress,
    error,
    clearError: () => {
      setError(null)
      setStatus('idle')
    },
    resetExport: () => {
      setError(null)
      setStatus('idle')
      setPhase(null)
      setProgress(0)
    },
    exportWAV,
  }
}
