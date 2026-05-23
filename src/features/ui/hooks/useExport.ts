import { useCallback, useRef, useState } from 'react'
import type { RenderProgress } from '../../audio/export/types'
import type { OfflineRenderer } from '../../audio/export/OfflineRenderer'
import type { MixerState } from '../../mixer/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../../timeline/operations'
import type { TimelineState } from '../../timeline/types'
import { createStemExportJobs } from '../../audio/export/stems'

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
  exportStems: (
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    projectName: string,
    mixerState?: MixerState
  ) => Promise<boolean>
}

/** Compute total timeline duration in seconds across all tracks/clips. */
const computeDuration = (timeline: TimelineState): number => {
  const bps = timeline.bpm / 60
  let maxBeats = 0
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      const startBeats = timePositionToBeats(clip.startTime, timeline.timeSignature)
      const durationBeats = durationTimePositionToBeats(clip.duration, timeline.timeSignature)
      maxBeats = Math.max(maxBeats, startBeats + durationBeats)
    }
  }
  if (maxBeats === 0) return 0
  return maxBeats / bps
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
          const { OfflineRenderer } = await import('../../audio/export/OfflineRenderer')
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

  const exportStems = useCallback(
    async (
      timeline: TimelineState,
      audioBlobs: Map<string, Blob>,
      projectName: string,
      mixerState?: MixerState
    ): Promise<boolean> => {
      if (status === 'exporting') return false

      const duration = computeDuration(timeline)
      if (duration <= 0) {
        setError('Nothing to export. Add clips to the timeline first.')
        setStatus('error')
        return false
      }

      const jobs = createStemExportJobs(timeline, projectName, { mixerState })
      if (jobs.length === 0) {
        setError('No active tracks to export. Check mute and solo states.')
        setStatus('error')
        return false
      }

      setStatus('exporting')
      setError(null)
      setPhase('loading')
      setProgress(0)

      try {
        if (!rendererRef.current) {
          const { OfflineRenderer } = await import('../../audio/export/OfflineRenderer')
          rendererRef.current = new OfflineRenderer()
        }
        const renderer = rendererRef.current

        for (let index = 0; index < jobs.length; index++) {
          const job = jobs[index]
          renderer.setProgressCallback((p: RenderProgress) => {
            setPhase(p.phase)
            setProgress((index + p.progress) / jobs.length)
          })

          const result = await renderer.render(job.timeline, audioBlobs, {
            sampleRate: 44100,
            startTime: 0,
            duration,
          })

          const url = URL.createObjectURL(result.blob)
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = job.filename
          anchor.click()
          URL.revokeObjectURL(url)
        }

        setStatus('idle')
        setPhase(null)
        setProgress(0)
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stem export failed'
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
    exportStems,
  }
}
