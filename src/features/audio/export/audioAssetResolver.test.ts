import { describe, expect, it, vi } from 'vitest'
import { createTrackRenderTimeline } from '../../timeline/freeze'
import {
  createClip,
  createTimePosition,
  createTrack,
  type TimelineState,
} from '../../timeline/types'
import {
  MissingAudioAssetError,
  collectTimelineAudioBlobs,
  getClipAudioRenderId,
} from './audioAssetResolver'

const createTimelineWithClip = (
  clipPatch: Partial<ReturnType<typeof createClip>> = {}
): TimelineState => ({
  tracks: [
    {
      ...createTrack('track-1', 'Vocals', 'audio'),
      clips: [
        {
          ...createClip(
            'clip-1',
            'Lead Take',
            createTimePosition(),
            createTimePosition(1),
            '#99c9ff',
            'blob:recorded'
          ),
          ...clipPatch,
        },
      ],
    },
  ],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: createTimePosition(),
  loopEnabled: false,
  loopStart: createTimePosition(),
  loopEnd: createTimePosition(5),
})

describe('audio asset resolution for render input', () => {
  it('resolves recorded object URL clips for freeze rendering', async () => {
    const recordedBlob = new Blob(['recorded audio'], { type: 'audio/webm' })
    const timeline = createTrackRenderTimeline(createTimelineWithClip(), 'track-1')

    const blobs = await collectTimelineAudioBlobs(timeline, {
      requirePlayableAudio: true,
      fetchBlob: vi.fn(async () => recordedBlob),
    })

    expect(blobs.get('blob:recorded')).toBe(recordedBlob)
  })

  it('resolves imported object URL clips for freeze rendering', async () => {
    const importedBlob = new Blob(['imported audio'], { type: 'audio/wav' })
    const timeline = createTrackRenderTimeline(
      createTimelineWithClip({
        audioBufferId: 'blob:imported',
        audioAssetId: 'asset-imported',
      }),
      'track-1'
    )

    const blobs = await collectTimelineAudioBlobs(timeline, {
      requirePlayableAudio: true,
      fetchBlob: vi.fn(async () => importedBlob),
    })

    expect(blobs.get('blob:imported')).toBe(importedBlob)
  })

  it('resolves recorded object URL clips for bounce rendering', async () => {
    const recordedBlob = new Blob(['recorded bounce audio'], { type: 'audio/webm' })
    const timeline = createTrackRenderTimeline(createTimelineWithClip(), 'track-1')

    const blobs = await collectTimelineAudioBlobs(timeline, {
      requirePlayableAudio: true,
      fetchBlob: vi.fn(async () => recordedBlob),
    })

    expect(blobs.get('blob:recorded')).toBe(recordedBlob)
  })

  it('resolves restored saved clips from persisted asset blobs for bounce rendering', async () => {
    const restoredBlob = new Blob(['restored audio'], { type: 'audio/webm' })
    const timeline = createTrackRenderTimeline(
      createTimelineWithClip({
        audioBufferId: undefined,
        audioAssetId: 'asset-restored',
      }),
      'track-1'
    )
    const clip = timeline.tracks[0].clips[0]

    const blobs = await collectTimelineAudioBlobs(timeline, {
      requirePlayableAudio: true,
      fetchBlob: vi.fn(async () => {
        throw new Error('expired object URL')
      }),
      loadAudioAssetBlob: vi.fn(async () => restoredBlob),
    })

    expect(getClipAudioRenderId(clip)).toBe('asset-restored')
    expect(blobs.get('asset-restored')).toBe(restoredBlob)
  })

  it('reports the exact missing clip and track when an asset is unavailable', async () => {
    const timeline = createTrackRenderTimeline(
      createTimelineWithClip({
        audioBufferId: undefined,
        audioAssetId: 'asset-missing',
      }),
      'track-1'
    )

    await expect(
      collectTimelineAudioBlobs(timeline, {
        requirePlayableAudio: true,
        loadAudioAssetBlob: vi.fn(async () => null),
      })
    ).rejects.toThrow(MissingAudioAssetError)
    await expect(
      collectTimelineAudioBlobs(timeline, {
        requirePlayableAudio: true,
        loadAudioAssetBlob: vi.fn(async () => null),
      })
    ).rejects.toThrow('Missing audio asset for clip "Lead Take" on track "Vocals"')
  })
})
