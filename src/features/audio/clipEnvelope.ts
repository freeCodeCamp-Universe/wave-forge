import type { Clip, Track } from '../timeline/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../timeline/operations'
import type { TimeSignature } from '../timeline/operations'

export interface ClipCrossfadeBeats {
  fadeInBeats: number
  fadeOutBeats: number
}

export interface ClipEnvelopeSeconds {
  gain: number
  fadeInSeconds: number
  fadeOutSeconds: number
  crossfadeInSeconds: number
  crossfadeOutSeconds: number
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

export const normalizeClipGain = (clip: Pick<Clip, 'clipGain'>): number => {
  const gain = clip.clipGain ?? 1
  if (!Number.isFinite(gain)) return 1
  return Math.max(0, Math.min(2, gain))
}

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
    fadeInSeconds: manualFades.fadeInBeats * secondsPerBeat,
    fadeOutSeconds: manualFades.fadeOutBeats * secondsPerBeat,
    crossfadeInSeconds: crossfades.fadeInBeats * secondsPerBeat,
    crossfadeOutSeconds: crossfades.fadeOutBeats * secondsPerBeat,
  }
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

const scheduleEqualPowerCurve = (
  param: SchedulableAudioParam,
  direction: 'in' | 'out',
  gain: number,
  startTime: number,
  duration: number
): boolean => {
  if (!param.setValueCurveAtTime || duration <= EPSILON_SECONDS) return false

  param.setValueCurveAtTime(createEqualPowerFadeCurve(direction, gain), startTime, duration)
  return true
}

export const applyClipGainEnvelope = (
  param: SchedulableAudioParam,
  envelope: ClipEnvelopeSeconds,
  startTime: number,
  durationSeconds: number,
  offsetSeconds = 0
): void => {
  const gain = envelope.gain
  const duration = Math.max(0, durationSeconds)
  const fadeInSeconds = Math.max(envelope.fadeInSeconds, envelope.crossfadeInSeconds)
  const fadeOutSeconds = Math.max(envelope.fadeOutSeconds, envelope.crossfadeOutSeconds)
  const effectiveStartOffset = Math.max(0, offsetSeconds)
  const initialGain =
    fadeInSeconds > EPSILON_SECONDS && effectiveStartOffset < fadeInSeconds
      ? gain * (effectiveStartOffset / fadeInSeconds)
      : gain

  param.cancelScheduledValues?.(startTime)
  setParamValue(param, initialGain, startTime)

  const remainingFadeInSeconds = Math.max(0, fadeInSeconds - effectiveStartOffset)
  if (remainingFadeInSeconds > EPSILON_SECONDS) {
    const fadeInStartTime = startTime
    if (
      envelope.crossfadeInSeconds >= envelope.fadeInSeconds &&
      scheduleEqualPowerCurve(param, 'in', gain, fadeInStartTime, remainingFadeInSeconds)
    ) {
      // Equal-power curve scheduled.
    } else {
      rampParamValue(param, gain, fadeInStartTime + remainingFadeInSeconds)
    }
  }

  const fadeOutStartOffset = Math.max(0, duration - fadeOutSeconds)
  const fadeOutStartTime = startTime + fadeOutStartOffset
  if (fadeOutSeconds > EPSILON_SECONDS && fadeOutStartTime < startTime + duration) {
    setParamValue(param, gain, Math.max(startTime, fadeOutStartTime))
    if (
      envelope.crossfadeOutSeconds >= envelope.fadeOutSeconds &&
      scheduleEqualPowerCurve(
        param,
        'out',
        gain,
        Math.max(startTime, fadeOutStartTime),
        fadeOutSeconds
      )
    ) {
      return
    }
    rampParamValue(param, 0, startTime + duration)
  } else {
    setParamValue(param, gain, startTime + duration)
  }
}
