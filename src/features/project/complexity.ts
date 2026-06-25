import type { MixerState } from '../mixer/types'
import type { TimelineState, Track } from '../timeline/types'
import { getTrackInstrumentId } from '../audio/instruments'

export type ProjectComplexityTier = 'small' | 'medium' | 'large' | 'very-large'

export interface ProjectComplexityCounts {
  audioTracks: number
  midiTracks: number
  drumTracks: number
  busTracks: number
  audioClips: number
  midiClips: number
  inserts: number
  sends: number
  buses: number
  automationLanes: number
  automationPoints: number
  samplerTracks: number
  drumKitTracks: number
  synthTracks: number
}

export interface PerformanceModeHook {
  performanceMode: boolean
  meterReduction: boolean
  lowerUiUpdateFrequency: boolean
}

export interface ProjectComplexityReport {
  score: number
  tier: ProjectComplexityTier
  label: string
  counts: ProjectComplexityCounts
  message: string | null
  recommendations: string[]
  futureHook: PerformanceModeHook
}

const PROJECT_COMPLEXITY_WEIGHTS: ProjectComplexityCounts = {
  audioTracks: 3,
  midiTracks: 3,
  drumTracks: 4,
  busTracks: 3,
  audioClips: 1,
  midiClips: 1,
  inserts: 4,
  sends: 2,
  buses: 3,
  automationLanes: 2,
  automationPoints: 0.15,
  samplerTracks: 4,
  drumKitTracks: 4,
  synthTracks: 3,
}

export const PROJECT_COMPLEXITY_RECOMMENDATIONS = [
  'Freeze Track',
  'Bounce In Place',
  'Export Stems',
] as const

const LARGE_PROJECT_MESSAGE = 'Large project detected. Consider freezing completed tracks.'
const VERY_LARGE_PROJECT_MESSAGE =
  'Performance may be affected. Consider freezing, bouncing, or exporting stems.'

const getTrackKind = (track: Track): 'drum' | 'midi' | 'audio' | 'folder' => {
  if (track.type === 'folder') return 'folder'
  if (getTrackInstrumentId(track) === 'drum-kit') return 'drum'
  if (track.type === 'midi') return 'midi'
  return 'audio'
}

export const getProjectComplexityTier = (score: number): ProjectComplexityTier => {
  if (score >= 240) return 'very-large'
  if (score >= 130) return 'large'
  if (score >= 55) return 'medium'
  return 'small'
}

export const getProjectComplexityLabel = (tier: ProjectComplexityTier): string => {
  switch (tier) {
    case 'very-large':
      return 'Very Large Project'
    case 'large':
      return 'Large Project'
    case 'medium':
      return 'Medium Project'
    case 'small':
      return 'Small Project'
  }
}

const getProjectComplexityMessage = (tier: ProjectComplexityTier): string | null => {
  switch (tier) {
    case 'very-large':
      return VERY_LARGE_PROJECT_MESSAGE
    case 'large':
      return LARGE_PROJECT_MESSAGE
    case 'medium':
    case 'small':
      return null
  }
}

export const calculateProjectComplexityScore = (counts: ProjectComplexityCounts): number =>
  Math.round(
    Object.entries(counts).reduce((score, [key, value]) => {
      const weight = PROJECT_COMPLEXITY_WEIGHTS[key as keyof ProjectComplexityCounts]
      return score + value * weight
    }, 0)
  )

export const collectProjectComplexityCounts = (
  timeline: TimelineState,
  mixerState: MixerState
): ProjectComplexityCounts => {
  const counts: ProjectComplexityCounts = {
    audioTracks: 0,
    midiTracks: 0,
    drumTracks: 0,
    busTracks: mixerState.auxBusChannels.length,
    audioClips: 0,
    midiClips: 0,
    inserts: 0,
    sends: 0,
    buses: mixerState.auxBusChannels.length,
    automationLanes: 0,
    automationPoints: 0,
    samplerTracks: 0,
    drumKitTracks: 0,
    synthTracks: 0,
  }

  for (const track of timeline.tracks) {
    const trackKind = getTrackKind(track)

    if (trackKind === 'audio') counts.audioTracks += 1
    if (trackKind === 'midi') counts.midiTracks += 1
    if (trackKind === 'drum') counts.drumTracks += 1

    const instrumentId = getTrackInstrumentId(track)
    if (trackKind === 'midi' && instrumentId === 'sampler') counts.samplerTracks += 1
    if (trackKind === 'drum') counts.drumKitTracks += 1
    if (trackKind === 'midi' && instrumentId === 'simple-synth') counts.synthTracks += 1

    for (const clip of track.clips) {
      if (clip.type === 'midi' || trackKind === 'midi' || trackKind === 'drum') {
        counts.midiClips += 1
      } else {
        counts.audioClips += 1
      }
    }

    const lanes = track.automationLanes ?? []
    counts.automationLanes += lanes.length
    counts.automationPoints += lanes.reduce((total, lane) => total + lane.points.length, 0)
  }

  const masterLanes = timeline.masterAutomationLanes ?? []
  counts.automationLanes += masterLanes.length
  counts.automationPoints += masterLanes.reduce((total, lane) => total + lane.points.length, 0)

  const channels = [
    ...mixerState.trackChannels,
    ...mixerState.auxBusChannels,
    mixerState.masterChannel,
  ]

  for (const channel of channels) {
    counts.inserts += channel.inserts.filter((insert) => insert.effectType && insert.enabled).length
  }

  for (const channel of mixerState.trackChannels) {
    counts.sends += channel.sends.filter((send) => !send.muted && send.level > 0).length
  }

  return counts
}

export const analyzeProjectComplexity = (
  timeline: TimelineState,
  mixerState: MixerState
): ProjectComplexityReport => {
  const counts = collectProjectComplexityCounts(timeline, mixerState)
  const score = calculateProjectComplexityScore(counts)
  const tier = getProjectComplexityTier(score)

  return {
    score,
    tier,
    label: getProjectComplexityLabel(tier),
    counts,
    message: getProjectComplexityMessage(tier),
    recommendations:
      tier === 'large' || tier === 'very-large' ? [...PROJECT_COMPLEXITY_RECOMMENDATIONS] : [],
    futureHook: {
      performanceMode: tier === 'very-large',
      meterReduction: tier === 'very-large',
      lowerUiUpdateFrequency: tier === 'very-large',
    },
  }
}
