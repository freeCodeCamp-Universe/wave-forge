import { describe, expect, it } from 'vitest'
import {
  cancelRenderQueueJob,
  completeRenderQueueJob,
  createRenderQueueJob,
  failRenderQueueJob,
  getRenderJobKindLabel,
  isRenderQueueJobActive,
  updateRenderQueueJobProgress,
} from './renderQueue'

describe('render queue jobs', () => {
  it('creates queued jobs with stable metadata', () => {
    expect(
      createRenderQueueJob({
        id: 'job-1',
        kind: 'wav-export',
        label: 'Export mix',
        createdAt: 10,
      })
    ).toMatchObject({
      id: 'job-1',
      kind: 'wav-export',
      label: 'Export mix',
      status: 'queued',
      progress: 0,
      phase: null,
      cancellable: true,
      createdAt: 10,
    })
  })

  it('updates progress and clamps out-of-range values', () => {
    const job = createRenderQueueJob({ id: 'job-1', kind: 'freeze', label: 'Freeze Bass' })

    expect(updateRenderQueueJobProgress(job, { phase: 'rendering', progress: 1.4 })).toMatchObject({
      status: 'rendering',
      phase: 'rendering',
      progress: 1,
    })
  })

  it('marks jobs complete, cancelled, and failed', () => {
    const job = createRenderQueueJob({ id: 'job-1', kind: 'bounce', label: 'Bounce Drums' })

    expect(completeRenderQueueJob(job)).toMatchObject({
      status: 'complete',
      phase: 'complete',
      progress: 1,
    })
    expect(cancelRenderQueueJob(job)).toMatchObject({ status: 'cancelled' })
    expect(failRenderQueueJob(job, 'Offline renderer failed')).toMatchObject({
      status: 'error',
      error: 'Offline renderer failed',
    })
  })

  it('labels job types and detects active work', () => {
    expect(getRenderJobKindLabel('freeze')).toBe('Freeze')
    expect(getRenderJobKindLabel('bounce')).toBe('Bounce')
    expect(getRenderJobKindLabel('wav-export')).toBe('WAV Export')
    expect(getRenderJobKindLabel('stem-export')).toBe('Stem Export')
    expect(isRenderQueueJobActive(createRenderQueueJob({ id: 'job-1', kind: 'freeze', label: 'Freeze' }))).toBe(
      true
    )
    expect(isRenderQueueJobActive(completeRenderQueueJob(createRenderQueueJob({ id: 'job-2', kind: 'freeze', label: 'Freeze' })))).toBe(
      false
    )
  })
})
