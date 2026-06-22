export interface StereoMeterLevel {
  left: number
  right: number
}

export type MeterLevel = number | StereoMeterLevel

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
  previousWeight: number,
  currentWeight: number
): MeterLevel => {
  const normalizedCurrent = normalizeMeterLevel(current)

  if (isStereoMeterLevel(normalizedCurrent)) {
    const normalizedPrevious = normalizeMeterLevel(previous)
    const previousLeft = isStereoMeterLevel(normalizedPrevious)
      ? normalizedPrevious.left
      : normalizedPrevious
    const previousRight = isStereoMeterLevel(normalizedPrevious)
      ? normalizedPrevious.right
      : normalizedPrevious

    return {
      left: previousLeft * previousWeight + normalizedCurrent.left * currentWeight,
      right: previousRight * previousWeight + normalizedCurrent.right * currentWeight,
    }
  }

  const previousMono = isStereoMeterLevel(previous)
    ? Math.max(previous.left, previous.right)
    : previous

  return previousMono * previousWeight + normalizedCurrent * currentWeight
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
