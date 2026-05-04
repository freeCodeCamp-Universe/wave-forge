import { useState } from 'react';

type Device = {
  id: string;
  name: string;
};

type Track = {
  id: string;
  name: string;
  devices: Device[];
};

type TrackInspectorProps = {
  track: Track;
};

const TrackInspector = ({ track }: TrackInspectorProps) => {
  const [expandedDevices, setExpandedDevices] = useState<Record<string, boolean>>({});

  const toggleDevice = (deviceId: string) => {
    setExpandedDevices(prev => ({
      ...prev,
      [deviceId]: !prev[deviceId]
    }));
  };

  const devices = track.devices.length > 0 ? track.devices : [
    { id: 'eq', name: 'EQ' },
    { id: 'reverb', name: 'Reverb' }
  ];

  return (
    <div className="track-inspector">
      <h2 className="track-inspector__title">{track.name}</h2>

      <div className="device-chain">
        <h3 className="device-chain__heading">Device Chain</h3>

        <div className="device-chain__items">
          {devices.map(device => (
            <div key={device.id} className="device-chain__item">
              <div className="device__header">
                <span className="device__name">{device.name}</span>
                <button
                  className="device__toggle"
                  onClick={() => toggleDevice(device.id)}
                  aria-label={expandedDevices[device.id] ? 'Collapse device' : 'Expand device'}
                >
                  {expandedDevices[device.id] ? '▼' : '▶'}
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
            <button className="device-chain__add-btn">
              + Add Device
            </button>
            <span className="device-chain__drop-hint">Drop audio effects here</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default TrackInspector;
