import { MasterMeter } from './MasterMeter'
import type { EffectType } from '../../audio/effects/types'
import type { MixerInsertSlot } from '../../mixer/types'

interface MasterStripProps {
  name?: string
  level: number
  volume: number
  volumeDb?: number
  muted?: boolean
  variant?: 'aux' | 'master'
  inserts?: MixerInsertSlot[]
  onVolumeChange: (volume: number) => void
  onToggleMute?: () => void
  onToggleInsertEnabled?: (insertId: string) => void
  onAddInsertEffect?: (insertId: string, effectType: EffectType) => void
  onRemoveInsertEffect?: (insertId: string) => void
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean }>
  onOutputChange?: (destinationChannelId: string) => void
}

const INSERT_EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
]

const formatVolumeDb = (volumeDb: number) => `${volumeDb.toFixed(1)} dB`

export function MasterStrip({
  name = 'Master',
  level,
  volume,
  volumeDb = 0,
  muted = false,
  variant = 'aux',
  inserts = [],
  onVolumeChange,
  onToggleMute,
  onToggleInsertEnabled,
  onAddInsertEffect,
  onRemoveInsertEffect,
  outputChannelId,
  outputDestinations = [],
  onOutputChange,
}: MasterStripProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    onVolumeChange(vol)
  }

  return (
    <div className={`master-strip master-strip--${variant}`}>
      <div className="master-strip__name">{name}</div>
      <div className="master-strip__body">
        <div className="master-strip__meter">
          <MasterMeter level={level} />
        </div>
        <div className="mixer-channel__slots master-strip__slots">
          <div className="mixer-channel__slot-label">Inserts</div>
          {inserts.length > 0 ? (
            inserts.map((insert) => (
              <div className="mixer-slot-row" key={insert.id}>
                {insert.effectType ? (
                  <>
                    <button
                      className={`mixer-slot${insert.enabled ? ' mixer-slot--active' : ''}`}
                      title={`${insert.effectType} insert`}
                      aria-label={`${insert.enabled ? 'Disable' : 'Enable'} ${insert.effectType} insert on ${name}`}
                      aria-pressed={insert.enabled}
                      type="button"
                      onClick={() => onToggleInsertEnabled?.(insert.id)}
                    >
                      {insert.effectType}
                    </button>
                    <button
                      className="mixer-slot-remove"
                      title="Remove insert"
                      aria-label={`Remove ${insert.effectType} insert from ${name}`}
                      type="button"
                      onClick={() => onRemoveInsertEffect?.(insert.id)}
                    >
                      x
                    </button>
                  </>
                ) : (
                  <select
                    className="mixer-slot mixer-slot--placeholder"
                    value=""
                    title="Add insert"
                    aria-label={`Add insert to ${name}`}
                    onChange={(event) => {
                      const effectType = event.target.value as EffectType
                      if (effectType) {
                        onAddInsertEffect?.(insert.id, effectType)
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
        {outputChannelId && (
          <div className="mixer-channel__slots master-strip__slots">
            <div className="mixer-channel__slot-label">Routing</div>
            <label className="mixer-routing-row">
              <span>Out</span>
              <select
                className="mixer-routing-select"
                value={outputChannelId}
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
            <div className="mixer-routing-indicator">
              {outputDestinations.find((destination) => destination.id === outputChannelId)?.name}
            </div>
          </div>
        )}
        <div className="master-strip__control">
          <label className="track-strip__label">Vol</label>
          <span className="track-strip__value">{formatVolumeDb(volumeDb)}</span>
          <input
            type="range"
            min="0"
            max="2"
            step="0.01"
            value={volume}
            title={`${name} volume: ${formatVolumeDb(volumeDb)}`}
            aria-label={`${name} volume`}
            onChange={handleChange}
            className="master-volume-slider"
            style={{ '--volume-percent': `${volume * 50}%` } as React.CSSProperties}
          />
          <span className="track-strip__value track-strip__value--center">
            {formatVolumeDb(volumeDb)}
          </span>
        </div>
        {onToggleMute && (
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
        )}
      </div>
    </div>
  )
}
