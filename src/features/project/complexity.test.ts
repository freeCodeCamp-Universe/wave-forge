import { describe, expect, it } from 'vitest'
import {
  analyzeProjectComplexity,
  calculateProjectComplexityScore,
  collectProjectComplexityCounts,
  getProjectComplexityTier,
  type ProjectComplexityCounts,
} from './complexity'
import {
  createClip,
  createDrumTrack,
  createMidiClip,
  createTimelineState,
  createTrack,
  type TimelineState,
} from '../timeline/types'
import {
  createMixerAuxBusChannel,
  createMixerInsertSlot,
  createMixerMasterChannel,
  createMixerSend,
  createMixerTrackChannel,
  type MixerState,
} from '../mixer/types'

const emptyCounts = (): ProjectComplexityCounts => ({
  audioTracks: 0,
  midiTracks: 0,
  drumTracks: 0,
  busTracks: 0,
  audioClips: 0,
  midiClips: 0,
  inserts: 0,
  sends: 0,
  buses: 0,
  automationLanes: 0,
  automationPoints: 0,
  samplerTracks: 0,
  drumKitTracks: 0,
  synthTracks: 0,
})

const createMixerState = (): MixerState => ({
  trackChannels: [],
  auxBusChannels: [],
  masterChannel: createMixerMasterChannel('master'),
})

describe('project complexity monitoring', () => {
  it('calculates a weighted project complexity score', () => {
    const counts: ProjectComplexityCounts = {
      ...emptyCounts(),
      audioTracks: 2,
      midiTracks: 1,
      drumTracks: 1,
      audioClips: 4,
      midiClips: 3,
      inserts: 2,
      sends: 2,
      automationLanes: 1,
      automationPoints: 10,
      synthTracks: 1,
      drumKitTracks: 1,
    }

    expect(calculateProjectComplexityScore(counts)).toBe(43)
  })

  it('assigns small, medium, large, and very large tiers', () => {
    expect(getProjectComplexityTier(24)).toBe('small')
    expect(getProjectComplexityTier(55)).toBe('medium')
    expect(getProjectComplexityTier(130)).toBe('large')
    expect(getProjectComplexityTier(240)).toBe('very-large')
  })

  it('collects tracks, clips, effects, automation, and instrument counts', () => {
    const audioTrack = {
      ...createTrack('track-audio', 'Audio', 'audio'),
      clips: [
        createClip(
          'clip-audio-1',
          'Audio 1',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 0, sixteenths: 0 }
        ),
      ],
      automationLanes: [
        {
          id: 'lane-volume',
          target: { type: 'track-volume' as const, trackId: 'track-audio' },
          points: [
            { id: 'point-1', beat: 0, value: 0.4 },
            { id: 'point-2', beat: 4, value: 0.8 },
          ],
        },
      ],
    }
    const midiTrack = {
      ...createTrack('track-midi', 'Sampler', 'midi'),
      instrument: {
        waveform: 'triangle' as const,
        volume: 0.8,
        kind: 'sampler' as const,
      },
      clips: [
        createMidiClip(
          'clip-midi-1',
          'MIDI 1',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 0, sixteenths: 0 }
        ),
      ],
    }
    const drumTrack = createDrumTrack('track-drum', 'Drums')
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [audioTrack, midiTrack, drumTrack],
      masterAutomationLanes: [
        {
          id: 'lane-master',
          target: { type: 'master-volume' },
          points: [{ id: 'point-master', beat: 0, value: 0.9 }],
        },
      ],
    }
    const activeSend = { ...createMixerSend('send-1', 'bus-1'), level: 0.5 }
    const mutedSend = { ...createMixerSend('send-2', 'bus-1'), level: 0.5, muted: true }
    const trackChannel = {
      ...createMixerTrackChannel('channel-audio', audioTrack.id, audioTrack.name, '#99c9ff'),
      sends: [activeSend, mutedSend],
      inserts: [
        createMixerInsertSlot('insert-enabled', 'reverb'),
        { ...createMixerInsertSlot('insert-disabled', 'delay'), enabled: false },
      ],
    }
    const busChannel = {
      ...createMixerAuxBusChannel('bus-1', 'Reverb'),
      inserts: [createMixerInsertSlot('bus-insert', 'compressor')],
    }
    const mixerState: MixerState = {
      trackChannels: [trackChannel],
      auxBusChannels: [busChannel],
      masterChannel: {
        ...createMixerMasterChannel('master'),
        inserts: [createMixerInsertSlot('master-insert', 'filter')],
      },
    }

    expect(collectProjectComplexityCounts(timeline, mixerState)).toEqual({
      audioTracks: 1,
      midiTracks: 1,
      drumTracks: 1,
      busTracks: 1,
      audioClips: 1,
      midiClips: 1,
      inserts: 3,
      sends: 1,
      buses: 1,
      automationLanes: 2,
      automationPoints: 3,
      samplerTracks: 1,
      drumKitTracks: 1,
      synthTracks: 0,
    })
  })

  it('returns advisory recommendations for large projects', () => {
    const mixerState = createMixerState()
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: Array.from({ length: 26 }, (_, index) => ({
        ...createTrack(`track-${index}`, `Track ${index + 1}`, 'midi'),
        clips: [
          createMidiClip(
            `clip-${index}`,
            `Clip ${index + 1}`,
            { bars: 1, beats: 0, sixteenths: 0 },
            { bars: 1, beats: 0, sixteenths: 0 }
          ),
        ],
      })),
    }

    const report = analyzeProjectComplexity(timeline, mixerState)

    expect(report.tier).toBe('large')
    expect(report.message).toBe('Large project detected. Consider freezing completed tracks.')
    expect(report.recommendations).toEqual(['Freeze Track', 'Bounce In Place', 'Export Stems'])
  })

  it('returns very large project performance hooks without blocking creation', () => {
    const report = analyzeProjectComplexity(
      {
        ...createTimelineState(),
        tracks: Array.from({ length: 48 }, (_, index) => ({
          ...createTrack(`track-${index}`, `Track ${index + 1}`, 'midi'),
          automationLanes: [
            {
              id: `lane-${index}`,
              target: { type: 'track-volume' as const, trackId: `track-${index}` },
              points: Array.from({ length: 8 }, (_, pointIndex) => ({
                id: `point-${index}-${pointIndex}`,
                beat: pointIndex,
                value: pointIndex / 8,
              })),
            },
          ],
          clips: [
            createMidiClip(
              `clip-${index}`,
              `Clip ${index + 1}`,
              { bars: 1, beats: 0, sixteenths: 0 },
              { bars: 1, beats: 0, sixteenths: 0 }
            ),
          ],
        })),
      },
      createMixerState()
    )

    expect(report.tier).toBe('very-large')
    expect(report.message).toBe(
      'Performance may be affected. Consider freezing, bouncing, or exporting stems.'
    )
    expect(report.futureHook).toEqual({
      performanceMode: true,
      meterReduction: true,
      lowerUiUpdateFrequency: true,
    })
  })
})
