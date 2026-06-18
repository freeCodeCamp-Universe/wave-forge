import { describe, expect, it } from 'vitest'
import { createFolderTrack, createTrack } from './types'
import {
  getEffectiveTrackControls,
  getFolderDescendantTrackIds,
  getVisibleTrackEntries,
  sanitizeTrackFolderAssignments,
} from './trackFolders'

describe('track folder helpers', () => {
  it('hides child tracks when a folder is collapsed', () => {
    const folder = { ...createFolderTrack('folder-1', 'Drums'), folderCollapsed: true }
    const kick = { ...createTrack('track-kick', 'Kick'), parentFolderId: folder.id }
    const bass = createTrack('track-bass', 'Bass')

    const visible = getVisibleTrackEntries([folder, kick, bass])

    expect(visible.map((item) => item.track.id)).toEqual(['folder-1', 'track-bass'])
  })

  it('reports descendants for nested folder trees', () => {
    const folder = createFolderTrack('folder-1', 'Band')
    const nested = { ...createFolderTrack('folder-2', 'Drums'), parentFolderId: folder.id }
    const kick = { ...createTrack('track-kick', 'Kick'), parentFolderId: nested.id }
    const guitar = { ...createTrack('track-guitar', 'Guitar'), parentFolderId: folder.id }

    expect(getFolderDescendantTrackIds([folder, nested, kick, guitar], folder.id)).toEqual([
      'folder-2',
      'track-kick',
      'track-guitar',
    ])
  })

  it('inherits mute, solo, and volume from parent folders', () => {
    const folder = {
      ...createFolderTrack('folder-1', 'Music'),
      muted: true,
      solo: true,
      volume: 0.5,
    }
    const child = {
      ...createTrack('track-1', 'Lead'),
      parentFolderId: folder.id,
      volume: 0.8,
    }

    expect(getEffectiveTrackControls([folder, child], child)).toEqual({
      muted: true,
      solo: true,
      volume: 0.4,
    })
  })

  it('normalizes folder tracks and invalid parent references for saved projects', () => {
    const folder = createFolderTrack('folder-1')
    const orphan = { ...createTrack('track-1', 'Orphan'), parentFolderId: 'missing-folder' }

    const normalized = sanitizeTrackFolderAssignments([folder, orphan])

    expect(normalized[0]).toMatchObject({
      id: 'folder-1',
      type: 'folder',
      clips: [],
      isArmed: false,
    })
    expect(normalized[1].parentFolderId).toBeNull()
  })
})
