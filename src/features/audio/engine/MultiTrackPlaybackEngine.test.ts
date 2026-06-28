import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tone from 'tone'
import { MultiTrackPlaybackEngine } from './MultiTrackPlaybackEngine'
import type { TimelineState } from '../../timeline/types'
import {
  createClip,
  createMidiClip,
  createTimePosition,
  createTrack,
  createTimelineState,
} from '../../timeline/types'
import { createMixerStateFromTracks } from '../../mixer/operations'
import {
  setInsertEffect,
  setChannelPan,
  setChannelOutput,
  setChannelVolume,
  setMasterVolume,
  setSendMode,
  setSendLevel,
  setInsertParams,
  toggleChannelMute,
  toggleChannelSolo,
} from '../../mixer/operations'
import { setAutomationPoint } from '../../timeline/automation'
import { DrumKitInstrument, SimpleSynth, SamplerInstrument } from '../synth'
import { ElectricPianoInstrument } from '../instruments/ElectricPiano'
import { GrandPianoInstrument } from '../instruments/GrandPiano'
import { BassInstrument } from '../instruments/Bass'
import { OrganInstrument } from '../instruments/Organ'
import { LeadInstrument } from '../instruments/Lead'

const getToneGainMock = () =>
  Tone.Gain as unknown as {
    mock: {
      results: Array<{
        value: {
          gain: { value: number }
        }
      }>
    }
  }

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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
      })
    )
    const transport = Tone.getTransport() as unknown as {
      seconds: number
      state: string
      scheduleOnce: ReturnType<typeof vi.fn>
    }
    transport.seconds = 0
    transport.state = 'stopped'
    transport.scheduleOnce.mockImplementation(() => 1)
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

  it('applies clip gain above unity to scheduled audio clips', async () => {
    const timeline = createTimeline()
    timeline.tracks = [
      {
        ...timeline.tracks[0],
        clips: [{ ...timeline.tracks[0].clips[0], clipGain: 1.5 }],
      },
    ]
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks)
    const gainMock = getToneGainMock()
    const gainCountBeforeSchedule = gainMock.mock.results.length

    await engine.scheduleClips(timeline)

    const scheduledClipGain = gainMock.mock.results[gainCountBeforeSchedule].value
    expect(scheduledClipGain.gain.value).toBeCloseTo(1.5)

    engine.dispose()
  })

  it('applies clip gain below unity to scheduled audio clips', async () => {
    const timeline = createTimeline()
    timeline.tracks = [
      {
        ...timeline.tracks[0],
        clips: [{ ...timeline.tracks[0].clips[0], clipGain: 0.5 }],
      },
    ]
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks)
    const gainMock = getToneGainMock()
    const gainCountBeforeSchedule = gainMock.mock.results.length

    await engine.scheduleClips(timeline)

    const scheduledClipGain = gainMock.mock.results[gainCountBeforeSchedule].value
    expect(scheduledClipGain.gain.value).toBeCloseTo(0.5)

    engine.dispose()
  })

  it('keeps track gain and clip gain as separate multiplicative stages', async () => {
    const timeline = createTimeline()
    timeline.tracks = [
      {
        ...timeline.tracks[0],
        volume: 0.5,
        clips: [{ ...timeline.tracks[0].clips[0], clipGain: 1.5 }],
      },
    ]
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks)
    const trackChain = engine.getTrackChain('track-1')
    const gainMock = getToneGainMock()
    const gainCountBeforeSchedule = gainMock.mock.results.length

    await engine.scheduleClips(timeline)

    const scheduledClipGain = gainMock.mock.results[gainCountBeforeSchedule].value
    expect(trackChain?.gain.gain.value).toBeCloseTo(0.5)
    expect(scheduledClipGain.gain.value).toBeCloseTo(1.5)

    engine.dispose()
  })

  it('does not schedule audio clip gain for muted tracks', async () => {
    const timeline = createTimeline()
    timeline.tracks = [
      {
        ...timeline.tracks[0],
        muted: true,
        clips: [{ ...timeline.tracks[0].clips[0], clipGain: 1.5 }],
      },
    ]
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks)
    const gainMock = getToneGainMock()
    const gainCountBeforeSchedule = gainMock.mock.results.length

    await engine.scheduleClips(timeline)

    expect(engine.getLastScheduleStats().skippedClipCount).toBe(1)
    expect(gainMock.mock.results).toHaveLength(gainCountBeforeSchedule)

    engine.dispose()
  })

  it('auditions MIDI notes through the current SimpleSynth track instrument', async () => {
    const auditionSpy = vi.spyOn(SimpleSynth.prototype, 'auditionNote')
    const noteOnSpy = vi.spyOn(SimpleSynth.prototype, 'noteOn')
    const track = {
      ...createTrack('track-1', 'Keys', 'midi'),
      instrument: { waveform: 'square' as const, volume: 0.5 },
    }
    const timeline: TimelineState = { ...createTimelineState(), tracks: [track] }
    const mixerState = createMixerStateFromTracks(timeline.tracks)
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, mixerState)

      await expect(engine.auditionNote('track-1', 64, 90)).resolves.toBe(true)

      expect(auditionSpy).toHaveBeenCalledWith(64, 90, 0.75)
      expect(noteOnSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      auditionSpy.mockRestore()
      noteOnSpy.mockRestore()
    }
  })

  it('auditions MIDI notes through SamplerInstrument when a sample is assigned', async () => {
    const auditionSpy = vi.spyOn(SamplerInstrument.prototype, 'auditionNote')
    const noteOnSpy = vi.spyOn(SamplerInstrument.prototype, 'noteOn')
    const track = {
      ...createTrack('track-1', 'Sampler', 'midi'),
      instrument: {
        kind: 'sampler' as const,
        waveform: 'triangle' as const,
        volume: 0.8,
        sampleBufferId: 'sample-buffer',
        rootPitch: 60,
      },
    }
    const timeline: TimelineState = { ...createTimelineState(), tracks: [track] }
    const mixerState = createMixerStateFromTracks(timeline.tracks)
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, mixerState)

      await expect(engine.auditionNote('track-1', 67, 88)).resolves.toBe(true)

      expect(auditionSpy).toHaveBeenCalledWith(67, 88, 0.75)
      expect(noteOnSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      auditionSpy.mockRestore()
      noteOnSpy.mockRestore()
    }
  })

  it('auditions MIDI notes through DrumKitInstrument for Drum Kit tracks', async () => {
    const drumAuditionSpy = vi.spyOn(DrumKitInstrument.prototype, 'auditionNote')
    const synthAuditionSpy = vi.spyOn(SimpleSynth.prototype, 'auditionNote')
    const track = {
      ...createTrack('track-1', 'Drums', 'midi'),
      instrument: {
        kind: 'drumKit' as const,
        waveform: 'triangle' as const,
        volume: 0.8,
      },
    }
    const timeline: TimelineState = { ...createTimelineState(), tracks: [track] }
    const mixerState = createMixerStateFromTracks(timeline.tracks)
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, mixerState)

      await expect(engine.auditionNote('track-1', 36, 100)).resolves.toBe(true)

      expect(drumAuditionSpy).toHaveBeenCalledWith(36, 100, 0.75)
      expect(synthAuditionSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      drumAuditionSpy.mockRestore()
      synthAuditionSpy.mockRestore()
    }
  })

  it('does not audition muted MIDI tracks', async () => {
    const auditionSpy = vi.spyOn(SimpleSynth.prototype, 'auditionNote')
    const track = createTrack('track-1', 'Muted Keys', 'midi')
    const timeline: TimelineState = { ...createTimelineState(), tracks: [track] }
    const mixerState = toggleChannelMute(createMixerStateFromTracks(timeline.tracks), 'track-1')
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, mixerState)

      await expect(engine.auditionNote('track-1', 60, 100)).resolves.toBe(false)

      expect(auditionSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      auditionSpy.mockRestore()
    }
  })

  it('applies interpolated volume and pan automation to track playback', () => {
    let timeline = createTimeline()
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-a',
        beat: 0,
        value: 0.25,
      }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-b',
        beat: 4,
        value: 0.75,
      }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-pan', trackId: 'track-1' },
      {
        id: 'pan-a',
        beat: 0,
        value: -1,
      }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-pan', trackId: 'track-1' },
      {
        id: 'pan-b',
        beat: 4,
        value: 1,
      }
    )

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))
    engine.applyAutomation(timeline, 2)

    const track1 = engine.getTrackChain('track-1')
    expect(track1?.gain.gain.value).toBeCloseTo(0.5)
    expect(track1?.panner.pan.value).toBeCloseTo(0)

    engine.dispose()
  })

  it('applies shaped automation curves to live playback interpolation', () => {
    let timeline = createTimeline()
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-a',
        beat: 0,
        value: 0,
        curveType: 'ease-in',
      }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-b',
        beat: 4,
        value: 1,
      }
    )

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))
    engine.applyAutomation(timeline, 2)

    expect(engine.getTrackChain('track-1')?.gain.gain.value).toBeLessThan(0.5)

    engine.dispose()
  })

  it('applies EQ and insert parameter automation to live effects', () => {
    let timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-1', 'filter')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-1', {
      filterType: 'lowpass',
      cutoff: 1200,
      resonance: 1,
    })
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-2', 'compressor')

    timeline = setAutomationPoint(
      timeline,
      { type: 'eq-band', trackId: 'track-1', band: 'low' },
      { id: 'eq-a', beat: 0, value: -6 }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'eq-band', trackId: 'track-1', band: 'low' },
      { id: 'eq-b', beat: 4, value: 2 }
    )
    timeline = setAutomationPoint(
      timeline,
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'track-1-insert-1',
        parameterId: 'cutoff',
      },
      { id: 'cutoff-a', beat: 0, value: 800 }
    )
    timeline = setAutomationPoint(
      timeline,
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'track-1-insert-1',
        parameterId: 'cutoff',
      },
      { id: 'cutoff-b', beat: 4, value: 2400 }
    )
    timeline = setAutomationPoint(
      timeline,
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'track-1-insert-2',
        parameterId: 'threshold',
      },
      { id: 'threshold-a', beat: 0, value: -36 }
    )
    timeline = setAutomationPoint(
      timeline,
      {
        type: 'effect-param',
        trackId: 'track-1',
        effectId: 'track-1-insert-2',
        parameterId: 'threshold',
      },
      { id: 'threshold-b', beat: 4, value: -12 }
    )

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)
    engine.applyAutomation(timeline, 2)

    const effects = engine.getTrackChain('track-1')?.effectsChain.getEffects() ?? []
    expect(effects.find((effect) => effect.id === 'track-1-insert-1')?.params).toMatchObject({
      cutoff: 1600,
    })
    expect(effects.find((effect) => effect.id === 'track-1-insert-2')?.params).toMatchObject({
      threshold: -24,
    })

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
    const player = vi.mocked(Tone.Player).mock.results[0].value
    expect(player.unsync.mock.invocationCallOrder[0]).toBeLessThan(
      player.stop.mock.invocationCallOrder[0]
    )
    expect(player.stop).toHaveBeenCalledWith(0)
  })

  it('schedules tracks routed into a soloed submix bus', async () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setChannelOutput(mixerState, 'track-1', 'aux-reverb')
    mixerState = toggleChannelSolo(mixerState, 'aux-reverb')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    await engine.scheduleClips(timeline, mixerState)

    expect(vi.mocked(Tone.Player)).toHaveBeenCalledTimes(1)
    expect(engine.getActiveTrackNames(timeline)).toEqual(['Track 1'])

    engine.dispose()
  })

  it('schedules MIDI clips on Tone Transport without creating audio players', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'note-1',
          pitch: 69,
          startBeat: 0,
          durationBeats: 1,
          velocity: 0.8,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Track 1'),
          instrument: { waveform: 'square', volume: 0.35 },
          clips: [midiClip],
        },
      ],
    }

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(vi.mocked(Tone.Player)).not.toHaveBeenCalled()
    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
    expect(Tone.getContext().rawContext.createOscillator).not.toHaveBeenCalled()

    const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
    scheduledCallback(42)

    expect(Tone.getContext().rawContext.createOscillator).toHaveBeenCalledTimes(1)
    const rawContext = Tone.getContext().rawContext as unknown as {
      createOscillator: ReturnType<typeof vi.fn>
      createGain: ReturnType<typeof vi.fn>
    }
    expect(rawContext.createOscillator.mock.results[0].value.type).toBe('square')
    expect(rawContext.createOscillator.mock.results[0].value.start).toHaveBeenCalledWith(42)
    expect(rawContext.createOscillator.mock.results[0].value.stop).toHaveBeenCalledWith(42.7)
    expect(rawContext.createGain.mock.results[0].value.gain.value).toBe(0.35)

    engine.dispose()
  })

  it('randomly skips MIDI notes below their probability during live playback', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.75)
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'note-1',
          pitch: 69,
          startBeat: 0,
          durationBeats: 1,
          velocity: 100,
          probability: 50,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1', 'midi'), clips: [midiClip] }],
    }
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(Tone.getTransport().scheduleOnce).not.toHaveBeenCalled()

    randomSpy.mockRestore()
    engine.dispose()
  })

  it('schedules MIDI clips through SamplerInstrument when a sample is assigned', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'note-1',
          pitch: 72,
          startBeat: 0,
          durationBeats: 1,
          velocity: 100,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Track 1', 'midi'),
          instrument: {
            kind: 'sampler',
            waveform: 'triangle',
            volume: 0.5,
            rootPitch: 60,
            sampleBufferId: 'blob:sample-1',
            sampleAssetId: 'sample-1',
            sampleName: 'Kick.wav',
          },
          clips: [midiClip],
        },
      ],
    }

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(fetch).toHaveBeenCalledWith('blob:sample-1')
    expect(Tone.getContext().rawContext.decodeAudioData).toHaveBeenCalled()
    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)

    const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
    scheduledCallback(42)

    const rawContext = Tone.getContext().rawContext as unknown as {
      createBufferSource: ReturnType<typeof vi.fn>
      createGain: ReturnType<typeof vi.fn>
    }
    expect(rawContext.createBufferSource).toHaveBeenCalledTimes(1)
    expect(
      rawContext.createBufferSource.mock.results[0].value.playbackRate.setValueAtTime
    ).toHaveBeenCalledWith(2, 42)
    expect(rawContext.createBufferSource.mock.results[0].value.start).toHaveBeenCalledWith(42, 0, 1)
    expect(rawContext.createBufferSource.mock.results[0].value.stop).toHaveBeenCalledWith(42.53)
    expect(rawContext.createGain.mock.results[0].value.gain.value).toBe(0.5)

    engine.dispose()
  })

  it('schedules MIDI clips through DrumKitInstrument for Drum Kit tracks', async () => {
    const triggerSpy = vi.spyOn(DrumKitInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'drum-clip',
      'Drum Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'kick',
          pitch: 36,
          startBeat: 0,
          durationBeats: 0.25,
          velocity: 110,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Drums', 'midi'),
          instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(36, 42, 0.125, 110)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through ElectricPianoInstrument for Electric Piano tracks', async () => {
    const triggerSpy = vi.spyOn(ElectricPianoInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'ep-clip',
      'Electric Piano Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'chord-note',
          pitch: 64,
          startBeat: 0,
          durationBeats: 1,
          velocity: 96,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Electric Piano', 'midi'),
          instrumentId: 'electric-piano',
          instrument: {
            kind: 'simple-synth',
            waveform: 'triangle',
            volume: 0.8,
            presetId: 'soft-ep',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(64, 42, 0.5, 96)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through GrandPianoInstrument for Grand Piano tracks', async () => {
    const triggerSpy = vi.spyOn(GrandPianoInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'piano-clip',
      'Grand Piano Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'piano-note',
          pitch: 67,
          startBeat: 0,
          durationBeats: 1,
          velocity: 104,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Grand Piano', 'midi'),
          instrumentId: 'grand-piano',
          instrument: {
            kind: 'simple-synth',
            waveform: 'triangle',
            volume: 0.8,
            presetId: 'concert-grand',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(67, 42, 0.5, 104)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through BassInstrument for Bass tracks', async () => {
    const triggerSpy = vi.spyOn(BassInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'bass-clip',
      'Bass Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'bass-note',
          pitch: 40,
          startBeat: 0,
          durationBeats: 1,
          velocity: 112,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Bass', 'midi'),
          instrumentId: 'bass',
          instrument: {
            kind: 'simple-synth',
            waveform: 'triangle',
            volume: 0.8,
            presetId: 'finger-bass',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(40, 42, 0.5, 112)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through OrganInstrument for Organ tracks', async () => {
    const triggerSpy = vi.spyOn(OrganInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'organ-clip',
      'Organ Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'organ-note',
          pitch: 60,
          startBeat: 0,
          durationBeats: 1,
          velocity: 24,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Organ', 'midi'),
          instrumentId: 'organ',
          instrument: {
            kind: 'simple-synth',
            waveform: 'sine',
            volume: 0.8,
            presetId: 'classic-drawbar',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(60, 42, 0.5, 24)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through SimpleSynth for removed sampled string tracks', async () => {
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'violins-clip',
      'Violins Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'violins-note',
          pitch: 55,
          startBeat: 0,
          durationBeats: 1,
          velocity: 88,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Violins', 'midi'),
          instrumentId: 'sampled-violins',
          instrument: {
            kind: 'simple-synth',
            waveform: 'sawtooth',
            volume: 0.8,
            presetId: 'sonatina-sustain',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(synthTriggerSpy).toHaveBeenCalledWith(55, 42, 0.5, 88)
    } finally {
      engine.dispose()
      synthTriggerSpy.mockRestore()
    }
  })

  it('auditions removed sampled violin tracks through SimpleSynth', async () => {
    const synthAuditionSpy = vi.spyOn(SimpleSynth.prototype, 'auditionNote')
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Violins', 'midi'),
          instrumentId: 'sampled-violins',
          instrument: {
            kind: 'simple-synth',
            waveform: 'sawtooth',
            volume: 0.8,
            presetId: 'sonatina-sustain',
          },
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await expect(engine.auditionNote('track-1', 69, 100, 0.9)).resolves.toBe(true)

      expect(synthAuditionSpy).toHaveBeenCalledWith(69, 100, 0.9)
    } finally {
      engine.dispose()
      synthAuditionSpy.mockRestore()
    }
  })

  it('schedules MIDI clips through LeadInstrument for Lead tracks', async () => {
    const triggerSpy = vi.spyOn(LeadInstrument.prototype, 'triggerNote')
    const synthTriggerSpy = vi.spyOn(SimpleSynth.prototype, 'triggerNote')
    const midiClip = createMidiClip(
      'lead-clip',
      'Lead Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'lead-note',
          pitch: 72,
          startBeat: 0,
          durationBeats: 1,
          velocity: 100,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        {
          ...createTrack('track-1', 'Lead', 'midi'),
          instrumentId: 'lead',
          instrument: {
            kind: 'simple-synth',
            waveform: 'sawtooth',
            volume: 0.8,
            presetId: 'classic-lead',
          },
          clips: [midiClip],
        },
      ],
    }
    const engine = new MultiTrackPlaybackEngine()

    try {
      engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

      await engine.scheduleClips(timeline)

      expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)
      const scheduledCallback = vi.mocked(Tone.getTransport().scheduleOnce).mock.calls[0][0]
      scheduledCallback(42)

      expect(triggerSpy).toHaveBeenCalledWith(72, 42, 0.5, 100)
      expect(synthTriggerSpy).not.toHaveBeenCalled()
    } finally {
      engine.dispose()
      triggerSpy.mockRestore()
      synthTriggerSpy.mockRestore()
    }
  })

  it('schedules MIDI clips starting later at their absolute transport time', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(2, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'note-1',
          pitch: 69,
          startBeat: 2,
          durationBeats: 1,
          velocity: 0.8,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 3)

    engine.dispose()
  })

  it('skips MIDI notes before a non-zero playhead', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'past',
          pitch: 60,
          startBeat: 1,
          durationBeats: 1,
          velocity: 0.8,
        },
        {
          id: 'future',
          pitch: 64,
          startBeat: 3,
          durationBeats: 1,
          velocity: 0.8,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }
    const transport = Tone.getTransport() as unknown as { seconds: number }
    transport.seconds = 1

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledTimes(1)
    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 1.5)

    engine.dispose()
  })

  it('can schedule MIDI clips from an explicit playhead during loop rescheduling', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'loop-start',
          pitch: 60,
          startBeat: 0,
          durationBeats: 1,
          velocity: 0.8,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }
    const transport = Tone.getTransport() as unknown as { seconds: number }
    transport.seconds = 2

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline, undefined, { playheadSeconds: 0 })

    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledTimes(1)
    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledWith(expect.any(Function), 0)

    engine.dispose()
  })

  it('starts overlapping audio clips at the correct offset for a non-zero playhead', async () => {
    const timeline = createTimeline()
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline, undefined, { playheadSeconds: 0.25 })

    const player = vi.mocked(Tone.Player).mock.results[0].value
    expect(player.start).toHaveBeenCalledWith(0.25, 0.25, 0.25)
    expect(engine.getLastScheduleStats()).toMatchObject({
      audioClipCount: 2,
      midiNoteCount: 0,
      skippedClipCount: 0,
    })

    engine.dispose()
  })

  it('clips scheduled audio duration to the active loop end', async () => {
    const timeline = {
      ...createTimeline(),
      loopEnabled: true,
      loopStart: createTimePosition(1, 0, 0),
      loopEnd: createTimePosition(1, 2, 0),
    }
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline, undefined, { playheadSeconds: 0, loopEndSeconds: 1 })

    const player = vi.mocked(Tone.Player).mock.results[0].value
    expect(player.start).toHaveBeenCalledWith(0, 0, 0.5)

    engine.dispose()
  })

  it('does nothing for MIDI clips without notes', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      []
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(Tone.getTransport().scheduleOnce).not.toHaveBeenCalled()
    expect(Tone.getContext().rawContext.createOscillator).not.toHaveBeenCalled()

    engine.dispose()
  })

  it('does not schedule muted MIDI tracks', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [{ id: 'note-1', pitch: 69, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }
    const mixerState = toggleChannelMute(createMixerStateFromTracks(timeline.tracks), 'track-1')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    await engine.scheduleClips(timeline, mixerState)

    expect(Tone.getTransport().scheduleOnce).not.toHaveBeenCalled()
    expect(Tone.getContext().rawContext.createOscillator).not.toHaveBeenCalled()

    engine.dispose()
  })

  it('does not schedule non-soloed MIDI tracks when another track is soloed', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [{ id: 'note-1', pitch: 69, startBeat: 0, durationBeats: 1, velocity: 0.8 }]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [
        { ...createTrack('track-1', 'MIDI Track'), clips: [midiClip] },
        { ...createTrack('track-2', 'Solo Track'), clips: [] },
      ],
    }
    const mixerState = toggleChannelSolo(createMixerStateFromTracks(timeline.tracks), 'track-2')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    await engine.scheduleClips(timeline, mixerState)

    expect(Tone.getTransport().scheduleOnce).not.toHaveBeenCalled()

    engine.dispose()
  })

  it('clears scheduled MIDI events on stop', async () => {
    const midiClip = createMidiClip(
      'midi-clip',
      'MIDI Clip',
      createTimePosition(1, 0, 0),
      createTimePosition(1, 0, 0),
      '#dbb8ff',
      [
        {
          id: 'note-1',
          pitch: 69,
          startBeat: 0,
          durationBeats: 1,
          velocity: 0.8,
        },
      ]
    )
    const timeline: TimelineState = {
      ...createTimelineState(),
      tracks: [{ ...createTrack('track-1', 'Track 1'), clips: [midiClip] }],
    }

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)
    engine.stop()

    expect(Tone.getTransport().clear).toHaveBeenCalledWith(1)

    engine.dispose()
  })

  it('schedules automation points on the Tone transport and clears them on stop', () => {
    let timeline = createTimeline()
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-a',
        beat: 1,
        value: 0.25,
      }
    )
    timeline = setAutomationPoint(
      timeline,
      { type: 'track-volume', trackId: 'track-1' },
      {
        id: 'volume-b',
        beat: 2,
        value: 0.75,
      }
    )

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    const scheduledCount = engine.scheduleAutomation(timeline, { playheadSeconds: 0 })

    expect(scheduledCount).toBe(2)
    expect(Tone.getTransport().scheduleOnce).toHaveBeenNthCalledWith(1, expect.any(Function), 0.5)
    expect(Tone.getTransport().scheduleOnce).toHaveBeenNthCalledWith(2, expect.any(Function), 1)

    engine.stop()

    expect(Tone.getTransport().clear).toHaveBeenCalledWith(1)
    expect(engine.getLastScheduleStats().automationEventCount).toBe(2)

    engine.dispose()
  })

  it('stress schedules many MIDI clips without creating audio players', async () => {
    const midiTracks = Array.from({ length: 20 }, (_, trackIndex) => ({
      ...createTrack(`midi-track-${trackIndex}`, `MIDI Track ${trackIndex}`, 'midi'),
      clips: Array.from({ length: 10 }, (_, clipIndex) =>
        createMidiClip(
          `midi-${trackIndex}-${clipIndex}`,
          `MIDI ${trackIndex}-${clipIndex}`,
          createTimePosition(1, clipIndex % 4, 0),
          createTimePosition(1, 0, 0),
          '#dbb8ff',
          Array.from({ length: 8 }, (_, noteIndex) => ({
            id: `note-${trackIndex}-${clipIndex}-${noteIndex}`,
            pitch: 48 + (noteIndex % 24),
            startBeat: noteIndex * 0.25,
            durationBeats: 0.25,
            velocity: 0.7,
          }))
        )
      ),
    }))
    const timeline: TimelineState = { ...createTimelineState(), tracks: midiTracks }
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledTimes(1600)
    expect(vi.mocked(Tone.Player)).not.toHaveBeenCalled()
    expect(engine.getLastScheduleStats().midiNoteCount).toBe(1600)

    engine.dispose()
  })

  it('stress schedules many audio clips with bounded load accounting', async () => {
    const audioTracks = Array.from({ length: 10 }, (_, trackIndex) => ({
      ...createTrack(`audio-track-${trackIndex}`, `Audio Track ${trackIndex}`, 'audio'),
      clips: Array.from({ length: 20 }, (_, clipIndex) =>
        createClip(
          `audio-${trackIndex}-${clipIndex}`,
          `Audio ${trackIndex}-${clipIndex}`,
          createTimePosition(1, clipIndex % 4, 0),
          createTimePosition(1, 1, 0),
          '#99c9ff',
          `audio-buffer-${trackIndex}-${clipIndex}`
        )
      ),
    }))
    const timeline: TimelineState = { ...createTimelineState(), tracks: audioTracks }
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    await engine.scheduleClips(timeline)

    expect(vi.mocked(Tone.Player)).toHaveBeenCalledTimes(200)
    expect(engine.getLastScheduleStats()).toMatchObject({
      audioClipCount: 200,
      loadPromiseCount: 200,
    })

    engine.dispose()
  })

  it('stress schedules many automation points within the active playback window', () => {
    let timeline = createTimeline()
    for (let index = 0; index < 500; index++) {
      timeline = setAutomationPoint(
        timeline,
        { type: 'track-volume', trackId: 'track-1' },
        {
          id: `volume-${index}`,
          beat: index * 0.25,
          value: (index % 100) / 100,
        }
      )
    }
    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, createMixerStateFromTracks(timeline.tracks))

    const scheduledCount = engine.scheduleAutomation(timeline, { playheadSeconds: 0 })

    expect(scheduledCount).toBe(500)
    expect(Tone.getTransport().scheduleOnce).toHaveBeenCalledTimes(500)
    expect(engine.getLastScheduleStats().automationEventCount).toBe(500)

    engine.dispose()
  })

  it('syncs enabled mixer inserts into effects chains in slot order', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-1', 'gain')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-1', { gain: 0.65 })
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-2', 'compressor')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-2', {
      threshold: -18,
      ratio: 8,
    })
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-3', 'filter')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-3', {
      filterType: 'highpass',
      cutoff: 440,
      resonance: 2,
    })
    mixerState = toggleChannelMute(mixerState, 'track-2')
    mixerState = toggleChannelSolo(mixerState, 'track-2')

    const disabledInsert = mixerState.trackChannels[0].inserts[2].id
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
    ).toEqual(['gain', 'compressor'])
    expect(engine.getTrackChain('track-1')?.effectsChain.getEffects()[0].params).toMatchObject({
      gain: 0.65,
    })
    expect(engine.getTrackChain('track-1')?.effectsChain.getEffects()[1].params).toMatchObject({
      threshold: -18,
      ratio: 8,
    })
    const gainEffect = engine.getTrackChain('track-1')?.effectsChain.getEffects()[0]
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-1', { gain: 0.3 })
    engine.updateMixerState(mixerState)
    expect(engine.getTrackChain('track-1')?.effectsChain.getEffects()[0]).toBe(gainEffect)
    expect(engine.getTrackChain('track-1')?.effectsChain.getEffects()[0].params).toMatchObject({
      gain: 0.3,
    })

    mixerState = {
      ...mixerState,
      trackChannels: mixerState.trackChannels.map((channel) =>
        channel.id === 'track-1'
          ? {
              ...channel,
              inserts: channel.inserts.map((insert) =>
                insert.id === disabledInsert ? { ...insert, enabled: true } : insert
              ),
            }
          : channel
      ),
    }
    engine.updateMixerState(mixerState)
    const updatedTrackEffects = engine.getTrackChain('track-1')?.effectsChain.getEffects() ?? []
    expect(updatedTrackEffects.map((effect) => effect.type)).toEqual([
      'gain',
      'compressor',
      'filter',
    ])
    expect(updatedTrackEffects[0].params).toMatchObject({ gain: 0.3 })
    expect(updatedTrackEffects[1].params).toMatchObject({ threshold: -18, ratio: 8 })
    expect(updatedTrackEffects[2].params).toMatchObject({
      filterType: 'highpass',
      cutoff: 440,
      resonance: 2,
    })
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

  it('updates track output routing in the playback graph', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setChannelOutput(mixerState, 'track-1', 'aux-reverb')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    const track = engine.getTrackChain('track-1')
    const auxBus = engine.getAuxBusChain('aux-reverb')
    expect(track?.output.connect).toHaveBeenLastCalledWith(auxBus?.input)

    mixerState = setChannelOutput(mixerState, 'track-1', 'master')
    engine.updateMixerState(mixerState)

    expect(track?.output.connect).toHaveBeenLastCalledWith(
      engine.getMasterEffectsChain()?.inputNode
    )

    engine.dispose()
  })

  it('connects pre-fader and post-fader sends from the correct source nodes', () => {
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-reverb', 0.75)
    mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-delay', 0.4)
    mixerState = setSendMode(mixerState, 'track-1', 'track-1-send-aux-reverb', 'pre')

    const engine = new MultiTrackPlaybackEngine()
    engine.initializeTracks(timeline.tracks, mixerState)

    const track = engine.getTrackChain('track-1')
    const preSend = track?.sendGains.get('track-1-send-aux-reverb')
    const postSend = track?.sendGains.get('track-1-send-aux-delay')

    expect(track?.input.connect).toHaveBeenCalledWith(preSend)
    expect(track?.panner.connect).toHaveBeenCalledWith(postSend)

    mixerState = setSendMode(mixerState, 'track-1', 'track-1-send-aux-reverb', 'post')
    engine.updateMixerState(mixerState)
    const movedSend = track?.sendGains.get('track-1-send-aux-reverb')
    expect(track?.panner.connect).toHaveBeenCalledWith(movedSend)

    engine.dispose()
  })
})
