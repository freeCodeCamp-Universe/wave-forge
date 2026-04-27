import { memo } from 'react'

export interface TrackListItem {
  id: string
  name: string
  muted: boolean
  solo: boolean
}

export interface TrackListProps {
  tracks: TrackListItem[]
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
}

export const TrackList = memo(({ tracks, onToggleMute, onToggleSolo }: TrackListProps) => {
  return (
    <div className="daw-tracks-panel">
      {tracks.map((track) => (
        <div className="track-row" key={track.id}>
          <div className="track-header">{track.name}</div>
          <div className="track-controls">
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
