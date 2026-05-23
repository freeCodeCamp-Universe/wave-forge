import type { MixerState } from '../../mixer/types'
import type { TimelineState, Track } from '../../timeline/types'

export interface StemExportJob {
  id: string
  name: string
  filename: string
  timeline: TimelineState
  source: 'track' | 'master'
}

const sanitizeStemFilenamePart = (value: string, fallback: string): string => {
  const safe = value
    .trim()
    .replace(/[\\/:"*?<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')

  return safe || fallback
}

export const getStemFilename = (projectName: string, stemName: string): string =>
  `${sanitizeStemFilenamePart(projectName, 'Untitled Project')}_${sanitizeStemFilenamePart(stemName, 'Stem')}.wav`

export const getActiveStemTracks = (
  timeline: TimelineState,
  mixerState?: MixerState
): Track[] => {
  if (mixerState) {
    const hasSolo = mixerState.trackChannels.some((channel) => channel.soloed)
    return timeline.tracks.filter((track) => {
      const channel = mixerState.trackChannels.find((item) => item.trackId === track.id)
      if (!channel) return false
      if (channel.muted) return false
      return hasSolo ? channel.soloed : true
    })
  }

  const hasSolo = timeline.tracks.some((track) => track.solo)
  return timeline.tracks.filter((track) => !track.muted && (!hasSolo || track.solo))
}

export const createTrackStemTimeline = (timeline: TimelineState, trackId: string): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => ({
    ...track,
    muted: track.id !== trackId,
    solo: false,
  })),
})

export const createStemExportJobs = (
  timeline: TimelineState,
  projectName: string,
  options: {
    mixerState?: MixerState
    includeMaster?: boolean
  } = {}
): StemExportJob[] => {
  const activeTracks = getActiveStemTracks(timeline, options.mixerState)
  const trackJobs = activeTracks.map((track) => ({
    id: `track:${track.id}`,
    name: track.name,
    filename: getStemFilename(projectName, track.name),
    timeline: createTrackStemTimeline(timeline, track.id),
    source: 'track' as const,
  }))

  if (!options.includeMaster) return trackJobs

  return [
    ...trackJobs,
    {
      id: 'master',
      name: 'Master',
      filename: getStemFilename(projectName, 'Master'),
      timeline,
      source: 'master',
    },
  ]
}
