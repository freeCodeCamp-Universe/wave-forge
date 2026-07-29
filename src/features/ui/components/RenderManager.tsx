import { X } from 'lucide-react'
import {
  getRenderJobKindLabel,
  isRenderQueueJobActive,
  type RenderQueueJob,
} from '../../render/renderQueue'

export interface RenderManagerProps {
  jobs: RenderQueueJob[]
  onCancelJob: (jobId: string) => void
  onClearCompleted?: () => void
}

const formatPercent = (progress: number): string =>
  `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`

const formatStatus = (job: RenderQueueJob): string => {
  if (job.status === 'rendering' && job.phase) return job.phase
  return job.status
}

export const RenderManager = ({ jobs, onCancelJob, onClearCompleted }: RenderManagerProps) => {
  if (jobs.length === 0) return null

  const activeCount = jobs.filter(isRenderQueueJobActive).length
  const completeCount = jobs.filter((job) => job.status === 'complete').length

  return (
    <section className="render-manager" aria-labelledby="render-manager-title">
      <div className="render-manager__header">
        <div>
          <h2 id="render-manager-title">Render Manager</h2>
          <span role="status" aria-live="polite" aria-atomic="true">
            {activeCount} active · {completeCount} complete
          </span>
        </div>
        {onClearCompleted && completeCount > 0 ? (
          <button type="button" className="render-manager__clear-btn" onClick={onClearCompleted}>
            Clear Complete
          </button>
        ) : null}
      </div>

      <div className="render-manager__list" role="list" aria-label="Render queue">
        {jobs.map((job) => {
          const isActive = isRenderQueueJobActive(job)

          return (
            <div className="render-manager__job" role="listitem" key={job.id}>
              <span className="render-manager__kind">{getRenderJobKindLabel(job.kind)}</span>
              <span className="render-manager__label">{job.label}</span>
              <span
                className={`render-manager__status render-manager__status--${job.status}`}
                role={job.status === 'error' ? 'alert' : 'status'}
                aria-atomic="true"
              >
                {formatStatus(job)}
              </span>
              <div className="render-manager__progress-wrap">
                <div
                  className="render-manager__progress"
                  role="progressbar"
                  aria-label={`${job.label} progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(job.progress * 100)}
                >
                  <span style={{ width: formatPercent(job.progress) }} />
                </div>
                <span className="render-manager__percent">{formatPercent(job.progress)}</span>
              </div>
              {isActive && job.cancellable ? (
                <button
                  type="button"
                  className="render-manager__cancel-btn"
                  onClick={() => onCancelJob(job.id)}
                  aria-label={`Cancel ${job.label}`}
                >
                  <X size={13} strokeWidth={2.4} aria-hidden="true" />
                  Cancel
                </button>
              ) : (
                <span className="render-manager__empty-action">-</span>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
