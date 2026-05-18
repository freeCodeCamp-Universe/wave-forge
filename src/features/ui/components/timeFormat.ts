const safeSeconds = (seconds: number): number => {
  if (!Number.isFinite(seconds) || Number.isNaN(seconds)) {
    return 0
  }

  return Math.max(0, seconds)
}

export const formatTransportTime = (seconds: number): string => {
  const displaySeconds = safeSeconds(seconds)
  const mins = Math.floor(displaySeconds / 60)
  const secs = Math.floor(displaySeconds % 60)
  const centis = Math.floor((displaySeconds % 1) * 100)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${centis
    .toString()
    .padStart(2, '0')}`
}

export const formatTransportControlTime = (seconds: number): string => {
  const displaySeconds = safeSeconds(seconds)
  const mins = Math.floor(displaySeconds / 60)
  const secs = Math.floor(displaySeconds % 60)
  const centis = Math.floor((displaySeconds % 1) * 100)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${centis
    .toString()
    .padStart(2, '0')}`
}
