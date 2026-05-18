import { useState } from 'react'
import type { TrackInstrumentSettings, TrackInstrumentWaveform } from '../../timeline/types'
import { createDefaultInstrumentSettings } from '../../timeline/types'

type Device = {
  id: string
  name: string
}

type InspectorTrack = {
  id: string
  name: string
  devices: Device[]
  instrument?: TrackInstrumentSettings
}

type TrackInspectorProps = {
  track: InspectorTrack
  onInstrumentChange?: (patch: Partial<TrackInstrumentSettings>) => void
}

const WAVEFORM_OPTIONS: TrackInstrumentWaveform[] = ['sine', 'triangle', 'square', 'sawtooth']

const TrackInspector = ({ track, onInstrumentChange }: TrackInspectorProps) => {
  const [expandedDevices, setExpandedDevices] = useState<Record<string, boolean>>({})
  const instrument = track.instrument ?? createDefaultInstrumentSettings()

  const toggleDevice = (deviceId: string) => {
    setExpandedDevices((prev) => ({
      ...prev,
      [deviceId]: !prev[deviceId],
    }))
  }

  const devices =
    track.devices.length > 0
      ? track.devices
      : [
          { id: 'eq', name: 'EQ' },
          { id: 'reverb', name: 'Reverb' },
        ]

  return (
    <div className="track-inspector">
      <h2 className="track-inspector__title">{track.name}</h2>

      <section className="instrument-panel" aria-label="MIDI instrument settings">
        <h3 className="instrument-panel__heading">Instrument</h3>
        <label className="instrument-control">
          <span className="instrument-control__label">Waveform</span>
          <select
            className="instrument-control__select"
            value={instrument.waveform}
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
      </section>

      <div className="device-chain">
        <h3 className="device-chain__heading">Device Chain</h3>

        <div className="device-chain__items">
          {devices.map((device) => (
            <div key={device.id} className="device-chain__item">
              <div className="device__header">
                <span className="device__name">{device.name}</span>
                <button
                  className="device__toggle"
                  onClick={() => toggleDevice(device.id)}
                  aria-label={expandedDevices[device.id] ? 'Collapse device' : 'Expand device'}
                >
                  {expandedDevices[device.id] ? 'v' : '>'}
                </button>
              </div>

              {expandedDevices[device.id] && (
                <div className="device__controls">
                  <div className="device__control-row">
                    <div className="device__knob-group">
                      <div className="device__knob" />
                      <span className="device__knob-label">Freq</span>
                    </div>
                    <div className="device__knob-group">
                      <div className="device__knob" />
                      <span className="device__knob-label">Gain</span>
                    </div>
                    <div className="device__knob-group">
                      <div className="device__knob" />
                      <span className="device__knob-label">Q</span>
                    </div>
                  </div>
                  <div className="device__slider-group">
                    <div className="device__slider-track">
                      <div className="device__slider-thumb" />
                    </div>
                    <span className="device__slider-label">Volume</span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {track.devices.length === 0 && (
          <div className="device-chain__empty">
            <button className="device-chain__add-btn">+ Add Device</button>
            <span className="device-chain__drop-hint">Drop audio effects here</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default TrackInspector
