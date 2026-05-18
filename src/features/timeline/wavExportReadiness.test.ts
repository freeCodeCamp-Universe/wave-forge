import { describe, expect, it } from 'vitest'
import { createClip, createMidiClip, createTimePosition, createTrack } from './types'
import type { TimelineState } from './types'
import {
  getWavExportReadiness,
  MIDI_ONLY_WAV_EXPORT_UNSUPPORTED,
  MIDI_WAV_EXPORT_WARNING,
} from './wavExportReadiness'

const createTimeline = (clips: TimelineState['tracks'][number]['clips']): TimelineState => ({
  tracks: [{ ...createTrack('track-1', 'Track 1'), clips }],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: createTimePosition(),
  loopEnabled: false,
  loopStart: createTimePosition(),
  loopEnd: createTimePosition(5),
})

const audioClip = createClip(
  'audio-clip',
  'Audio Clip',
  createTimePosition(),
  createTimePosition(1),
  '#99c9ff',
  'audio-buffer-1'
)

const midiClip = createMidiClip(
  'midi-clip',
  'MIDI Clip',
  createTimePosition(),
  createTimePosition(1),
  '#dbb8ff',
  [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }]
)

describe('getWavExportReadiness', () => {
  it('allows audio-only export without a MIDI warning', () => {
    expect(getWavExportReadiness(createTimeline([audioClip]))).toEqual({
      hasAudioClips: true,
      hasMidiClipsWithNotes: false,
      canExport: true,
      message: null,
    })
  })

  it('allows mixed audio and MIDI export with a MIDI warning', () => {
    expect(getWavExportReadiness(createTimeline([audioClip, midiClip]))).toEqual({
      hasAudioClips: true,
      hasMidiClipsWithNotes: true,
      canExport: true,
      message: MIDI_WAV_EXPORT_WARNING,
    })
  })

  it('blocks MIDI-only WAV export', () => {
    expect(getWavExportReadiness(createTimeline([midiClip]))).toEqual({
      hasAudioClips: false,
      hasMidiClipsWithNotes: true,
      canExport: false,
      message: MIDI_ONLY_WAV_EXPORT_UNSUPPORTED,
    })
  })
})
