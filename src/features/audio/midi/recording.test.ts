import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  beginMidiRecordingSession,
  finalizeMidiRecordingSession,
  recordMidiNoteOff,
  recordMidiNoteOn,
} from './recording'
import {
  createMidiClip,
  createTimePosition,
  createTimelineState,
  createTrack,
  type Clip,
  type TimelineState,
} from '../../timeline/types'
import { durationTimePositionToBeats, timePositionToBeats } from '../../timeline/operations'

const getRecordedClip = (timeline: TimelineState): Clip => timeline.tracks[0].clips[0]

const createRecordingTimeline = (): TimelineState => ({
  ...createTimelineState(120, [4, 4]),
  tracks: [{ ...createTrack('track-1', 'Keys', 'midi'), isArmed: true }],
})

describe('MIDI recording utilities', () => {
  beforeEach(() => {
    let id = 0
    vi.stubGlobal('crypto', {
      randomUUID: vi.fn(() => {
        id += 1
        return id === 1 ? 'clip-recording' : `note-${id - 1}`
      }),
    })
  })

  it('records note pitch, velocity, and start beat', () => {
    const started = beginMidiRecordingSession(createRecordingTimeline(), 'track-1', 2, 120)
    expect(started).not.toBeNull()

    const result = recordMidiNoteOn(started!.timeline, started!.session, 60, 96, 0.5, 120)
    const notes = getRecordedClip(result.timeline).notes ?? []

    expect(notes).toEqual([
      {
        id: 'note-1',
        pitch: 60,
        velocity: 96,
        startBeat: 1,
        durationBeats: 0.01,
      },
    ])
  })

  it('calculates note duration from note-on to note-off', () => {
    const started = beginMidiRecordingSession(createRecordingTimeline(), 'track-1', 0, 120)!
    const noteOn = recordMidiNoteOn(started.timeline, started.session, 64, 80, 0.25, 120)
    const noteOff = recordMidiNoteOff(noteOn.timeline, noteOn.session, 64, 1.25, 120)
    const notes = getRecordedClip(noteOff.timeline).notes ?? []

    expect(notes[0].startBeat).toBe(0.5)
    expect(notes[0].durationBeats).toBe(2)
  })

  it('records overlapping notes and chords independently', () => {
    const started = beginMidiRecordingSession(createRecordingTimeline(), 'track-1', 0, 120)!
    const first = recordMidiNoteOn(started.timeline, started.session, 60, 100, 0, 120)
    const second = recordMidiNoteOn(first.timeline, first.session, 64, 90, 0, 120)
    const third = recordMidiNoteOn(second.timeline, second.session, 60, 70, 0.5, 120)
    const thirdOff = recordMidiNoteOff(third.timeline, third.session, 60, 1, 120)
    const secondOff = recordMidiNoteOff(thirdOff.timeline, thirdOff.session, 64, 1.5, 120)
    const firstOff = recordMidiNoteOff(secondOff.timeline, secondOff.session, 60, 2, 120)
    const notes = getRecordedClip(firstOff.timeline).notes ?? []

    expect(notes).toMatchObject([
      { pitch: 60, velocity: 100, startBeat: 0, durationBeats: 4 },
      { pitch: 64, velocity: 90, startBeat: 0, durationBeats: 3 },
      { pitch: 60, velocity: 70, startBeat: 1, durationBeats: 1 },
    ])
  })

  it('finalizes sustained notes on stop', () => {
    const started = beginMidiRecordingSession(createRecordingTimeline(), 'track-1', 0, 120)!
    const noteOn = recordMidiNoteOn(started.timeline, started.session, 72, 110, 0.25, 120)
    const finalized = finalizeMidiRecordingSession(noteOn.timeline, noteOn.session, 2, 120)
    const notes = getRecordedClip(finalized.timeline).notes ?? []

    expect(notes[0]).toMatchObject({
      pitch: 72,
      startBeat: 0.5,
      durationBeats: 3.5,
    })
    expect(finalized.session.activeNotesByPitch.size).toBe(0)
  })

  it('records into an existing MIDI clip at the record position', () => {
    const existingClip = createMidiClip(
      'existing-clip',
      'Loop',
      createTimePosition(1, 0, 0),
      createTimePosition(2, 0, 0),
      '#dbb8ff',
      []
    )
    const timeline = {
      ...createRecordingTimeline(),
      tracks: [{ ...createTrack('track-1', 'Keys', 'midi'), isArmed: true, clips: [existingClip] }],
    }
    const started = beginMidiRecordingSession(timeline, 'track-1', 1, 120)!

    expect(started.session.clipId).toBe('existing-clip')
    expect(started.timeline.tracks[0].clips).toHaveLength(1)
  })

  it('resolves overlap when a newly recorded MIDI clip grows into an existing clip', () => {
    const existingClip = createMidiClip(
      'existing-clip',
      'Loop',
      createTimePosition(1, 1, 0),
      createTimePosition(0, 2, 0),
      '#dbb8ff',
      [{ id: 'existing-note', pitch: 67, startBeat: 0, durationBeats: 2, velocity: 100 }]
    )
    const timeline = {
      ...createRecordingTimeline(),
      tracks: [{ ...createTrack('track-1', 'Keys', 'midi'), isArmed: true, clips: [existingClip] }],
    }
    const started = beginMidiRecordingSession(timeline, 'track-1', 0, 120)!
    const noteOn = recordMidiNoteOn(started.timeline, started.session, 60, 96, 0, 120)
    const noteOff = recordMidiNoteOff(noteOn.timeline, noteOn.session, 60, 1, 120)
    const clips = noteOff.timeline.tracks[0].clips

    expect(clips.map((clip) => clip.id)).toEqual(['existing-clip', 'clip-recording'])
    expect(timePositionToBeats(clips[0].startTime, [4, 4])).toBe(2)
    expect(durationTimePositionToBeats(clips[0].duration, [4, 4])).toBe(1)
    expect(clips[0].notes).toEqual([
      {
        id: 'existing-note-1.000-2.000',
        pitch: 67,
        startBeat: 0,
        durationBeats: 1,
        velocity: 100,
      },
    ])
  })
})
