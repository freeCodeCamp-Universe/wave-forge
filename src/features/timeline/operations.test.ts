import { describe, expect, it } from 'vitest'
import {
  createTimePosition,
  createClip,
  createDrumTrack,
  createMidiClip,
  createTrack,
  createTimelineState,
  type MidiNote,
} from './types'
import {
  timePositionToBeats,
  beatsToTimePosition,
  durationTimePositionToBeats,
  getMeasureBeatLength,
  timePositionToSeconds,
  secondsToTimePosition,
  getBpmAtBeat,
  beatToSecondsWithTempoMap,
  secondsToBeatWithTempoMap,
  getTimeSignatureAtBeat,
  beatToBarBeat,
  barBeatToBeat,
  generateRulerTicksWithMeterMap,
  addTimePositions,
  subtractTimePositions,
  isTimePositionAfter,
  clipEndTime,
  moveClip,
  resizeClip,
  clipsOverlap,
  trimClipAgainstRange,
  resolveMidiClipOverlap,
  splitClip,
  moveClipInTrack,
  resizeClipInTrack,
  splitClipInTrack,
  addClipToTrack,
  removeClipFromTrack,
  addMidiNoteToClip,
  updateMidiNoteInClip,
  removeMidiNoteFromClip,
  addTrackToTimeline,
  updateTrackInTimeline,
  toggleTrackArmInTimeline,
  removeTrackFromTimeline,
  reorderTrackInTimeline,
  addMarkerToTimeline,
  updateMarkerInTimeline,
  markerPositionToBeats,
  removeMarkerFromTimeline,
  normalizeTimeSelection,
  setTimeSelectionInTimeline,
  setLoopFromTimeSelection,
  duplicateTimeSelectionInTimeline,
  deleteTimeSelectionInTimeline,
  setCurrentTime,
  setBpm,
  setTimeSignature,
} from './operations'

describe('TimePosition', () => {
  describe('createTimePosition', () => {
    it('creates with default values', () => {
      const time = createTimePosition()
      expect(time).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('creates with custom values', () => {
      const time = createTimePosition(3, 2, 1)
      expect(time).toEqual({ bars: 3, beats: 2, sixteenths: 1 })
    })
  })

  describe('timePositionToBeats', () => {
    it('converts bar 1 beat 0 to 0 beats', () => {
      expect(timePositionToBeats(createTimePosition(1, 0, 0), [4, 4])).toBe(0)
    })

    it('converts bar 1 beat 1 to 1 beats', () => {
      expect(timePositionToBeats(createTimePosition(1, 1, 0), [4, 4])).toBe(1)
    })

    it('converts bar 2 beat 0 to 4 beats in 4/4', () => {
      expect(timePositionToBeats(createTimePosition(2, 0, 0), [4, 4])).toBe(4)
    })

    it('uses 3 quarter-note beats per measure in 3/4', () => {
      expect(getMeasureBeatLength([3, 4])).toBe(3)
      expect(timePositionToBeats(createTimePosition(2, 0, 0), [3, 4])).toBe(3)
    })

    it('uses eighth-note beat fields in 6/8', () => {
      expect(getMeasureBeatLength([6, 8])).toBe(3)
      expect(timePositionToBeats(createTimePosition(1, 3, 0), [6, 8])).toBe(1.5)
      expect(timePositionToBeats(createTimePosition(2, 0, 0), [6, 8])).toBe(3)
    })

    it('handles sixteenths', () => {
      expect(timePositionToBeats(createTimePosition(1, 0, 2), [4, 4])).toBe(0.5)
    })
  })

  describe('beatsToTimePosition', () => {
    it('converts 0 beats to bar 1', () => {
      expect(beatsToTimePosition(0, [4, 4])).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('clamps negative beats to bar 1', () => {
      expect(beatsToTimePosition(-1, [4, 4])).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('converts 4 beats to bar 2', () => {
      expect(beatsToTimePosition(4, [4, 4])).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })

    it('converts 5 beats to bar 2 beat 1', () => {
      expect(beatsToTimePosition(5, [4, 4])).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    })

    it('converts quarter-note beats to 6/8 bars and eighth-note beats', () => {
      expect(beatsToTimePosition(1.5, [6, 8])).toEqual({ bars: 1, beats: 3, sixteenths: 0 })
      expect(beatsToTimePosition(3, [6, 8])).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })
  })

  describe('durationTimePositionToBeats', () => {
    it('supports legacy zero-bar durations', () => {
      expect(durationTimePositionToBeats(createTimePosition(0, 2, 0), [4, 4])).toBe(2)
    })

    it('supports measure-aligned encoded durations', () => {
      expect(durationTimePositionToBeats(beatsToTimePosition(6, [3, 4]), [3, 4])).toBe(6)
    })
  })

  describe('timePositionToSeconds', () => {
    it('converts bar 1 beat 0 at 60 bpm to 0 seconds', () => {
      expect(timePositionToSeconds(createTimePosition(1, 0, 0), 60)).toBe(0)
    })

    it('converts bar 1 beat 1 at 60 bpm to 1 second', () => {
      expect(timePositionToSeconds(createTimePosition(1, 1, 0), 60)).toBe(1)
    })

    it('converts bar 2 beat 0 at 120 bpm to 2 seconds', () => {
      expect(timePositionToSeconds(createTimePosition(2, 0, 0), 120)).toBe(2)
    })

    it('converts time positions at fractional bpm', () => {
      expect(timePositionToSeconds(createTimePosition(2, 0, 0), 120.5)).toBeCloseTo(240 / 120.5)
    })
  })

  describe('secondsToTimePosition', () => {
    it('converts 0 seconds at 60 bpm to bar 1', () => {
      expect(secondsToTimePosition(0, 60)).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('clamps negative seconds to bar 1', () => {
      expect(secondsToTimePosition(-1, 60)).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })

    it('converts 1 second at 60 bpm to bar 1 beat 1', () => {
      expect(secondsToTimePosition(1, 60)).toEqual({ bars: 1, beats: 1, sixteenths: 0 })
    })

    it('converts seconds at fractional bpm', () => {
      expect(secondsToTimePosition(60 / 120.5, 120.5)).toEqual({
        bars: 1,
        beats: 1,
        sixteenths: 0,
      })
    })
  })

  describe('tempo map helpers', () => {
    it('uses the global BPM when no tempo events exist', () => {
      expect(getBpmAtBeat(12, 120)).toBe(120)
      expect(beatToSecondsWithTempoMap(8, 120)).toBe(4)
      expect(secondsToBeatWithTempoMap(4, 120)).toBe(8)
    })

    it('uses one tempo change from its beat onward', () => {
      const tempoEvents = [{ id: 'tempo-1', beat: 4, bpm: 60 }]

      expect(getBpmAtBeat(3.99, 120, tempoEvents)).toBe(120)
      expect(getBpmAtBeat(4, 120, tempoEvents)).toBe(60)
      expect(beatToSecondsWithTempoMap(8, 120, tempoEvents)).toBe(6)
      expect(secondsToBeatWithTempoMap(6, 120, tempoEvents)).toBe(8)
    })

    it('integrates multiple tempo changes in order', () => {
      const tempoEvents = [
        { id: 'tempo-2', beat: 8, bpm: 180 },
        { id: 'tempo-1', beat: 4, bpm: 60 },
      ]

      expect(getBpmAtBeat(9, 120, tempoEvents)).toBe(180)
      expect(beatToSecondsWithTempoMap(11, 120, tempoEvents)).toBe(7)
      expect(secondsToBeatWithTempoMap(7, 120, tempoEvents)).toBe(11)
    })

    it('round trips beat and second conversions through tempo changes', () => {
      const tempoEvents = [
        { id: 'tempo-1', beat: 2, bpm: 90 },
        { id: 'tempo-2', beat: 6, bpm: 150 },
        { id: 'tempo-3', beat: 10, bpm: 75 },
      ]

      for (const beat of [0, 1.5, 2, 4.25, 6, 9.5, 12]) {
        const seconds = beatToSecondsWithTempoMap(beat, 120, tempoEvents)
        expect(secondsToBeatWithTempoMap(seconds, 120, tempoEvents)).toBeCloseTo(beat, 6)
      }
    })
  })

  describe('meter map helpers', () => {
    it('uses the global meter when no meter events exist', () => {
      expect(getTimeSignatureAtBeat(12, [4, 4])).toEqual([4, 4])
      expect(beatToBarBeat(5, [4, 4])).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
      expect(barBeatToBeat({ bars: 2, beats: 1, sixteenths: 0 }, [4, 4])).toBe(5)

      const barTicks = generateRulerTicksWithMeterMap(0, 8, [4, 4])
        .filter((tick) => tick.type === 'bar')
        .map((tick) => [tick.beat, tick.label])

      expect(barTicks.slice(0, 3)).toEqual([
        [0, '1'],
        [4, '2'],
        [8, '3'],
      ])
    })

    it('maps a meter change at a bar boundary', () => {
      const meterEvents = [{ id: 'meter-1', beat: 8, timeSignature: [3, 4] as [number, number] }]

      expect(getTimeSignatureAtBeat(7.99, [4, 4], meterEvents)).toEqual([4, 4])
      expect(getTimeSignatureAtBeat(8, [4, 4], meterEvents)).toEqual([3, 4])
      expect(beatToBarBeat(8, [4, 4], meterEvents)).toEqual({
        bars: 3,
        beats: 0,
        sixteenths: 0,
      })
      expect(beatToBarBeat(11, [4, 4], meterEvents)).toEqual({
        bars: 4,
        beats: 0,
        sixteenths: 0,
      })
      expect(barBeatToBeat({ bars: 4, beats: 0, sixteenths: 0 }, [4, 4], meterEvents)).toBe(11)
    })

    it('generates ruler labels across meter changes', () => {
      const meterEvents = [
        { id: 'meter-1', beat: 8, timeSignature: [3, 4] as [number, number] },
        { id: 'meter-2', beat: 14, timeSignature: [5, 4] as [number, number] },
      ]
      const ticks = generateRulerTicksWithMeterMap(0, 16, [4, 4], meterEvents)

      expect(
        ticks
          .filter((tick) => tick.type === 'bar')
          .map((tick) => [tick.beat, tick.label, tick.timeSignature])
      ).toEqual([
        [0, '1', [4, 4]],
        [4, '2', [4, 4]],
        [8, '3', [3, 4]],
        [11, '4', [3, 4]],
        [14, '5', [5, 4]],
      ])
      expect(
        ticks.filter((tick) => tick.bar === 3 && tick.type === 'beat').map((tick) => tick.beat)
      ).toEqual([9, 10])
    })
  })

  describe('addTimePositions', () => {
    it('adds two positions', () => {
      const result = addTimePositions(createTimePosition(1, 0, 0), createTimePosition(0, 2, 0))
      expect(result).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
    })

    it('handles carry over from sixteenths', () => {
      const result = addTimePositions(createTimePosition(1, 0, 0), createTimePosition(0, 0, 4))
      expect(result).toEqual({ bars: 1, beats: 1, sixteenths: 0 })
    })

    it('handles carry over from beats', () => {
      const result = addTimePositions(createTimePosition(1, 3, 0), createTimePosition(0, 2, 0))
      expect(result).toEqual({ bars: 2, beats: 1, sixteenths: 0 })
    })
  })

  describe('subtractTimePositions', () => {
    it('subtracts two positions', () => {
      const result = subtractTimePositions(createTimePosition(2, 0, 0), createTimePosition(1, 0, 0))
      expect(result).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
    })

    it('returns zero for negative result', () => {
      const result = subtractTimePositions(createTimePosition(1, 0, 0), createTimePosition(2, 0, 0))
      expect(result.bars).toBe(1)
      expect(result.beats).toBe(0)
    })
  })

  describe('isTimePositionAfter', () => {
    it('returns true when time is after compareTo', () => {
      expect(isTimePositionAfter(createTimePosition(2, 0, 0), createTimePosition(1, 0, 0))).toBe(
        true
      )
    })

    it('returns false when time is before compareTo', () => {
      expect(isTimePositionAfter(createTimePosition(1, 0, 0), createTimePosition(2, 0, 0))).toBe(
        false
      )
    })
  })
})

describe('Clip', () => {
  describe('createClip', () => {
    it('creates clip with defaults', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      expect(clip.id).toBe('clip-1')
      expect(clip.name).toBe('Test')
      expect(clip.color).toBe('#99c9ff')
    })

    it('keeps legacy audio clips backward-compatible without a type', () => {
      const clip = createClip(
        'clip-1',
        'Audio',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0),
        '#99c9ff',
        'audio-buffer-1',
        [0.1, 0.3]
      )

      expect(clip.type).toBeUndefined()
      expect(clip.audioBufferId).toBe('audio-buffer-1')
      expect(clip.waveformData).toEqual([0.1, 0.3])
    })

    it('creates MIDI clips with notes', () => {
      const note: MidiNote = {
        id: 'note-1',
        pitch: 60,
        startBeat: 0,
        durationBeats: 1,
        velocity: 0.8,
      }
      const clip = createMidiClip(
        'clip-1',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [note]
      )

      expect(clip.type).toBe('midi')
      expect(clip.notes).toEqual([note])
      expect(clip.audioBufferId).toBeUndefined()
      expect(clip.waveformData).toBeUndefined()
    })
  })

  describe('clipEndTime', () => {
    it('calculates end time correctly', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 2, 0)
      )
      const endTime = clipEndTime(clip)
      expect(endTime).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
    })
  })

  describe('moveClip', () => {
    it('moves clip to new start time', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const moved = moveClip(clip, createTimePosition(2, 0, 0))
      expect(moved.startTime).toEqual({ bars: 2, beats: 0, sixteenths: 0 })
      expect(moved.id).toBe('clip-1')
    })

    it('clamps a clip moved left past timeline start', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )

      const moved = moveClip(clip, createTimePosition(0, 3, 0))

      expect(moved.startTime).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })
  })

  describe('resizeClip', () => {
    it('resizes clip duration', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const resized = resizeClip(clip, createTimePosition(0, 2, 0))
      expect(resized.duration).toEqual({ bars: 0, beats: 2, sixteenths: 0 })
    })

    it('clamps resize duration when dragged left past zero', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )

      const resized = resizeClip(clip, createTimePosition(-1, -2, -1))

      expect(resized.duration).toEqual({ bars: 0, beats: 0, sixteenths: 0 })
    })
  })

  describe('splitClip', () => {
    it('splits clip at valid position', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const result = splitClip(clip, createTimePosition(1, 2, 0))

      expect(result).not.toBeNull()
      const [left, right] = result!

      expect(left.id).toBe('clip-1-left')
      expect(left.duration).toEqual({ bars: 1, beats: 2, sixteenths: 0 })

      expect(right.id).toBe('clip-1-right')
      expect(right.startTime).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
      expect(right.duration).toEqual({ bars: 1, beats: 2, sixteenths: 0 })
    })

    it('returns null for split before clip start', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const result = splitClip(clip, createTimePosition(0, 2, 0))
      expect(result).toBeNull()
    })

    it('returns null for split after clip end', () => {
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const result = splitClip(clip, createTimePosition(2, 0, 0))
      expect(result).toBeNull()
    })
  })
})

describe('Track', () => {
  describe('createTrack', () => {
    it('creates track with defaults', () => {
      const track = createTrack('track-1', 'Test Track')
      expect(track.id).toBe('track-1')
      expect(track.name).toBe('Test Track')
      expect(track.volume).toBe(1)
      expect(track.pan).toBe(0)
      expect(track.muted).toBe(false)
      expect(track.solo).toBe(false)
      expect(track.clips).toHaveLength(0)
    })

    it('creates drum tracks as MIDI tracks with Drum Kit defaults', () => {
      const track = createDrumTrack('track-drums', 'Drum Track 1')

      expect(track.type).toBe('midi')
      expect(track.instrument?.kind).toBe('drumKit')
      expect(track).not.toHaveProperty('pianoRollEditorMode')
    })
  })

  describe('addClipToTrack', () => {
    it('adds clip to track', () => {
      const track = createTrack('track-1', 'Test')
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      const result = addClipToTrack(track, clip)
      expect(result.clips).toHaveLength(1)
    })
  })

  describe('removeClipFromTrack', () => {
    it('removes clip from track', () => {
      let track = createTrack('track-1', 'Test')
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      track = addClipToTrack(track, clip)
      track = removeClipFromTrack(track, 'clip-1')
      expect(track.clips).toHaveLength(0)
    })
  })

  describe('MIDI note operations', () => {
    const note: MidiNote = {
      id: 'note-1',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
      velocity: 0.8,
    }

    const createTimelineWithClips = () => {
      const midiClip = createMidiClip(
        'midi-clip',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [note]
      )
      const audioClip = createClip(
        'audio-clip',
        'Audio',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0)
      )

      return {
        ...createTimelineState(),
        tracks: [
          {
            ...createTrack('track-1', 'Track 1'),
            clips: [midiClip, audioClip],
          },
          createTrack('track-2', 'Track 2'),
        ],
      }
    }

    it('adds a MIDI note to a MIDI clip immutably', () => {
      const timeline = createTimelineWithClips()
      const addedNote: MidiNote = {
        id: 'note-2',
        pitch: 64,
        startBeat: 1,
        durationBeats: 2,
        velocity: 0.7,
      }

      const result = addMidiNoteToClip(timeline, 'midi-clip', addedNote)

      expect(result).not.toBe(timeline)
      expect(result.tracks[0]).not.toBe(timeline.tracks[0])
      expect(result.tracks[1]).toBe(timeline.tracks[1])
      expect(result.tracks[0].clips[0].notes).toEqual([note, addedNote])
      expect(timeline.tracks[0].clips[0].notes).toEqual([note])
    })

    it('updates a MIDI note in a MIDI clip immutably', () => {
      const timeline = createTimelineWithClips()

      const result = updateMidiNoteInClip(timeline, 'midi-clip', 'note-1', {
        pitch: 72,
        velocity: 0.5,
      })

      expect(result).not.toBe(timeline)
      expect(result.tracks[0].clips[0].notes?.[0]).toEqual({
        ...note,
        pitch: 72,
        velocity: 0.5,
      })
      expect(timeline.tracks[0].clips[0].notes?.[0]).toEqual(note)
    })

    it('removes a MIDI note from a MIDI clip immutably', () => {
      const timeline = createTimelineWithClips()

      const result = removeMidiNoteFromClip(timeline, 'midi-clip', 'note-1')

      expect(result).not.toBe(timeline)
      expect(result.tracks[0].clips[0].notes).toEqual([])
      expect(timeline.tracks[0].clips[0].notes).toEqual([note])
    })

    it('leaves audio clips unchanged', () => {
      const timeline = createTimelineWithClips()
      const addedNote: MidiNote = {
        id: 'note-2',
        pitch: 64,
        startBeat: 1,
        durationBeats: 2,
        velocity: 0.7,
      }

      const result = addMidiNoteToClip(timeline, 'audio-clip', addedNote)

      expect(result).toBe(timeline)
      expect(result.tracks[0].clips[1]).toBe(timeline.tracks[0].clips[1])
      expect(result.tracks[0].clips[1].notes).toBeUndefined()
    })
  })

  describe('moveClipInTrack', () => {
    it('moves clip within track', () => {
      let track = createTrack('track-1', 'Test')
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      track = addClipToTrack(track, clip)
      track = moveClipInTrack(track, 'clip-1', createTimePosition(3, 0, 0))
      expect(track.clips[0].startTime).toEqual({ bars: 3, beats: 0, sixteenths: 0 })
    })
  })

  describe('resizeClipInTrack', () => {
    it('resizes clip within track', () => {
      let track = createTrack('track-1', 'Test')
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      track = addClipToTrack(track, clip)
      track = resizeClipInTrack(track, 'clip-1', createTimePosition(0, 2, 0))
      expect(track.clips[0].duration).toEqual({ bars: 0, beats: 2, sixteenths: 0 })
    })
  })

  describe('MIDI clip overlap resolution', () => {
    it('detects overlapping beat ranges', () => {
      expect(clipsOverlap({ startBeat: 0, endBeat: 4 }, { startBeat: 3, endBeat: 6 })).toBe(true)
      expect(clipsOverlap({ startBeat: 0, endBeat: 4 }, { startBeat: 4, endBeat: 6 })).toBe(false)
    })

    it('trims a MIDI clip against an overlapping range', () => {
      const clip = createMidiClip(
        'clip-1',
        'MIDI',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0),
        '#dbb8ff',
        [
          { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 100 },
          { id: 'note-2', pitch: 64, startBeat: 3, durationBeats: 1, velocity: 100 },
        ]
      )

      const trimmed = trimClipAgainstRange(clip, { startBeat: 1, endBeat: 3 }, [4, 4])

      expect(trimmed).toHaveLength(2)
      expect(trimmed[0].startTime).toEqual(createTimePosition(1, 0, 0))
      expect(durationTimePositionToBeats(trimmed[0].duration, [4, 4])).toBe(1)
      expect(trimmed[1].startTime).toEqual(createTimePosition(1, 3, 0))
      expect(durationTimePositionToBeats(trimmed[1].duration, [4, 4])).toBe(1)
      expect(trimmed[0].notes).toEqual([
        { id: 'note-1-0.000-1.000', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      ])
      expect(trimmed[1].notes).toEqual([
        { id: 'note-2', pitch: 64, startBeat: 0, durationBeats: 1, velocity: 100 },
      ])
    })

    it('resolves new MIDI clips by replacing existing same-track MIDI regions', () => {
      const track = {
        ...createTrack('track-1', 'MIDI', 'midi'),
        clips: [
          createMidiClip(
            'existing',
            'Existing',
            createTimePosition(1, 0, 0),
            createTimePosition(0, 4, 0)
          ),
        ],
      }
      const incoming = createMidiClip(
        'incoming',
        'Incoming',
        createTimePosition(1, 1, 0),
        createTimePosition(0, 2, 0)
      )

      const resolved = resolveMidiClipOverlap(track, incoming, [4, 4])

      expect(resolved.clips.map((clip) => clip.id)).toEqual([
        'existing',
        'existing-right',
        'incoming',
      ])
      expect(resolved.clips.map((clip) => timePositionToBeats(clip.startTime, [4, 4]))).toEqual([
        0, 3, 1,
      ])
      expect(
        resolved.clips.map((clip) => durationTimePositionToBeats(clip.duration, [4, 4]))
      ).toEqual([1, 1, 2])
    })

    it('resolves drag overlap safely when moving MIDI clips', () => {
      const track = {
        ...createTrack('track-1', 'MIDI', 'midi'),
        clips: [
          createMidiClip(
            'existing',
            'Existing',
            createTimePosition(1, 0, 0),
            createTimePosition(0, 4, 0)
          ),
          createMidiClip(
            'moved',
            'Moved',
            createTimePosition(2, 0, 0),
            createTimePosition(0, 2, 0)
          ),
        ],
      }

      const resolved = moveClipInTrack(track, 'moved', createTimePosition(1, 1, 0), [4, 4])

      expect(resolved.clips.map((clip) => clip.id)).toEqual(['existing', 'existing-right', 'moved'])
      expect(resolved.clips.map((clip) => timePositionToBeats(clip.startTime, [4, 4]))).toEqual([
        0, 3, 1,
      ])
    })

    it('keeps audio clip overlap behavior unchanged', () => {
      const track = {
        ...createTrack('track-1', 'Audio'),
        clips: [
          createClip(
            'audio-1',
            'Audio 1',
            createTimePosition(1, 0, 0),
            createTimePosition(0, 4, 0)
          ),
        ],
      }
      const incoming = createClip(
        'audio-2',
        'Audio 2',
        createTimePosition(1, 1, 0),
        createTimePosition(0, 2, 0)
      )

      const resolved = addClipToTrack(track, incoming, [4, 4])

      expect(resolved.clips.map((clip) => clip.id)).toEqual(['audio-1', 'audio-2'])
    })
  })

  describe('splitClipInTrack', () => {
    it('splits clip within track', () => {
      let track = createTrack('track-1', 'Test')
      const clip = createClip(
        'clip-1',
        'Test',
        createTimePosition(1, 0, 0),
        createTimePosition(0, 4, 0)
      )
      track = addClipToTrack(track, clip)
      track = splitClipInTrack(track, 'clip-1', createTimePosition(1, 2, 0))!
      expect(track.clips).toHaveLength(2)
    })

    it('returns null for non-existent clip', () => {
      const track = createTrack('track-1', 'Test')
      const result = splitClipInTrack(track, 'non-existent', createTimePosition(1, 2, 0))
      expect(result).toBeNull()
    })
  })
})

describe('TimelineState', () => {
  describe('createTimelineState', () => {
    it('creates with defaults', () => {
      const state = createTimelineState()
      expect(state.tracks).toHaveLength(0)
      expect(state.markers).toEqual([])
      expect(state.bpm).toBe(120)
      expect(state.timeSignature).toEqual([4, 4])
      expect(state.loopEnabled).toBe(false)
    })
  })

  describe('addTrackToTimeline', () => {
    it('adds track to timeline', () => {
      const state = createTimelineState()
      const track = createTrack('track-1', 'Test')
      const result = addTrackToTimeline(state, track)
      expect(result.tracks).toHaveLength(1)
    })
  })

  describe('updateTrackInTimeline', () => {
    it('updates track in timeline', () => {
      let state = createTimelineState()
      state = addTrackToTimeline(state, createTrack('track-1', 'Old Name'))
      state = updateTrackInTimeline(state, 'track-1', (track) => ({ ...track, name: 'New Name' }))
      expect(state.tracks[0].name).toBe('New Name')
    })
  })

  describe('toggleTrackArmInTimeline', () => {
    it('arms one track and disarms the others', () => {
      let state = createTimelineState()
      state = addTrackToTimeline(state, { ...createTrack('track-1', 'Track 1'), isArmed: true })
      state = addTrackToTimeline(state, createTrack('track-2', 'Track 2'))

      const result = toggleTrackArmInTimeline(state, 'track-2')

      expect(result.tracks[0].isArmed).toBe(false)
      expect(result.tracks[1].isArmed).toBe(true)
    })

    it('disarms an already armed track', () => {
      let state = createTimelineState()
      state = addTrackToTimeline(state, { ...createTrack('track-1', 'Track 1'), isArmed: true })

      const result = toggleTrackArmInTimeline(state, 'track-1')

      expect(result.tracks[0].isArmed).toBe(false)
    })

    it('arms MIDI tracks', () => {
      let state = createTimelineState()
      state = addTrackToTimeline(state, createTrack('track-1', 'Track 1'))
      state = addTrackToTimeline(state, createTrack('track-2', 'MIDI Track', 'midi'))

      const result = toggleTrackArmInTimeline(state, 'track-2')

      expect(result.tracks[0].isArmed).toBe(false)
      expect(result.tracks[1].isArmed).toBe(true)
    })
  })

  describe('removeTrackFromTimeline', () => {
    it('removes track from timeline', () => {
      let state = createTimelineState()
      state = addTrackToTimeline(state, createTrack('track-1', 'Test'))
      state = removeTrackFromTimeline(state, 'track-1')
      expect(state.tracks).toHaveLength(0)
    })
  })

  describe('reorderTrackInTimeline', () => {
    it('reorders a track while preserving track contents and state', () => {
      const timeline = createTimelineState()
      const first = {
        ...createTrack('track-1', 'Lead'),
        isArmed: true,
        automationLanes: [
          {
            id: 'automation-1',
            target: { type: 'track-volume' as const, trackId: 'track-1' },
            points: [{ id: 'point-1', beat: 0, value: 0.5 }],
          },
        ],
        clips: [
          createClip(
            'clip-1',
            'Take',
            createTimePosition(),
            createTimePosition(1, 1, 0),
            '#99c9ff',
            'audio-1'
          ),
        ],
      }
      const second = createTrack('track-2', 'Bass')
      const third = createTrack('track-3', 'Drums')
      timeline.tracks = [first, second, third]

      const reordered = reorderTrackInTimeline(timeline, 'track-1', 2)

      expect(reordered.tracks.map((track) => track.id)).toEqual(['track-2', 'track-3', 'track-1'])
      expect(reordered.tracks[2]).toEqual(first)
    })
  })

  describe('addMarkerToTimeline', () => {
    it('adds markers in timeline order', () => {
      const state = createTimelineState()

      const result = addMarkerToTimeline(
        addMarkerToTimeline(state, {
          id: 'marker-2',
          name: 'Chorus',
          time: createTimePosition(3, 0, 0),
          color: '#acd157',
        }),
        {
          id: 'marker-1',
          name: 'Verse',
          time: createTimePosition(2, 0, 0),
          color: '#f1be32',
        }
      )

      expect(result.markers?.map((marker) => marker.name)).toEqual(['Verse', 'Chorus'])
    })
  })

  describe('updateMarkerInTimeline', () => {
    it('updates a marker by id', () => {
      const state = addMarkerToTimeline(createTimelineState(), {
        id: 'marker-1',
        name: 'Marker 1',
        time: createTimePosition(1, 0, 0),
        color: '#f1be32',
      })

      const result = updateMarkerInTimeline(state, 'marker-1', (marker) => ({
        ...marker,
        name: 'Verse',
      }))

      expect(result.markers?.[0].name).toBe('Verse')
    })
  })

  describe('markerPositionToBeats', () => {
    it('uses exact marker beat positions when available', () => {
      expect(
        markerPositionToBeats(
          {
            id: 'marker-1',
            name: 'Marker 1',
            time: createTimePosition(1, 1, 0),
            beat: 1.33,
          },
          [4, 4]
        )
      ).toBe(1.33)
    })
  })

  describe('removeMarkerFromTimeline', () => {
    it('removes a marker by id', () => {
      const state = addMarkerToTimeline(createTimelineState(), {
        id: 'marker-1',
        name: 'Marker 1',
        time: createTimePosition(1, 0, 0),
      })

      expect(removeMarkerFromTimeline(state, 'marker-1').markers).toEqual([])
    })
  })

  describe('time selection operations', () => {
    it('normalizes reversed selections and sets loop from the selection', () => {
      const timeline = setTimeSelectionInTimeline(createTimelineState(), 8, 4)

      expect(normalizeTimeSelection(timeline.timeSelection, timeline.timeSignature)).toEqual({
        startBeat: 4,
        endBeat: 8,
      })

      const looped = setLoopFromTimeSelection(timeline)

      expect(looped.loopEnabled).toBe(true)
      expect(timePositionToBeats(looped.loopStart, looped.timeSignature)).toBe(4)
      expect(timePositionToBeats(looped.loopEnd, looped.timeSignature)).toBe(8)
    })

    it('duplicates clips intersecting the selected time range after the selection', () => {
      const timeline = createTimelineState()
      const track = createTrack('track-1', 'Track 1')
      track.clips = [
        createMidiClip(
          'clip-1',
          'Verse',
          createTimePosition(2, 1, 0),
          createTimePosition(1, 3, 0),
          '#dbb8ff',
          [{ id: 'note-1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 0.8 }]
        ),
      ]
      timeline.tracks = [track]
      timeline.timeSelection = {
        start: beatsToTimePosition(4, timeline.timeSignature),
        end: beatsToTimePosition(8, timeline.timeSignature),
      }

      const result = duplicateTimeSelectionInTimeline(timeline)

      expect(result.tracks[0].clips).toHaveLength(2)
      expect(timePositionToBeats(result.tracks[0].clips[1].startTime, result.timeSignature)).toBe(9)
      expect(
        durationTimePositionToBeats(result.tracks[0].clips[1].duration, result.timeSignature)
      ).toBe(3)
      expect(result.tracks[0].clips[1].notes?.[0]).toMatchObject({
        pitch: 60,
        startBeat: 1,
        durationBeats: 1,
      })
    })

    it('deletes selected time and shifts later clips and markers earlier', () => {
      const timeline = createTimelineState()
      timeline.tracks = [
        {
          ...createTrack('track-1', 'Track 1'),
          clips: [
            createClip(
              'before',
              'Before',
              createTimePosition(1, 0, 0),
              createTimePosition(2, 2, 0)
            ),
            createClip('after', 'After', createTimePosition(3, 0, 0), createTimePosition(1, 0, 0)),
          ],
        },
      ]
      timeline.markers = [
        {
          id: 'marker-1',
          name: 'Chorus',
          time: beatsToTimePosition(9, timeline.timeSignature),
          beat: 9,
        },
      ]
      timeline.timeSelection = {
        start: beatsToTimePosition(4, timeline.timeSignature),
        end: beatsToTimePosition(8, timeline.timeSignature),
      }

      const result = deleteTimeSelectionInTimeline(timeline)

      expect(result.timeSelection).toBeNull()
      expect(timePositionToBeats(result.tracks[0].clips[0].startTime, result.timeSignature)).toBe(0)
      expect(
        durationTimePositionToBeats(result.tracks[0].clips[0].duration, result.timeSignature)
      ).toBe(4)
      expect(timePositionToBeats(result.tracks[0].clips[1].startTime, result.timeSignature)).toBe(4)
      expect(markerPositionToBeats(result.markers![0], result.timeSignature)).toBe(5)
    })
  })

  describe('setCurrentTime', () => {
    it('updates current time', () => {
      const state = createTimelineState()
      const result = setCurrentTime(state, createTimePosition(5, 2, 0))
      expect(result.currentTime).toEqual({ bars: 5, beats: 2, sixteenths: 0 })
    })

    it('clamps playhead time below zero to timeline start', () => {
      const state = createTimelineState()
      const result = setCurrentTime(state, createTimePosition(0, 3, 0))
      expect(result.currentTime).toEqual({ bars: 1, beats: 0, sixteenths: 0 })
    })
  })

  describe('setBpm', () => {
    it('updates bpm', () => {
      const state = createTimelineState()
      const result = setBpm(state, 140)
      expect(result.bpm).toBe(140)
    })

    it('preserves fractional bpm values', () => {
      const state = createTimelineState()
      const result = setBpm(state, 120.5)
      expect(result.bpm).toBe(120.5)
    })

    it('clamps bpm to valid range', () => {
      const state = createTimelineState()
      expect(setBpm(state, 10).bpm).toBe(20)
      expect(setBpm(state, 400).bpm).toBe(300)
    })
  })

  describe('setTimeSignature', () => {
    it('updates the timeline time signature', () => {
      const state = createTimelineState()

      expect(setTimeSignature(state, [6, 8]).timeSignature).toEqual([6, 8])
    })

    it('sanitizes unsupported denominators', () => {
      const state = createTimelineState()

      expect(setTimeSignature(state, [0, 7]).timeSignature).toEqual([1, 4])
    })
  })
})
