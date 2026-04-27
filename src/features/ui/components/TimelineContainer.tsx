export interface TimelineClipItem {
  id: string
  name: string
  color: string
}

export interface TimelineTrackItem {
  id: string
  clips: TimelineClipItem[]
}

export interface TimelineContainerProps {
  tracks: TimelineTrackItem[]
  emptyHint?: string
}

export const TimelineContainer = ({
  tracks,
  emptyHint = 'Add tracks to begin',
}: TimelineContainerProps) => {
  const hasClips = tracks.some((track) => track.clips.length > 0)

  return (
    <div className="daw-timeline-panel">
      {!hasClips && (
        <div className="timeline-empty">
          <span className="timeline-hint">{emptyHint}</span>
        </div>
      )}

      {hasClips && <div />}
    </div>
  )
}
