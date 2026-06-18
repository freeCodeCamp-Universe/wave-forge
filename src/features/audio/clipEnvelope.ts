import type { Clip, ClipFadeCurveType, Track } from '../timeline/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../timeline/operations'
import type { TimeSignature } from '../timeline/operations'

export interface ClipCrossfadeBeats {
  fadeInBeats: number
  fadeOutBeats: number
}

export interface ClipEnvelopeSeconds {
  gain: number
  clipDurationSeconds: number
  fadeInSeconds: number
  fadeOutSeconds: number
  crossfadeInSeconds: number
  crossfadeOutSeconds: number
  fadeInCurve: ClipFadeCurveType
  fadeOutCurve: ClipFadeCurveType
}

export interface SchedulableAudioParam {
  value?: number
  cancelScheduledValues?: (time: number) => void
  setValueAtTime?: (value: number, time: number) => void
  linearRampToValueAtTime?: (value: number, time: number) => void
  setValueCurveAtTime?: (values: Float32Array, startTime: number, duration: number) => void
  rampTo?: (value: number, rampTime?: number) => void
}

const EPSILON_SECONDS = 0.0001
const CURVE_SAMPLE_COUNT = 32
const RENDER_CURVE_SAMPLE_COUNT = 128
const CLIP_FADE_CURVE_TYPES = new Set<ClipFadeCurveType>(['linear', 'slow', 'fast', 'equal-power'])

export const normalizeClipGain = (clip: Pick<Clip, 'clipGain'>): number => {
  const gain = clip.clipGain ?? 1
  if (!Number.isFinite(gain)) return 1
  return Math.max(0, Math.min(2, gain))
}

export const getClipGainAmplitude = normalizeClipGain

export const normalizeFadeCurveType = (value: ClipFadeCurveType | undefined): ClipFadeCurveType =>
  value && CLIP_FADE_CURVE_TYPES.has(value) ? value : 'linear'

export const normalizeFadeBeats = (
  value: number | undefined,
  clipDurationBeats: number
): number => {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(Math.max(0, clipDurationBeats), value ?? 0))
}

export const getClipManualFadeBeats = (
  clip: Pick<Clip, 'fadeInBeats' | 'fadeOutBeats'>,
  clipDurationBeats: number
): { fadeInBeats: number; fadeOutBeats: number } => {
  const fadeInBeats = normalizeFadeBeats(clip.fadeInBeats, clipDurationBeats)
  const fadeOutBeats = normalizeFadeBeats(clip.fadeOutBeats, clipDurationBeats)
  const totalFadeBeats = fadeInBeats + fadeOutBeats

  if (totalFadeBeats <= clipDurationBeats || totalFadeBeats === 0) {
    return { fadeInBeats, fadeOutBeats }
  }

  const scale = clipDurationBeats / totalFadeBeats
  return {
    fadeInBeats: fadeInBeats * scale,
    fadeOutBeats: fadeOutBeats * scale,
  }
}

export const getEqualPowerFadeInValue = (progress: number): number =>
  Math.sin(Math.max(0, Math.min(1, progress)) * (Math.PI / 2))

export const getEqualPowerFadeOutValue = (progress: number): number =>
  Math.cos(Math.max(0, Math.min(1, progress)) * (Math.PI / 2))

const getLinearFadeInValue = (progress: number): number => Math.max(0, Math.min(1, progress))

const getLinearFadeOutValue = (progress: number): number => 1 - Math.max(0, Math.min(1, progress))

export const getFadeCurveValue = (
  curveType: ClipFadeCurveType,
  direction: 'in' | 'out',
  progress: number
): number => {
  const safeProgress = Math.max(0, Math.min(1, progress))

  if (curveType === 'equal-power') {
    return direction === 'in'
      ? getEqualPowerFadeInValue(safeProgress)
      : getEqualPowerFadeOutValue(safeProgress)
  }

  if (curveType === 'slow') {
    return direction === 'in' ? safeProgress ** 2 : (1 - safeProgress) ** 2
  }

  if (curveType === 'fast') {
    return direction === 'in' ? 1 - (1 - safeProgress) ** 2 : 1 - safeProgress ** 2
  }

  return direction === 'in'
    ? getLinearFadeInValue(safeProgress)
    : getLinearFadeOutValue(safeProgress)
}

export const createEqualPowerFadeCurve = (
  direction: 'in' | 'out',
  gain = 1,
  sampleCount = CURVE_SAMPLE_COUNT
): Float32Array => {
  const safeSampleCount = Math.max(2, Math.floor(sampleCount))
  return Float32Array.from({ length: safeSampleCount }, (_, index) => {
    const progress = index / (safeSampleCount - 1)
    const value =
      direction === 'in' ? getEqualPowerFadeInValue(progress) : getEqualPowerFadeOutValue(progress)
    return value * gain
  })
}

export const getClipCrossfadeBeats = (
  track: Pick<Track, 'clips'>,
  clip: Clip,
  timeSignature: TimeSignature
): ClipCrossfadeBeats => {
  if ((clip.type ?? 'audio') !== 'audio') return { fadeInBeats: 0, fadeOutBeats: 0 }

  const clipStartBeat = timePositionToBeats(clip.startTime, timeSignature)
  const clipDurationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  const clipEndBeat = clipStartBeat + clipDurationBeats
  let fadeInBeats = 0
  let fadeOutBeats = 0

  for (const otherClip of track.clips) {
    if (otherClip.id === clip.id || (otherClip.type ?? 'audio') !== 'audio') continue

    const otherStartBeat = timePositionToBeats(otherClip.startTime, timeSignature)
    const otherDurationBeats = durationTimePositionToBeats(otherClip.duration, timeSignature)
    const otherEndBeat = otherStartBeat + otherDurationBeats
    const overlapStartBeat = Math.max(clipStartBeat, otherStartBeat)
    const overlapEndBeat = Math.min(clipEndBeat, otherEndBeat)
    const overlapBeats = Math.max(0, overlapEndBeat - overlapStartBeat)

    if (overlapBeats <= 0) continue

    if (clipStartBeat >= otherStartBeat) {
      fadeInBeats = Math.max(fadeInBeats, overlapBeats)
    }
    if (clipStartBeat <= otherStartBeat) {
      fadeOutBeats = Math.max(fadeOutBeats, overlapBeats)
    }
  }

  return {
    fadeInBeats: Math.min(fadeInBeats, clipDurationBeats),
    fadeOutBeats: Math.min(fadeOutBeats, clipDurationBeats),
  }
}

export const getClipEnvelopeSeconds = ({
  clip,
  track,
  timeSignature,
  bpm,
}: {
  clip: Clip
  track: Pick<Track, 'clips'>
  timeSignature: TimeSignature
  bpm: number
}): ClipEnvelopeSeconds => {
  const clipDurationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  const secondsPerBeat = bpm > 0 ? 60 / bpm : 0.5
  const manualFades = getClipManualFadeBeats(clip, clipDurationBeats)
  const crossfades = getClipCrossfadeBeats(track, clip, timeSignature)

  return {
    gain: normalizeClipGain(clip),
    clipDurationSeconds: clipDurationBeats * secondsPerBeat,
    fadeInSeconds: manualFades.fadeInBeats * secondsPerBeat,
    fadeOutSeconds: manualFades.fadeOutBeats * secondsPerBeat,
    crossfadeInSeconds: crossfades.fadeInBeats * secondsPerBeat,
    crossfadeOutSeconds: crossfades.fadeOutBeats * secondsPerBeat,
    fadeInCurve: normalizeFadeCurveType(clip.fadeInCurve),
    fadeOutCurve: normalizeFadeCurveType(clip.fadeOutCurve),
  }
}

export const getFadeInGainAtTime = (
  envelope: Pick<ClipEnvelopeSeconds, 'fadeInSeconds' | 'crossfadeInSeconds'> & {
    fadeInCurve?: ClipFadeCurveType
  },
  localTime: number
): number => {
  const manualFade = Math.max(0, envelope.fadeInSeconds)
  const crossfade = Math.max(0, envelope.crossfadeInSeconds)
  const fadeDuration = Math.max(manualFade, crossfade)

  if (fadeDuration <= EPSILON_SECONDS) return 1

  const progress = Math.max(0, localTime) / fadeDuration
  return crossfade >= manualFade
    ? getEqualPowerFadeInValue(progress)
    : getFadeCurveValue(normalizeFadeCurveType(envelope.fadeInCurve), 'in', progress)
}

export const getFadeOutGainAtTime = (
  envelope: Pick<
    ClipEnvelopeSeconds,
    'clipDurationSeconds' | 'fadeOutSeconds' | 'crossfadeOutSeconds'
  > & {
    fadeOutCurve?: ClipFadeCurveType
  },
  localTime: number
): number => {
  const manualFade = Math.max(0, envelope.fadeOutSeconds)
  const crossfade = Math.max(0, envelope.crossfadeOutSeconds)
  const fadeDuration = Math.max(manualFade, crossfade)

  if (fadeDuration <= EPSILON_SECONDS) return 1

  const clipDuration = Math.max(0, envelope.clipDurationSeconds)
  const fadeStartTime = Math.max(0, clipDuration - fadeDuration)
  const progress = (Math.max(0, localTime) - fadeStartTime) / fadeDuration

  return crossfade >= manualFade
    ? getEqualPowerFadeOutValue(progress)
    : getFadeCurveValue(normalizeFadeCurveType(envelope.fadeOutCurve), 'out', progress)
}

export const getClipEnvelopeGainAtTime = (
  envelope: ClipEnvelopeSeconds,
  localTime: number
): number =>
  envelope.gain *
  getFadeInGainAtTime(envelope, localTime) *
  getFadeOutGainAtTime(envelope, localTime)

export const createClipEnvelopeCurve = (
  envelope: ClipEnvelopeSeconds,
  startLocalTime: number,
  durationSeconds: number,
  sampleCount = RENDER_CURVE_SAMPLE_COUNT
): Float32Array => {
  const duration = Math.max(0, durationSeconds)
  const safeSampleCount = Math.max(2, Math.floor(sampleCount))

  return Float32Array.from({ length: safeSampleCount }, (_, index) => {
    const progress = safeSampleCount === 1 ? 0 : index / (safeSampleCount - 1)
    return getClipEnvelopeGainAtTime(envelope, startLocalTime + duration * progress)
  })
}

const setParamValue = (param: SchedulableAudioParam, value: number, time: number): void => {
  if (param.setValueAtTime) {
    param.setValueAtTime(value, time)
    return
  }

  param.value = value
}

const rampParamValue = (param: SchedulableAudioParam, value: number, time: number): void => {
  if (param.linearRampToValueAtTime) {
    param.linearRampToValueAtTime(value, time)
    return
  }

  if (param.rampTo) {
    param.rampTo(value, Math.max(0, time))
    return
  }

  param.value = value
}

export const applyClipGainEnvelope = (
  param: SchedulableAudioParam,
  envelope: ClipEnvelopeSeconds,
  startTime: number,
  durationSeconds: number,
  offsetSeconds = 0
): void => {
  const duration = Math.max(0, durationSeconds)
  const startLocalTime = Math.max(0, offsetSeconds)
  const initialGain = getClipEnvelopeGainAtTime(envelope, startLocalTime)

  param.cancelScheduledValues?.(startTime)
  setParamValue(param, initialGain, startTime)

  if (duration <= EPSILON_SECONDS) return

  const curve = createClipEnvelopeCurve(envelope, startLocalTime, duration)

  if (param.setValueCurveAtTime) {
    param.setValueCurveAtTime(curve, startTime, duration)
    return
  }

  if (param.setValueAtTime) {
    for (let index = 1; index < curve.length; index += 1) {
      const progress = index / (curve.length - 1)
      param.setValueAtTime(curve[index], startTime + duration * progress)
    }
    return
  }

  rampParamValue(
    param,
    getClipEnvelopeGainAtTime(envelope, startLocalTime + duration),
    startTime + duration
  )
}

export const applyClipEnvelopeToBuffer = (
  buffer: AudioBuffer,
  envelope: ClipEnvelopeSeconds,
  startLocalTime = 0
): AudioBuffer => {
  const sampleRate = buffer.sampleRate

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel)
    for (let index = 0; index < samples.length; index += 1) {
      const localTime = startLocalTime + index / sampleRate
      samples[index] *= getClipEnvelopeGainAtTime(envelope, localTime)
    }
  }

  return buffer
}
