import { type CSSProperties } from 'react'
import { Route } from 'lucide-react'
import { MasterMeter } from './MasterMeter'
import { MixerInsertSlots, type MixerInsertEffectOption } from './MixerInsertSlots'
import { MixerFader } from './MixerFader'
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
        <span className="master-strip__name-text">{name}</span>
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
          </div>
        )}
        <div className="track-strip__section track-strip__section--fader master-strip__control">
          <MixerFader
            label={name}
            value={volume}
            volumeDb={volumeDb}
            max={2}
            variant={variant === 'master' ? 'master' : 'bus'}
            onChange={onVolumeChange}
            onContinuousChangeStart={onContinuousChangeStart}
            onContinuousChangeEnd={onContinuousChangeEnd}
          />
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
