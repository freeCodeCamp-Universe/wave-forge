import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { RenderQueueJob } from '../../render/renderQueue'
import { createRenderQueueJob, updateRenderQueueJobProgress } from '../../render/renderQueue'
import { RenderManager } from './RenderManager'

const createJob = (overrides: Partial<RenderQueueJob> = {}): RenderQueueJob => ({
  ...createRenderQueueJob({
    id: 'job-1',
    kind: 'wav-export',
    label: 'Export mix',
    createdAt: 10,
  }),
  ...overrides,
})

describe('RenderManager', () => {
  it('renders active and completed render jobs with progress', () => {
    const activeJob = updateRenderQueueJobProgress(createJob(), {
      phase: 'rendering',
      progress: 0.42,
    })
    const completeJob = createJob({
      id: 'job-2',
      kind: 'freeze',
      label: 'Freeze Bass',
      status: 'complete',
      progress: 1,
      phase: 'complete',
    })

    render(<RenderManager jobs={[activeJob, completeJob]} onCancelJob={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Render Manager' })).toBeInTheDocument()
    expect(screen.getByText('1 active · 1 complete')).toHaveAttribute('role', 'status')
    expect(screen.getByText('1 active · 1 complete')).toHaveAttribute('aria-atomic', 'true')
    expect(screen.getByText('WAV Export')).toBeInTheDocument()
    expect(screen.getByText('Freeze')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Export mix progress' })).toHaveAttribute(
      'aria-valuenow',
      '42'
    )
    expect(screen.getByText('42%')).toBeInTheDocument()

    const completeRow = screen.getByText('Freeze Bass').closest<HTMLElement>('[role="listitem"]')
    expect(completeRow).not.toBeNull()
    expect(within(completeRow!).getByText('complete')).toHaveAttribute('role', 'status')
    expect(within(completeRow!).getByText('complete')).toHaveAttribute('aria-atomic', 'true')
    expect(within(completeRow!).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()
  })

  it('cancels active jobs and clears completed jobs', () => {
    const onCancelJob = vi.fn()
    const onClearCompleted = vi.fn()
    render(
      <RenderManager
        jobs={[
          createJob({ status: 'rendering', progress: 0.2 }),
          createJob({ id: 'job-2', label: 'Stem exports', status: 'complete', progress: 1 }),
        ]}
        onCancelJob={onCancelJob}
        onClearCompleted={onClearCompleted}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Export mix' }))
    expect(onCancelJob).toHaveBeenCalledWith('job-1')

    fireEvent.click(screen.getByRole('button', { name: 'Clear Complete' }))
    expect(onClearCompleted).toHaveBeenCalledTimes(1)
  })
})
