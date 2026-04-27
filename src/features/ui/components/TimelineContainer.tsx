import type { TimelineState } from '../../timeline/types'
import { Timeline } from '../../timeline/components'

export interface TimelineContainerProps {
  timeline: TimelineState
  onTimelineChange?: (timeline: TimelineState) => void
  emptyHint?: string
}

export const TimelineContainer = ({
  timeline,
  onTimelineChange,
  emptyHint = 'Add tracks to begin',
}: TimelineContainerProps) => {
  if (timeline.tracks.length === 0) {
    return (
      <div className="daw-timeline-panel">
        <div className="timeline-empty">
          <span className="timeline-hint">{emptyHint}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="daw-timeline-panel daw-timeline-panel--canvas">
      <Timeline timeline={timeline} onTimelineChange={onTimelineChange} />
    </div>
  )
}
