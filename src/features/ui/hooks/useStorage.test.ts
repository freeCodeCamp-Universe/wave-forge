import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StorageService } from '../../storage/storage'
import { createMixerStateFromTracks } from '../../mixer'
import { createEmptyProjectOperationLog, createProjectMetadata } from '../../project'
import type { Project } from '../../storage/types'
import type { TimelineState } from '../../timeline/types'
import {
  markMissingAudioAssetReferences,
  parseProjectJson,
  parsePortableProjectBundle,
  restoreProjectAudioAssets,
  restorePortableProjectBundle,
  useStorage,
  createPortableProjectBundle,
  downloadProjectJson,
} from './useStorage'

const createAudioTimeline = (audioBufferId = 'blob:recording-1'): TimelineState => ({
  tracks: [
    {
      id: 'track-1',
      name: 'Track 1',
      type: 'audio',
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      isArmed: false,
      clips: [
        {
          id: 'clip-1',
          name: 'Recording',
          type: 'audio',
          startTime: { bars: 1, beats: 0, sixteenths: 0 },
          duration: { bars: 1, beats: 1, sixteenths: 0 },
          color: '#ffadad',
          audioBufferId,
          audioAssetId: 'asset-1',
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

const createProject = (timeline = createAudioTimeline('asset-1')): Project => ({
  id: 'project-1',
  name: 'Recorded Project',
  metadata: createProjectMetadata(),
  timeline,
  mixerState: createMixerStateFromTracks(timeline.tracks),
  operationLog: createEmptyProjectOperationLog(),
  createdAt: 1,
  updatedAt: 2,
})

const createSamplerTimeline = (sampleBufferId = 'blob:sample-1'): TimelineState => ({
  ...createAudioTimeline(undefined),
  tracks: [
    {
      ...createAudioTimeline(undefined).tracks[0],
      id: 'track-midi',
      name: 'Sampler Track',
      type: 'midi',
      instrument: {
        kind: 'sampler',
        waveform: 'triangle',
        volume: 0.8,
        rootPitch: 60,
        sampleBufferId,
        sampleAssetId: 'sample-asset-1',
        sampleName: 'Sample.wav',
      },
      clips: [],
    },
  ],
})

const readBlobText = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })

describe('parseProjectJson', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('throws a clear error for invalid JSON', () => {
    expect(() => parseProjectJson('{')).toThrow(
      'Failed to parse project file. Make sure it is a valid WaveForge JSON file.'
    )
  })

  it('throws a clear error for invalid project shape', () => {
    expect(() => parseProjectJson(JSON.stringify({ name: 'No Timeline' }))).toThrow(
      'Invalid project file: missing timeline data.'
    )
  })

  it('marks JSON audio asset references as missing because JSON does not include blobs', () => {
    const parsed = parseProjectJson(JSON.stringify(createProject()))
    const clip = parsed.timeline.tracks[0].clips[0]

    expect(clip.audioAssetId).toBe('asset-1')
    expect(clip.audioBufferId).toBeUndefined()
    expect(clip.audioMissing).toBe(true)
  })
})

describe('audio asset persistence helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('restores saved audio buffers as playable object URLs after reload', async () => {
    const blob = new Blob(['recorded audio'], { type: 'audio/webm' })
    const createObjectURL = vi.fn(() => 'blob:restored-recording')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })

    const restored = await restoreProjectAudioAssets(
      {
        loadProjectAudioBuffers: vi.fn().mockResolvedValue([
          {
            id: 'asset-1',
            projectId: 'project-1',
            blob,
            duration: 0,
            sampleRate: 0,
            createdAt: 1,
          },
        ]),
      },
      createProject()
    )

    const clip = restored.timeline.tracks[0].clips[0]
    expect(createObjectURL).toHaveBeenCalledWith(blob)
    expect(clip.audioBufferId).toBe('blob:restored-recording')
    expect(clip.audioAssetId).toBe('asset-1')
    expect(clip.audioMissing).toBe(false)
  })

  it('marks clips clearly when an IndexedDB audio buffer is missing', async () => {
    const restored = await restoreProjectAudioAssets(
      {
        loadProjectAudioBuffers: vi.fn().mockResolvedValue([]),
      },
      createProject()
    )

    const clip = restored.timeline.tracks[0].clips[0]
    expect(clip.audioBufferId).toBeUndefined()
    expect(clip.audioAssetId).toBe('asset-1')
    expect(clip.audioMissing).toBe(true)
  })

  it('marks imported projects with audio references as missing', () => {
    const marked = markMissingAudioAssetReferences(createProject())
    const clip = marked.timeline.tracks[0].clips[0]

    expect(clip.audioBufferId).toBeUndefined()
    expect(clip.audioMissing).toBe(true)
  })

  it('restores sampler instrument samples as playable object URLs', async () => {
    const blob = new Blob(['sample audio'], { type: 'audio/wav' })
    const createObjectURL = vi.fn(() => 'blob:restored-sample')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })

    const restored = await restoreProjectAudioAssets(
      {
        loadProjectAudioBuffers: vi.fn().mockResolvedValue([
          {
            id: 'sample-asset-1',
            projectId: 'project-1',
            blob,
            duration: 0,
            sampleRate: 0,
            createdAt: 1,
          },
        ]),
      },
      createProject(createSamplerTimeline('sample-asset-1'))
    )

    const instrument = restored.timeline.tracks[0].instrument
    expect(createObjectURL).toHaveBeenCalledWith(blob)
    expect(instrument?.sampleBufferId).toBe('blob:restored-sample')
    expect(instrument?.sampleAssetId).toBe('sample-asset-1')
    expect(instrument?.sampleMissing).toBe(false)
  })

  it('creates portable project bundles with recorded audio and sampler assets', async () => {
    const recordingBlob = new Blob(['recorded audio'], { type: 'audio/webm' })
    const sampleBlob = new Blob(['sample audio'], { type: 'audio/wav' })
    const timeline: TimelineState = {
      ...createAudioTimeline('blob:recording-1'),
      tracks: [
        createAudioTimeline('blob:recording-1').tracks[0],
        createSamplerTimeline('blob:sample-1').tracks[0],
      ],
    }
    const fetch = vi.fn(async (url: string) => ({
      blob: vi.fn().mockResolvedValue(url.includes('sample') ? sampleBlob : recordingBlob),
    }))
    vi.stubGlobal('fetch', fetch)

    const bundle = await createPortableProjectBundle(
      { loadProjectAudioBuffers: vi.fn().mockResolvedValue([]) },
      createProject(timeline)
    )
    const exportedProject = JSON.parse(bundle.projectJson)

    expect(bundle.format).toBe('waveforge-portable-project')
    expect(exportedProject.exportMetadata.audioAssetsIncluded).toBe(true)
    expect(exportedProject.timeline.tracks[0].clips[0].audioBufferId).toBe('asset-1')
    expect(exportedProject.timeline.tracks[1].instrument.sampleBufferId).toBe('sample-asset-1')
    expect(bundle.assets).toEqual([
      expect.objectContaining({
        id: 'asset-1',
        type: 'audio',
        mimeType: 'audio/webm',
      }),
      expect.objectContaining({
        id: 'sample-asset-1',
        type: 'sampler-sample',
        mimeType: 'audio/wav',
      }),
    ])
  })

  it('restores imported portable projects as playable audio from recreated asset records', async () => {
    const recordingBlob = new Blob(['recorded audio'], { type: 'audio/webm' })
    const savedRecords: Parameters<StorageService['saveAudioBuffer']>[0][] = []
    const createObjectURL = vi.fn(() => 'blob:restored-recording')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })

    const bundle = await createPortableProjectBundle(
      {
        loadProjectAudioBuffers: vi.fn().mockResolvedValue([
          {
            id: 'asset-1',
            projectId: 'project-1',
            blob: recordingBlob,
            duration: 12,
            sampleRate: 48000,
            createdAt: 1,
          },
        ]),
      },
      createProject(createAudioTimeline('asset-1'))
    )

    const restored = await restorePortableProjectBundle(
      {
        saveAudioBuffer: vi.fn(async (record) => {
          savedRecords.push(record)
        }),
        saveProject: vi.fn().mockResolvedValue(undefined),
        loadProjectAudioBuffers: vi.fn(async (projectId) =>
          savedRecords.filter((record) => record.projectId === projectId)
        ),
      },
      parsePortableProjectBundle(JSON.stringify(bundle))
    )

    const clip = restored.timeline.tracks[0].clips[0]
    expect(savedRecords).toHaveLength(1)
    expect(savedRecords[0]).toEqual(
      expect.objectContaining({
        id: 'asset-1',
        projectId: restored.id,
        duration: 12,
        sampleRate: 48000,
      })
    )
    expect(await readBlobText(savedRecords[0].blob)).toBe('recorded audio')
    expect(createObjectURL).toHaveBeenCalledWith(savedRecords[0].blob)
    expect(clip.audioAssetId).toBe('asset-1')
    expect(clip.audioBufferId).toBe('blob:restored-recording')
    expect(clip.audioMissing).toBe(false)
  })

  it('restores sampler assets from imported portable projects', async () => {
    const sampleBlob = new Blob(['sample audio'], { type: 'audio/wav' })
    const savedRecords: Parameters<StorageService['saveAudioBuffer']>[0][] = []
    const createObjectURL = vi.fn(() => 'blob:restored-sample')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })

    const bundle = await createPortableProjectBundle(
      {
        loadProjectAudioBuffers: vi.fn().mockResolvedValue([
          {
            id: 'sample-asset-1',
            projectId: 'project-1',
            blob: sampleBlob,
            duration: 3,
            sampleRate: 44100,
            createdAt: 1,
          },
        ]),
      },
      createProject(createSamplerTimeline('sample-asset-1'))
    )

    const restored = await restorePortableProjectBundle(
      {
        saveAudioBuffer: vi.fn(async (record) => {
          savedRecords.push(record)
        }),
        saveProject: vi.fn().mockResolvedValue(undefined),
        loadProjectAudioBuffers: vi.fn(async (projectId) =>
          savedRecords.filter((record) => record.projectId === projectId)
        ),
      },
      bundle
    )

    const instrument = restored.timeline.tracks[0].instrument
    expect(savedRecords[0]).toEqual(
      expect.objectContaining({
        id: 'sample-asset-1',
        projectId: restored.id,
      })
    )
    expect(await readBlobText(savedRecords[0].blob)).toBe('sample audio')
    expect(createObjectURL).toHaveBeenCalledWith(savedRecords[0].blob)
    expect(instrument?.sampleAssetId).toBe('sample-asset-1')
    expect(instrument?.sampleBufferId).toBe('blob:restored-sample')
    expect(instrument?.sampleMissing).toBe(false)
  })
})

describe('useStorage audio assets', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('waits for one shared initialization before concurrent storage calls use IndexedDB', async () => {
    let resolveInitialize: (() => void) | undefined
    const initialize = vi.spyOn(StorageService.prototype, 'initialize').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveInitialize = resolve
        })
    )
    const loadProject = vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    const saveProject = vi
      .spyOn(StorageService.prototype, 'saveProject')
      .mockResolvedValue(undefined)
    const listProjects = vi.spyOn(StorageService.prototype, 'listProjects').mockResolvedValue([])

    const { result } = renderHook(() => useStorage())
    const timeline = createAudioTimeline('asset-1')
    const mixerState = createMixerStateFromTracks(timeline.tracks)
    let savePromise: Promise<Project | null>
    let listPromise: Promise<unknown>

    await act(async () => {
      savePromise = result.current.saveProject('project-1', 'Project', timeline, mixerState)
      listPromise = result.current.listProjects()
      await Promise.resolve()
    })

    expect(initialize).toHaveBeenCalledTimes(1)
    expect(loadProject).not.toHaveBeenCalled()
    expect(listProjects).not.toHaveBeenCalled()

    await act(async () => {
      resolveInitialize?.()
      await Promise.all([savePromise, listPromise])
    })

    expect(loadProject).toHaveBeenCalledTimes(1)
    expect(saveProject).toHaveBeenCalledTimes(1)
    expect(listProjects).toHaveBeenCalledTimes(1)
    expect(result.current.error).toBeNull()
  })

  it('persists recorded audio blobs and saves stable audio asset ids', async () => {
    const blob = new Blob(['recorded audio'], { type: 'audio/webm' })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        blob: vi.fn().mockResolvedValue(blob),
      })
    )
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    const saveAudioBuffer = vi
      .spyOn(StorageService.prototype, 'saveAudioBuffer')
      .mockResolvedValue(undefined)
    const saveProject = vi
      .spyOn(StorageService.prototype, 'saveProject')
      .mockResolvedValue(undefined)

    const { result } = renderHook(() => useStorage())

    await act(async () => {
      await result.current.saveProject(
        'project-1',
        'Recorded Project',
        createAudioTimeline(),
        createMixerStateFromTracks(createAudioTimeline().tracks)
      )
    })

    expect(saveAudioBuffer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'asset-1',
        projectId: 'project-1',
        blob,
      })
    )
    expect(saveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        timeline: expect.objectContaining({
          tracks: [
            expect.objectContaining({
              clips: [
                expect.objectContaining({
                  audioAssetId: 'asset-1',
                  audioBufferId: 'asset-1',
                }),
              ],
            }),
          ],
        }),
      })
    )
  })

  it('persists sampler instrument samples with stable sample asset ids', async () => {
    const blob = new Blob(['sample audio'], { type: 'audio/wav' })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        blob: vi.fn().mockResolvedValue(blob),
      })
    )
    vi.spyOn(StorageService.prototype, 'initialize').mockResolvedValue(undefined)
    vi.spyOn(StorageService.prototype, 'loadProject').mockResolvedValue(null)
    const saveAudioBuffer = vi
      .spyOn(StorageService.prototype, 'saveAudioBuffer')
      .mockResolvedValue(undefined)
    const saveProject = vi
      .spyOn(StorageService.prototype, 'saveProject')
      .mockResolvedValue(undefined)
    const timeline = createSamplerTimeline()

    const { result } = renderHook(() => useStorage())

    await act(async () => {
      await result.current.saveProject(
        'project-1',
        'Sampler Project',
        timeline,
        createMixerStateFromTracks(timeline.tracks)
      )
    })

    expect(saveAudioBuffer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'sample-asset-1',
        projectId: 'project-1',
        blob,
      })
    )
    expect(saveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        timeline: expect.objectContaining({
          tracks: [
            expect.objectContaining({
              instrument: expect.objectContaining({
                sampleAssetId: 'sample-asset-1',
                sampleBufferId: 'sample-asset-1',
              }),
            }),
          ],
        }),
      })
    )
  })

  it('exports JSON with explicit metadata that audio assets are excluded', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const createObjectURL = vi.fn(() => 'blob:json-export')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    })

    downloadProjectJson(createProject(createAudioTimeline()))

    const blob = (createObjectURL.mock.calls as unknown as [[Blob]])[0][0]
    const exported = JSON.parse(await readBlobText(blob))

    expect(click).toHaveBeenCalledTimes(1)
    expect(exported.exportMetadata).toEqual({
      audioAssetsIncluded: false,
      audioAssetWarning:
        'Recorded audio assets are stored in this browser and are not included in project JSON exports.',
    })
    expect(exported.timeline.tracks[0].clips[0].audioBufferId).toBe('asset-1')
  })
})
