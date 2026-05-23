import type { TimelineState } from './types'

export const EMPTY_PLAYBACK_MESSAGE = 'Add a recording or MIDI notes to start playback.'

export const clipHasPlayableContent = (clip: TimelineState['tracks'][number]['clips'][number]) => {
  if (clip.hidden || clip.muted) return false

  if (clip.type === 'midi') {
    return (clip.notes?.length ?? 0) > 0
  }

  return Boolean(clip.audioBufferId)
}

export const timelineHasPlayableContent = (timeline: TimelineState): boolean =>
  timeline.tracks.some((track) => track.clips.some(clipHasPlayableContent))
