import { describe, expect, it } from 'vitest'
import {
  shouldConfirmSwitchingAwayFromDrumKit,
  trackContainsDrumNotes,
} from './drumNotes'
import { createDefaultInstrumentSettings, createMidiClip, createTrack, type Track } from './types'

const createMidiTrack = (overrides: Partial<Track> = {}): Track => ({
  ...createTrack('track-1', 'Drums', 'midi'),
  ...overrides,
})

describe('drum note helpers', () => {
  it('detects drum notes in MIDI clips', () => {
    const track = createMidiTrack({
      clips: [
        createMidiClip('clip-1', 'Beat', { bars: 1, beats: 0, sixteenths: 0 }, {
          bars: 1,
          beats: 0,
          sixteenths: 0,
        }),
      ],
    })

    track.clips[0].notes = [
      {
        id: 'kick-1',
        pitch: 36,
        startBeat: 0,
        durationBeats: 0.25,
        velocity: 0.8,
      },
    ]

    expect(trackContainsDrumNotes(track)).toBe(true)
  })

  it('requires confirmation when switching a drum kit track with drum notes away from Drum Kit', () => {
    const track = createMidiTrack({
      instrument: {
        ...createDefaultInstrumentSettings(),
        kind: 'drumKit',
      },
      clips: [
        createMidiClip(
          'clip-1',
          'Beat',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 0, sixteenths: 0 },
          '#dbb8ff',
          [
            {
              id: 'snare-1',
              pitch: 38,
              startBeat: 0,
              durationBeats: 0.25,
              velocity: 0.8,
            },
          ]
        ),
      ],
    })

    expect(shouldConfirmSwitchingAwayFromDrumKit(track, 'simple-synth')).toBe(true)
    expect(shouldConfirmSwitchingAwayFromDrumKit(track, 'sampler')).toBe(true)
  })

  it('does not require confirmation for melodic notes or staying on Drum Kit', () => {
    const track = createMidiTrack({
      instrument: {
        ...createDefaultInstrumentSettings(),
        kind: 'drumKit',
      },
      clips: [
        createMidiClip(
          'clip-1',
          'Melody',
          { bars: 1, beats: 0, sixteenths: 0 },
          { bars: 1, beats: 0, sixteenths: 0 },
          '#dbb8ff',
          [
            {
              id: 'note-1',
              pitch: 64,
              startBeat: 0,
              durationBeats: 1,
              velocity: 0.8,
            },
          ]
        ),
      ],
    })

    expect(shouldConfirmSwitchingAwayFromDrumKit(track, 'simple-synth')).toBe(false)
    expect(shouldConfirmSwitchingAwayFromDrumKit(track, 'drumKit')).toBe(false)
  })
})
