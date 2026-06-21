import { useCallback, useRef, useState } from 'react'
import type { RenderProgress } from '../../audio/export/types'
import { RenderWorkerClient } from '../../audio/export/RenderWorkerClient'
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
  cancelExport: () => void
  exportWAV: (
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    filename?: string,
    mixerState?: MixerState,
    renderRange?: { startTime: number; duration: number },
    onRenderProgress?: (progress: RenderProgress) => void
  ) => Promise<boolean>
  exportStems: (
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    projectName: string,
    mixerState?: MixerState,
    onRenderProgress?: (progress: RenderProgress) => void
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
  const rendererRef = useRef<RenderWorkerClient | null>(null)
  const [status, setStatus] = useState<ExportStatus>('idle')
  const [phase, setPhase] = useState<ExportPhase>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const exportWAV = useCallback(
    async (
      timeline: TimelineState,
      audioBlobs: Map<string, Blob>,
      filename = 'export.wav',
      mixerState?: MixerState,
      renderRange?: { startTime: number; duration: number },
      onRenderProgress?: (progress: RenderProgress) => void
    ): Promise<boolean> => {
      if (status === 'exporting') return false

      const duration = renderRange?.duration ?? computeDuration(timeline)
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
          rendererRef.current = new RenderWorkerClient()
        }
        const renderer = rendererRef.current

        const result = await renderer.render(
          timeline,
          audioBlobs,
          {
            sampleRate: 44100,
            startTime: renderRange?.startTime ?? 0,
            duration,
            mixerState,
          },
          (p: RenderProgress) => {
            setPhase(p.phase)
            setProgress(p.progress)
            onRenderProgress?.(p)
          }
        )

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
        if (msg === 'Render cancelled') {
          setStatus('idle')
          setPhase(null)
          setProgress(0)
          return false
        }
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
      mixerState?: MixerState,
      onRenderProgress?: (progress: RenderProgress) => void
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
          rendererRef.current = new RenderWorkerClient()
        }
        const renderer = rendererRef.current

        for (let index = 0; index < jobs.length; index++) {
          const job = jobs[index]

          const result = await renderer.render(
            job.timeline,
            audioBlobs,
            {
              sampleRate: 44100,
              startTime: 0,
              duration,
              mixerState,
            },
            (p: RenderProgress) => {
              const reportedPhase =
                p.phase === 'complete' && index < jobs.length - 1 ? 'rendering' : p.phase
              const totalProgress = (index + p.progress) / jobs.length
              setPhase(reportedPhase)
              setProgress(totalProgress)
              onRenderProgress?.({ phase: reportedPhase, progress: totalProgress })
            }
          )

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
        if (msg === 'Render cancelled') {
          setStatus('idle')
          setPhase(null)
          setProgress(0)
          return false
        }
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
      rendererRef.current?.cancel()
      setError(null)
      setStatus('idle')
      setPhase(null)
      setProgress(0)
    },
    cancelExport: () => {
      rendererRef.current?.cancel()
      setError(null)
      setStatus('idle')
      setPhase(null)
      setProgress(0)
    },
    exportWAV,
    exportStems,
  }
}
