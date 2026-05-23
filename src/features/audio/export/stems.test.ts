import { describe, expect, it } from 'vitest'
import { createMixerStateFromTracks, toggleChannelMute, toggleChannelSolo } from '../../mixer'
import { createMidiClip, createTimePosition, createTrack, createTimelineState } from '../../timeline/types'
import { createStemExportJobs, getActiveStemTracks, getStemFilename } from './stems'

const createStemTimeline = () => {
  const audioTrack = {
    ...createTrack('track-audio', 'Drums'),
    clips: [
      {
        id: 'audio-clip',
        name: 'Loop',
        startTime: createTimePosition(1, 0, 0),
        duration: createTimePosition(1, 0, 0),
        color: '#99c9ff',
        audioBufferId: 'audio-buffer',
      },
    ],
  }
  const midiTrack = {
    ...createTrack('track-midi', 'Lead', 'midi'),
    clips: [
      createMidiClip(
        'midi-clip',
        'MIDI Clip',
        createTimePosition(1, 0, 0),
        createTimePosition(1, 0, 0),
        '#dbb8ff',
        [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
      ),
    ],
  }

  return {
    ...createTimelineState(),
    tracks: [audioTrack, midiTrack],
  }
}

describe('stem export jobs', () => {
  it('creates isolated track render jobs for audio and MIDI tracks', () => {
    const timeline = createStemTimeline()
    const jobs = createStemExportJobs(timeline, 'Song')

    expect(jobs.map((job) => job.filename)).toEqual(['Song_Drums.wav', 'Song_Lead.wav'])
    expect(jobs[0].timeline.tracks.find((track) => track.id === 'track-audio')?.muted).toBe(false)
    expect(jobs[0].timeline.tracks.find((track) => track.id === 'track-midi')?.muted).toBe(true)
    expect(jobs[1].timeline.tracks.find((track) => track.id === 'track-midi')?.muted).toBe(false)
  })

  it('respects mixer mute and solo state when choosing stem tracks', () => {
    const timeline = createStemTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = toggleChannelMute(mixerState, 'track-audio')

    expect(getActiveStemTracks(timeline, mixerState).map((track) => track.id)).toEqual([
      'track-midi',
    ])

    mixerState = toggleChannelSolo(mixerState, 'track-audio')
    expect(getActiveStemTracks(timeline, mixerState)).toEqual([])

    mixerState = toggleChannelSolo(mixerState, 'track-midi')
    expect(getActiveStemTracks(timeline, mixerState).map((track) => track.id)).toEqual([
      'track-midi',
    ])
  })

  it('sanitizes project and track names for stem filenames', () => {
    expect(getStemFilename('My/Project', 'Lead:Vox')).toBe('My-Project_Lead-Vox.wav')
  })
})
