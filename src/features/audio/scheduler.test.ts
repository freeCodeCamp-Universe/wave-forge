import { describe, expect, it, vi } from 'vitest'
import {
  timelineToScheduledClips,
  audioClipToScheduledSegments,
  beatsToSeconds,
  midiClipToScheduledNotes,
  timePositionToSeconds,
  scheduleTimeline,
  getPlayheadPosition,
  beatsToTimePosition,
  getTimelineEndSeconds,
  getLoopRegion,
  wrapTransportSecondsForLoop,
} from './scheduler'
import type { TimelineState } from '../timeline/types'
import {
  createTimePosition,
  createClip,
  createMidiClip,
  createTrack,
  createTimelineState,
} from '../timeline/types'

vi.mock('tone', () => {
  const mockTransport = {
    bpm: { value: 120 },
    state: 'stopped',
    position: '0:0:0',
    seconds: 0,
    start: vi.fn(),
    pause: vi.fn(),
    stop: vi.fn(),
  }

  return {
    __esModule: true,
    default: {
      start: vi.fn().mockResolvedValue(undefined),
      getTransport: vi.fn(() => mockTransport),
      Time: vi.fn(() => ({ toSeconds: () => 0 })),
      Frequency: vi.fn(() => ({ toNote: () => 'C4' })),
      PolySynth: vi.fn(() => ({
        toDestination: vi.fn().mockReturnThis(),
        triggerAttackRelease: vi.fn(),
        releaseAll: vi.fn(),
        dispose: vi.fn(),
      })),
      Draw: { schedule: vi.fn() },
      Synth: vi.fn(),
    },
    getTransport: vi.fn(() => mockTransport),
    Time: vi.fn(() => ({ toSeconds: () => 0 })),
    Frequency: vi.fn(() => ({ toNote: () => 'C4' })),
    PolySynth: vi.fn(() => ({
      toDestination: vi.fn().mockReturnThis(),
      triggerAttackRelease: vi.fn(),
      releaseAll: vi.fn(),
      dispose: vi.fn(),
    })),
    Draw: { schedule: vi.fn() },
    Synth: vi.fn(),
  }
})

describe('Audio Scheduler', () => {
  describe('timelineToScheduledClips', () => {
    it('converts empty timeline to empty array', () => {
      const timeline = createTimelineState(120, [4, 4])
      const result = timelineToScheduledClips(timeline)
      expect(result).toHaveLength(0)
    })

    it('converts clips to scheduled clips with correct beats', () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const result = timelineToScheduledClips(timeline)
      expect(result).toHaveLength(1)
      expect(result[0].clipId).toBe('clip-1')
      expect(result[0].startBeat).toBe(0)
      expect(result[0].durationBeats).toBe(0)
    })

    it('calculates beats correctly for different time positions', () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 2, 0),
        createTimePosition(1, 0, 0)
      )
      const clip2 = createClip(
        'clip-2',
        'Clip 2',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1, clip2] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const result = timelineToScheduledClips(timeline)
      expect(result[0].startBeat).toBe(2)
      expect(result[0].durationBeats).toBe(0)
      expect(result[1].startBeat).toBe(4)
      expect(result[1].durationBeats).toBe(0)
    })

    it('sorts clips by start time', () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const clip2 = createClip(
        'clip-2',
        'Clip 2',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1, clip2] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const result = timelineToScheduledClips(timeline)
      expect(result[0].clipId).toBe('clip-2')
      expect(result[1].clipId).toBe('clip-1')
    })

    it('handles multiple tracks', () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const clip2 = createClip(
        'clip-2',
        'Clip 2',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0)
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }
      const track2 = { ...createTrack('track-2', 'Track 2'), clips: [clip2] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1, track2],
      }

      const result = timelineToScheduledClips(timeline)
      expect(result).toHaveLength(2)
      expect(result[0].trackIndex).toBe(0)
      expect(result[1].trackIndex).toBe(1)
    })
  })

  describe('beatsToSeconds', () => {
    it('converts beats to seconds at 60 BPM', () => {
      expect(beatsToSeconds(4, 60)).toBe(4)
      expect(beatsToSeconds(8, 60)).toBe(8)
      expect(beatsToSeconds(1, 60)).toBe(1)
    })

    it('converts beats to seconds at 120 BPM', () => {
      expect(beatsToSeconds(4, 120)).toBe(2)
      expect(beatsToSeconds(8, 120)).toBe(4)
      expect(beatsToSeconds(1, 120)).toBe(0.5)
    })

    it('converts beats to seconds at fractional BPM', () => {
      expect(beatsToSeconds(4, 120.5)).toBeCloseTo(240 / 120.5)
    })

    it('handles fractional beats', () => {
      expect(beatsToSeconds(0.5, 60)).toBe(0.5)
      expect(beatsToSeconds(0.25, 120)).toBe(0.125)
    })
  })

  describe('getTimelineEndSeconds', () => {
    it('returns 0 for an empty timeline', () => {
      expect(getTimelineEndSeconds(createTimelineState(120, [4, 4]))).toBe(0)
    })

    it('respects MIDI-only timeline end', () => {
      const midiClip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(2, 0, 0),
        createTimePosition(2, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
      )
      const track = { ...createTrack('track-1', 'Track 1'), clips: [midiClip] }
      const timeline = { ...createTimelineState(120, [4, 4]), tracks: [track] }

      expect(getTimelineEndSeconds(timeline)).toBe(4)
    })

    it('uses the latest end across mixed audio and MIDI clips', () => {
      const audioClip = createClip(
        'audio-clip',
        'Audio',
        createTimePosition(1, 0, 0),
        createTimePosition(2, 0, 0),
        '#99c9ff',
        'audio-buffer'
      )
      const midiClip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(3, 0, 0),
        createTimePosition(2, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 0.7 }]
      )
      const timeline = {
        ...createTimelineState(120, [4, 4]),
        tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [audioClip, midiClip] }],
      }

      expect(getTimelineEndSeconds(timeline)).toBe(6)
    })
  })

  describe('midiClipToScheduledNotes', () => {
    it('schedules MIDI notes at absolute transport timeline seconds', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [
          {
            id: 'note-1',
            pitch: 60,
            startBeat: 0,
            durationBeats: 1,
            velocity: 0.8,
          },
          {
            id: 'note-2',
            pitch: 64,
            startBeat: 2,
            durationBeats: 0.5,
            velocity: 0.7,
          },
        ]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4])

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual(
        expect.objectContaining({
          clipId: 'midi-clip',
          pitch: 60,
          velocity: 0.8,
          absoluteBeat: 4,
          transportTimeSeconds: 2,
          durationSeconds: 0.5,
        })
      )
      expect(result[1]).toEqual(
        expect.objectContaining({
          pitch: 64,
          absoluteBeat: 6,
          transportTimeSeconds: 3,
          durationSeconds: 0.25,
        })
      )
    })

    it('schedules a MIDI clip starting at timeline 0 at transport time 0', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4])

      expect(result[0].transportTimeSeconds).toBe(0)
    })

    it('converts note startBeat to transport seconds using BPM', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 3, durationBeats: 2, velocity: 0.8 }]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 60, [4, 4])

      expect(result[0].transportTimeSeconds).toBe(3)
      expect(result[0].durationSeconds).toBe(2)
    })

    it('schedules MIDI notes at fractional BPM', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 3, durationBeats: 2, velocity: 0.8 }]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120.5, [4, 4])

      expect(result[0].transportTimeSeconds).toBeCloseTo((3 / 120.5) * 60)
      expect(result[0].durationSeconds).toBeCloseTo((2 / 120.5) * 60)
    })

    it('skips MIDI notes before the current playhead position', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [
          {
            id: 'before',
            pitch: 60,
            startBeat: 0,
            durationBeats: 1,
            velocity: 0.8,
          },
          {
            id: 'at-playhead',
            pitch: 62,
            startBeat: 1,
            durationBeats: 1,
            velocity: 0.8,
          },
          {
            id: 'after',
            pitch: 64,
            startBeat: 2,
            durationBeats: 1,
            velocity: 0.8,
          },
        ]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(2, 1, 0), 60, [4, 4])

      expect(result.map((scheduledNote) => scheduledNote.note.id)).toEqual(['at-playhead', 'after'])
      expect(result[0].transportTimeSeconds).toBe(5)
      expect(result[1].transportTimeSeconds).toBe(6)
    })

    it('returns no notes for audio clips', () => {
      const clip = createClip(
        'audio-clip',
        'Audio',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#99c9ff',
        'audio-buffer'
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4])

      expect(result).toEqual([])
    })

    it('handles non-4/4 time signatures when resolving clip start', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(2, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [
          {
            id: 'note-1',
            pitch: 60,
            startBeat: 1,
            durationBeats: 3,
            velocity: 0.8,
          },
        ]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 90, [3, 4])

      expect(result[0].absoluteBeat).toBe(4)
      expect(result[0].transportTimeSeconds).toBeCloseTo(8 / 3)
      expect(result[0].durationSeconds).toBe(2)
    })

    it('filters MIDI notes to the active loop region', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(3, 0, 0),
        '#dbb8ff',
        [
          { id: 'before-loop', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 0.8 },
          { id: 'in-loop', pitch: 62, startBeat: 4, durationBeats: 1, velocity: 0.8 },
          { id: 'after-loop', pitch: 64, startBeat: 8, durationBeats: 1, velocity: 0.8 },
        ]
      )

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4], {
        loopStartBeat: 4,
        loopEndBeat: 8,
      })

      expect(result.map((scheduledNote) => scheduledNote.note.id)).toEqual(['in-loop'])
      expect(result[0].transportTimeSeconds).toBe(2)
    })

    it('filters MIDI notes by probability with deterministic fallback', () => {
      const clip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [
          {
            id: 'never',
            pitch: 60,
            startBeat: 0,
            durationBeats: 1,
            velocity: 100,
            probability: 0,
          },
          {
            id: 'always',
            pitch: 64,
            startBeat: 1,
            durationBeats: 1,
            velocity: 100,
            probability: 100,
          },
          {
            id: 'coin',
            pitch: 67,
            startBeat: 2,
            durationBeats: 1,
            velocity: 100,
            probability: 50,
          },
        ]
      )

      expect(
        midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4], {
          probabilityRandom: () => 0.75,
        }).map((scheduledNote) => scheduledNote.note.id)
      ).toEqual(['always'])
      expect(
        midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4], {
          probabilityRandom: () => 0.25,
        }).map((scheduledNote) => scheduledNote.note.id)
      ).toEqual(['always', 'coin'])

      expect(
        midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4])
      ).toEqual(midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4]))
    })

    it('repeats MIDI notes inside a looped clip region', () => {
      const clip = {
        ...createMidiClip(
          'midi-loop',
          'Looped MIDI',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 6, 0),
          '#dbb8ff',
          [
            { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.8 },
            { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 0.5, velocity: 0.7 },
          ]
        ),
        isLooped: true,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 60, [4, 4])

      expect(result.map((note) => `${note.note.id}:${note.absoluteBeat}`)).toEqual([
        'note-1:0',
        'note-2:1',
        'note-1:2',
        'note-2:3',
        'note-1:4',
        'note-2:5',
      ])
    })

    it('repeats drum hits like MIDI notes inside a looped clip region', () => {
      const clip = {
        ...createMidiClip(
          'drum-loop',
          'Looped Drums',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 4, 0),
          '#f1be32',
          [
            { id: 'kick', pitch: 36, startBeat: 0, durationBeats: 0.25, velocity: 1 },
            { id: 'snare', pitch: 38, startBeat: 1, durationBeats: 0.25, velocity: 0.9 },
          ]
        ),
        isLooped: true,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4])

      expect(result.map((note) => `${note.note.id}:${note.absoluteBeat}`)).toEqual([
        'kick:0',
        'snare:1',
        'kick:2',
        'snare:3',
      ])
    })

    it('keeps global loop filtering independent from clip note repeats', () => {
      const clip = {
        ...createMidiClip(
          'midi-loop',
          'Looped MIDI',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 8, 0),
          '#dbb8ff',
          [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.8 }]
        ),
        isLooped: true,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 120, [4, 4], {
        loopStartBeat: 2,
        loopEndBeat: 6,
      })

      expect(result.map((note) => note.absoluteBeat)).toEqual([2, 4])
    })

    it('ignores loop source duration after a clip is unlooped', () => {
      const clip = {
        ...createMidiClip(
          'midi-loop',
          'Unlooped MIDI',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 6, 0),
          '#dbb8ff',
          [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 0.8 }]
        ),
        isLooped: false,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = midiClipToScheduledNotes(clip, createTimePosition(1, 0, 0), 60, [4, 4])

      expect(result).toHaveLength(1)
      expect(result[0].absoluteBeat).toBe(0)
    })
  })

  describe('audioClipToScheduledSegments', () => {
    it('repeats audio clip source segments inside the looped clip region', () => {
      const clip = {
        ...createClip(
          'audio-loop',
          'Looped Audio',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 6, 0),
          '#99c9ff',
          'audio-buffer'
        ),
        isLooped: true,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = audioClipToScheduledSegments(clip, 0, 60, [4, 4], undefined, 2)

      expect(result).toEqual([
        {
          clipId: 'audio-loop',
          repeatIndex: 0,
          transportStartSeconds: 0,
          offsetSeconds: 0,
          durationSeconds: 2,
        },
        {
          clipId: 'audio-loop',
          repeatIndex: 1,
          transportStartSeconds: 2,
          offsetSeconds: 0,
          durationSeconds: 2,
        },
        {
          clipId: 'audio-loop',
          repeatIndex: 2,
          transportStartSeconds: 4,
          offsetSeconds: 0,
          durationSeconds: 2,
        },
      ])
    })

    it('clips repeated audio segments to the export or global loop end', () => {
      const clip = {
        ...createClip(
          'audio-loop',
          'Looped Audio',
          createTimePosition(1, 0, 0),
          createTimePosition(0, 8, 0),
          '#99c9ff',
          'audio-buffer'
        ),
        isLooped: true,
        loopSourceDuration: createTimePosition(0, 2, 0),
      }

      const result = audioClipToScheduledSegments(clip, 0, 60, [4, 4], 5, 2)

      expect(result.map((segment) => [segment.transportStartSeconds, segment.durationSeconds])).toEqual([
        [0, 2],
        [2, 2],
        [4, 1],
      ])
    })
  })

  describe('loop helpers', () => {
    it('returns the active loop region in beats and seconds', () => {
      const timeline = {
        ...createTimelineState(120, [4, 4]),
        loopEnabled: true,
        loopStart: createTimePosition(2, 0, 0),
        loopEnd: createTimePosition(3, 0, 0),
      }

      expect(getLoopRegion(timeline)).toEqual({
        startBeat: 4,
        endBeat: 8,
        startSeconds: 2,
        endSeconds: 4,
      })
    })

    it('wraps transport seconds back to the loop start', () => {
      const timeline = {
        ...createTimelineState(120, [4, 4]),
        loopEnabled: true,
        loopStart: createTimePosition(2, 0, 0),
        loopEnd: createTimePosition(3, 0, 0),
      }

      expect(wrapTransportSecondsForLoop(4, timeline)).toBe(2)
      expect(wrapTransportSecondsForLoop(1, timeline)).toBe(2)
      expect(wrapTransportSecondsForLoop(3, timeline)).toBe(3)
    })
  })

  describe('timePositionToSeconds', () => {
    it('converts time position to seconds at 60 BPM', () => {
      expect(timePositionToSeconds(createTimePosition(1, 0, 0), 60, [4, 4])).toBe(0)
      expect(timePositionToSeconds(createTimePosition(1, 1, 0), 60, [4, 4])).toBe(1)
      expect(timePositionToSeconds(createTimePosition(2, 0, 0), 60, [4, 4])).toBe(4)
    })

    it('converts time position to seconds at 120 BPM', () => {
      expect(timePositionToSeconds(createTimePosition(1, 0, 0), 120, [4, 4])).toBe(0)
      expect(timePositionToSeconds(createTimePosition(1, 1, 0), 120, [4, 4])).toBe(0.5)
      expect(timePositionToSeconds(createTimePosition(2, 0, 0), 120, [4, 4])).toBe(2)
    })
  })

  describe('scheduleTimeline', () => {
    it('schedules clips with audioBufferId as notes', async () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0),
        '#99c9ff',
        'audio-1'
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const mockEngine = {
        scheduleEvent: vi.fn().mockReturnValue('event-1'),
        cancelScheduledEvents: vi.fn(),
        setBpm: vi.fn(),
        getBpm: vi.fn().mockReturnValue(120),
      }

      const result = await scheduleTimeline(mockEngine, timeline, createTimePosition(1, 0, 0))

      expect(mockEngine.cancelScheduledEvents).toHaveBeenCalled()
      expect(result.eventIds).toHaveLength(1)
    })

    it('skips clips before start position', async () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#99c9ff',
        'audio-1'
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const mockEngine = {
        scheduleEvent: vi.fn().mockReturnValue('event-1'),
        cancelScheduledEvents: vi.fn(),
        setBpm: vi.fn(),
        getBpm: vi.fn().mockReturnValue(120),
      }

      await scheduleTimeline(mockEngine, timeline, createTimePosition(2, 0, 0))

      expect(mockEngine.scheduleEvent).not.toHaveBeenCalled()
    })

    it('updates BPM if different', async () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#99c9ff',
        'audio-1'
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }

      const timeline: TimelineState = {
        ...createTimelineState(140, [4, 4]),
        tracks: [track1],
      }

      const mockEngine = {
        scheduleEvent: vi.fn().mockReturnValue('event-1'),
        cancelScheduledEvents: vi.fn(),
        setBpm: vi.fn(),
        getBpm: vi.fn().mockReturnValue(120),
      }

      await scheduleTimeline(mockEngine, timeline, createTimePosition(1, 0, 0))

      expect(mockEngine.setBpm).toHaveBeenCalledWith(140)
    })

    it('calculates correct duration based on last clip', async () => {
      const clip1 = createClip(
        'clip-1',
        'Clip 1',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0),
        '#99c9ff',
        'audio-1'
      )
      const track1 = { ...createTrack('track-1', 'Track 1'), clips: [clip1] }

      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [track1],
      }

      const mockEngine = {
        scheduleEvent: vi.fn().mockReturnValue('event-1'),
        cancelScheduledEvents: vi.fn(),
        setBpm: vi.fn(),
        getBpm: vi.fn().mockReturnValue(120),
      }

      const result = await scheduleTimeline(mockEngine, timeline, createTimePosition(1, 0, 0))

      expect(result.duration).toBe(2)
    })
  })

  describe('getPlayheadPosition', () => {
    it('converts transport seconds to time position at 60 BPM', () => {
      const pos = getPlayheadPosition(0, 60, [4, 4])
      expect(pos).toEqual({ bars: 1, beats: 0, sixteenths: 0 })

      const pos2 = getPlayheadPosition(4, 60, [4, 4])
      expect(pos2).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })

    it('converts transport seconds to time position at 120 BPM', () => {
      const pos = getPlayheadPosition(0, 120, [4, 4])
      expect(pos).toEqual({ bars: 1, beats: 0, sixteenths: 0 })

      const pos2 = getPlayheadPosition(2, 120, [4, 4])
      expect(pos2).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })
  })

  describe('beatsToTimePosition', () => {
    it('converts 0 beats to bar 1', () => {
      expect(beatsToTimePosition(0, [4, 4])).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('converts beats within first bar', () => {
      expect(beatsToTimePosition(1, [4, 4])).toEqual({ bars: 1, beats: 1, sixteenths: 0 })
      expect(beatsToTimePosition(3, [4, 4])).toEqual({ bars: 1, beats: 3, sixteenths: 0 })
    })

    it('converts beats to second bar', () => {
      expect(beatsToTimePosition(4, [4, 4])).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
      expect(beatsToTimePosition(5, [4, 4])).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    })

    it('handles different time signatures', () => {
      expect(beatsToTimePosition(0, [3, 4])).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
      expect(beatsToTimePosition(3, [3, 4])).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
      expect(beatsToTimePosition(4, [3, 4])).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    })

    it('handles compound-meter eighth-note beat fields', () => {
      expect(beatsToTimePosition(1.5, [6, 8])).toEqual({ bars: 1, beats: 3, sixteenths: 0 })
      expect(beatsToTimePosition(3, [6, 8])).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })
  })

  describe('timing accuracy', () => {
    it('calculates beat positions precisely', () => {
      expect(beatsToSeconds(1, 120)).toBe(0.5)
      expect(beatsToSeconds(2, 120)).toBe(1)
      expect(beatsToSeconds(4, 120)).toBe(2)
      expect(beatsToSeconds(8, 120)).toBe(4)
    })

    it('maintains relative timing at different BPMs', () => {
      const clipTime120 = timePositionToSeconds(createTimePosition(2, 0, 0), 120, [4, 4])
      const clipTime60 = timePositionToSeconds(createTimePosition(2, 0, 0), 60, [4, 4])

      expect(clipTime60).toBe(clipTime120 * 2)
    })

    it('positions clips accurately from start', () => {
      const clip = createClip(
        'clip-1',
        'Clip',
        createTimePosition(1, 2, 0),
        createTimePosition(1, 0, 0)
      )
      const timeline: TimelineState = {
        ...createTimelineState(120, [4, 4]),
        tracks: [{ ...createTrack('t1', 'T'), clips: [clip] }],
      }

      const scheduled = timelineToScheduledClips(timeline)
      expect(scheduled[0].startBeat).toBe(2)
      expect(scheduled[0].durationBeats).toBe(0)

      const startSeconds = beatsToSeconds(scheduled[0].startBeat, 120)
      expect(startSeconds).toBe(1)
    })

    it('schedules bars using the current time signature', () => {
      const clip = createClip(
        'clip-6-8',
        'Compound Meter Clip',
        createTimePosition(2, 0, 0),
        beatsToTimePosition(3, [6, 8])
      )
      const timeline: TimelineState = {
        ...createTimelineState(120, [6, 8]),
        tracks: [{ ...createTrack('t1', 'T'), clips: [clip] }],
      }

      const scheduled = timelineToScheduledClips(timeline)

      expect(scheduled[0].startBeat).toBe(3)
      expect(scheduled[0].durationBeats).toBe(3)
    })
  })
})
