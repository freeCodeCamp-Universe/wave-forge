import { vi } from 'vitest'

if (!URL.createObjectURL) {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:mock-url'),
  })
}

if (!URL.revokeObjectURL) {
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  })
}

const mockTransport = {
  bpm: { value: 120 },
  state: 'stopped',
  position: '0:0:0',
  seconds: 0,
  loop: false,
  loopStart: 0,
  loopEnd: 0,
  start: vi.fn(),
  pause: vi.fn(),
  stop: vi.fn(),

  scheduleOnce: vi.fn((callback: (time: number) => void) => {
    callback(0)
    return 1
  }),
  clear: vi.fn(),
  cancel: vi.fn(),
}

const mockContext = {
  rawContext: {
    state: 'suspended',
    currentTime: 0,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createGain: vi.fn(() => ({
      gain: {
        value: 0,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createOscillator: vi.fn(() => ({
      type: 'sine',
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
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      playbackRate: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null,
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: {
        value: 350,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      Q: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    sampleRate: 44100,
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => ({
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: vi.fn(() => new Float32Array(length)),
    })),
    decodeAudioData: vi.fn().mockResolvedValue({ duration: 1 }),
  },
}

mockTransport.start = vi.fn().mockImplementation(() => {
  mockTransport.state = 'started'
})
mockTransport.pause = vi.fn().mockImplementation(() => {
  mockTransport.state = 'paused'
})
mockTransport.stop = vi.fn().mockImplementation(() => {
  mockTransport.state = 'stopped'
  mockTransport.seconds = 0
})

const mockStart = vi
  .fn()
  .mockResolvedValue(undefined)
  .mockImplementation(() => {
    mockContext.rawContext.state = 'running'
  })
const mockGetTransport = vi.fn(() => mockTransport)
const mockGetContext = vi.fn(() => mockContext)
const mockTime = vi.fn(() => ({ toSeconds: () => 0 }))
const mockFrequency = vi.fn(() => ({ toNote: () => 'C4' }))
const mockPolySynth = vi.fn(() => ({
  toDestination: vi.fn().mockReturnThis(),
  triggerAttackRelease: vi.fn(),
  releaseAll: vi.fn(),
  dispose: vi.fn(),
}))
const createSignalParam = (value: number) => {
  const param = {
    value,
    rampTo: vi.fn((nextValue: number) => {
      param.value = nextValue
    }),
  }

  return param
}

const mockGain = vi.fn((value = 1) => ({
  value,
  gain: createSignalParam(value),
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
const mockPanner = vi.fn((pan = 0) => ({
  pan: createSignalParam(pan),
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
const mockAnalyser = vi.fn(() => ({
  getValue: vi.fn(() => new Float32Array(256)),
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  toDestination: vi.fn().mockReturnThis(),
}))
const mockFilter = vi.fn((frequency = 350, type = 'lowpass') => ({
  frequency: { value: frequency },
  type,
  gain: { value: 0 },
  Q: { value: 1 },
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
const mockCompressor = vi.fn(
  (options?: { threshold?: number; ratio?: number; attack?: number; release?: number }) => ({
    threshold: { value: options?.threshold ?? -24 },
    ratio: { value: options?.ratio ?? 4 },
    attack: { value: options?.attack ?? 0.003 },
    release: { value: options?.release ?? 0.25 },
    dispose: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  })
)
const mockReverb = vi.fn(() => ({
  decay: 1.5,
  generate: vi.fn().mockResolvedValue(undefined),
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
const mockFeedbackDelay = vi.fn(() => ({
  delayTime: { value: 0.25 },
  feedback: { value: 0.3 },
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
const mockCrossFade = vi.fn(() => ({
  fade: { value: 0.5 },
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  to: vi.fn().mockReturnThis(),
}))
const mockToneAudioNode = vi.fn(() => ({
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  to: vi.fn().mockReturnThis(),
}))
const mockPlayer = vi.fn((options?: { url?: string }) => ({
  url: options?.url,
  toDestination: vi.fn().mockReturnThis(),
  load: vi.fn().mockResolvedValue(undefined),
  connect: vi.fn().mockReturnThis(),
  sync: vi.fn().mockReturnThis(),
  unsync: vi.fn().mockReturnThis(),
  start: vi.fn().mockReturnThis(),
  stop: vi.fn().mockReturnThis(),
  dispose: vi.fn(),
}))

vi.mock('tone', () => {
  return {
    __esModule: true,
    default: {
      start: mockStart,
      getTransport: mockGetTransport,
      getContext: mockGetContext,
      Time: mockTime,
      Frequency: mockFrequency,
      PolySynth: mockPolySynth,
      Player: mockPlayer,
      Gain: mockGain,
      Panner: mockPanner,
      Analyser: mockAnalyser,
      Filter: mockFilter,
      Compressor: mockCompressor,
      Reverb: mockReverb,
      FeedbackDelay: mockFeedbackDelay,
      CrossFade: mockCrossFade,
      Draw: { schedule: vi.fn() },
      Synth: vi.fn(),
      ToneAudioNode: mockToneAudioNode,
      get: vi.fn(),
    },
    start: mockStart,
    getTransport: mockGetTransport,
    getContext: mockGetContext,
    Time: mockTime,
    Frequency: mockFrequency,
    PolySynth: mockPolySynth,
    Player: mockPlayer,
    Gain: mockGain,
    Panner: mockPanner,
    Analyser: mockAnalyser,
    Filter: mockFilter,
    Compressor: mockCompressor,
    Reverb: mockReverb,
    FeedbackDelay: mockFeedbackDelay,
    CrossFade: mockCrossFade,
    Draw: { schedule: vi.fn() },
    Synth: vi.fn(),
    ToneAudioNode: mockToneAudioNode,
    get: vi.fn(),
  }
})
