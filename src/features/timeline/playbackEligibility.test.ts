import { describe, expect, it } from 'vitest'
import { EMPTY_PLAYBACK_MESSAGE, timelineHasPlayableContent } from './playbackEligibility'
import type { TimelineState } from './types'
import {
  createClip,
  createMidiClip,
  createTimePosition,
  createTrack,
  createTimelineState,
} from './types'

const createTimelineWithClips = (
  clips: TimelineState['tracks'][number]['clips']
): TimelineState => ({
  ...createTimelineState(),
  tracks: [
    {
      ...createTrack('track-1', 'Track 1'),
      clips,
    },
  ],
})

describe('timeline playback eligibility', () => {
  it('allows audio-only projects to play', () => {
    const timeline = createTimelineWithClips([
      createClip(
        'audio-clip',
        'Audio Clip',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#99c9ff',
        'audio-buffer'
      ),
    ])

    expect(timelineHasPlayableContent(timeline)).toBe(true)
  })

  it('allows MIDI-only projects with notes to play', () => {
    const timeline = createTimelineWithClips([
      createMidiClip(
        'midi-clip',
        'MIDI Clip',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
      ),
    ])

    expect(timelineHasPlayableContent(timeline)).toBe(true)
  })

  it('does not allow MIDI-only projects with no notes to play', () => {
    const timeline = createTimelineWithClips([
      createMidiClip(
        'midi-clip',
        'MIDI Clip',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        []
      ),
    ])

    expect(timelineHasPlayableContent(timeline)).toBe(false)
    expect(EMPTY_PLAYBACK_MESSAGE).toBe('Add a recording or MIDI notes to start playback.')
  })

  it('does not allow empty projects to play', () => {
    expect(timelineHasPlayableContent(createTimelineState())).toBe(false)
  })

  it('allows mixed audio and MIDI projects to play', () => {
    const timeline = createTimelineWithClips([
      createClip(
        'audio-clip',
        'Audio Clip',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#99c9ff',
        'audio-buffer'
      ),
      createMidiClip(
        'midi-clip',
        'MIDI Clip',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 0.7 }]
      ),
    ])

    expect(timelineHasPlayableContent(timeline)).toBe(true)
  })
})
