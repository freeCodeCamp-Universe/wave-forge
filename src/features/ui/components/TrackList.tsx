import { memo, useCallback } from 'react'
import { TrackMeter } from './TrackMeter'

export interface TrackListItem {
  id: string
  name: string
  volume: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
}

export interface TrackListProps {
  tracks: TrackListItem[]
  levels?: Record<string, number>
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onPanChange?: (trackId: string, pan: number) => void
}

export const TrackList = memo(({ tracks, levels = {}, onToggleMute, onToggleSolo, onToggleArm, onVolumeChange, onPanChange }: TrackListProps) => {
  const handleVolumeChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const volume = parseFloat(e.target.value)
    onVolumeChange?.(trackId, volume)
  }

  const handlePanChange = useCallback((trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const pan = parseFloat(e.target.value)
    onPanChange?.(trackId, pan)
  }, [onPanChange])

  const getVolumePercent = (volume: number) => `${volume *100}%`
  const getPanPercent = (pan: number) => `${((pan + 1) / 2) * 100}%`

  return (
    <div className="daw-tracks-panel">
      {tracks.map((track) => (
        <div className={`track-strip${track.isArmed ? ' track-strip--armed' : ''}`} key={track.id}>
          <div className="track-strip__name">{track.name}</div>

          <div className="track-strip__body">
            <div className="track-meter">
              <TrackMeter level={levels[track.id] ?? 0} />
            </div>

            <div className="track-strip__control">
              <label className="track-strip__label">Vol</label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={track.volume}
                title={`Volume: ${Math.round(track.volume * 100)}%`}
                onChange={handleVolumeChange(track.id)}
                className="track-volume-slider"
                style={{ '--volume-percent': getVolumePercent(track.volume) } as React.CSSProperties}
              />
            </div>

            <div className="track-strip__control">
              <label className="track-strip__label">Pan</label>
              <input
                type="range"
                min="-1"
                max="1"
                step="0.01"
                value={track.pan}
                title={`Pan: ${track.pan === 0 ? 'Center' : track.pan < 0 ? `${Math.abs(Math.round(track.pan * 100))}% L` : `${Math.round(track.pan * 100)}% R`}`}
                onChange={handlePanChange(track.id)}
                className="track-pan-slider"
                style={{ '--pan-percent': getPanPercent(track.pan) } as React.CSSProperties}
              />
            </div>

            <div className="track-strip__buttons">
              <button
                className={`track-btn track-btn--arm${track.isArmed ? ' track-btn--active' : ''}`}
                title="Arm for Recording"
                onClick={() => onToggleArm?.(track.id)}
              >
                Record
              </button>
              <button
                className={`track-btn track-btn--mute${track.muted ? ' track-btn--active' : ''}`}
                title="Mute"
                onClick={() => onToggleMute?.(track.id)}
              >
                Mute
              </button>
              <button
                className={`track-btn track-btn--solo${track.solo ? ' track-btn--active' : ''}`}
                title="Solo"
                onClick={() => onToggleSolo?.(track.id)}
              >
                Solo
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
})
