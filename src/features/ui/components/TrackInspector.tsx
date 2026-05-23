import { useEffect, useState } from 'react'
import type { TrackInstrumentSettings, TrackInstrumentWaveform } from '../../timeline/types'
import { createDefaultInstrumentSettings } from '../../timeline/types'
import type { EffectType } from '../../audio/effects/types'
import type { MixerInsertParams, MixerInsertSlot } from '../../mixer/types'

const DEVICE_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'Gain' },
  { value: 'delay', label: 'Delay' },
  { value: 'reverb', label: 'Reverb' },
]

type InspectorTrack = {
  id: string
  name: string
  eqLow: number
  eqMid: number
  eqHigh: number
  inserts: MixerInsertSlot[]
  instrument?: TrackInstrumentSettings
}

type TrackInspectorProps = {
  track: InspectorTrack
  onTrackNameChange?: (name: string) => void
  onInstrumentChange?: (patch: Partial<TrackInstrumentSettings>) => void
  onImportSample?: () => void
  onEqLowChange?: (value: number) => void
  onEqMidChange?: (value: number) => void
  onEqHighChange?: (value: number) => void
  onAddDevice?: (insertId: string, effectType: EffectType) => void
  onToggleDevice?: (insertId: string) => void
  onRemoveDevice?: (insertId: string) => void
  onDeviceParamChange?: (insertId: string, params: MixerInsertParams) => void
}

const WAVEFORM_OPTIONS: TrackInstrumentWaveform[] = ['sine', 'triangle', 'square', 'sawtooth']

const getDeviceLabel = (effectType: EffectType) =>
  DEVICE_OPTIONS.find((option) => option.value === effectType)?.label ?? effectType

const getNumberParam = (
  params: MixerInsertParams,
  key: keyof MixerInsertParams,
  fallback: number
): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const TrackInspector = ({
  track,
  onTrackNameChange,
  onInstrumentChange,
  onImportSample,
  onEqLowChange,
  onEqMidChange,
  onEqHighChange,
  onAddDevice,
  onToggleDevice,
  onRemoveDevice,
  onDeviceParamChange,
}: TrackInspectorProps) => {
  const [expandedDevices, setExpandedDevices] = useState<Record<string, boolean>>({})
  const [draftName, setDraftName] = useState(track.name)
  const instrument = {
    ...createDefaultInstrumentSettings(),
    ...(track.instrument ?? {}),
  }
  const activeDevices = track.inserts.filter((insert) => insert.effectType)
  const activeDeviceTypes = new Set(activeDevices.map((insert) => insert.effectType))
  const availableDeviceOptions = DEVICE_OPTIONS.filter(
    (option) => !activeDeviceTypes.has(option.value)
  )
  const availableInsert = track.inserts.find((insert) => !insert.effectType)

  useEffect(() => {
    setDraftName(track.name)
  }, [track.id, track.name])

  const commitName = () => {
    const nextName = draftName.trim()
    const safeName = nextName || track.name
    setDraftName(safeName)
    onTrackNameChange?.(safeName)
  }

  const cancelName = () => {
    setDraftName(track.name)
  }

  const toggleDevice = (deviceId: string) => {
    setExpandedDevices((prev) => ({
      ...prev,
      [deviceId]: !prev[deviceId],
    }))
  }

  return (
    <div className="track-inspector">
      <h2 className="track-inspector__title">{track.name}</h2>

      <label className="track-inspector__name-control">
        <span>Track name</span>
        <input
          type="text"
          value={draftName}
          onChange={(event) => setDraftName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }

            if (event.key === 'Escape') {
              event.preventDefault()
              cancelName()
              event.currentTarget.blur()
            }
          }}
        />
      </label>

      <section className="instrument-panel" aria-label="MIDI instrument settings">
        <h3 className="instrument-panel__heading">Instrument</h3>
        <label className="instrument-control">
          <span className="instrument-control__label">Type</span>
          <select
            className="instrument-control__select"
            value={instrument.kind}
            onChange={(event) =>
              onInstrumentChange?.({
                kind: event.target.value as TrackInstrumentSettings['kind'],
              })
            }
          >
            <option value="simple-synth">SimpleSynth</option>
            <option value="sampler">SamplerInstrument</option>
          </select>
        </label>
        <label className="instrument-control">
          <span className="instrument-control__label">Waveform</span>
          <select
            className="instrument-control__select"
            value={instrument.waveform}
            disabled={instrument.kind === 'sampler'}
            onChange={(event) =>
              onInstrumentChange?.({
                waveform: event.target.value as TrackInstrumentWaveform,
              })
            }
          >
            {WAVEFORM_OPTIONS.map((waveform) => (
              <option key={waveform} value={waveform}>
                {waveform}
              </option>
            ))}
          </select>
        </label>
        <label className="instrument-control">
          <span className="instrument-control__label">Volume</span>
          <input
            className="instrument-control__range"
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={instrument.volume}
            onChange={(event) =>
              onInstrumentChange?.({
                volume: parseFloat(event.target.value),
              })
            }
          />
          <span className="instrument-control__value">{Math.round(instrument.volume * 100)}%</span>
        </label>
        {instrument.kind === 'sampler' && (
          <>
            <label className="instrument-control">
              <span className="instrument-control__label">Root note</span>
              <input
                className="instrument-control__range"
                type="number"
                min="0"
                max="127"
                value={instrument.rootPitch}
                onChange={(event) =>
                  onInstrumentChange?.({
                    rootPitch: parseInt(event.target.value, 10),
                  })
                }
              />
            </label>
            <div className="instrument-control instrument-control--sample">
              <span className="instrument-control__label">Sample</span>
              <button
                className="track-btn instrument-control__button"
                type="button"
                onClick={onImportSample}
              >
                Import Sample
              </button>
              <span className="instrument-control__value instrument-control__sample-status">
                {instrument.sampleMissing
                  ? 'Missing'
                  : instrument.sampleName || instrument.sampleBufferId
                    ? (instrument.sampleName ?? 'Loaded')
                    : 'No sample'}
              </span>
            </div>
          </>
        )}
      </section>

      <div className="device-chain">
        <h3 className="device-chain__heading">Device Chain</h3>

        <div className="device-chain__items">
          <div className="device-chain__item">
            <div className="device__header">
              <span className="device__name">EQ</span>
              <button
                className="device__toggle"
                type="button"
                onClick={() => toggleDevice('eq')}
                aria-label={expandedDevices.eq ? 'Collapse EQ device' : 'Expand EQ device'}
              >
                {expandedDevices.eq ? 'v' : '>'}
              </button>
            </div>

            {expandedDevices.eq && (
              <div className="device__controls">
                <label className="device__slider-group">
                  <span className="device__slider-label">Low</span>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    value={track.eqLow}
                    aria-label="EQ low gain"
                    onChange={(event) => onEqLowChange?.(parseFloat(event.target.value))}
                  />
                  <span className="device__slider-label">{track.eqLow} dB</span>
                </label>
                <label className="device__slider-group">
                  <span className="device__slider-label">Mid</span>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    value={track.eqMid}
                    aria-label="EQ mid gain"
                    onChange={(event) => onEqMidChange?.(parseFloat(event.target.value))}
                  />
                  <span className="device__slider-label">{track.eqMid} dB</span>
                </label>
                <label className="device__slider-group">
                  <span className="device__slider-label">High</span>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    value={track.eqHigh}
                    aria-label="EQ high gain"
                    onChange={(event) => onEqHighChange?.(parseFloat(event.target.value))}
                  />
                  <span className="device__slider-label">{track.eqHigh} dB</span>
                </label>
              </div>
            )}
          </div>

          {activeDevices.map((device) => {
            const effectType = device.effectType!
            const label = getDeviceLabel(effectType)

            return (
              <div key={device.id} className="device-chain__item">
                <div className="device__header">
                  <span className="device__name">{label}</span>
                  <button
                    className={`track-btn${device.enabled ? ' track-btn--active' : ''}`}
                    type="button"
                    aria-label={`${device.enabled ? 'Disable' : 'Enable'} ${label}`}
                    aria-pressed={device.enabled}
                    onClick={() => onToggleDevice?.(device.id)}
                  >
                    {device.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    className="device__toggle"
                    type="button"
                    onClick={() => toggleDevice(device.id)}
                    aria-label={
                      expandedDevices[device.id]
                        ? `Collapse ${label} device`
                        : `Expand ${label} device`
                    }
                  >
                    {expandedDevices[device.id] ? 'v' : '>'}
                  </button>
                  <button
                    className="mixer-slot-remove"
                    type="button"
                    aria-label={`Remove ${label}`}
                    onClick={() => onRemoveDevice?.(device.id)}
                  >
                    x
                  </button>
                </div>

                {expandedDevices[device.id] && (
                  <div className="device__controls">
                    {effectType === 'gain' && (
                      <label className="device__slider-group">
                        <span className="device__slider-label">Amount</span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={getNumberParam(device.params, 'gain', 1)}
                          aria-label={`${label} amount`}
                          onChange={(event) =>
                            onDeviceParamChange?.(device.id, {
                              gain: parseFloat(event.target.value),
                            })
                          }
                        />
                      </label>
                    )}

                    {effectType === 'delay' && (
                      <>
                        <label className="device__slider-group">
                          <span className="device__slider-label">Time</span>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={getNumberParam(device.params, 'delayTime', 0.25)}
                            aria-label={`${label} time`}
                            onChange={(event) =>
                              onDeviceParamChange?.(device.id, {
                                delayTime: parseFloat(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="device__slider-group">
                          <span className="device__slider-label">Feedback</span>
                          <input
                            type="range"
                            min="0"
                            max="0.95"
                            step="0.01"
                            value={getNumberParam(device.params, 'feedback', 0.3)}
                            aria-label={`${label} feedback`}
                            onChange={(event) =>
                              onDeviceParamChange?.(device.id, {
                                feedback: parseFloat(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="device__slider-group">
                          <span className="device__slider-label">Mix</span>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={getNumberParam(device.params, 'wet', 0.5)}
                            aria-label={`${label} mix`}
                            onChange={(event) =>
                              onDeviceParamChange?.(device.id, {
                                wet: parseFloat(event.target.value),
                              })
                            }
                          />
                        </label>
                      </>
                    )}

                    {effectType === 'reverb' && (
                      <>
                        <label className="device__slider-group">
                          <span className="device__slider-label">Decay</span>
                          <input
                            type="range"
                            min="0.1"
                            max="10"
                            step="0.1"
                            value={getNumberParam(device.params, 'decay', 1.5)}
                            aria-label={`${label} decay`}
                            onChange={(event) =>
                              onDeviceParamChange?.(device.id, {
                                decay: parseFloat(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="device__slider-group">
                          <span className="device__slider-label">Mix</span>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={getNumberParam(device.params, 'wet', 0.5)}
                            aria-label={`${label} mix`}
                            onChange={(event) =>
                              onDeviceParamChange?.(device.id, {
                                wet: parseFloat(event.target.value),
                              })
                            }
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {availableInsert && availableDeviceOptions.length > 0 && (
          <div className="device-chain__empty">
            <label className="device-chain__add-btn">
              <span>+ Add Device</span>
              <select
                value=""
                aria-label="Add device"
                onChange={(event) => {
                  const effectType = event.target.value as EffectType
                  if (effectType) {
                    onAddDevice?.(availableInsert.id, effectType)
                  }
                }}
              >
                <option value="">Choose device</option>
                {availableDeviceOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="device-chain__drop-hint">Add audio effects to this track</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default TrackInspector
