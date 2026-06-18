import { useMemo, useState } from 'react'
import { Plus, Route, X } from 'lucide-react'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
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
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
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
  onContinuousChangeStart,
  onContinuousChangeEnd,
  onToggleMute,
  onToggleInsertEnabled,
  onAddInsertEffect,
  onRemoveInsertEffect,
  outputChannelId,
  outputDestinations = [],
  onOutputChange,
}: MasterStripProps) {
  const [insertContextMenu, setInsertContextMenu] = useState<{
    insertId: string
    effectType: EffectType
    enabled: boolean
    x: number
    y: number
  } | null>(null)

  const insertContextMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!insertContextMenu) return []

    return [
      {
        id: 'bypass',
        label: insertContextMenu.enabled ? 'Bypass' : 'Enable',
        onSelect: () => onToggleInsertEnabled?.(insertContextMenu.insertId),
      },
      {
        id: 'replace',
        label: 'Replace effect',
        children: INSERT_EFFECT_OPTIONS.filter(
          (option) => option.value !== insertContextMenu.effectType
        ).map((option) => ({
          id: `replace-${option.value}`,
          label: option.label,
          onSelect: () => onAddInsertEffect?.(insertContextMenu.insertId, option.value),
        })),
      },
      {
        id: 'remove',
        label: 'Remove',
        danger: true,
        separatorBefore: true,
        onSelect: () => onRemoveInsertEffect?.(insertContextMenu.insertId),
      },
    ]
  }, [insertContextMenu, onAddInsertEffect, onRemoveInsertEffect, onToggleInsertEnabled])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    onVolumeChange(vol)
  }

  return (
    <div className={`master-strip master-strip--${variant}`}>
      <div className="master-strip__name">{name}</div>
      <div className="master-strip__body">
        <div className="track-strip__section track-strip__section--meter master-strip__meter">
          <MasterMeter level={level} />
        </div>
        <details
          className="track-strip__section track-strip__section--advanced master-strip__slots"
          open
        >
          <summary className="track-strip__section-header">
            <span>Inserts</span>
          </summary>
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
                      onContextMenu={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        setInsertContextMenu({
                          insertId: insert.id,
                          effectType: insert.effectType as EffectType,
                          enabled: insert.enabled,
                          x: event.clientX,
                          y: event.clientY,
                        })
                      }}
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
                      <X size={13} strokeWidth={2.4} aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <div className="mixer-slot-add">
                    <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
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
                      <option value="">Add insert</option>
                      {INSERT_EFFECT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="mixer-slot mixer-slot--placeholder">Empty</div>
          )}
        </details>
        {outputChannelId && (
          <div className="track-strip__section track-strip__section--routing master-strip__slots">
            <div className="mixer-routing-block__label">
              <Route size={13} strokeWidth={2.1} aria-hidden="true" />
              Output
            </div>
            <label className="mixer-routing-row">
              <select
                className="mixer-routing-select"
                value={outputChannelId}
                title={`Output: ${
                  outputDestinations.find((destination) => destination.id === outputChannelId)
                    ?.name ?? 'None'
                }`}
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
          </div>
        )}
      </div>
      {insertContextMenu ? (
        <ContextMenu
          items={insertContextMenuItems}
          x={insertContextMenu.x}
          y={insertContextMenu.y}
          onClose={() => setInsertContextMenu(null)}
          ariaLabel="Mixer insert context menu"
        />
      ) : null}
    </div>
  )
}
