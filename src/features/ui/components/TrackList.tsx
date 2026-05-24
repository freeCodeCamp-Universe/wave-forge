import { memo, useCallback } from 'react'
import { TrackMeter } from './TrackMeter'
import type { MixerInsertSlot, MixerSend, MixerSendMode } from '../../mixer/types'
import type { EffectType } from '../../audio/effects/types'
import type { TrackType } from '../../timeline/types'

const INSERT_EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
  { value: 'compressor', label: 'CompressorEffect' },
  { value: 'filter', label: 'FilterEffect' },
]

const TRACK_COLORS = [
  'var(--accent-blue)',
  'var(--accent-purple)',
  'var(--accent-green)',
  'var(--accent-yellow)',
  'var(--accent-red)',
]

const formatVolumeDb = (volumeDb: number) => `${volumeDb.toFixed(1)} dB`

type TrackListSend = MixerSend & {
  destinationName?: string
}

export interface TrackListItem {
  id: string
  name: string
  type?: TrackType
  volume: number
  volumeDb?: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
  frozen?: boolean
  eqLow: number
  eqMid: number
  eqHigh: number
  inserts?: MixerInsertSlot[]
  sends?: TrackListSend[]
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean }>
  availableSendDestinations?: Array<{ id: string; name: string }>
}

export interface TrackListProps {
  tracks: TrackListItem[]
  levels?: Record<string, number>
  selectedTrackId?: string | null
  onSelectTrack?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onPanChange?: (trackId: string, pan: number) => void
  onEqLowChange?: (trackId: string, value: number) => void
  onEqMidChange?: (trackId: string, value: number) => void
  onEqHighChange?: (trackId: string, value: number) => void
  onToggleInsertEnabled?: (trackId: string, insertId: string) => void
  onAddInsertEffect?: (trackId: string, insertId: string, effectType: EffectType) => void
  onRemoveInsertEffect?: (trackId: string, insertId: string) => void
  onSendLevelChange?: (trackId: string, sendId: string, level: number) => void
  onSendModeChange?: (trackId: string, sendId: string, mode: MixerSendMode) => void
  onCreateSend?: (trackId: string, destinationChannelId: string) => void
  onChannelOutputChange?: (channelId: string, destinationChannelId: string) => void
}

export interface TrackControlButtonsProps {
  track: Pick<TrackListItem, 'id' | 'name' | 'type' | 'muted' | 'solo' | 'isArmed'>
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
}

export const TrackControlButtons = ({
  track,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
}: TrackControlButtonsProps) => {
  const handleButtonClick =
    (handler: ((trackId: string) => void) | undefined) =>
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      handler?.(track.id)
    }

  return (
    <div className="track-strip__buttons">
      <span
        className={`track-type-badge track-type-badge--${track.type ?? 'audio'}`}
        title={`${track.type === 'midi' ? 'MIDI' : 'Audio'} track`}
        aria-label={`${track.type === 'midi' ? 'MIDI' : 'Audio'} track`}
        onClick={(event) => event.stopPropagation()}
      >
        {track.type === 'midi' ? 'MIDI' : 'Audio'}
      </span>
      <button
        className={`track-btn track-btn--arm${track.isArmed ? ' track-btn--active' : ''}`}
        title="Arm track for recording"
        aria-label={`Arm track for recording: ${track.name}`}
        aria-pressed={track.isArmed}
        onClick={handleButtonClick(onToggleArm)}
        type="button"
      >
        R
      </button>
      <button
        className={`track-btn track-btn--mute${track.muted ? ' track-btn--active' : ''}`}
        title="Mute"
        aria-label={`Mute ${track.name}`}
        aria-pressed={track.muted}
        onClick={handleButtonClick(onToggleMute)}
        type="button"
      >
        M
      </button>
      <button
        className={`track-btn track-btn--solo${track.solo ? ' track-btn--active' : ''}`}
        title="Solo"
        aria-label={`Solo ${track.name}`}
        aria-pressed={track.solo}
        onClick={handleButtonClick(onToggleSolo)}
        type="button"
      >
        S
      </button>
    </div>
  )
}

export const TrackList = memo(
  ({
    tracks,
    levels = {},
    selectedTrackId,
    onSelectTrack,
    onToggleMute,
    onToggleSolo,
    onToggleArm,
    onVolumeChange,
    onPanChange,
    onEqLowChange,
    onEqMidChange,
    onEqHighChange,
    onToggleInsertEnabled,
    onAddInsertEffect,
    onRemoveInsertEffect,
    onSendLevelChange,
    onSendModeChange,
    onCreateSend,
    onChannelOutputChange,
  }: TrackListProps) => {
    const handleVolumeChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const volume = parseFloat(e.target.value)
      onVolumeChange?.(trackId, volume)
    }

    const handlePanChange = useCallback(
      (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const pan = parseFloat(e.target.value)
        onPanChange?.(trackId, pan)
      },
      [onPanChange]
    )

    const handleEqLowChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqLowChange?.(trackId, value)
    }

    const handleEqMidChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqMidChange?.(trackId, value)
    }

    const handleEqHighChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqHighChange?.(trackId, value)
    }

    const getVolumePercent = (volume: number) => `${volume * 100}%`
    const getPanPercent = (pan: number) => `${((pan + 1) / 2) * 100}%`

    return (
      <div className="daw-tracks-panel">
        {tracks.map((track, index) => (
          <div
            className={`track-strip${track.isArmed ? ' track-strip--armed' : ''}${track.frozen ? ' track-strip--frozen' : ''}${selectedTrackId === track.id ? ' track-strip--selected' : ''}`}
            key={track.id}
            onClick={() => onSelectTrack?.(track.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onSelectTrack?.(track.id)
            }}
          >
            <div className="track-strip__name">
              <div
                className="track-strip__color-bar"
                style={{ backgroundColor: TRACK_COLORS[index % TRACK_COLORS.length] }}
              />
              <span className="track-strip__name-text">{track.name}</span>
              <span
                className={`track-strip__type track-strip__type--${track.type ?? 'audio'}`}
                onClick={(event) => event.stopPropagation()}
              >
                {track.type === 'midi' ? 'MIDI' : 'Audio'}
              </span>
              {track.frozen && (
                <span
                  className="track-strip__frozen"
                  title="Track is frozen"
                  onClick={(event) => event.stopPropagation()}
                >
                  Frozen
                </span>
              )}
            </div>

            <div className="track-strip__body">
              <div className="track-meter">
                <TrackMeter level={levels[track.id] ?? 0} />
              </div>

              <div className="mixer-channel__slots track-strip__slots">
                <div className="mixer-channel__slot-label">Inserts</div>
                {track.inserts && track.inserts.length > 0 ? (
                  track.inserts.map((insert) => (
                    <div className="mixer-slot-row" key={insert.id}>
                      {insert.effectType ? (
                        <>
                          <button
                            className={`mixer-slot${insert.enabled ? ' mixer-slot--active' : ''}`}
                            title={`${insert.effectType} insert`}
                            aria-label={`${insert.enabled ? 'Disable' : 'Enable'} ${insert.effectType} insert on ${track.name}`}
                            aria-pressed={insert.enabled}
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation()
                              onToggleInsertEnabled?.(track.id, insert.id)
                            }}
                          >
                            {insert.effectType}
                          </button>
                          <button
                            className="mixer-slot-remove"
                            title="Remove insert"
                            aria-label={`Remove ${insert.effectType} insert from ${track.name}`}
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation()
                              onRemoveInsertEffect?.(track.id, insert.id)
                            }}
                          >
                            x
                          </button>
                        </>
                      ) : (
                        <select
                          className="mixer-slot mixer-slot--placeholder"
                          value=""
                          title="Add insert"
                          aria-label={`Add insert to ${track.name}`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            event.stopPropagation()
                            const effectType = event.target.value as EffectType
                            if (effectType) {
                              onAddInsertEffect?.(track.id, insert.id, effectType)
                            }
                          }}
                        >
                          <option value="">Empty</option>
                          {INSERT_EFFECT_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="mixer-slot mixer-slot--placeholder">Empty</div>
                )}
              </div>

              <div className="mixer-channel__slots track-strip__slots">
                <div className="mixer-channel__slot-label">Sends</div>
                {track.sends && track.sends.length > 0 ? (
                  track.sends.map((send) => {
                    const destinationLabel = send.destinationName ?? send.destinationChannelId

                    return (
                      <label className="mixer-send" key={send.id}>
                        <span>
                          {destinationLabel}
                          <em>{send.mode === 'pre' ? 'Pre' : 'Post'}</em>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={send.level}
                          title={`Send level: ${Math.round(send.level * 100)}%`}
                          aria-label={`${track.name} send to ${destinationLabel}`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) =>
                            onSendLevelChange?.(track.id, send.id, parseFloat(event.target.value))
                          }
                        />
                        <select
                          className="mixer-send__mode"
                          value={send.mode ?? 'post'}
                          aria-label={`${track.name} ${destinationLabel} send mode`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            event.stopPropagation()
                            onSendModeChange?.(
                              track.id,
                              send.id,
                              event.target.value as MixerSendMode
                            )
                          }}
                        >
                          <option value="post">Post</option>
                          <option value="pre">Pre</option>
                        </select>
                      </label>
                    )
                  })
                ) : (
                  <div className="mixer-slot mixer-slot--placeholder">None</div>
                )}
                <select
                  className="mixer-slot mixer-slot--placeholder"
                  value=""
                  aria-label={`Create send on ${track.name}`}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => {
                    event.stopPropagation()
                    if (event.target.value) {
                      onCreateSend?.(track.id, event.target.value)
                    }
                  }}
                >
                  <option value="">Add send...</option>
                  {(track.availableSendDestinations ?? []).map((destination) => (
                    <option key={destination.id} value={destination.id}>
                      {destination.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mixer-channel__slots track-strip__slots">
                <div className="mixer-channel__slot-label">Routing</div>
                <label className="mixer-routing-row">
                  <span>Out</span>
                  <select
                    className="mixer-routing-select"
                    value={track.outputChannelId}
                    aria-label={`${track.name} output routing`}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      event.stopPropagation()
                      onChannelOutputChange?.(track.id, event.target.value)
                    }}
                  >
                    {(track.outputDestinations ?? []).map((destination) => (
                      <option
                        key={destination.id}
                        value={destination.id}
                        disabled={destination.disabled}
                      >
                        {destination.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="mixer-routing-indicator">
                  {
                    (track.outputDestinations ?? []).find(
                      (destination) => destination.id === track.outputChannelId
                    )?.name
                  }
                </div>
              </div>

              <div className="track-strip__control">
                <div className="track-strip__control-header">
                  <label className="track-strip__label">Vol</label>
                  <span className="track-strip__value">{formatVolumeDb(track.volumeDb ?? 0)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={track.volume}
                  title={`Volume: ${Math.round(track.volume * 100)}%`}
                  aria-label={`${track.name} volume`}
                  onChange={handleVolumeChange(track.id)}
                  className="track-volume-slider"
                  style={
                    { '--volume-percent': getVolumePercent(track.volume) } as React.CSSProperties
                  }
                />
                <span className="track-strip__value track-strip__value--center">
                  {formatVolumeDb(track.volumeDb ?? 0)}
                </span>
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
                  aria-label={`${track.name} pan`}
                  onChange={handlePanChange(track.id)}
                  className="track-pan-slider"
                  style={{ '--pan-percent': getPanPercent(track.pan) } as React.CSSProperties}
                />
                <div className="track-pan-labels" aria-hidden="true">
                  <span>L</span>
                  <span>C</span>
                  <span>R</span>
                </div>
              </div>

              <div className="track-strip__eq">
                <div className="track-strip__eq-label">EQ</div>
                <div className="track-strip__eq-controls">
                  <div className="track-strip__eq-band">
                    <label className="track-strip__label">L</label>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.1"
                      value={track.eqLow}
                      title={`EQ Low: ${track.eqLow}dB`}
                      aria-label={`${track.name} low EQ`}
                      onChange={handleEqLowChange(track.id)}
                      className="track-eq-slider track-eq-slider--low"
                    />
                  </div>
                  <div className="track-strip__eq-band">
                    <label className="track-strip__label">M</label>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.1"
                      value={track.eqMid}
                      title={`EQ Mid: ${track.eqMid}dB`}
                      aria-label={`${track.name} mid EQ`}
                      onChange={handleEqMidChange(track.id)}
                      className="track-eq-slider track-eq-slider--mid"
                    />
                  </div>
                  <div className="track-strip__eq-band">
                    <label className="track-strip__label">H</label>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.1"
                      value={track.eqHigh}
                      title={`EQ High: ${track.eqHigh}dB`}
                      aria-label={`${track.name} high EQ`}
                      onChange={handleEqHighChange(track.id)}
                      className="track-eq-slider track-eq-slider--high"
                    />
                  </div>
                </div>
              </div>

              <TrackControlButtons
                track={track}
                onToggleArm={onToggleArm}
                onToggleMute={onToggleMute}
                onToggleSolo={onToggleSolo}
              />
            </div>
          </div>
        ))}
      </div>
    )
  }
)
