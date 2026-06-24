import { type CSSProperties } from 'react'
import { Route } from 'lucide-react'
import { MasterMeter } from './MasterMeter'
import { MixerInsertSlots, type MixerInsertEffectOption } from './MixerInsertSlots'
import type { EffectType } from '../../audio/effects/types'
import type { MeterLevel } from '../../audio/hooks/meterLevel'
import type { MixerInsertParams, MixerInsertSlot } from '../../mixer/types'
import type { SendVisualization } from './TrackList'

interface MasterStripProps {
  name?: string
  busId?: string
  displayMode?: 'compact' | 'expanded'
  level: MeterLevel
  volume: number
  volumeDb?: number
  muted?: boolean
  soloed?: boolean
  variant?: 'aux' | 'master'
  color?: string
  inserts?: MixerInsertSlot[]
  sendVisualization?: SendVisualization
  onHoverChange?: (isHovered: boolean) => void
  onVolumeChange: (volume: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onToggleMute?: () => void
  onToggleSolo?: () => void
  onToggleInsertEnabled?: (insertId: string) => void
  onAddInsertEffect?: (insertId: string, effectType: EffectType) => void
  onInsertParamsChange?: (insertId: string, params: MixerInsertParams) => void
  onRemoveInsertEffect?: (insertId: string) => void
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean; color?: string }>
  onOutputChange?: (destinationChannelId: string) => void
}

const INSERT_EFFECT_OPTIONS: MixerInsertEffectOption[] = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
]

const formatVolumeDb = (volumeDb: number) => `${volumeDb.toFixed(1)} dB`

export function MasterStrip({
  name = 'Master',
  busId,
  displayMode = 'expanded',
  level,
  volume,
  volumeDb = 0,
  muted = false,
  soloed = false,
  variant = 'aux',
  color,
  inserts = [],
  sendVisualization,
  onHoverChange,
  onVolumeChange,
  onContinuousChangeStart,
  onContinuousChangeEnd,
  onToggleMute,
  onToggleSolo,
  onToggleInsertEnabled,
  onAddInsertEffect,
  onInsertParamsChange,
  onRemoveInsertEffect,
  outputChannelId,
  outputDestinations = [],
  onOutputChange,
}: MasterStripProps) {
  const isCompact = displayMode === 'compact'
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    onVolumeChange(vol)
  }
  const outputDestination = outputDestinations.find(
    (destination) => destination.id === outputChannelId
  )
  const sendAmountLabel = sendVisualization ? `${Math.round(sendVisualization.amount * 100)}%` : ''

  return (
    <div
      className={`master-strip master-strip--${variant} master-strip--${displayMode}${sendVisualization ? ` master-strip--send-highlight master-strip--send-${sendVisualization.role ?? 'destination'}` : ''}`}
      data-bus-id={busId}
      data-send-role={sendVisualization ? (sendVisualization.role ?? 'destination') : undefined}
      style={
        {
          ...(color ? { '--bus-color': color } : {}),
          ...(sendVisualization
            ? {
                '--send-color': sendVisualization.color ?? color ?? 'var(--accent-blue)',
                '--send-amount': `${Math.round(sendVisualization.amount * 100)}%`,
              }
            : {}),
        } as CSSProperties
      }
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
    >
      <div className="master-strip__name">
        {variant === 'aux' ? <span className="master-strip__badge">Aux Bus</span> : null}
        <span className="master-strip__name-text">{name}</span>
        {!isCompact && outputDestination && variant === 'aux' ? (
          <span
            className="master-strip__route"
            style={outputDestination.color ? { color: outputDestination.color } : undefined}
            title={`Output: ${outputDestination.name}`}
            aria-label={`Output: ${outputDestination.name}`}
          >
            <Route size={11} strokeWidth={2.2} aria-hidden="true" />
            <span className="master-strip__route-line" aria-hidden="true" />
            <span aria-hidden="true">&rarr; {outputDestination.name}</span>
          </span>
        ) : null}
        {!isCompact && sendVisualization ? (
          <span
            className="master-strip__send-amount"
            aria-label={`${sendVisualization.label} send to ${name}: ${sendAmountLabel}`}
            title={`${sendVisualization.label} send: ${sendAmountLabel}`}
          >
            {sendAmountLabel}
          </span>
        ) : null}
      </div>
      <div className="master-strip__body">
        <div className="track-strip__section track-strip__section--meter master-strip__meter">
          <MasterMeter level={level} label={name} variant={variant} />
        </div>
        {!isCompact ? (
          <details
            className="track-strip__section track-strip__section--advanced master-strip__slots"
            open
          >
            <summary className="track-strip__section-header">
              <span>Inserts</span>
            </summary>
            <MixerInsertSlots
              channelName={name}
              inserts={inserts}
              effectOptions={INSERT_EFFECT_OPTIONS}
              onToggleInsertEnabled={onToggleInsertEnabled}
              onAddInsertEffect={onAddInsertEffect}
              onInsertParamsChange={onInsertParamsChange}
              onRemoveInsertEffect={onRemoveInsertEffect}
            />
          </details>
        ) : null}
        {!isCompact && outputChannelId && (
          <div className="track-strip__section track-strip__section--routing master-strip__slots master-strip__routing">
            <div className="mixer-routing-block__label">
              <Route size={13} strokeWidth={2.1} aria-hidden="true" />
              Output
            </div>
            <label className="mixer-routing-row">
              <select
                className="mixer-routing-select"
                value={outputChannelId}
                title={`Output: ${outputDestination?.name ?? 'None'}`}
                aria-label={`${name} output routing`}
                onChange={(event) => onOutputChange?.(event.target.value)}
              >
                {outputDestinations.map((destination) => (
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
                outputDestination?.color
                  ? {
                      color: outputDestination.color,
                    }
                  : undefined
              }
            >
              {outputDestination?.name}
            </div>
          </div>
        )}
        <div className="track-strip__section track-strip__section--fader master-strip__control">
          <div className="track-strip__control-header">
            <label className="track-strip__label">Vol</label>
            <span className="track-strip__value">{formatVolumeDb(volumeDb)}</span>
          </div>
          <input
            type="range"
            min="0"
            max="2"
            step="0.01"
            value={volume}
            title={`${name} volume: ${formatVolumeDb(volumeDb)}`}
            aria-label={`${name} volume`}
            onPointerDown={() => onContinuousChangeStart?.()}
            onPointerUp={() => onContinuousChangeEnd?.()}
            onPointerCancel={() => onContinuousChangeEnd?.()}
            onBlur={() => onContinuousChangeEnd?.()}
            onChange={handleChange}
            className="master-volume-slider"
            style={{ '--volume-percent': `${volume * 50}%` } as React.CSSProperties}
          />
          <span className="track-strip__value track-strip__value--center">
            {formatVolumeDb(volumeDb)}
          </span>
        </div>
        {onToggleMute && (
          <div className="track-strip__section track-strip__section--utilities">
            <button
              className={`track-btn track-btn--mute${muted ? ' track-btn--active' : ''}`}
              title="Mute"
              aria-label={`Mute ${name}`}
              aria-pressed={muted}
              type="button"
              onClick={onToggleMute}
            >
              M
            </button>
            {onToggleSolo ? (
              <button
                className={`track-btn track-btn--solo${soloed ? ' track-btn--active' : ''}`}
                title="Solo"
                aria-label={`Solo ${name}`}
                aria-pressed={soloed}
                type="button"
                onClick={onToggleSolo}
              >
                S
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
