import { MasterMeter } from './MasterMeter'
import type { EffectType } from '../../audio/effects/types'
import type { MixerInsertSlot } from '../../mixer/types'

interface MasterStripProps {
  name?: string
  level: number
  volume: number
  muted?: boolean
  inserts?: MixerInsertSlot[]
  onVolumeChange: (volume: number) => void
  onToggleMute?: () => void
  onToggleInsertEnabled?: (insertId: string) => void
  onAddInsertEffect?: (insertId: string, effectType: EffectType) => void
  onRemoveInsertEffect?: (insertId: string) => void
}

const INSERT_EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
]

export function MasterStrip({
  name = 'Master',
  level,
  volume,
  muted = false,
  inserts = [],
  onVolumeChange,
  onToggleMute,
  onToggleInsertEnabled,
  onAddInsertEffect,
  onRemoveInsertEffect,
}: MasterStripProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    onVolumeChange(vol)
  }

  return (
    <div className="master-strip">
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
                      type="button"
                      onClick={() => onToggleInsertEnabled?.(insert.id)}
                    >
                      {insert.effectType}
                    </button>
                    <button
                      className="mixer-slot-remove"
                      title="Remove insert"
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
        <div className="master-strip__control">
          <label className="track-strip__label">Vol</label>
          <input
            type="range"
            min="0"
            max="2"
            step="0.01"
            value={volume}
            title={`Master Volume: ${Math.round(volume * 100)}%`}
            onChange={handleChange}
            className="master-volume-slider"
            style={{ '--volume-percent': `${volume * 50}%` } as React.CSSProperties}
          />
        </div>
        {onToggleMute && (
          <button
            className={`track-btn track-btn--mute${muted ? ' track-btn--active' : ''}`}
            title="Mute"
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
