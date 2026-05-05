import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tone from 'tone'
import { MultiTrackPlaybackEngine } from './MultiTrackPlaybackEngine'
import type { TimelineState } from '../../timeline/types'
import {
  createClip,
  createTimePosition,
  createTrack,
  createTimelineState,
} from '../../timeline/types'
import { createMixerStateFromTracks } from '../../mixer/operations'
import {
  setInsertEffect,
  setChannelPan,
  setChannelVolume,
  setMasterVolume,
  setSendLevel,
  toggleChannelMute,
  toggleChannelSolo,
} from '../../mixer/operations'

const createTimeline = (): TimelineState => {
  const track1 = {
    ...createTrack('track-1', 'Track 1'),
    clips: [
      createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 1, 0),
        '#99c9ff',
        'audio-1'
      ),
    ],
  }
  const track2 = {
    ...createTrack('track-2', 'Track 2'),
    clips: [
      createClip(
        'clip-2',
        'Clip 2',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 1, 0),
        '#acd157',
        'audio-2'
      ),
    ],
  }

  return {
    ...createTimelineState(),
    tracks: [track1, track2],
  }
}

describe('MultiTrackPlaybackEngine mixer integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('applies mixer volume, pan, mute, solo, and master volume to the signal graph', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setChannelVolume(mixerState, 'track-1', -6)
    mixerState = setChannelPan(mixerState, 'track-1', 0.5)
    mixerState = toggleChannelMute(mixerState, 'track-2')
    mixerState = setMasterVolume(mixerState, -12)

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    const track1 = engine.getTrackChain('track-1')
    const track2 = engine.getTrackChain('track-2')

    expect(track1?.gain.gain.value).toBeCloseTo(0.501, 2)
    expect(track1?.panner.pan.value).toBe(0.5)
    expect(track2?.gain.gain.value).toBe(0)

    mixerState = toggleChannelSolo(mixerState, 'track-2')
    engine.updateMixerState(mixerState)

    expect(track1?.gain.gain.value).toBe(0)
    expect(track2?.gain.gain.value).toBe(0)

    engine.dispose()
  })

  it('schedules only soloed mixer tracks when any track is soloed', async () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = toggleChannelSolo(mixerState, 'track-2')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    await engine.scheduleClips(timeline, mixerState)

    expect(vi.mocked(Tone.Player)).toHaveBeenCalledTimes(1)
    expect(engine.getActiveTrackNames(timeline)).toEqual(['Track 2'])

    engine.dispose()
  })

  it('syncs enabled mixer inserts into effects chains in slot order', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-1', 'gain')
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-2', 'delay')
    mixerState = toggleChannelMute(mixerState, 'track-2')
    mixerState = toggleChannelSolo(mixerState, 'track-2')

    const disabledInsert = mixerState.trackChannels[0].inserts[1].id
    mixerState = {
      ...mixerState,
      trackChannels: mixerState.trackChannels.map((channel) =>
        channel.id === 'track-1'
          ? {
              ...channel,
              inserts: channel.inserts.map((insert) =>
                insert.id === disabledInsert ? { ...insert, enabled: false } : insert
              ),
            }
          : channel
      ),
    }
    mixerState = setInsertEffect(mixerState, 'master', 'master-insert-1', 'reverb')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    expect(
      engine
        .getTrackChain('track-1')
        ?.effectsChain.getEffects()
        .map((effect) => effect.type)
    ).toEqual(['gain'])
    expect(
      engine
        .getMasterEffectsChain()
        ?.getEffects()
        .map((effect) => effect.type)
    ).toEqual(['reverb'])

    engine.dispose()
  })

  it('routes track sends into aux bus returns before master', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-reverb', 0.75)
    mixerState = setChannelVolume(mixerState, 'aux-reverb', -6)
    mixerState = setInsertEffect(mixerState, 'aux-reverb', 'aux-reverb-insert-1', 'reverb')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    const track = engine.getTrackChain('track-1')
    const auxBus = engine.getAuxBusChain('aux-reverb')

    expect(track?.sendGains.get('track-1-send-aux-reverb')?.gain.value).toBe(0.75)
    expect(auxBus?.gain.gain.value).toBeCloseTo(0.501, 2)
    expect(auxBus?.effectsChain.getEffects().map((effect) => effect.type)).toEqual(['reverb'])

    mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-reverb', 0.25)
    engine.updateMixerState(mixerState)

    expect(track?.sendGains.get('track-1-send-aux-reverb')?.gain.value).toBe(0.25)

    engine.dispose()
  })
})
