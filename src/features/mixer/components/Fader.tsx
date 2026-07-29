import { memo, useId, type ChangeEvent, type CSSProperties, type Dispatch } from 'react'

const MIN_VOLUME_DB = -60
const MAX_VOLUME_DB = 6

export interface FaderProps {
  valueDb: number
  onChange: Dispatch<number>
  label?: string
  ariaLabel?: string
  title?: string
  className?: string
}

const volumePercent = (volumeDb: number) =>
  `${((volumeDb - MIN_VOLUME_DB) / (MAX_VOLUME_DB - MIN_VOLUME_DB)) * 100}%`

const formatVolumeDb = (volumeDb: number) => `${volumeDb.toFixed(1)} dB`

export const Fader = memo(
  ({ valueDb, onChange, label = 'Vol', ariaLabel, title, className = '' }: FaderProps) => {
    const faderId = useId()

    return (
      <label className="mixer-channel__fader" htmlFor={faderId}>
        <span className="track-strip__label">{label}</span>
        <input
          id={faderId}
          className={`mixer-volume-slider${className ? ` ${className}` : ''}`}
          type="range"
          min={MIN_VOLUME_DB}
          max={MAX_VOLUME_DB}
          step="0.1"
          value={valueDb}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            onChange(parseFloat(event.target.value))
          }
          aria-label={ariaLabel ?? label}
          style={
            {
              '--volume-percent': volumePercent(valueDb),
            } as CSSProperties
          }
          title={title ?? `Volume: ${formatVolumeDb(valueDb)}`}
        />
        <span className="track-strip__value mixer-channel__fader-value">
          {formatVolumeDb(valueDb)}
        </span>
      </label>
    )
  }
)
