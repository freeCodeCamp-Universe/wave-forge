import { describe, expect, it } from 'vitest'
import { createMixerStateFromTracks } from '../mixer'
import { createEmptyProjectOperationLog } from '../project'
import { createProjectMetadata } from '../project/state'
import type { Project, ProjectListItem } from '../storage'
import { createTimePosition, createTrack } from '../timeline/types'
import {
  RECENT_PROJECTS_LIMIT,
  RECENT_PROJECTS_STORAGE_KEY,
  addBrowserRecentProject,
  addImportedRecentProject,
  parseImportedRecentProject,
  pruneMissingBrowserRecentProjects,
  readRecentProjects,
  writeRecentProjects,
  type RecentProjectEntry,
} from './recentProjects'

class MemoryStorage {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

const createProject = (id: string, name: string, updatedAt = 10): Project => {
  const timeline = {
    tracks: [createTrack('track-1', 'Track 1')],
    bpm: 120,
    timeSignature: [4, 4] as [number, number],
    currentTime: createTimePosition(),
    loopEnabled: false,
    loopStart: createTimePosition(),
    loopEnd: createTimePosition(5),
  }

  return {
    id,
    name,
    metadata: createProjectMetadata(),
    timeline,
    mixerState: createMixerStateFromTracks(timeline.tracks),
    operationLog: createEmptyProjectOperationLog(),
    createdAt: 1,
    updatedAt,
  }
}

const createProjectListItem = (id: string, name: string, updatedAt = 10): ProjectListItem => ({
  id,
  name,
  updatedAt,
  trackCount: 1,
  clipCount: 0,
  durationSeconds: 0,
})

describe('recent projects', () => {
  it('persists recent projects in most-recent-first order with a fixed limit', () => {
    const storage = new MemoryStorage()
    const entries = Array.from({ length: RECENT_PROJECTS_LIMIT + 3 }, (_, index) =>
      addBrowserRecentProject([], createProjectListItem(`project-${index}`, `Project ${index}`), index)[0]
    )

    const written = writeRecentProjects(entries, storage)
    const read = readRecentProjects(storage)

    expect(written).toHaveLength(RECENT_PROJECTS_LIMIT)
    expect(read).toHaveLength(RECENT_PROJECTS_LIMIT)
    expect(read[0].id).toBe(`browser:project-${RECENT_PROJECTS_LIMIT + 2}`)
  })

  it('moves existing browser projects to the top instead of duplicating them', () => {
    const first = addBrowserRecentProject([], createProjectListItem('project-1', 'First'), 10)
    const second = addBrowserRecentProject(first, createProjectListItem('project-1', 'Renamed'), 20)

    expect(second).toHaveLength(1)
    expect(second[0]).toMatchObject({
      id: 'browser:project-1',
      name: 'Renamed',
      lastOpenedAt: 20,
    })
  })

  it('prunes missing browser projects and preserves imported snapshots', () => {
    const imported = addImportedRecentProject(
      [],
      createProject('imported-1', 'Imported Session'),
      'Project JSON',
      null,
      30
    )[0]
    const entries: RecentProjectEntry[] = [
      addBrowserRecentProject([], createProjectListItem('missing', 'Missing'), 20)[0],
      addBrowserRecentProject([], createProjectListItem('saved', 'Saved'), 10)[0],
      imported,
    ]

    expect(pruneMissingBrowserRecentProjects(entries, [createProjectListItem('saved', 'Saved Now', 40)])).toEqual([
      expect.objectContaining({ id: 'browser:saved', name: 'Saved Now', updatedAt: 40 }),
      imported,
    ])
  })

  it('stores and parses imported project snapshots', () => {
    const project = createProject('imported-1', 'Imported Session')
    const entry = addImportedRecentProject([], project, 'Project JSON', null, 50)[0]

    expect(entry).toMatchObject({
      kind: 'imported',
      source: 'Project JSON',
      name: 'Imported Session',
      openProjectId: null,
    })
    expect(entry.kind === 'imported' ? parseImportedRecentProject(entry)?.name : null).toBe(
      'Imported Session'
    )
  })

  it('ignores obsolete imported portable project entries from persisted state', () => {
    const storage = new MemoryStorage()
    storage.setItem(
      RECENT_PROJECTS_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'imported:Portable Bundle:old-project',
          kind: 'imported',
          source: 'Portable Bundle',
          name: 'Old Portable Session',
          updatedAt: 10,
          lastOpenedAt: 20,
          projectJson: JSON.stringify(createProject('old-project', 'Old Portable Session')),
          openProjectId: 'old-project',
        },
      ])
    )

    expect(readRecentProjects(storage)).toEqual([])
  })

  it('clears corrupt persisted data', () => {
    const storage = new MemoryStorage()
    storage.setItem(RECENT_PROJECTS_STORAGE_KEY, '{nope')

    expect(readRecentProjects(storage)).toEqual([])
    expect(storage.getItem(RECENT_PROJECTS_STORAGE_KEY)).toBeNull()
  })
})
