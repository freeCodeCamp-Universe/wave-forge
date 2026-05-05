import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimelineState } from '../../timeline/types'
import type { RenderConfig } from './types'

const { loadFromBlobMock, encodeWAVMock } = vi.hoisted(() => ({
  loadFromBlobMock: vi.fn(),
  encodeWAVMock: vi.fn(),
}))

vi.mock('./AudioBufferLoader', () => ({
  audioBufferLoader: {
    loadFromBlob: loadFromBlobMock,
  },
}))

vi.mock('./wav-encoder', () => ({
  encodeWAV: encodeWAVMock,
}))

import { OfflineRenderer } from './OfflineRenderer'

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

  const gainNode = {
    gain: { value: 0 },
    connect: vi.fn(),
  }

  const sourceNode = {
    buffer: null as AudioBuffer | null,
    connect: vi.fn(),
    start: vi.fn(),
  }

  const createGainMock = vi.fn(() => gainNode)
  const createBufferSourceMock = vi.fn(() => sourceNode)
  const startRenderingMock = vi.fn(async () => renderedBuffer)

  const offlineAudioContextCtor = vi.fn(() => ({
    destination: { id: 'dest' },
    createGain: createGainMock,
    createBufferSource: createBufferSourceMock,
    startRendering: startRenderingMock,
  }))

  beforeEach(() => {
    vi.clearAllMocks()

    Object.defineProperty(globalThis, 'OfflineAudioContext', {
      writable: true,
      configurable: true,
      value: offlineAudioContextCtor,
    })

    encodeWAVMock.mockReturnValue(wavBlob)
    loadFromBlobMock.mockResolvedValue({ id: 'decoded-buffer' })
  })

  it('renders and returns the rendered buffer and encoded wav blob', async () => {
    const renderer = new OfflineRenderer()

    const result = await renderer.render(createTimeline(), new Map(), createConfig())

    expect(offlineAudioContextCtor).toHaveBeenCalledWith(44100, 88200, 44100)
    expect(startRenderingMock).toHaveBeenCalledTimes(1)
    expect(encodeWAVMock).toHaveBeenCalledWith(renderedBuffer, createConfig())
    expect(result).toEqual({ audioBuffer: renderedBuffer, blob: wavBlob })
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

    expect(loadFromBlobMock).toHaveBeenCalledTimes(1)
    expect(loadFromBlobMock).toHaveBeenCalledWith('audio-a', expect.any(Blob))
  })

  it('schedules clips in seconds and applies track gain in linear scale', async () => {
    const renderer = new OfflineRenderer()

    const decodedBuffer = {
      sampleRate: 44100,
      numberOfChannels: 1,
      length: 1000,
      duration: 1,
      getChannelData: () => new Float32Array(1000),
    } as unknown as AudioBuffer

    loadFromBlobMock.mockResolvedValue(decodedBuffer)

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
      createConfig({ startTime: 0.5 })
    )

    expect(createGainMock).toHaveBeenCalledTimes(1)
    expect(gainNode.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 6)

    expect(createBufferSourceMock).toHaveBeenCalledTimes(1)
    expect(sourceNode.buffer).toBe(decodedBuffer)
    expect(sourceNode.start).toHaveBeenCalledWith(1.5, 0, 0)
  })

  it('preserves timeline volume values that are already linear gain', async () => {
    const renderer = new OfflineRenderer()

    loadFromBlobMock.mockResolvedValue({ id: 'decoded-buffer' })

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

    expect(gainNode.gain.value).toBe(0.5)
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

    expect(createGainMock).not.toHaveBeenCalled()
    expect(createBufferSourceMock).not.toHaveBeenCalled()
  })
})
