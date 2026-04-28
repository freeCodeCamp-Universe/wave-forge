import { memo } from 'react'

export interface TrackListItem {
  id: string
  name: string
  muted: boolean
  solo: boolean
  isArmed: boolean
}

export interface TrackListProps {
  tracks: TrackListItem[]
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
}

export const TrackList = memo(({ tracks, onToggleMute, onToggleSolo, onToggleArm }: TrackListProps) => {
  return (
    <div className="daw-tracks-panel">
      {tracks.map((track) => (
        <div className={`track-row${track.isArmed ? ' track-row--armed' : ''}`} key={track.id}>
          <div className="track-header">{track.name}</div>
          <div className="track-controls">
            <button
              className={`btn btn-icon${track.isArmed ? ' btn-arm--active' : ''}`}
              title="Arm for Recording"
              onClick={() => onToggleArm?.(track.id)}
            >
              R
            </button>
            <button
              className={`btn btn-icon${track.muted ? ' active' : ''}`}
              title="Mute"
              onClick={() => onToggleMute?.(track.id)}
            >
              M
            </button>
            <button
              className={`btn btn-icon${track.solo ? ' active' : ''}`}
              title="Solo"
              onClick={() => onToggleSolo?.(track.id)}
            >
              S
            </button>
          </div>
        </div>
      ))}
    </div>
  )
})
