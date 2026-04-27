import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { AudioEngine } from './AudioEngine'

describe('AudioEngine', () => {
  let engine: AudioEngine
  let mockTransport: {
    bpm: { value: number }
    state: string
    position: string
    seconds: number
    start: ReturnType<typeof vi.fn>
    pause: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
  }

  beforeEach(() => {
    vi.clearAllMocks()
    engine = new AudioEngine({ bpm: 120 })
  })

  afterEach(() => {
    engine.dispose()
  })

  describe('initialization', () => {
    it('creates engine with default BPM', () => {
      expect(engine.getBpm()).toBe(120)
    })

    it('creates engine with custom BPM', () => {
      const customEngine = new AudioEngine({ bpm: 140 })
      expect(customEngine.getBpm()).toBe(140)
    })

    it('initializes audio context', async () => {
      await engine.initialize()
      const state = engine.getTransportState()
      expect(state.bpm).toBe(120)
    })
  })

  describe('BPM control', () => {
    it('sets valid BPM', async () => {
      await engine.initialize()
      engine.setBpm(100)
      expect(engine.getBpm()).toBe(100)
    })

    it('rejects BPM below minimum', async () => {
      await engine.initialize()
      expect(() => engine.setBpm(10)).toThrow('BPM must be between 20 and 300')
    })

    it('rejects BPM above maximum', async () => {
      await engine.initialize()
      expect(() => engine.setBpm(400)).toThrow('BPM must be between 20 and 300')
    })
  })

  describe('transport controls', () => {
    beforeEach(async () => {
      await engine.initialize()
    })

    it('plays', () => {
      engine.play()
      const state = engine.getTransportState()
      expect(state.isPlaying).toBe(true)
    })

    it('pauses', () => {
      engine.play()
      engine.pause()
      const state = engine.getTransportState()
      expect(state.isPlaying).toBe(false)
    })

    it('stops and resets position', () => {
      engine.play()
      engine.stop()
      const state = engine.getTransportState()
      expect(state.isPlaying).toBe(false)
      expect(state.position).toBe(0)
    })

    it('seeks to specific time', () => {
      engine.seekTo(5)
      expect(engine.getCurrentTime()).toBe(5)
    })

    it('rejects negative seek time', () => {
      expect(() => engine.seekTo(-1)).toThrow('Seek time must be non-negative')
    })
  })

  describe('scheduling', () => {
    beforeEach(async () => {
      await engine.initialize()
    })

    it('schedules a note event', () => {
      const id = engine.scheduleEvent({
        time: 1,
        type: 'note',
        payload: { frequency: 440, duration: '8n' },
      })

      expect(id).toBeDefined()
      expect(engine.getScheduledEvents()).toHaveLength(1)
    })

    it('schedules a control event', () => {
      const id = engine.scheduleEvent({
        time: 2,
        type: 'control',
        payload: { parameter: 'volume', value: 0.5 },
      })

      expect(id).toBeDefined()
      const events = engine.getScheduledEvents()
      expect(events).toHaveLength(1)
      expect(events[0].type).toBe('control')
    })

    it('schedules multiple events', () => {
      const notes = [
        { frequency: 261.63, duration: '8n' },
        { frequency: 293.66, duration: '8n' },
        { frequency: 329.63, duration: '8n' },
      ]

      notes.forEach((note, index) => {
        engine.scheduleEvent({
          time: index,
          type: 'note',
          payload: note,
        })
      })

      expect(engine.getScheduledEvents()).toHaveLength(3)
    })

    it('removes scheduled event', () => {
      const id = engine.scheduleEvent({
        time: 1,
        type: 'note',
        payload: { frequency: 440, duration: '8n' },
      })

      expect(engine.getScheduledEvents()).toHaveLength(1)

      const removed = engine.removeEvent(id)
      expect(removed).toBe(true)
      expect(engine.getScheduledEvents()).toHaveLength(0)
    })

    it('returns false when removing non-existent event', () => {
      const removed = engine.removeEvent('non-existent-id')
      expect(removed).toBe(false)
    })

    it('cancels all scheduled events', () => {
      engine.scheduleEvent({
        time: 1,
        type: 'note',
        payload: { frequency: 440, duration: '8n' },
      })
      engine.scheduleEvent({
        time: 2,
        type: 'note',
        payload: { frequency: 880, duration: '8n' },
      })

      expect(engine.getScheduledEvents()).toHaveLength(2)

      engine.cancelScheduledEvents()
      expect(engine.getScheduledEvents()).toHaveLength(0)
    })

    it('generates unique IDs for each event', () => {
      const id1 = engine.scheduleEvent({
        time: 1,
        type: 'note',
        payload: { frequency: 440, duration: '8n' },
      })
      const id2 = engine.scheduleEvent({
        time: 2,
        type: 'note',
        payload: { frequency: 880, duration: '8n' },
      })

      expect(id1).not.toBe(id2)
    })
  })
})