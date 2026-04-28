import { memo } from 'react'

export interface TrackListItem {
  id: string
  name: string
  volume: number
  muted: boolean
  solo: boolean
  isArmed: boolean
}

export interface TrackListProps {
  tracks: TrackListItem[]
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onVolumeChange?: (trackId: string, volume: number) => void
}

export const TrackList = memo(({ tracks, onToggleMute, onToggleSolo, onToggleArm, onVolumeChange }: TrackListProps) => {
  const handleVolumeChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const volume = parseFloat(e.target.value)
    onVolumeChange?.(trackId, volume)
  }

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
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={track.volume}
              title={`Volume: ${Math.round(track.volume * 100)}%`}
              onChange={handleVolumeChange(track.id)}
              className="track-volume-slider"
            />
          </div>
        </div>
      ))}
    </div>
  )
})
