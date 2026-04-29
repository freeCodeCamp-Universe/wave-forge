import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  StorageService,
  StorageError,
  createProject,
  createProjectListItem,
  DATABASE_NAME,
  STORES,
} from './index'

const createMockProject = () =>
  createProject('test-id', 'Test Project', { tracks: [], bpm: 120, timeSignature: [4, 4], currentTime: { bars: 1, beats: 0, sixteenths: 0 }, loopEnabled: false, loopStart: { bars: 1, beats: 0, sixteenths: 0 }, loopEnd: { bars: 5, beats: 0, sixteenths: 0 } })

describe('StorageService', () => {
  let service: StorageService

  beforeEach(() => {
    service = new StorageService()
  })

  afterEach(() => {
    service.close()
  })

  describe('StorageError', () => {
    it('creates error with message', () => {
      const error = new StorageError('Test error')
      expect(error.name).toBe('StorageError')
      expect(error.message).toBe('Test error')
    })

    it('captures cause', () => {
      const cause = new Error('Original')
      const error = new StorageError('Test error', cause)
      expect(error.cause).toBe(cause)
    })
  })

  describe('createProject', () => {
    it('creates project with id and name', () => {
      const project = createProject('id-1', 'My Project', {
        tracks: [],
        bpm: 120,
        timeSignature: [4, 4],
        currentTime: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnabled: false,
        loopStart: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
      })

      expect(project.id).toBe('id-1')
      expect(project.name).toBe('My Project')
      expect(project.createdAt).toBeDefined()
      expect(project.updatedAt).toBeDefined()
    })
  })

  describe('createProjectListItem', () => {
    it('creates list item with counts', () => {
      const project = createMockProject()
      const item = createProjectListItem(project)

      expect(item.id).toBe('test-id')
      expect(item.name).toBe('Test Project')
      expect(item.trackCount).toBe(0)
      expect(item.clipCount).toBe(0)
    })

    it('counts clips across tracks', () => {
      const project = createProject('id', 'Test', {
        tracks: [
          { id: 't1', name: 'Track 1', volume: 0, pan: 0, muted: false, solo: false, isArmed: false, clips: [{ id: 'c1', name: 'Clip 1', startTime: { bars: 1, beats: 0, sixteenths: 0 }, duration: { bars: 1, beats: 0, sixteenths: 0 }, color: '#fff' }], eqLow: 0, eqMid: 0, eqHigh: 0 },
          { id: 't2', name: 'Track 2', volume: 0, pan: 0, muted: false, solo: false, isArmed: false, clips: [{ id: 'c2', name: 'Clip 2', startTime: { bars: 2, beats: 0, sixteenths: 0 }, duration: { bars: 1, beats: 0, sixteenths: 0 }, color: '#fff' }], eqLow: 0, eqMid: 0, eqHigh: 0 },
        ],
        bpm: 120,
        timeSignature: [4, 4],
        currentTime: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnabled: false,
        loopStart: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
      })

      const item = createProjectListItem(project)
      expect(item.trackCount).toBe(2)
      expect(item.clipCount).toBe(2)
    })
  })

  describe('constants', () => {
    it('exports database name', () => {
      expect(DATABASE_NAME).toBe('waveforge-db')
    })

    it('exports store names', () => {
      expect(STORES.PROJECTS).toBe('projects')
      expect(STORES.AUDIO_BUFFERS).toBe('audioBuffers')
    })
  })

  describe('initialize', () => {
    it('throws when not initialized', async () => {
      await expect(service.saveProject(createMockProject())).rejects.toThrow(StorageError)
    })

    it('throws when not initialized for load', async () => {
      await expect(service.loadProject('test-id')).rejects.toThrow(StorageError)
    })
  })

  describe('close', () => {
    it('closes database without error when not open', () => {
      expect(() => service.close()).not.toThrow()
    })
  })
})