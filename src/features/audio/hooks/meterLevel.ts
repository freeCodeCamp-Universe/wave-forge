export interface StereoMeterLevel {
  left: number
  right: number
}

export type MeterLevel = number | StereoMeterLevel

export const METER_UPDATE_FPS = 60
export const METER_ATTACK = 0.85
export const METER_RELEASE = 0.18
export const PEAK_HOLD_MS = 500

export const isStereoMeterLevel = (level: MeterLevel): level is StereoMeterLevel =>
  typeof level === 'object'

export const clampMeterValue = (value: number): number => Math.max(0, Math.min(1, value))

export const normalizeMeterLevel = (level: MeterLevel): MeterLevel => {
  if (isStereoMeterLevel(level)) {
    return {
      left: clampMeterValue(level.left),
      right: clampMeterValue(level.right),
    }
  }

  return clampMeterValue(level)
}

export const getMeterChannels = (level: MeterLevel): number[] => {
  const normalized = normalizeMeterLevel(level)
  return isStereoMeterLevel(normalized) ? [normalized.left, normalized.right] : [normalized]
}

export const smoothMeterLevel = (
  previous: MeterLevel,
  current: MeterLevel,
  attack = METER_ATTACK,
  release = METER_RELEASE
): MeterLevel => {
  const normalizedCurrent = normalizeMeterLevel(current)

  const smoothChannel = (previousValue: number, currentValue: number): number => {
    const coefficient = currentValue >= previousValue ? attack : release
    return previousValue + (currentValue - previousValue) * coefficient
  }

  if (isStereoMeterLevel(normalizedCurrent)) {
    const normalizedPrevious = normalizeMeterLevel(previous)
    const previousLeft = isStereoMeterLevel(normalizedPrevious)
      ? normalizedPrevious.left
      : normalizedPrevious
    const previousRight = isStereoMeterLevel(normalizedPrevious)
      ? normalizedPrevious.right
      : normalizedPrevious

    return {
      left: smoothChannel(previousLeft, normalizedCurrent.left),
      right: smoothChannel(previousRight, normalizedCurrent.right),
    }
  }

  const previousMono = isStereoMeterLevel(previous)
    ? Math.max(previous.left, previous.right)
    : previous

  return smoothChannel(previousMono, normalizedCurrent)
}

export const meterLevelChanged = (
  next: MeterLevel,
  previous: MeterLevel,
  threshold = 0.01
): boolean => {
  const nextChannels = getMeterChannels(next)
  const previousChannels = getMeterChannels(previous)
  const channelCount = Math.max(nextChannels.length, previousChannels.length)

  for (let index = 0; index < channelCount; index++) {
    const nextValue = nextChannels[index] ?? nextChannels[0] ?? 0
    const previousValue = previousChannels[index] ?? previousChannels[0] ?? 0

    if (Math.abs(nextValue - previousValue) > threshold) {
      return true
    }
  }

  return false
}
