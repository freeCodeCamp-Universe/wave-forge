import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import type { EffectType } from '../../audio/effects/types'
import type { MixerInsertParams, MixerInsertSlot } from '../../mixer/types'

export interface MixerInsertEffectOption {
  value: EffectType
  label: string
}

interface MixerInsertSlotsProps {
  channelName: string
  inserts: MixerInsertSlot[]
  effectOptions: MixerInsertEffectOption[]
  onToggleInsertEnabled?: (insertId: string) => void
  onAddInsertEffect?: (insertId: string, effectType: EffectType) => void
  onRemoveInsertEffect?: (insertId: string) => void
  onInsertParamsChange?: (insertId: string, params: MixerInsertParams) => void
}

const FILTER_TYPE_OPTIONS: NonNullable<MixerInsertParams['filterType']>[] = [
  'lowpass',
  'highpass',
  'bandpass',
  'notch',
]

const getNumberParam = (
  params: MixerInsertParams,
  key: keyof MixerInsertParams,
  fallback: number
): number => {
  const value = params[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

const getInsertLabel = (effectType: EffectType): string => {
  switch (effectType) {
    case 'gain':
      return 'Gain'
    case 'delay':
      return 'Delay'
    case 'reverb':
      return 'Verb'
    case 'compressor':
      return 'Comp'
    case 'filter':
      return 'EQ'
  }
}

const renderParamSlider = ({
  insert,
  label,
  paramLabel,
  paramKey,
  fallback,
  min,
  max,
  step,
  onInsertParamsChange,
}: {
  insert: MixerInsertSlot
  label: string
  paramLabel: string
  paramKey: keyof MixerInsertParams
  fallback: number
  min: string
  max: string
  step: string
  onInsertParamsChange?: (insertId: string, params: MixerInsertParams) => void
}) => (
  <label className="mixer-insert-param">
    <span>{paramLabel}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={getNumberParam(insert.params, paramKey, fallback)}
      aria-label={`${label} ${paramLabel.toLowerCase()}`}
      onChange={(event) =>
        onInsertParamsChange?.(insert.id, {
          [paramKey]: parseFloat(event.target.value),
        } as MixerInsertParams)
      }
    />
  </label>
)

export function MixerInsertSlots({
  channelName,
  inserts,
  effectOptions,
  onToggleInsertEnabled,
  onAddInsertEffect,
  onRemoveInsertEffect,
  onInsertParamsChange,
}: MixerInsertSlotsProps) {
  const [expandedInsertId, setExpandedInsertId] = useState<string | null>(null)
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
        children: effectOptions
          .filter((option) => option.value !== insertContextMenu.effectType)
          .map((option) => ({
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
        onSelect: () => {
          onRemoveInsertEffect?.(insertContextMenu.insertId)
          setExpandedInsertId((current) =>
            current === insertContextMenu.insertId ? null : current
          )
        },
      },
    ]
  }, [
    effectOptions,
    insertContextMenu,
    onAddInsertEffect,
    onRemoveInsertEffect,
    onToggleInsertEnabled,
  ])

  const renderInsertControls = (insert: MixerInsertSlot, label: string, effectType: EffectType) => (
    <div className="mixer-insert-controls">
      <div className="mixer-insert-controls__header">
        <span>{label}</span>
        <button
          className="mixer-slot-remove"
          title="Remove insert"
          aria-label={`Remove ${label} insert from ${channelName}`}
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onRemoveInsertEffect?.(insert.id)
            setExpandedInsertId(null)
          }}
        >
          <X size={13} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>

      {effectType === 'gain' &&
        renderParamSlider({
          insert,
          label,
          paramLabel: 'Amount',
          paramKey: 'gain',
          fallback: 1,
          min: '0',
          max: '1',
          step: '0.01',
          onInsertParamsChange,
        })}

      {effectType === 'delay' && (
        <>
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Time',
            paramKey: 'delayTime',
            fallback: 0.25,
            min: '0',
            max: '1',
            step: '0.01',
            onInsertParamsChange,
          })}
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Feedback',
            paramKey: 'feedback',
            fallback: 0.3,
            min: '0',
            max: '0.95',
            step: '0.01',
            onInsertParamsChange,
          })}
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Mix',
            paramKey: 'wet',
            fallback: 0.5,
            min: '0',
            max: '1',
            step: '0.01',
            onInsertParamsChange,
          })}
        </>
      )}

      {effectType === 'reverb' && (
        <>
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Decay',
            paramKey: 'decay',
            fallback: 1.5,
            min: '0.1',
            max: '10',
            step: '0.1',
            onInsertParamsChange,
          })}
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Mix',
            paramKey: 'wet',
            fallback: 0.5,
            min: '0',
            max: '1',
            step: '0.01',
            onInsertParamsChange,
          })}
        </>
      )}

      {effectType === 'compressor' && (
        <>
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Threshold',
            paramKey: 'threshold',
            fallback: -24,
            min: '-60',
            max: '0',
            step: '1',
            onInsertParamsChange,
          })}
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Ratio',
            paramKey: 'ratio',
            fallback: 4,
            min: '1',
            max: '20',
            step: '0.1',
            onInsertParamsChange,
          })}
        </>
      )}

      {effectType === 'filter' && (
        <>
          <label className="mixer-insert-param">
            <span>Type</span>
            <select
              value={insert.params.filterType ?? 'lowpass'}
              aria-label={`${label} type`}
              onChange={(event) =>
                onInsertParamsChange?.(insert.id, {
                  filterType: event.target.value as MixerInsertParams['filterType'],
                })
              }
            >
              {FILTER_TYPE_OPTIONS.map((filterType) => (
                <option key={filterType} value={filterType}>
                  {filterType}
                </option>
              ))}
            </select>
          </label>
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Cutoff',
            paramKey: 'cutoff',
            fallback: 1200,
            min: '20',
            max: '20000',
            step: '1',
            onInsertParamsChange,
          })}
          {renderParamSlider({
            insert,
            label,
            paramLabel: 'Q',
            paramKey: 'resonance',
            fallback: 1,
            min: '0.1',
            max: '20',
            step: '0.1',
            onInsertParamsChange,
          })}
        </>
      )}
    </div>
  )

  return (
    <>
      <div className="mixer-insert-list">
        {inserts.length > 0 ? (
          inserts.map((insert) => {
            const effectType = insert.effectType
            if (!effectType) {
              return (
                <div className="mixer-slot-add" key={insert.id}>
                  <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
                  <select
                    className="mixer-slot mixer-slot--placeholder"
                    value=""
                    title="Add insert"
                    aria-label={`Add insert to ${channelName}`}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      event.stopPropagation()
                      const nextEffectType = event.target.value as EffectType
                      if (nextEffectType) {
                        onAddInsertEffect?.(insert.id, nextEffectType)
                        setExpandedInsertId(insert.id)
                      }
                    }}
                  >
                    <option value="">Add</option>
                    {effectOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              )
            }

            const label = getInsertLabel(effectType)
            const isExpanded = expandedInsertId === insert.id

            return (
              <div className="mixer-insert-item" key={insert.id}>
                <button
                  className={`mixer-insert-pill${insert.enabled ? ' mixer-insert-pill--active' : ''}`}
                  title={`${label} insert`}
                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${label} insert on ${channelName}`}
                  aria-expanded={isExpanded}
                  aria-pressed={insert.enabled}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    setExpandedInsertId(isExpanded ? null : insert.id)
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setInsertContextMenu({
                      insertId: insert.id,
                      effectType,
                      enabled: insert.enabled,
                      x: event.clientX,
                      y: event.clientY,
                    })
                  }}
                >
                  {label}
                </button>
                {isExpanded ? renderInsertControls(insert, label, effectType) : null}
              </div>
            )
          })
        ) : (
          <div className="mixer-slot mixer-slot--placeholder">Empty</div>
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
    </>
  )
}
