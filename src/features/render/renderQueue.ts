import type { RenderPhase, RenderProgress } from '../audio/export/types'

export type RenderJobKind = 'freeze' | 'bounce' | 'wav-export' | 'stem-export'
export type RenderJobStatus = 'queued' | 'rendering' | 'complete' | 'cancelled' | 'error'

export interface RenderQueueJob {
  id: string
  kind: RenderJobKind
  label: string
  status: RenderJobStatus
  progress: number
  phase: RenderPhase | null
  cancellable: boolean
  createdAt: number
  completedAt?: number
  error?: string
}

export const getRenderJobKindLabel = (kind: RenderJobKind): string => {
  if (kind === 'freeze') return 'Freeze'
  if (kind === 'bounce') return 'Bounce'
  if (kind === 'wav-export') return 'WAV Export'
  return 'Stem Export'
}

export const clampRenderProgress = (progress: number): number =>
  Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0

export const createRenderQueueJob = ({
  id,
  kind,
  label,
  cancellable = true,
  createdAt = Date.now(),
}: {
  id: string
  kind: RenderJobKind
  label: string
  cancellable?: boolean
  createdAt?: number
}): RenderQueueJob => ({
  id,
  kind,
  label,
  status: 'queued',
  progress: 0,
  phase: null,
  cancellable,
  createdAt,
})

export const updateRenderQueueJobProgress = (
  job: RenderQueueJob,
  progress: RenderProgress
): RenderQueueJob => ({
  ...job,
  status: progress.phase === 'complete' ? 'complete' : 'rendering',
  phase: progress.phase,
  progress: clampRenderProgress(progress.progress),
  completedAt: progress.phase === 'complete' ? Date.now() : job.completedAt,
})

export const completeRenderQueueJob = (job: RenderQueueJob): RenderQueueJob => ({
  ...job,
  status: 'complete',
  phase: 'complete',
  progress: 1,
  completedAt: Date.now(),
})

export const cancelRenderQueueJob = (job: RenderQueueJob): RenderQueueJob => ({
  ...job,
  status: 'cancelled',
  progress: job.progress,
  completedAt: Date.now(),
})

export const failRenderQueueJob = (job: RenderQueueJob, error: string): RenderQueueJob => ({
  ...job,
  status: 'error',
  error,
  completedAt: Date.now(),
})

export const isRenderQueueJobActive = (job: RenderQueueJob): boolean =>
  job.status === 'queued' || job.status === 'rendering'
