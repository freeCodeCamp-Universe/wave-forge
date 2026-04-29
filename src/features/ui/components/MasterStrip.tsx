import { MasterMeter } from './MasterMeter'

interface MasterStripProps {
  level: number;
  volume: number;
  onVolumeChange: (volume: number) => void;
}

export function MasterStrip({ level, volume, onVolumeChange }: MasterStripProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value)
    onVolumeChange(vol)
  }

  return (
    <div className="master-strip">
      <div className="master-strip__name">Master</div>
      <div className="master-strip__body">
        <div className="master-strip__meter">
          <MasterMeter level={level} />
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
      </div>
    </div>
  )
}
