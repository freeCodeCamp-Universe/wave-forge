import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import {
  StorageService,
  StorageError,
  createProject,
  createProjectListItem,
  DATABASE_NAME,
  getProjectJsonFilename,
  normalizeProject,
  serializeProjectToJson,
  STORES,
} from './index'
import { PROJECT_SCHEMA_VERSION } from '../project'
import {
  createMixerStateFromTracks,
  setChannelOutput,
  setChannelVolume,
  setSendLevel,
  toggleChannelSolo,
} from '../mixer/operations'
import { createDrumTrack } from '../timeline/types'
import type { TimelineState } from '../timeline/types'

const createMockTimeline = (trackIds: string[] = []): TimelineState => ({
  tracks: trackIds.map((id) => ({
    id,
    name: id,
    volume: 1,
    pan: 0,
    muted: false,
    solo: false,
    isArmed: false,
    clips: [],
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
  })),
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
})

const createMockProject = () => createProject('test-id', 'Test Project', createMockTimeline())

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
      expect(project.metadata).toMatchObject({
        schemaVersion: PROJECT_SCHEMA_VERSION,
        revision: 0,
        author: '',
        notes: '',
        genre: '',
        bpm: 120,
        timeSignature: [4, 4],
      })
      expect(project.metadata.createdDate).toBeDefined()
      expect(project.metadata.lastModified).toBeDefined()
      expect(project.mixerState).toBeDefined()
      expect(project.operationLog).toEqual({
        baseRevision: 0,
        operations: [],
      })
      expect(project.createdAt).toBeDefined()
      expect(project.updatedAt).toBeDefined()
    })

    it('preserves drum track instrument through project normalization', () => {
      const drumTrack = createDrumTrack('track-drums', 'Drums')
      const project = createProject('id-drums', 'Drum Project', {
        tracks: [drumTrack],
        bpm: 120,
        timeSignature: [4, 4],
        currentTime: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnabled: false,
        loopStart: { bars: 1, beats: 0, sixteenths: 0 },
        loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
      })

      expect(project.timeline.tracks[0]).toEqual(
        expect.objectContaining({
          type: 'midi',
          instrumentId: 'drum-kit',
          instrument: expect.objectContaining({ kind: 'drumKit' }),
        })
      )
      expect(project.timeline.tracks[0]).not.toHaveProperty('pianoRollEditorMode')
    })
  })

  describe('normalizeProject', () => {
    it('replaces saved sampled Violins tracks with Simple Synth', () => {
      const project = normalizeProject({
        id: 'strings-id',
        name: 'Strings Project',
        createdAt: 1,
        updatedAt: 2,
        timeline: {
          ...createMockTimeline(),
          tracks: [
            {
              id: 'track-violins',
              name: 'Violins',
              type: 'midi',
              volume: 1,
              pan: 0,
              muted: false,
              solo: false,
              isArmed: false,
              clips: [],
              eqLow: 0,
              eqMid: 0,
              eqHigh: 0,
              instrumentId: 'sampled-violins',
              instrument: {
                kind: 'simple-synth',
                waveform: 'sawtooth',
                volume: 0.8,
                presetId: 'sonatina-sustain',
              },
            },
          ],
        },
      })

      expect(project.timeline.tracks[0]).toEqual(
        expect.objectContaining({
          instrumentId: 'simple-synth',
          instrument: expect.objectContaining({
            kind: 'simple-synth',
            waveform: 'triangle',
            volume: 0.8,
          }),
        })
      )
      expect(project.timeline.tracks[0].instrument).not.toHaveProperty('presetId')
      expect(project.metadata.sampledStringsReplaced).toBe(true)
    })

    it('replaces saved String Ensemble tracks with Simple Synth', () => {
      const project = normalizeProject({
        id: 'ensemble-id',
        name: 'Ensemble Project',
        createdAt: 1,
        updatedAt: 2,
        timeline: {
          ...createMockTimeline(),
          tracks: [
            {
              id: 'track-ensemble',
              name: 'String Ensemble',
              type: 'midi',
              volume: 1,
              pan: 0,
              muted: false,
              solo: false,
              isArmed: false,
              clips: [],
              eqLow: 0,
              eqMid: 0,
              eqHigh: 0,
              instrumentId: 'string-ensemble',
              instrument: {
                kind: 'simple-synth',
                waveform: 'sawtooth',
                volume: 0.8,
                presetId: 'sonatina-sustain',
              },
            },
          ],
        },
      })

      expect(project.timeline.tracks[0]).toEqual(
        expect.objectContaining({
          instrumentId: 'simple-synth',
          instrument: expect.objectContaining({
            kind: 'simple-synth',
            waveform: 'triangle',
            volume: 0.8,
          }),
        })
      )
      expect(project.timeline.tracks[0].instrument).not.toHaveProperty('presetId')
      expect(project.metadata.sampledStringsReplaced).toBe(true)
    })

    it('adds default mixer state for old projects without mixer data', () => {
      const timeline = createMockTimeline(['track-1'])
      const project = normalizeProject({
        id: 'old-id',
        name: 'Old Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.mixerState.trackChannels).toHaveLength(1)
      expect(project.mixerState.trackChannels[0].trackId).toBe('track-1')
      expect(
        project.mixerState.trackChannels[0].sends.map((send) => send.destinationChannelId)
      ).toEqual(['aux-reverb', 'aux-delay'])
      expect(project.mixerState.auxBusChannels.map((channel) => channel.name)).toEqual([
        'Reverb',
        'Delay',
      ])
      expect(project.metadata.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
      expect(project.metadata.migratedFromVersion).toBe(1)
      expect(project.operationLog.operations).toEqual([])
    })

    it('does not persist transient timeline time selections', () => {
      const timeline = {
        ...createMockTimeline(['track-1']),
        timeSelection: {
          start: { bars: 2, beats: 0, sixteenths: 0 },
          end: { bars: 3, beats: 0, sixteenths: 0 },
        },
      }

      const project = normalizeProject({
        id: 'selection-id',
        name: 'Selection Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.timeSelection).toBeNull()
    })

    it('preserves operation log metadata when normalizing newer projects', () => {
      const timeline = createMockTimeline(['track-1'])
      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        metadata: {
          schemaVersion: PROJECT_SCHEMA_VERSION,
          revision: 3,
          lastOperationId: 'op-1',
        },
        timeline,
        mixerState: createMixerStateFromTracks(timeline.tracks),
        operationLog: {
          baseRevision: 2,
          operations: [
            {
              id: 'op-1',
              scope: 'mixer',
              type: 'mixer.channel-volume.set',
              createdAt: 10,
              channelId: 'track-1',
              volumeDb: -6,
            },
          ],
        },
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.metadata.revision).toBe(3)
      expect(project.metadata.lastOperationId).toBe('op-1')
      expect(project.operationLog.baseRevision).toBe(2)
      expect(project.operationLog.operations).toEqual([
        expect.objectContaining({
          id: 'op-1',
          type: 'mixer.channel-volume.set',
          volumeDb: -6,
        }),
      ])
    })

    it('reconciles track changes while preserving matching mixer settings', () => {
      const savedTimeline = createMockTimeline(['track-1', 'track-removed'])
      let mixerState = createMixerStateFromTracks(savedTimeline.tracks)
      mixerState = setChannelVolume(mixerState, 'track-1', -12)
      mixerState = setSendLevel(mixerState, 'track-1', 'track-1-send-aux-reverb', 0.5)

      const loadedTimeline = createMockTimeline(['track-1', 'track-added'])
      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline: loadedTimeline,
        mixerState,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.mixerState.trackChannels.map((channel) => channel.trackId)).toEqual([
        'track-1',
        'track-added',
      ])
      expect(project.mixerState.trackChannels[0].volumeDb).toBe(-12)
      expect(project.mixerState.trackChannels[0].sends[0].level).toBe(0.5)
      expect(project.mixerState.trackChannels[1].volumeDb).toBe(0)
    })

    it('preserves submix routing and bus solo state through normalization', () => {
      const timeline = createMockTimeline(['kick', 'snare'])
      let mixerState = createMixerStateFromTracks(timeline.tracks)
      mixerState = setChannelOutput(mixerState, 'kick', 'aux-reverb')
      mixerState = toggleChannelSolo(mixerState, 'aux-reverb')

      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline,
        mixerState,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(
        project.mixerState.trackChannels.find((channel) => channel.id === 'kick')
      ).toMatchObject({
        outputChannelId: 'aux-reverb',
      })
      expect(
        project.mixerState.auxBusChannels.find((channel) => channel.id === 'aux-reverb')
      ).toMatchObject({
        soloed: true,
      })
    })

    it('preserves reordered track order when normalizing saved projects', () => {
      const timeline = createMockTimeline(['track-3', 'track-1', 'track-2'])
      const mixerState = createMixerStateFromTracks([...timeline.tracks.slice().reverse()])

      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline,
        mixerState,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.tracks.map((track) => track.id)).toEqual([
        'track-3',
        'track-1',
        'track-2',
      ])
      expect(project.mixerState.trackChannels.map((channel) => channel.trackId)).toEqual([
        'track-3',
        'track-1',
        'track-2',
      ])
    })

    it('preserves timeline markers when normalizing saved projects', () => {
      const timeline = {
        ...createMockTimeline(['track-1']),
        markers: [
          {
            id: 'marker-1',
            name: 'Verse',
            time: { bars: 2, beats: 0, sixteenths: 0 },
            color: '#acd157',
          },
        ],
      }

      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.markers).toEqual([
        {
          id: 'marker-1',
          name: 'Verse',
          time: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#acd157',
        },
      ])
    })

    it('normalizes empty marker names when loading saved projects', () => {
      const timeline = {
        ...createMockTimeline(['track-1']),
        markers: [
          {
            id: 'marker-1',
            name: '   ',
            time: { bars: 2, beats: 0, sixteenths: 0 },
            color: '#acd157',
          },
        ],
      }

      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.markers?.[0].name).toBe('Marker 1')
    })

    it('preserves exact free marker beat positions when normalizing saved projects', () => {
      const timeline = {
        ...createMockTimeline(['track-1']),
        markers: [
          {
            id: 'marker-1',
            name: 'Cue',
            time: { bars: 1, beats: 1, sixteenths: 0 },
            beat: 1.33,
            color: '#acd157',
          },
        ],
      }

      const project = normalizeProject({
        id: 'id',
        name: 'Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.markers?.[0].beat).toBe(1.33)
    })

    it('migrates old clips without a type to audio clips', () => {
      const timeline = createMockTimeline(['track-1'])
      timeline.tracks[0].clips = [
        {
          id: 'legacy-clip',
          name: 'Legacy Audio',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 1, beats: 0, sixteenths: 0 },
          color: '#99c9ff',
          audioBufferId: 'audio-buffer-1',
          waveformData: [0.1, -0.2],
        },
      ]

      const project = normalizeProject({
        id: 'legacy-id',
        name: 'Legacy Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.tracks[0].clips[0]).toEqual(
        expect.objectContaining({
          id: 'legacy-clip',
          type: 'audio',
          audioBufferId: 'audio-buffer-1',
          waveformData: [0.1, -0.2],
        })
      )
    })

    it('preserves MIDI clip notes when normalizing loaded projects', () => {
      const timeline = createMockTimeline(['track-1'])
      timeline.tracks[0].clips = [
        {
          id: 'midi-clip',
          name: 'MIDI Clip',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#dbb8ff',
          type: 'midi',
          notes: [
            {
              id: 'note-1',
              pitch: 60,
              startBeat: 0,
              durationBeats: 1,
              velocity: 0.8,
            },
          ],
        },
      ]

      const project = normalizeProject({
        id: 'midi-id',
        name: 'MIDI Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.tracks[0].clips[0]).toEqual(
        expect.objectContaining({
          type: 'midi',
          notes: [
            {
              id: 'note-1',
              pitch: 60,
              startBeat: 0,
              durationBeats: 1,
              velocity: 0.8,
              probability: 100,
            },
          ],
        })
      )
    })

    it('normalizes MIDI note probability values', () => {
      const timeline = createMockTimeline(['track-1'])
      timeline.tracks[0].clips = [
        {
          id: 'midi-clip',
          name: 'MIDI Clip',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#dbb8ff',
          type: 'midi',
          notes: [
            {
              id: 'note-1',
              pitch: 60,
              startBeat: 0,
              durationBeats: 1,
              velocity: 100,
              probability: 125,
            },
            {
              id: 'note-2',
              pitch: 64,
              startBeat: 1,
              durationBeats: 1,
              velocity: 100,
              probability: -5,
            },
          ],
        },
      ]

      const project = normalizeProject({
        id: 'midi-id',
        name: 'MIDI Project',
        timeline,
        createdAt: 1,
        updatedAt: 2,
      })

      expect(project.timeline.tracks[0].clips[0].notes?.map((note) => note.probability)).toEqual([
        100, 0,
      ])
    })

    it('preserves MIDI clips through a JSON save/load round trip', () => {
      const timeline = createMockTimeline(['track-1'])
      timeline.tracks[0].clips = [
        {
          id: 'midi-clip',
          name: 'MIDI Clip',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 2, beats: 0, sixteenths: 0 },
          color: '#dbb8ff',
          type: 'midi',
          notes: [
            {
              id: 'note-1',
              pitch: 72,
              startBeat: 2,
              durationBeats: 1.5,
              velocity: 0.65,
              probability: 100,
            },
          ],
        },
      ]

      const savedProject = createProject('midi-id', 'MIDI Project', timeline)
      const loadedProject = normalizeProject(JSON.parse(JSON.stringify(savedProject)))

      expect(loadedProject.timeline.tracks[0].clips[0]).toEqual(
        expect.objectContaining({
          id: 'midi-clip',
          name: 'MIDI Clip',
          type: 'midi',
          notes: [
            {
              id: 'note-1',
              pitch: 72,
              startBeat: 2,
              durationBeats: 1.5,
              velocity: 0.65,
              probability: 100,
            },
          ],
        })
      )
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
      expect(item.durationSeconds).toBe(0)
    })

    it('counts clips across tracks and reports project duration', () => {
      const project = createProject('id', 'Test', {
        tracks: [
          {
            id: 't1',
            name: 'Track 1',
            volume: 0,
            pan: 0,
            muted: false,
            solo: false,
            isArmed: false,
            clips: [
              {
                id: 'c1',
                name: 'Clip 1',
                startTime: { bars: 1, beats: 0, sixteenths: 0 },
                duration: { bars: 1, beats: 0, sixteenths: 0 },
                color: '#fff',
              },
            ],
            eqLow: 0,
            eqMid: 0,
            eqHigh: 0,
          },
          {
            id: 't2',
            name: 'Track 2',
            volume: 0,
            pan: 0,
            muted: false,
            solo: false,
            isArmed: false,
            clips: [
              {
                id: 'c2',
                name: 'Clip 2',
                startTime: { bars: 2, beats: 0, sixteenths: 0 },
                duration: { bars: 1, beats: 0, sixteenths: 0 },
                color: '#fff',
              },
            ],
            eqLow: 0,
            eqMid: 0,
            eqHigh: 0,
          },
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
      expect(item.durationSeconds).toBe(2)
    })
  })

  describe('project JSON helpers', () => {
    it('serializes project JSON for reusable file export flows', () => {
      const project = createMockProject()

      expect(JSON.parse(serializeProjectToJson(project))).toEqual(normalizeProject(project))
    })

    it('preserves fractional BPM values in project JSON exports', () => {
      const baseProject = createMockProject()
      const project = {
        ...baseProject,
        timeline: {
          ...baseProject.timeline,
          bpm: 120.5,
        },
      }

      expect(JSON.parse(serializeProjectToJson(project)).timeline.bpm).toBe(120.5)
    })

    it('serializes projects deterministically regardless of object insertion order', () => {
      const timeline = createMockTimeline(['track-1'])
      const projectA = normalizeProject({
        id: 'deterministic',
        name: 'Deterministic Project',
        timeline,
        mixerState: createMixerStateFromTracks(timeline.tracks),
        operationLog: {
          operations: [
            {
              volumeDb: -3,
              channelId: 'track-1',
              createdAt: 1,
              type: 'mixer.channel-volume.set',
              scope: 'mixer',
              id: 'op-1',
            },
          ],
          baseRevision: 0,
        },
        metadata: {
          revision: 1,
          lastOperationId: 'op-1',
          schemaVersion: PROJECT_SCHEMA_VERSION,
        },
        createdAt: 1,
        updatedAt: 2,
      })
      const projectB = normalizeProject({
        updatedAt: 2,
        createdAt: 1,
        metadata: {
          schemaVersion: PROJECT_SCHEMA_VERSION,
          lastOperationId: 'op-1',
          revision: 1,
        },
        operationLog: {
          baseRevision: 0,
          operations: [
            {
              id: 'op-1',
              scope: 'mixer',
              type: 'mixer.channel-volume.set',
              createdAt: 1,
              channelId: 'track-1',
              volumeDb: -3,
            },
          ],
        },
        mixerState: createMixerStateFromTracks(timeline.tracks),
        timeline,
        name: 'Deterministic Project',
        id: 'deterministic',
      })

      expect(serializeProjectToJson(projectA)).toBe(serializeProjectToJson(projectB))
    })

    it('includes project schema metadata in exported JSON', () => {
      const parsed = JSON.parse(serializeProjectToJson(createMockProject()))

      expect(parsed.metadata.schemaVersion).toBe(PROJECT_SCHEMA_VERSION)
      expect(parsed.metadata.revision).toBe(0)
      expect(parsed.operationLog).toEqual({
        baseRevision: 0,
        operations: [],
      })
    })

    it('creates safe project JSON filenames', () => {
      expect(getProjectJsonFilename('My Project!')).toBe('my-project.waveforge.json')
      expect(getProjectJsonFilename('   ')).toBe('untitled-project.waveforge.json')
    })
  })

  describe('constants', () => {
    it('exports database name', () => {
      expect(DATABASE_NAME).toBe('waveforge-db')
    })

    it('exports store names', () => {
      expect(STORES.PROJECTS).toBe('projects')
      expect(STORES.AUDIO_BUFFERS).toBe('audioBuffers')
      expect(STORES.RECOVERY_SNAPSHOTS).toBe('recoverySnapshots')
    })
  })

  describe('initialize', () => {
    it('throws when not initialized', async () => {
      await expect(service.saveProject(createMockProject())).rejects.toThrow(StorageError)
    })

    it('throws when not initialized for load', async () => {
      await expect(service.loadProject('test-id')).rejects.toThrow(StorageError)
    })

    it('throws when not initialized for recovery snapshots', async () => {
      await expect(
        service.saveRecoverySnapshot({
          id: 'recovery:test-id',
          projectId: 'test-id',
          project: createMockProject(),
          createdAt: 1,
          updatedAt: 2,
        })
      ).rejects.toThrow(StorageError)
    })
  })

  describe('recovery snapshots', () => {
    it('saves recovery snapshots separately from normal projects', async () => {
      const request: Partial<IDBRequest> = {}
      const put = vi.fn(() => request)
      const transaction = {
        objectStore: vi.fn(() => ({ put })),
      }

      ;(service as unknown as { db: IDBDatabase }).db = {
        transaction: vi.fn(() => transaction),
        close: vi.fn(),
      } as unknown as IDBDatabase

      const snapshot = {
        id: 'recovery:test-id',
        projectId: 'test-id',
        project: createMockProject(),
        createdAt: 1,
        updatedAt: 2,
      }
      const saving = service.saveRecoverySnapshot(snapshot)
      request.onsuccess?.call(request as IDBRequest, {} as Event)

      await saving

      expect((service as unknown as { db: IDBDatabase }).db.transaction).toHaveBeenCalledWith(
        [STORES.RECOVERY_SNAPSHOTS],
        'readwrite'
      )
      expect(put).toHaveBeenCalledWith(expect.objectContaining({ id: 'recovery:test-id' }))
    })

    it('lists recovery snapshots newest first', async () => {
      const request: Partial<IDBRequest> = {
        result: [
          {
            id: 'recovery:old',
            projectId: 'old',
            project: createProject('old', 'Old', createMockTimeline()),
            createdAt: 1,
            updatedAt: 10,
          },
          {
            id: 'recovery:new',
            projectId: 'new',
            project: createProject('new', 'New', createMockTimeline()),
            createdAt: 1,
            updatedAt: 20,
          },
        ],
      }
      const getAll = vi.fn(() => request)
      const transaction = {
        objectStore: vi.fn(() => ({ getAll })),
      }

      ;(service as unknown as { db: IDBDatabase }).db = {
        transaction: vi.fn(() => transaction),
        close: vi.fn(),
      } as unknown as IDBDatabase

      const listing = service.listRecoverySnapshots()
      request.onsuccess?.call(request as IDBRequest, {} as Event)

      await expect(listing).resolves.toEqual([
        expect.objectContaining({ id: 'recovery:new' }),
        expect.objectContaining({ id: 'recovery:old' }),
      ])
    })

    it('cleans up stale and excess recovery snapshots', async () => {
      const deleteSnapshot = vi.fn()
      const transaction = {
        objectStore: vi.fn(() => ({ delete: deleteSnapshot })),
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        error: null,
      }
      vi.spyOn(service, 'listRecoverySnapshots').mockResolvedValue([
        {
          id: 'recovery:keep',
          projectId: 'keep',
          project: createProject('keep', 'Keep', createMockTimeline()),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: 'recovery:old',
          projectId: 'old',
          project: createProject('old', 'Old', createMockTimeline()),
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'recovery:extra',
          projectId: 'extra',
          project: createProject('extra', 'Extra', createMockTimeline()),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ])
      ;(service as unknown as { db: IDBDatabase }).db = {
        transaction: vi.fn(() => transaction),
        close: vi.fn(),
      } as unknown as IDBDatabase

      const cleanup = service.cleanupRecoverySnapshots({ maxAgeMs: 100, maxSnapshots: 2 })
      await Promise.resolve()
      transaction.oncomplete?.()

      await cleanup

      expect(deleteSnapshot).toHaveBeenCalledWith('recovery:old')
      expect(deleteSnapshot).toHaveBeenCalledWith('recovery:extra')
      expect(deleteSnapshot).not.toHaveBeenCalledWith('recovery:keep')
    })
  })

  describe('deleteProject', () => {
    it('deletes associated audio buffers through the projectId index', async () => {
      const deleteProjectRequest: Partial<IDBRequest> = {}
      const getAllKeysRequest: Partial<IDBRequest> = {}
      const projectDelete = vi.fn(() => deleteProjectRequest)
      const audioDelete = vi.fn()
      const getAllKeys = vi.fn(() => getAllKeysRequest)
      const transaction = {
        objectStore: vi.fn((storeName: string) => {
          if (storeName === STORES.PROJECTS) {
            return { delete: projectDelete }
          }
          return {
            index: vi.fn(() => ({ getAllKeys })),
            delete: audioDelete,
          }
        }),
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        error: null,
      }

      ;(service as unknown as { db: IDBDatabase }).db = {
        transaction: vi.fn(() => transaction),
        close: vi.fn(),
      } as unknown as IDBDatabase

      const deletion = service.deleteProject('project-1')

      Object.assign(getAllKeysRequest, { result: ['audio-1', 'audio-2'] })
      getAllKeysRequest.onsuccess?.call(getAllKeysRequest as IDBRequest, {} as Event)
      transaction.oncomplete?.()

      await deletion

      expect(getAllKeys).toHaveBeenCalledWith('project-1')
      expect(audioDelete).toHaveBeenCalledWith('audio-1')
      expect(audioDelete).toHaveBeenCalledWith('audio-2')
    })
  })

  describe('deleteAudioBuffers', () => {
    it('deletes each requested audio buffer id', async () => {
      const audioDelete = vi.fn()
      const transaction = {
        objectStore: vi.fn(() => ({ delete: audioDelete })),
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        error: null,
      }

      ;(service as unknown as { db: IDBDatabase }).db = {
        transaction: vi.fn(() => transaction),
        close: vi.fn(),
      } as unknown as IDBDatabase

      const deletion = service.deleteAudioBuffers(['asset-1', 'asset-2'])
      transaction.oncomplete?.()

      await deletion

      expect(transaction.objectStore).toHaveBeenCalledWith(STORES.AUDIO_BUFFERS)
      expect(audioDelete).toHaveBeenCalledWith('asset-1')
      expect(audioDelete).toHaveBeenCalledWith('asset-2')
    })
  })

  describe('close', () => {
    it('closes database without error when not open', () => {
      expect(() => service.close()).not.toThrow()
    })
  })
})
