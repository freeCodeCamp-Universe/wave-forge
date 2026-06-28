import { describe, expect, it, vi } from 'vitest'
import { createMidiClip, createTimelineState, createTrack, type TimelineState } from './types'
import {
  bounceTrackInPlaceWithRenderedAudio,
  createTrackRenderTimeline,
  freezeTrackWithRenderedAudio,
  unfreezeTrack,
} from './freeze'
import { durationTimePositionToBeats } from './operations'

const createFreezeTimeline = (): TimelineState => {
  const timeline = createTimelineState()
  timeline.tracks = [
    {
      ...createTrack('track-midi', 'MIDI Track', 'midi'),
      clips: [
        createMidiClip(
          'clip-midi',
          'Part',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 0, sixteenths: 0 },
          '#dbb8ff',
          [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }]
        ),
      ],
    },
    {
      ...createTrack('track-muted', 'Muted Track', 'audio'),
      muted: true,
    },
  ]
  return timeline
}

describe('track freeze and bounce workflows', () => {
  it('builds a render timeline that only renders the target track', () => {
    const timeline = createFreezeTimeline()

    const renderTimeline = createTrackRenderTimeline(timeline, 'track-midi')

    expect(renderTimeline.tracks[0]).toMatchObject({ id: 'track-midi', muted: false, solo: false })
    expect(renderTimeline.tracks[1]).toMatchObject({ id: 'track-muted', muted: true })
  })

  it('freezes a track to rendered audio while preserving original clips invisibly', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('00000000-0000-4000-8000-000000000001')
    const timeline = createFreezeTimeline()

    const frozen = freezeTrackWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:freeze',
      waveformData: [0, 1, 0],
    })

    const track = frozen.tracks[0]
    expect(track.frozen?.originalClips).toEqual(timeline.tracks[0].clips)
    expect(track.clips).toEqual([
      expect.objectContaining({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'MIDI Track Freeze',
        type: 'audio',
        audioBufferId: 'blob:freeze',
      }),
    ])
  })

  it('unfreezes a track back to the preserved source clips', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('00000000-0000-4000-8000-000000000002')
    const timeline = createFreezeTimeline()
    const frozen = freezeTrackWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:freeze',
    })

    const unfrozen = unfreezeTrack(frozen, 'track-midi')

    expect(unfrozen.tracks[0].frozen).toBeUndefined()
    expect(unfrozen.tracks[0].clips).toEqual(timeline.tracks[0].clips)
  })

  it('bounces in place by adding rendered audio and hiding original clips', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('00000000-0000-4000-8000-000000000003')
    const timeline = createFreezeTimeline()

    const bounced = bounceTrackInPlaceWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:bounce',
    })

    expect(bounced.tracks[0].clips[0]).toMatchObject({
      id: 'clip-midi',
      muted: true,
      hidden: true,
    })
    expect(bounced.tracks[0].clips[1]).toMatchObject({
      id: '00000000-0000-4000-8000-000000000003',
      name: 'MIDI Track Bounce',
      type: 'audio',
      audioBufferId: 'blob:bounce',
    })
  })

  it('uses rendered audio duration when freeze and bounce include effect tails', () => {
    vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000004')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000005')
    const timeline = createFreezeTimeline()

    const frozen = freezeTrackWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:freeze-tail',
      durationSeconds: 3.5,
    })
    const bounced = bounceTrackInPlaceWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:bounce-tail',
      durationSeconds: 3.5,
    })

    expect(
      durationTimePositionToBeats(frozen.tracks[0].clips[0].duration, timeline.timeSignature)
    ).toBe(7)
    expect(
      durationTimePositionToBeats(bounced.tracks[0].clips[1].duration, timeline.timeSignature)
    ).toBe(7)
  })

  it('preserves stable instrument identity through freeze and bounce render workflows', () => {
    vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000006')
      .mockReturnValueOnce('00000000-0000-4000-8000-000000000007')
    const timeline = createFreezeTimeline()
    timeline.tracks[0] = {
      ...timeline.tracks[0],
      instrumentId: 'pad',
      instrument: {
        kind: 'simple-synth',
        waveform: 'sawtooth',
        volume: 0.8,
      },
    }

    const renderTimeline = createTrackRenderTimeline(timeline, 'track-midi')
    const frozen = freezeTrackWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:string-freeze',
    })
    const bounced = bounceTrackInPlaceWithRenderedAudio(timeline, 'track-midi', {
      audioBufferId: 'blob:string-bounce',
    })

    expect(renderTimeline.tracks[0].instrumentId).toBe('pad')
    expect(frozen.tracks[0].instrumentId).toBe('pad')
    expect(frozen.tracks[0].frozen?.originalClips[0].type).toBe('midi')
    expect(bounced.tracks[0].instrumentId).toBe('pad')
    expect(bounced.tracks[0].clips[0]).toMatchObject({ type: 'midi', hidden: true, muted: true })
    expect(bounced.tracks[0].clips[1]).toMatchObject({
      type: 'audio',
      audioBufferId: 'blob:string-bounce',
    })
  })
})
