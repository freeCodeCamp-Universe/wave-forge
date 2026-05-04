import { memo, type CSSProperties } from 'react'

export interface LevelMeterProps {
  value: number
}

export const LevelMeter = memo(({ value }: LevelMeterProps) => {
  const meterLevel = Math.min(Math.max(value, 0), 1)

  return (
    <div className="mixer-meter" title={`Level: ${Math.round(meterLevel * 100)}%`}>
      <div
        className="mixer-meter__fill"
        style={{ '--meter-level': `${meterLevel * 100}%` } as CSSProperties}
      />
    </div>
  )
})
