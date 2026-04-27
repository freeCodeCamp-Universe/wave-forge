import { vi } from 'vitest'

const mockTransport = {
  bpm: { value: 120 },
  state: 'stopped',
  position: '0:0:0',
  seconds: 0,
  start: vi.fn(),
  pause: vi.fn(),
  stop: vi.fn(),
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

const mockStart = vi.fn().mockResolvedValue(undefined).mockImplementation(() => {
  mockTransport.state = 'started'
})
const mockGetTransport = vi.fn(() => mockTransport)
const mockTime = vi.fn(() => ({ toSeconds: () => 0 }))
const mockFrequency = vi.fn(() => ({ toNote: () => 'C4' }))
const mockPolySynth = vi.fn(() => ({
  toDestination: vi.fn().mockReturnThis(),
  triggerAttackRelease: vi.fn(),
  releaseAll: vi.fn(),
  dispose: vi.fn(),
}))
const mockGain = vi.fn((value = 1) => ({
  value,
  gain: { value },
  dispose: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
}))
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

vi.mock('tone', () => {
  return {
    __esModule: true,
    default: {
      start: mockStart,
      getTransport: mockGetTransport,
      Time: mockTime,
      Frequency: mockFrequency,
      PolySynth: mockPolySynth,
      Gain: mockGain,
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
    Time: mockTime,
    Frequency: mockFrequency,
    PolySynth: mockPolySynth,
    Gain: mockGain,
    Reverb: mockReverb,
    FeedbackDelay: mockFeedbackDelay,
    CrossFade: mockCrossFade,
    Draw: { schedule: vi.fn() },
    Synth: vi.fn(),
    ToneAudioNode: mockToneAudioNode,
    get: vi.fn(),
  }
})