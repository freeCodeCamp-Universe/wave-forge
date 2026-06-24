import { memo, useCallback } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Folder,
  Plus,
  Route,
  SendHorizontal,
  Snowflake,
} from 'lucide-react'
import { TrackMeter } from './TrackMeter'
import { MixerInsertSlots, type MixerInsertEffectOption } from './MixerInsertSlots'
import type {
  MixerInsertParams,
  MixerInsertSlot,
  MixerSend,
  MixerSendMode,
} from '../../mixer/types'
import type { EffectType } from '../../audio/effects/types'
import type { MeterLevel } from '../../audio/hooks/meterLevel'
import type { TrackInstrumentSettings, TrackType } from '../../timeline/types'

const INSERT_EFFECT_OPTIONS: MixerInsertEffectOption[] = [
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
  destinationColor?: string
}

export interface SendVisualization {
  amount: number
  color?: string
  label: string
  role?: 'source' | 'destination'
}

export type MixerDisplayMode = 'compact' | 'expanded'

export interface TrackListItem {
  id: string
  name: string
  type?: TrackType
  color?: string
  volume: number
  volumeDb?: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
  frozen?: boolean
  parentFolderId?: string | null
  folderCollapsed?: boolean
  folderDepth?: number
  folderChildCount?: number
  instrument?: TrackInstrumentSettings
  eqLow: number
  eqMid: number
  eqHigh: number
  inserts?: MixerInsertSlot[]
  sends?: TrackListSend[]
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean; color?: string }>
  availableSendDestinations?: Array<{ id: string; name: string; color?: string }>
}

export interface TrackListProps {
  tracks: TrackListItem[]
  displayMode?: MixerDisplayMode
  searchQuery?: string
  levels?: Record<string, MeterLevel>
  sendVisualizationByTrackId?: Record<string, SendVisualization>
  selectedTrackId?: string | null
  onTrackHover?: (trackId: string | null) => void
  onSelectTrack?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onPanChange?: (trackId: string, pan: number) => void
  onEqLowChange?: (trackId: string, value: number) => void
  onEqMidChange?: (trackId: string, value: number) => void
  onEqHighChange?: (trackId: string, value: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onToggleInsertEnabled?: (trackId: string, insertId: string) => void
  onAddInsertEffect?: (trackId: string, insertId: string, effectType: EffectType) => void
  onInsertParamsChange?: (trackId: string, insertId: string, params: MixerInsertParams) => void
  onRemoveInsertEffect?: (trackId: string, insertId: string) => void
  onSendLevelChange?: (trackId: string, sendId: string, level: number) => void
  onSendModeChange?: (trackId: string, sendId: string, mode: MixerSendMode) => void
  onCreateSend?: (trackId: string, destinationChannelId: string) => void
  onChannelOutputChange?: (channelId: string, destinationChannelId: string) => void
}

export interface TrackControlButtonsProps {
  track: Pick<
    TrackListItem,
    'id' | 'name' | 'type' | 'muted' | 'solo' | 'isArmed' | 'folderCollapsed' | 'instrument'
  >
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
}

export const TrackControlButtons = ({
  track,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
  onToggleFolderCollapse,
}: TrackControlButtonsProps) => {
  const handleButtonClick =
    (handler: ((trackId: string) => void) | undefined) =>
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      handler?.(track.id)
    }

  const isFolder = track.type === 'folder'
  const trackTypeLabel = isFolder ? 'Folder' : track.type === 'midi' ? 'MIDI' : 'Audio'

  return (
    <div className="track-strip__buttons">
      <span
        className={`track-type-badge track-type-badge--${track.type ?? 'audio'}`}
        title={`${trackTypeLabel} track`}
        aria-label={`${trackTypeLabel} track`}
        onClick={(event) => event.stopPropagation()}
      >
        {trackTypeLabel}
      </span>
      {isFolder ? (
        <button
          className="track-btn"
          title={track.folderCollapsed ? 'Expand folder' : 'Collapse folder'}
          aria-label={`${track.folderCollapsed ? 'Expand' : 'Collapse'} folder: ${track.name}`}
          aria-expanded={!track.folderCollapsed}
          onClick={handleButtonClick(onToggleFolderCollapse)}
          type="button"
        >
          {track.folderCollapsed ? (
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <ChevronDown size={13} strokeWidth={2.2} aria-hidden="true" />
          )}
        </button>
      ) : (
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
      )}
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
    displayMode = 'expanded',
    searchQuery = '',
    levels = {},
    sendVisualizationByTrackId = {},
    selectedTrackId,
    onTrackHover,
    onSelectTrack,
    onToggleMute,
    onToggleSolo,
    onToggleArm,
    onToggleFolderCollapse,
    onVolumeChange,
    onPanChange,
    onEqLowChange,
    onEqMidChange,
    onEqHighChange,
    onContinuousChangeStart,
    onContinuousChangeEnd,
    onToggleInsertEnabled,
    onAddInsertEffect,
    onInsertParamsChange,
    onRemoveInsertEffect,
    onSendLevelChange,
    onSendModeChange,
    onCreateSend,
    onChannelOutputChange,
  }: TrackListProps) => {
    const isCompact = displayMode === 'compact'
    const trimmedSearchQuery = searchQuery.trim()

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
    const renderTrackName = (name: string) => {
      if (!trimmedSearchQuery) return name

      const matchIndex = name.toLowerCase().indexOf(trimmedSearchQuery.toLowerCase())
      if (matchIndex === -1) return name

      const beforeMatch = name.slice(0, matchIndex)
      const match = name.slice(matchIndex, matchIndex + trimmedSearchQuery.length)
      const afterMatch = name.slice(matchIndex + trimmedSearchQuery.length)

      return (
        <>
          {beforeMatch}
          <mark className="track-strip__name-match">{match}</mark>
          {afterMatch}
        </>
      )
    }

    return (
      <div className="daw-tracks-panel">
        {tracks.length === 0 ? (
          <div className="mixer-search-empty" role="status">
            No tracks match
          </div>
        ) : null}
        {tracks.map((track, index) => {
          const trackColor = track.color ?? TRACK_COLORS[index % TRACK_COLORS.length]
          const isFolder = track.type === 'folder'
          const folderChildCount = track.folderChildCount ?? 0
          const folderChildLabel = `${folderChildCount} ${folderChildCount === 1 ? 'track' : 'tracks'}`
          const outputDestination = (track.outputDestinations ?? []).find(
            (destination) => destination.id === track.outputChannelId
          )
          const sendVisualization = sendVisualizationByTrackId[track.id]
          const sendAmountLabel = sendVisualization
            ? `${Math.round(sendVisualization.amount * 100)}%`
            : ''

          return (
            <div
              className={`track-strip track-strip--${displayMode}${track.isArmed ? ' track-strip--armed' : ''}${track.frozen ? ' track-strip--frozen' : ''}${isFolder ? ` track-strip--folder track-strip--folder-${track.folderCollapsed ? 'collapsed' : 'expanded'}` : ''}${selectedTrackId === track.id ? ' track-strip--selected' : ''}${sendVisualization ? ` track-strip--send-highlight track-strip--send-${sendVisualization.role ?? 'source'}` : ''}`}
              key={track.id}
              data-send-role={sendVisualization ? (sendVisualization.role ?? 'source') : undefined}
              style={
                {
                  '--track-color': trackColor,
                  ...(sendVisualization
                    ? {
                        '--send-color': sendVisualization.color ?? 'var(--accent-blue)',
                        '--send-amount': `${Math.round(sendVisualization.amount * 100)}%`,
                      }
                    : {}),
                } as React.CSSProperties
              }
              onClick={() => onSelectTrack?.(track.id)}
              onMouseEnter={() => onTrackHover?.(track.id)}
              onMouseLeave={() => onTrackHover?.(null)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelectTrack?.(track.id)
              }}
            >
              <div className="track-strip__name">
                <div
                  className="track-strip__color-bar"
                  style={{
                    backgroundColor: trackColor,
                  }}
                />
                <span
                  className="track-strip__folder-indent"
                  style={{ width: `${(track.folderDepth ?? 0) * 14}px` }}
                  aria-hidden="true"
                />
                {isFolder ? <Folder size={14} strokeWidth={2.1} aria-hidden="true" /> : null}
                <span className="track-strip__name-text">{renderTrackName(track.name)}</span>
                {!isCompact && outputDestination && !isFolder ? (
                  <span
                    className="track-strip__route"
                    style={outputDestination.color ? { color: outputDestination.color } : undefined}
                    title={`Output: ${outputDestination.name}`}
                    aria-label={`Output: ${outputDestination.name}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    &rarr; {outputDestination.name}
                  </span>
                ) : null}
                {!isCompact ? (
                  <span
                    className={`track-strip__type track-strip__type--${track.type ?? 'audio'}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {isFolder ? folderChildLabel : track.type === 'midi' ? 'MIDI' : 'Audio'}
                  </span>
                ) : null}
                {!isCompact && track.frozen && (
                  <span
                    className="track-strip__frozen"
                    title="Track is frozen"
                    aria-label="Track is frozen"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Snowflake size={12} strokeWidth={2.2} aria-hidden="true" />
                    Frozen
                  </span>
                )}
                {!isCompact && sendVisualization ? (
                  <span
                    className="track-strip__send-amount"
                    aria-label={`${track.name} send to ${sendVisualization.label}: ${sendAmountLabel}`}
                    title={`Send to ${sendVisualization.label}: ${sendAmountLabel}`}
                  >
                    {sendAmountLabel}
                  </span>
                ) : null}
              </div>

              <div className="track-strip__body">
                {isFolder ? (
                  <button
                    className="track-strip__section track-strip__folder-summary"
                    type="button"
                    aria-label={`Folder ${track.name}: ${folderChildLabel}, ${
                      track.folderCollapsed ? 'collapsed' : 'expanded'
                    }`}
                    aria-expanded={!track.folderCollapsed}
                    onClick={(event) => {
                      event.stopPropagation()
                      onToggleFolderCollapse?.(track.id)
                    }}
                  >
                    <span className="track-strip__folder-summary-icon" aria-hidden="true">
                      {track.folderCollapsed ? (
                        <ChevronRight size={16} strokeWidth={2.3} />
                      ) : (
                        <ChevronDown size={16} strokeWidth={2.3} />
                      )}
                    </span>
                    <span className="track-strip__folder-count" aria-label={folderChildLabel}>
                      <strong>{folderChildCount}</strong>
                      <span>{folderChildCount === 1 ? 'track' : 'tracks'}</span>
                    </span>
                    <span className="track-strip__folder-state">
                      {track.folderCollapsed ? 'Collapsed' : 'Expanded'}
                    </span>
                  </button>
                ) : (
                  <div className="track-strip__section track-strip__section--meter">
                    <TrackMeter level={levels[track.id] ?? 0} />
                  </div>
                )}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--advanced" open>
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>Inserts</span>
                    </summary>
                    <MixerInsertSlots
                      channelName={track.name}
                      inserts={track.inserts ?? []}
                      effectOptions={INSERT_EFFECT_OPTIONS}
                      onToggleInsertEnabled={(insertId) =>
                        onToggleInsertEnabled?.(track.id, insertId)
                      }
                      onAddInsertEffect={(insertId, effectType) =>
                        onAddInsertEffect?.(track.id, insertId, effectType)
                      }
                      onInsertParamsChange={(insertId, params) =>
                        onInsertParamsChange?.(track.id, insertId, params)
                      }
                      onRemoveInsertEffect={(insertId) =>
                        onRemoveInsertEffect?.(track.id, insertId)
                      }
                    />
                  </details>
                ) : null}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--advanced" open>
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>Sends</span>
                      <SendHorizontal size={13} strokeWidth={2.1} aria-hidden="true" />
                    </summary>
                    {track.sends && track.sends.length > 0 ? (
                      track.sends.map((send) => {
                        const destinationLabel = send.destinationName ?? send.destinationChannelId
                        const destinationStyle = send.destinationColor
                          ? { color: send.destinationColor }
                          : undefined

                        return (
                          <label className="mixer-send" key={send.id}>
                            <span style={destinationStyle}>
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
                                onSendLevelChange?.(
                                  track.id,
                                  send.id,
                                  parseFloat(event.target.value)
                                )
                              }
                            />
                            <select
                              className="mixer-send__mode"
                              value={send.mode ?? 'post'}
                              title={`${destinationLabel} send mode`}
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
                    <div className="mixer-slot-add">
                      <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
                      <select
                        className="mixer-slot mixer-slot--placeholder"
                        value=""
                        title="Add send"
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
                    <div className="mixer-routing-block">
                      <div className="mixer-routing-block__label">
                        <Route size={13} strokeWidth={2.1} aria-hidden="true" />
                        Output
                      </div>
                      <label className="mixer-routing-row">
                        <select
                          className="mixer-routing-select"
                          value={track.outputChannelId}
                          title={`Output: ${
                            (track.outputDestinations ?? []).find(
                              (destination) => destination.id === track.outputChannelId
                            )?.name ?? 'None'
                          }`}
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
                      <div
                        className="mixer-routing-indicator"
                        style={
                          (track.outputDestinations ?? []).find(
                            (destination) => destination.id === track.outputChannelId
                          )?.color
                            ? {
                                color: (track.outputDestinations ?? []).find(
                                  (destination) => destination.id === track.outputChannelId
                                )?.color,
                              }
                            : undefined
                        }
                      >
                        {
                          (track.outputDestinations ?? []).find(
                            (destination) => destination.id === track.outputChannelId
                          )?.name
                        }
                      </div>
                    </div>
                  </details>
                ) : null}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--eq">
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>EQ</span>
                    </summary>
                    <div className="track-strip__eq-controls">
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">Low</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqLow}
                          title={`EQ Low: ${track.eqLow}dB`}
                          aria-label={`${track.name} low EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqLowChange(track.id)}
                          className="track-eq-slider track-eq-slider--low"
                        />
                      </div>
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">Mid</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqMid}
                          title={`EQ Mid: ${track.eqMid}dB`}
                          aria-label={`${track.name} mid EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqMidChange(track.id)}
                          className="track-eq-slider track-eq-slider--mid"
                        />
                      </div>
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">High</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqHigh}
                          title={`EQ High: ${track.eqHigh}dB`}
                          aria-label={`${track.name} high EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqHighChange(track.id)}
                          className="track-eq-slider track-eq-slider--high"
                        />
                      </div>
                    </div>
                  </details>
                ) : null}

                {!isFolder ? (
                  <div className="track-strip__section track-strip__section--pan">
                    <div className="track-strip__control-header">
                      <label className="track-strip__label">Pan</label>
                    </div>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.01"
                      value={track.pan}
                      title={`Pan: ${track.pan === 0 ? 'Center' : track.pan < 0 ? `${Math.abs(Math.round(track.pan * 100))}% L` : `${Math.round(track.pan * 100)}% R`}`}
                      aria-label={`${track.name} pan`}
                      onPointerDown={() => onContinuousChangeStart?.()}
                      onPointerUp={() => onContinuousChangeEnd?.()}
                      onPointerCancel={() => onContinuousChangeEnd?.()}
                      onBlur={() => onContinuousChangeEnd?.()}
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
                ) : null}

                {!isFolder ? (
                  <div className="track-strip__section track-strip__section--fader">
                    <div className="track-strip__control-header">
                      <label className="track-strip__label">Vol</label>
                      <span className="track-strip__value">
                        {formatVolumeDb(track.volumeDb ?? 0)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={track.volume}
                      title={`Volume: ${Math.round(track.volume * 100)}%`}
                      aria-label={`${track.name} volume`}
                      onPointerDown={() => onContinuousChangeStart?.()}
                      onPointerUp={() => onContinuousChangeEnd?.()}
                      onPointerCancel={() => onContinuousChangeEnd?.()}
                      onBlur={() => onContinuousChangeEnd?.()}
                      onChange={handleVolumeChange(track.id)}
                      className="track-volume-slider"
                      style={
                        {
                          '--volume-percent': getVolumePercent(track.volume),
                        } as React.CSSProperties
                      }
                    />
                    <span className="track-strip__value track-strip__value--center">
                      {formatVolumeDb(track.volumeDb ?? 0)}
                    </span>
                  </div>
                ) : null}

                <div className="track-strip__section track-strip__section--utilities">
                  <TrackControlButtons
                    track={track}
                    onToggleArm={onToggleArm}
                    onToggleMute={onToggleMute}
                    onToggleSolo={onToggleSolo}
                    onToggleFolderCollapse={onToggleFolderCollapse}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }
)
