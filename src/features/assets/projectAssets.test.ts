import { describe, expect, it } from 'vitest'
import type { AudioBufferRecord } from '../storage/types'
import type { TimelineState, Track } from '../timeline/types'
import {
  createProjectAssetManagerItems,
  getTimelineObjectUrls,
  getUnusedProjectAssetIds,
} from './projectAssets'

const createRecord = (
  id: string,
  overrides: Partial<AudioBufferRecord> = {}
): AudioBufferRecord => ({
  id,
  projectId: 'project-1',
  blob: new Blob(['audio-data'], { type: 'audio/wav' }),
  duration: 12.5,
  sampleRate: 44100,
  createdAt: 1,
  ...overrides,
})

const createTrack = (overrides: Partial<Track> = {}): Track => ({
  id: 'track-1',
  name: 'Audio 1',
  type: 'audio',
  volume: 1,
  pan: 0,
  muted: false,
  solo: false,
  isArmed: false,
  clips: [],
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  ...overrides,
})

const createTimeline = (tracks: Track[]): TimelineState => ({
  tracks,
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 2, beats: 0, sixteenths: 0 },
})

describe('project asset manager utilities', () => {
  it('lists imported audio, recordings, and sampler samples with record metadata', () => {
    const timeline = createTimeline([
      createTrack({
        clips: [
          {
            id: 'clip-1',
            name: 'Lead.wav',
            type: 'audio',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset-import',
            audioBufferId: 'blob:import',
          },
          {
            id: 'clip-2',
            name: 'Recording',
            type: 'audio',
            startTime: { bars: 2, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#ffadad',
            audioAssetId: 'asset-recording',
            audioBufferId: 'blob:recording',
          },
        ],
      }),
      createTrack({
        id: 'track-2',
        name: 'Sampler',
        type: 'midi',
        instrument: {
          kind: 'sampler',
          waveform: 'sine',
          volume: 1,
          sampleAssetId: 'asset-sample',
          sampleBufferId: 'blob:sample',
          sampleName: 'Kick.wav',
          sampleDuration: 0.4,
        },
      }),
    ])

    const items = createProjectAssetManagerItems(timeline, [
      createRecord('asset-import', { duration: 4, sampleRate: 48000 }),
      createRecord('asset-recording', { duration: 3, sampleRate: 44100 }),
      createRecord('asset-sample', { duration: 0.4, sampleRate: 44100 }),
    ])

    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'asset-import',
          kind: 'imported-audio',
          name: 'Lead.wav',
          status: 'used',
          duration: 4,
          sampleRate: 48000,
          usageCount: 1,
        }),
        expect.objectContaining({
          id: 'asset-recording',
          kind: 'recording',
          status: 'used',
          usageCount: 1,
        }),
        expect.objectContaining({
          id: 'asset-sample',
          kind: 'sample',
          name: 'Kick.wav',
          status: 'used',
          usageCount: 1,
        }),
      ])
    )
  })

  it('counts repeated asset usage across clips and sampler instruments', () => {
    const timeline = createTimeline([
      createTrack({
        clips: [
          {
            id: 'clip-1',
            name: 'Loop.wav',
            type: 'audio',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset-loop',
            audioBufferId: 'blob:loop-a',
          },
          {
            id: 'clip-2',
            name: 'Loop Copy.wav',
            type: 'audio',
            startTime: { bars: 2, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset-loop',
            audioBufferId: 'blob:loop-b',
          },
        ],
      }),
      createTrack({
        id: 'track-2',
        name: 'Sampler A',
        type: 'midi',
        instrument: {
          kind: 'sampler',
          waveform: 'sine',
          volume: 1,
          sampleAssetId: 'asset-sample',
          sampleBufferId: 'blob:sample-a',
        },
      }),
      createTrack({
        id: 'track-3',
        name: 'Sampler B',
        type: 'midi',
        instrument: {
          kind: 'sampler',
          waveform: 'sine',
          volume: 1,
          sampleAssetId: 'asset-sample',
          sampleBufferId: 'blob:sample-b',
        },
      }),
    ])

    expect(createProjectAssetManagerItems(timeline, [])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'asset-loop', usageCount: 2 }),
        expect.objectContaining({ id: 'asset-sample', usageCount: 2 }),
      ])
    )
  })

  it('detects unused persisted assets', () => {
    const timeline = createTimeline([
      createTrack({
        clips: [
          {
            id: 'clip-1',
            name: 'Lead.wav',
            type: 'audio',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset-used',
            audioBufferId: 'blob:used',
          },
        ],
      }),
    ])
    const records = [createRecord('asset-used'), createRecord('asset-unused')]

    expect(getUnusedProjectAssetIds(timeline, records)).toEqual(['asset-unused'])
    expect(createProjectAssetManagerItems(timeline, records)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'asset-unused', status: 'unused' }),
      ])
    )
  })

  it('detects missing referenced assets when no saved record or runtime URL exists', () => {
    const timeline = createTimeline([
      createTrack({
        clips: [
          {
            id: 'clip-missing',
            name: 'Missing.wav',
            type: 'audio',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset-missing',
          },
        ],
      }),
    ])

    expect(createProjectAssetManagerItems(timeline, [])).toEqual([
      expect.objectContaining({ id: 'asset-missing', status: 'missing', usageCount: 1 }),
    ])
  })

  it('collects object URLs referenced by clips and sampler instruments', () => {
    const timeline = createTimeline([
      createTrack({
        instrument: {
          kind: 'sampler',
          waveform: 'sine',
          volume: 1,
          sampleAssetId: 'sample',
          sampleBufferId: 'blob:sample',
        },
        clips: [
          {
            id: 'clip-1',
            name: 'Lead.wav',
            type: 'audio',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioAssetId: 'asset',
            audioBufferId: 'blob:clip',
          },
        ],
      }),
    ])

    expect([...getTimelineObjectUrls(timeline)].sort()).toEqual(['blob:clip', 'blob:sample'])
  })
})
