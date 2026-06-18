import { durationTimePositionToBeats, timePositionToBeats, beatsToTimePosition } from './operations'
import type { Clip, TimelineState, Track } from './types'

export interface RenderedTrackAudio {
  audioBufferId: string
  waveformData?: number[]
  durationSeconds?: number
}

export const getTrackRenderDurationSeconds = (
  timeline: TimelineState,
  track: Track,
  fallbackSeconds = 1
): number => {
  const endBeat = track.clips.reduce((maxBeat, clip) => {
    if (clip.hidden || clip.muted) return maxBeat
    const startBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
    const durationBeats = durationTimePositionToBeats(clip.duration, timeline.timeSignature)
    return Math.max(maxBeat, startBeat + durationBeats)
  }, 0)

  return Math.max(fallbackSeconds, (endBeat / timeline.bpm) * 60)
}

export const createTrackRenderTimeline = (
  timeline: TimelineState,
  trackId: string,
  includeSoloRules = false
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => ({
    ...track,
    muted: track.id === trackId ? false : true,
    solo: includeSoloRules ? track.solo : false,
  })),
})

export const freezeTrackWithRenderedAudio = (
  timeline: TimelineState,
  trackId: string,
  renderedAudio: RenderedTrackAudio
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => {
    if (track.id !== trackId || track.frozen) return track

    const durationSeconds =
      renderedAudio.durationSeconds ?? getTrackRenderDurationSeconds(timeline, track)
    const durationBeats = (durationSeconds * timeline.bpm) / 60
    const renderedClip: Clip = {
      id: crypto.randomUUID(),
      name: `${track.name} Freeze`,
      startTime: { bars: 1, beats: 0, sixteenths: 0 },
      duration: beatsToTimePosition(durationBeats, timeline.timeSignature),
      color: '#acd157',
      type: 'audio',
      audioBufferId: renderedAudio.audioBufferId,
      waveformData: renderedAudio.waveformData,
    }

    return {
      ...track,
      type: 'audio',
      clips: [renderedClip],
      frozen: {
        originalClips: track.clips,
        renderedClipId: renderedClip.id,
        renderedAudioBufferId: renderedAudio.audioBufferId,
      },
    }
  }),
})

export const unfreezeTrack = (timeline: TimelineState, trackId: string): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => {
    if (track.id !== trackId || !track.frozen) return track

    const { frozen, ...rest } = track
    return {
      ...rest,
      clips: frozen.originalClips,
    }
  }),
})

export const bounceTrackInPlaceWithRenderedAudio = (
  timeline: TimelineState,
  trackId: string,
  renderedAudio: RenderedTrackAudio
): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => {
    if (track.id !== trackId) return track

    const durationSeconds =
      renderedAudio.durationSeconds ?? getTrackRenderDurationSeconds(timeline, track)
    const durationBeats = (durationSeconds * timeline.bpm) / 60
    const renderedClip: Clip = {
      id: crypto.randomUUID(),
      name: `${track.name} Bounce`,
      startTime: { bars: 1, beats: 0, sixteenths: 0 },
      duration: beatsToTimePosition(durationBeats, timeline.timeSignature),
      color: '#f1be32',
      type: 'audio',
      audioBufferId: renderedAudio.audioBufferId,
      waveformData: renderedAudio.waveformData,
    }

    return {
      ...track,
      type: 'audio',
      clips: [...track.clips.map((clip) => ({ ...clip, muted: true, hidden: true })), renderedClip],
    }
  }),
})
