import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimelineState } from '../../timeline/types'
import type { RenderConfig } from './types'
import {
  createMixerStateFromTracks,
  setChannelOutput,
  setChannelPan,
  setChannelVolume,
  setInsertEffect,
  setInsertParams,
  setSendLevel,
  toggleChannelMute,
  toggleChannelSolo,
} from '../../mixer/operations'

const { encodeWAVMock } = vi.hoisted(() => ({
  encodeWAVMock: vi.fn(),
}))

vi.mock('./wav-encoder', () => ({
  encodeWAV: encodeWAVMock,
}))

import {
  OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE,
  OfflineRenderer,
  getOfflineRenderTailSeconds,
} from './OfflineRenderer'
import { DrumKitInstrument } from '../synth/DrumKitInstrument'
import { ElectricPianoInstrument } from '../instruments/ElectricPiano'
import { GrandPianoInstrument } from '../instruments/GrandPiano'
import { BassInstrument } from '../instruments/Bass'
import { OrganInstrument } from '../instruments/Organ'
import { StringsInstrument } from '../instruments/Strings'
import { LeadInstrument } from '../instruments/Lead'

const createTimeline = (): TimelineState => ({
  tracks: [],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
})

const createConfig = (overrides: Partial<RenderConfig> = {}): RenderConfig => ({
  sampleRate: 44100,
  startTime: 0,
  duration: 2,
  ...overrides,
})

describe('OfflineRenderer', () => {
  const renderedBuffer = {
    sampleRate: 44100,
    numberOfChannels: 2,
    length: 88200,
    duration: 2,
    getChannelData: () => new Float32Array(88200),
  } as unknown as AudioBuffer

  const wavBlob = new Blob(['wav'], { type: 'audio/wav' })

  const createdGainNodes: Array<{
    gain: {
      value: number
      cancelScheduledValues: ReturnType<typeof vi.fn>
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>
      setValueCurveAtTime: ReturnType<typeof vi.fn>
    }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdSourceNodes: Array<{
    buffer: AudioBuffer | null
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    onended: (() => void) | null
  }> = []
  const createdOscillators: Array<{
    type: OscillatorType
    frequency: {
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
      exponentialRampToValueAtTime: ReturnType<typeof vi.fn>
    }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    onended: (() => void) | null
  }> = []
  const createdCompressors: Array<{
    threshold: { value: number }
    ratio: { value: number }
    attack: { value: number }
    release: { value: number }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdFilters: Array<{
    type: BiquadFilterType
    frequency: {
      value: number
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
    }
    gain: {
      value: number
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
    }
    Q: { value: number }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdDelays: Array<{
    delayTime: {
      value: number
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
    }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdPanners: Array<{
    pan: {
      value: number
      setValueAtTime: ReturnType<typeof vi.fn>
      linearRampToValueAtTime: ReturnType<typeof vi.fn>
    }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdConvolvers: Array<{
    buffer: AudioBuffer | null
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const createdImpulseBuffers: Array<{
    sampleRate: number
    numberOfChannels: number
    length: number
    duration: number
    channels: Float32Array[]
    getChannelData: ReturnType<typeof vi.fn>
  }> = []

  const createGainMock = vi.fn(() => {
    const gainNode = {
      gain: {
        value: 0,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        setValueCurveAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdGainNodes.push(gainNode)
    return gainNode
  })
  const createBufferSourceMock = vi.fn(() => {
    const sourceNode = {
      buffer: null as AudioBuffer | null,
      playbackRate: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    }
    createdSourceNodes.push(sourceNode)
    return sourceNode
  })
  const createOscillatorMock = vi.fn(() => {
    const oscillator = {
      type: 'sine' as OscillatorType,
      frequency: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    }
    createdOscillators.push(oscillator)
    return oscillator
  })
  const createDynamicsCompressorMock = vi.fn(() => {
    const compressor = {
      threshold: { value: -24 },
      ratio: { value: 4 },
      attack: { value: 0.003 },
      release: { value: 0.25 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdCompressors.push(compressor)
    return compressor
  })
  const createBiquadFilterMock = vi.fn(() => {
    const filter = {
      type: 'lowpass' as BiquadFilterType,
      frequency: { value: 1200, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      Q: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdFilters.push(filter)
    return filter
  })
  const createDelayMock = vi.fn(() => {
    const delay = {
      delayTime: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdDelays.push(delay)
    return delay
  })
  const createStereoPannerMock = vi.fn(() => {
    const panner = {
      pan: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdPanners.push(panner)
    return panner
  })
  const createConvolverMock = vi.fn(() => {
    const convolver = {
      buffer: null as AudioBuffer | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
    }
    createdConvolvers.push(convolver)
    return convolver
  })
  const createBufferMock = vi.fn((channels: number, length: number, sampleRate: number) => {
    const impulse = {
      sampleRate,
      numberOfChannels: channels,
      length,
      duration: length / sampleRate,
      channels: Array.from({ length: channels }, () => new Float32Array(length)),
      getChannelData: vi.fn((channel: number) => impulse.channels[channel]),
    }
    createdImpulseBuffers.push(impulse)
    return impulse as unknown as AudioBuffer
  })
  const startRenderingMock = vi.fn(async () => renderedBuffer)
  const decodedAudioBuffer = {
    sampleRate: 44100,
    numberOfChannels: 1,
    length: 132300,
    duration: 3,
    getChannelData: () => new Float32Array(132300),
  } as unknown as AudioBuffer
  const decodeAudioDataMock = vi.fn(async () => decodedAudioBuffer)

  const offlineAudioContextCtor = vi.fn(() => ({
    destination: { id: 'dest' },
    currentTime: 0,
    sampleRate: 44100,
    decodeAudioData: decodeAudioDataMock,
    createGain: createGainMock,
    createBufferSource: createBufferSourceMock,
    createOscillator: createOscillatorMock,
    createDynamicsCompressor: createDynamicsCompressorMock,
    createBiquadFilter: createBiquadFilterMock,
    createDelay: createDelayMock,
    createStereoPanner: createStereoPannerMock,
    createConvolver: createConvolverMock,
    createBuffer: createBufferMock,
    startRendering: startRenderingMock,
  }))

  beforeEach(() => {
    vi.clearAllMocks()
    createdGainNodes.length = 0
    createdSourceNodes.length = 0
    createdOscillators.length = 0
    createdCompressors.length = 0
    createdFilters.length = 0
    createdDelays.length = 0
    createdPanners.length = 0
    createdConvolvers.length = 0
    createdImpulseBuffers.length = 0

    Object.defineProperty(globalThis, 'OfflineAudioContext', {
      writable: true,
      configurable: true,
      value: offlineAudioContextCtor,
    })

    encodeWAVMock.mockReturnValue(wavBlob)
    decodeAudioDataMock.mockResolvedValue(decodedAudioBuffer)
  })

  it('renders and returns the rendered buffer and encoded wav blob', async () => {
    const renderer = new OfflineRenderer()

    const result = await renderer.render(createTimeline(), new Map(), createConfig())

    expect(offlineAudioContextCtor).toHaveBeenCalledWith(2, 88200, 44100)
    expect(startRenderingMock).toHaveBeenCalledTimes(1)
    expect(encodeWAVMock).toHaveBeenCalledWith(renderedBuffer, createConfig())
    expect(result).toEqual({ audioBuffer: renderedBuffer, blob: wavBlob })
  })

  it('renders without referencing AudioContext when it is unavailable', async () => {
    Object.defineProperty(globalThis, 'AudioContext', {
      writable: true,
      configurable: true,
      value: undefined,
    })
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await expect(
      renderer.render(
        timeline,
        new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
        createConfig()
      )
    ).resolves.toEqual({ audioBuffer: renderedBuffer, blob: wavBlob })
    expect(decodeAudioDataMock).toHaveBeenCalledTimes(1)
  })

  it('fails gracefully when offline audio rendering is unavailable', async () => {
    Object.defineProperty(globalThis, 'OfflineAudioContext', {
      writable: true,
      configurable: true,
      value: undefined,
    })
    const renderer = new OfflineRenderer()

    await expect(renderer.render(createTimeline(), new Map(), createConfig())).rejects.toThrow(
      OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE
    )
    expect(offlineAudioContextCtor).not.toHaveBeenCalled()
  })

  it('reports expected phase progression with final completion', async () => {
    const renderer = new OfflineRenderer()
    const progressCalls: Array<{ phase: string; progress: number }> = []

    renderer.setProgressCallback((progress) => {
      progressCalls.push(progress)
    })

    await renderer.render(createTimeline(), new Map(), createConfig())

    expect(progressCalls).toEqual([
      { phase: 'loading', progress: 0 },
      { phase: 'loading', progress: 1 },
      { phase: 'rendering', progress: 0 },
      { phase: 'rendering', progress: 1 },
      { phase: 'encoding', progress: 0 },
      { phase: 'encoding', progress: 1 },
      { phase: 'complete', progress: 1 },
    ])
  })

  it('loads each used audio buffer id once and skips missing ids', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: -3,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
          {
            id: 'clip-b',
            name: 'B',
            startTime: { bars: 2, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
          {
            id: 'clip-c',
            name: 'C',
            startTime: { bars: 3, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-missing',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    const blobs = new Map<string, Blob>([['audio-a', new Blob(['a'])]])

    await renderer.render(timeline, blobs, createConfig())

    expect(decodeAudioDataMock).toHaveBeenCalledTimes(1)
  })

  it('schedules clips in seconds and applies track gain in linear scale', async () => {
    const renderer = new OfflineRenderer()

    const decodedBuffer = {
      sampleRate: 44100,
      numberOfChannels: 1,
      length: 1000,
      duration: 3,
      getChannelData: () => new Float32Array(1000),
    } as unknown as AudioBuffer

    decodeAudioDataMock.mockResolvedValue(decodedBuffer)

    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: -6,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 2, beats: 0, sixteenths: 0 },
            duration: { bars: 2, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ startTime: 0.5 })
    )

    expect(createBufferSourceMock).toHaveBeenCalledTimes(1)
    const clipGainNode = createdSourceNodes[0].connect.mock.calls[0][0]
    const trackInputNode = clipGainNode.connect.mock.calls[0][0]
    const trackGainNode = trackInputNode.connect.mock.calls[0][0]

    expect(trackGainNode.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 6)
    expect(createdSourceNodes[0].buffer).toBe(decodedBuffer)
    expect(createdSourceNodes[0].start).toHaveBeenCalledWith(1.5, 0, 2)
  })

  it('clips scheduled audio duration to the decoded buffer length', async () => {
    const renderer = new OfflineRenderer()

    decodeAudioDataMock.mockResolvedValue({
      sampleRate: 44100,
      numberOfChannels: 1,
      length: 44100,
      duration: 1,
      getChannelData: () => new Float32Array(44100),
    } as unknown as AudioBuffer)

    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 2, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ duration: 2 })
    )

    expect(createdSourceNodes[0].start).toHaveBeenCalledWith(0, 0, 1)
  })

  it('preserves timeline volume values that are already linear gain', async () => {
    const renderer = new OfflineRenderer()

    decodeAudioDataMock.mockResolvedValue(decodedAudioBuffer)

    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 0.5,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig()
    )

    expect(createdGainNodes.some((node) => node.gain.value === 0.5)).toBe(true)
  })

  it('applies clip gain and fade envelopes during offline rendering', async () => {
    const renderer = new OfflineRenderer()

    decodeAudioDataMock.mockResolvedValue({
      sampleRate: 44100,
      numberOfChannels: 1,
      length: 88200,
      duration: 2,
      getChannelData: () => new Float32Array(88200),
    } as unknown as AudioBuffer)

    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 4, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
            clipGain: 0.6,
            fadeInBeats: 1,
            fadeOutBeats: 1,
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ duration: 2 })
    )

    const clipGainNode = createdSourceNodes[0].connect.mock.calls[0][0]
    expect(clipGainNode.gain.setValueAtTime).toHaveBeenCalledWith(0, 0)
    expect(clipGainNode.gain.linearRampToValueAtTime).not.toHaveBeenCalled()
    expect(clipGainNode.gain.setValueCurveAtTime).toHaveBeenCalledWith(
      expect.any(Float32Array),
      0,
      2
    )
    const curve = clipGainNode.gain.setValueCurveAtTime.mock.calls[0][0] as Float32Array
    expect(curve[0]).toBeCloseTo(0)
    expect(curve[Math.floor(curve.length / 2)]).toBeCloseTo(0.6)
    expect(curve[curve.length - 1]).toBeCloseTo(0)
  })

  it('applies compressor and filter mixer inserts during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-1', 'compressor')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-1', {
      threshold: -18,
      ratio: 8,
      attack: 0.02,
      release: 0.6,
    })
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-2', 'filter')
    mixerState = setInsertParams(mixerState, 'track-1', 'track-1-insert-2', {
      filterType: 'bandpass',
      cutoff: 2400,
      resonance: 5,
    })

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ mixerState })
    )

    expect(createDynamicsCompressorMock).toHaveBeenCalledTimes(1)
    expect(createdCompressors[0]).toMatchObject({
      threshold: { value: -18 },
      ratio: { value: 8 },
      attack: { value: 0.02 },
      release: { value: 0.6 },
    })
    expect(createBiquadFilterMock).toHaveBeenCalledTimes(4)
    expect(createdFilters.find((filter) => filter.type === 'bandpass')).toMatchObject({
      type: 'bandpass',
      frequency: { value: 2400 },
      Q: { value: 5 },
    })
    expect(createdCompressors[0].connect).toHaveBeenCalledWith(
      createdFilters.find((filter) => filter.type === 'bandpass')
    )
  })

  it('renders EQ and insert parameter automation offline', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        automationLanes: [
          {
            id: 'eq-band:track-1:low',
            target: { type: 'eq-band', trackId: 'track-1', band: 'low' },
            points: [
              { id: 'eq-a', beat: 0, value: -6 },
              { id: 'eq-b', beat: 4, value: 3 },
            ],
          },
          {
            id: 'effect-param:track-1:track-1-insert-1:cutoff',
            target: {
              type: 'effect-param',
              trackId: 'track-1',
              effectId: 'track-1-insert-1',
              parameterId: 'cutoff',
            },
            points: [
              { id: 'cutoff-a', beat: 0, value: 800 },
              { id: 'cutoff-b', beat: 4, value: 3600 },
            ],
          },
        ],
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'track-1', 'track-1-insert-1', 'filter')

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ mixerState })
    )

    const lowShelf = createdFilters.find((filter) => filter.type === 'lowshelf')
    const insertFilter = createdFilters.find((filter) => filter.type === 'lowpass')

    expect(lowShelf?.gain.setValueAtTime).toHaveBeenCalledWith(-6, 0)
    expect(lowShelf?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(3, 2)
    expect(insertFilter?.frequency.setValueAtTime).toHaveBeenCalledWith(800, 0)
    expect(insertFilter?.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(3600, 2)
  })

  it('uses mixer mute and solo state when choosing offline tracks', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-a',
        name: 'A',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
      {
        id: 'track-b',
        name: 'B',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-b',
            name: 'B',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-b',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = toggleChannelSolo(mixerState, 'track-b')
    mixerState = toggleChannelMute(mixerState, 'track-a')

    await renderer.render(
      timeline,
      new Map<string, Blob>([
        ['audio-a', new Blob(['a'])],
        ['audio-b', new Blob(['b'])],
      ]),
      createConfig({ mixerState })
    )

    expect(createBufferSourceMock).toHaveBeenCalledTimes(1)
    expect(createdSourceNodes[0].start).toHaveBeenCalled()
  })

  it('applies folder mute to child tracks during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'folder-1',
        name: 'Drums',
        type: 'folder',
        volume: 1,
        pan: 0,
        muted: true,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
      {
        id: 'track-child',
        name: 'Kick',
        parentFolderId: 'folder-1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-child',
            name: 'Kick',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-child',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-child', new Blob(['a'])]]),
      createConfig({ mixerState: createMixerStateFromTracks(timeline.tracks) })
    )

    expect(createBufferSourceMock).not.toHaveBeenCalled()
  })

  it('applies mixer pan and pan automation in offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        automationLanes: [
          {
            id: 'track-pan:track-1',
            target: { type: 'track-pan', trackId: 'track-1' },
            points: [
              { id: 'pan-a', beat: 0, value: -0.5 },
              { id: 'pan-b', beat: 4, value: 0.75 },
            ],
          },
        ],
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]
    const mixerState = setChannelPan(createMixerStateFromTracks(timeline.tracks), 'track-1', 0.25)

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ mixerState })
    )

    expect(createdPanners[0].pan.value).toBe(0.25)
    expect(createdPanners[0].pan.setValueAtTime).toHaveBeenCalledWith(-0.5, 0)
    expect(createdPanners[0].pan.linearRampToValueAtTime).toHaveBeenCalledWith(0.75, 2)
  })

  it('builds offline sends, aux bus gain, routing, and master gain', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setChannelVolume(mixerState, 'master', -6)
    mixerState = setChannelVolume(mixerState, 'aux-reverb', -12)
    mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-reverb', 0.5)
    mixerState = setChannelOutput(mixerState, 'track-1', 'aux-reverb')

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig({ mixerState })
    )

    expect(createdGainNodes.some((node) => node.gain.value === 0.5)).toBe(true)
    const auxGain = createdGainNodes.find(
      (node) => Math.abs(node.gain.value - 10 ** (-12 / 20)) < 0.000001
    )
    const masterGain = createdGainNodes.find(
      (node) => Math.abs(node.gain.value - 10 ** (-6 / 20)) < 0.000001
    )
    expect(auxGain?.gain.value).toBeCloseTo(10 ** (-12 / 20), 6)
    expect(masterGain?.gain.value).toBeCloseTo(10 ** (-6 / 20), 6)
    expect(createdPanners[0].connect).toHaveBeenCalledWith(expect.any(Object))
  })

  it('applies master inserts during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'master', 'master-insert-1', 'filter')
    mixerState = setInsertParams(mixerState, 'master', 'master-insert-1', {
      filterType: 'highpass',
      cutoff: 120,
    })

    await renderer.render(timeline, new Map<string, Blob>(), createConfig({ mixerState }))

    expect(createdFilters.find((filter) => filter.type === 'highpass')).toMatchObject({
      frequency: { value: 120 },
    })
  })

  it('extends offline render length for delay tails', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'master', 'master-insert-1', 'delay')
    mixerState = setInsertParams(mixerState, 'master', 'master-insert-1', {
      delayTime: 0.25,
      feedback: 0.5,
      wet: 0.5,
    })

    await renderer.render(timeline, new Map<string, Blob>(), createConfig({ mixerState }))

    expect(getOfflineRenderTailSeconds(mixerState)).toBeCloseTo(2.5, 6)
    expect(offlineAudioContextCtor).toHaveBeenCalledWith(2, Math.ceil(4.5 * 44100), 44100)
  })

  it('extends offline render length for reverb decay and pre-delay tails', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'master', 'master-insert-1', 'reverb')
    mixerState = setInsertParams(mixerState, 'master', 'master-insert-1', {
      decay: 2,
      preDelay: 0.25,
      wet: 0.5,
    })

    await renderer.render(timeline, new Map<string, Blob>(), createConfig({ mixerState }))

    expect(getOfflineRenderTailSeconds(mixerState)).toBeCloseTo(2.25, 6)
    expect(offlineAudioContextCtor).toHaveBeenCalledWith(2, Math.ceil(4.25 * 44100), 44100)
    expect(createdConvolvers[0].buffer).toBe(createdImpulseBuffers[0])
    expect(createdImpulseBuffers[0].duration).toBeCloseTo(2, 6)
  })

  it('renders offline delay with feedback and dry/wet branches', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    let mixerState = createMixerStateFromTracks(timeline.tracks)
    mixerState = setInsertEffect(mixerState, 'master', 'master-insert-1', 'delay')
    mixerState = setInsertParams(mixerState, 'master', 'master-insert-1', {
      delayTime: 0.4,
      feedback: 0.6,
      wet: 0.25,
    })

    await renderer.render(timeline, new Map<string, Blob>(), createConfig({ mixerState }))

    expect(createdDelays[0].delayTime.value).toBe(0.4)
    expect(createdGainNodes.some((node) => node.gain.value === 0.6)).toBe(true)
    expect(createdGainNodes.some((node) => node.gain.value === 0.25)).toBe(true)
    expect(createdGainNodes.some((node) => node.gain.value === 0.75)).toBe(true)
  })

  it('schedules volume automation during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        automationLanes: [
          {
            id: 'track-volume:track-1',
            target: { type: 'track-volume', trackId: 'track-1' },
            points: [
              { id: 'point-a', beat: 0, value: 0.25 },
              { id: 'point-b', beat: 4, value: 0.75 },
            ],
          },
        ],
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig()
    )

    const automatedGain = createdGainNodes.find((node) =>
      node.gain.setValueAtTime.mock.calls.some((call) => call[0] === 0.25 && call[1] === 0)
    )
    expect(automatedGain?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.75, 2)
  })

  it('samples shaped volume automation during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-1',
        name: 'Track 1',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        automationLanes: [
          {
            id: 'track-volume:track-1',
            target: { type: 'track-volume', trackId: 'track-1' },
            points: [
              { id: 'point-a', beat: 0, value: 0, curveType: 'ease-in' },
              { id: 'point-b', beat: 4, value: 1 },
            ],
          },
        ],
        clips: [
          {
            id: 'clip-a',
            name: 'A',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig()
    )

    const automatedGain = createdGainNodes.find((node) =>
      node.gain.setValueAtTime.mock.calls.some((call) => call[0] === 0 && call[1] === 0)
    )
    const rampCalls = automatedGain?.gain.linearRampToValueAtTime.mock.calls ?? []

    expect(rampCalls.length).toBeGreaterThan(2)
    expect(rampCalls.some((call) => call[0] > 0 && call[0] < 1 && call[1] > 0 && call[1] < 2)).toBe(
      true
    )
  })

  it('does not schedule clips for muted tracks', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-muted',
        name: 'Muted',
        volume: 0,
        pan: 0,
        muted: true,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'clip-muted',
            name: 'Muted Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-muted',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-muted', new Blob(['x'])]]),
      createConfig()
    )

    expect(createBufferSourceMock).not.toHaveBeenCalled()
  })

  it('does not schedule hidden or muted source clips preserved by bounce workflows', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'track-bounce',
        name: 'Bounce Source',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'source-hidden',
            name: 'Source',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            hidden: true,
            muted: true,
            notes: [{ id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }],
          },
          {
            id: 'rendered',
            name: 'Rendered',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#f1be32',
            audioBufferId: 'audio-rendered',
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-rendered', new Blob(['x'])]]),
      createConfig()
    )

    expect(createdOscillators).toHaveLength(0)
    expect(createdSourceNodes).toHaveLength(1)
  })

  it('renders MIDI-only export through SimpleSynth and produces a non-silent buffer', async () => {
    const renderer = new OfflineRenderer()
    const nonSilentBuffer = {
      sampleRate: 44100,
      numberOfChannels: 2,
      length: 88200,
      duration: 2,
      getChannelData: () => Float32Array.from([0, 0.12, -0.08, 0]),
    } as unknown as AudioBuffer
    startRenderingMock.mockImplementationOnce(async () =>
      createdOscillators.length > 0 ? nonSilentBuffer : renderedBuffer
    )

    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'midi-track',
        name: 'MIDI Track',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'midi-clip',
            name: 'MIDI Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note-1',
                pitch: 60,
                startBeat: 1,
                durationBeats: 2,
                velocity: 100,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    const result = await renderer.render(timeline, new Map(), createConfig())

    expect(createOscillatorMock).toHaveBeenCalledTimes(1)
    expect(createdOscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(
      expect.any(Number),
      0.5
    )
    expect(createdOscillators[0].start).toHaveBeenCalledWith(0.5)
    expect(createdOscillators[0].stop).toHaveBeenCalledWith(expect.closeTo(1.7, 5))
    expect(
      Array.from(result.audioBuffer.getChannelData(0)).some((sample) => Math.abs(sample) > 0)
    ).toBe(true)
  })

  it('applies MIDI note probability deterministically during offline rendering', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'midi-track',
        name: 'MIDI Track',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'midi-clip',
            name: 'MIDI Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'muted-by-probability',
                pitch: 60,
                startBeat: 1,
                durationBeats: 1,
                velocity: 100,
                probability: 0,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(timeline, new Map(), createConfig())

    expect(createOscillatorMock).not.toHaveBeenCalled()
  })

  it('renders MIDI-only Drum Kit export through DrumKitInstrument', async () => {
    const triggerSpy = vi.spyOn(DrumKitInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'drum-track',
        name: 'Drums',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrument: { kind: 'drumKit', waveform: 'triangle', volume: 0.8 },
        clips: [
          {
            id: 'drum-clip',
            name: 'Drum Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'snare',
                pitch: 38,
                startBeat: 0,
                durationBeats: 0.25,
                velocity: 110,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(38, 0, 0.125, 110)
      expect(createBufferMock).toHaveBeenCalled()
      expect(createBufferSourceMock).toHaveBeenCalled()
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Electric Piano export through ElectricPianoInstrument', async () => {
    const triggerSpy = vi.spyOn(ElectricPianoInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'ep-track',
        name: 'Electric Piano',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'electric-piano',
        instrument: {
          kind: 'simple-synth',
          waveform: 'triangle',
          volume: 0.8,
          presetId: 'bright-ep',
        },
        clips: [
          {
            id: 'ep-clip',
            name: 'Electric Piano Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 64,
                startBeat: 0,
                durationBeats: 1,
                velocity: 96,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(64, 0, 0.5, 96)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Grand Piano export through GrandPianoInstrument', async () => {
    const triggerSpy = vi.spyOn(GrandPianoInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'piano-track',
        name: 'Grand Piano',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'grand-piano',
        instrument: {
          kind: 'simple-synth',
          waveform: 'triangle',
          volume: 0.8,
          presetId: 'concert-grand',
        },
        clips: [
          {
            id: 'piano-clip',
            name: 'Grand Piano Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 67,
                startBeat: 0,
                durationBeats: 1,
                velocity: 104,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(67, 0, 0.5, 104)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Bass export through BassInstrument', async () => {
    const triggerSpy = vi.spyOn(BassInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'bass-track',
        name: 'Bass',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'bass',
        instrument: {
          kind: 'simple-synth',
          waveform: 'triangle',
          volume: 0.8,
          presetId: 'picked-bass',
        },
        clips: [
          {
            id: 'bass-clip',
            name: 'Bass Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 40,
                startBeat: 0,
                durationBeats: 1,
                velocity: 112,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(40, 0, 0.5, 112)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Organ export through OrganInstrument', async () => {
    const triggerSpy = vi.spyOn(OrganInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'organ-track',
        name: 'Organ',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'organ',
        instrument: {
          kind: 'simple-synth',
          waveform: 'sine',
          volume: 0.8,
          presetId: 'full-drawbar',
        },
        clips: [
          {
            id: 'organ-clip',
            name: 'Organ Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 60,
                startBeat: 0,
                durationBeats: 1,
                velocity: 24,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(60, 0, 0.5, 24)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Strings export through StringsInstrument', async () => {
    const triggerSpy = vi.spyOn(StringsInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'strings-track',
        name: 'Strings',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'strings',
        instrument: {
          kind: 'simple-synth',
          waveform: 'sawtooth',
          volume: 0.8,
          presetId: 'studio-strings',
        },
        clips: [
          {
            id: 'strings-clip',
            name: 'Strings Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 55,
                startBeat: 0,
                durationBeats: 1,
                velocity: 88,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(55, 0, 0.5, 88)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('renders MIDI-only Lead export through LeadInstrument', async () => {
    const triggerSpy = vi.spyOn(LeadInstrument.prototype, 'triggerNote')
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.bpm = 120
    timeline.tracks = [
      {
        id: 'lead-track',
        name: 'Lead',
        type: 'midi',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        instrumentId: 'lead',
        instrument: {
          kind: 'simple-synth',
          waveform: 'sawtooth',
          volume: 0.8,
          presetId: 'saw-lead',
        },
        clips: [
          {
            id: 'lead-clip',
            name: 'Lead Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note',
                pitch: 72,
                startBeat: 0,
                durationBeats: 1,
                velocity: 100,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    try {
      await renderer.render(timeline, new Map(), createConfig())

      expect(triggerSpy).toHaveBeenCalledWith(72, 0, 0.5, 100)
      expect(createOscillatorMock).toHaveBeenCalled()
    } finally {
      triggerSpy.mockRestore()
    }
  })

  it('schedules both audio clips and MIDI notes in mixed exports', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'mixed-track',
        name: 'Mixed Track',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'audio-clip',
            name: 'Audio Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 1, sixteenths: 0 },
            color: '#99c9ff',
            audioBufferId: 'audio-a',
          },
          {
            id: 'midi-clip',
            name: 'MIDI Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note-1',
                pitch: 64,
                startBeat: 0,
                durationBeats: 1,
                velocity: 80,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(
      timeline,
      new Map<string, Blob>([['audio-a', new Blob(['a'])]]),
      createConfig()
    )

    expect(createBufferSourceMock).toHaveBeenCalledTimes(1)
    expect(createOscillatorMock).toHaveBeenCalledTimes(1)
  })

  it('does not render MIDI notes from muted tracks', async () => {
    const renderer = new OfflineRenderer()
    const timeline = createTimeline()
    timeline.tracks = [
      {
        id: 'muted-midi-track',
        name: 'Muted MIDI Track',
        volume: 1,
        pan: 0,
        muted: true,
        solo: false,
        isArmed: false,
        clips: [
          {
            id: 'midi-clip',
            name: 'MIDI Clip',
            startTime: { bars: 1, beats: 0, sixteenths: 0 },
            duration: { bars: 1, beats: 0, sixteenths: 0 },
            color: '#dbb8ff',
            type: 'midi',
            notes: [
              {
                id: 'note-1',
                pitch: 60,
                startBeat: 0,
                durationBeats: 1,
                velocity: 100,
              },
            ],
          },
        ],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ]

    await renderer.render(timeline, new Map(), createConfig())

    expect(createOscillatorMock).not.toHaveBeenCalled()
  })
})
