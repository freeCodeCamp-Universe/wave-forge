import type { TimelineState, Track, TrackId } from './types'

export interface VisibleTrack {
  track: Track
  index: number
  depth: number
  isHiddenByCollapsedFolder: boolean
}

export interface EffectiveTrackControls {
  muted: boolean
  solo: boolean
  volume: number
}

export const isFolderTrack = (track: Pick<Track, 'type'>): boolean => track.type === 'folder'

export const getTrackDepth = (tracks: Track[], track: Track): number => {
  let depth = 0
  let parentId = track.parentFolderId ?? null
  const visited = new Set<TrackId>()

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId)
    const parent = tracks.find((item) => item.id === parentId && isFolderTrack(item))
    if (!parent) break
    depth++
    parentId = parent.parentFolderId ?? null
  }

  return depth
}

export const isTrackHiddenByCollapsedFolder = (tracks: Track[], track: Track): boolean => {
  let parentId = track.parentFolderId ?? null
  const visited = new Set<TrackId>()

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId)
    const parent = tracks.find((item) => item.id === parentId && isFolderTrack(item))
    if (!parent) return false
    if (parent.folderCollapsed) return true
    parentId = parent.parentFolderId ?? null
  }

  return false
}

export const getVisibleTrackEntries = (tracks: Track[]): VisibleTrack[] =>
  tracks
    .map((track, index) => ({
      track,
      index,
      depth: getTrackDepth(tracks, track),
      isHiddenByCollapsedFolder: isTrackHiddenByCollapsedFolder(tracks, track),
    }))
    .filter((item) => !item.isHiddenByCollapsedFolder)

export const getVisibleTracks = (timeline: TimelineState): VisibleTrack[] =>
  getVisibleTrackEntries(timeline.tracks)

export const getFolderChildTrackIds = (tracks: Track[], folderId: TrackId): TrackId[] =>
  tracks.filter((track) => track.parentFolderId === folderId).map((track) => track.id)

export const getFolderDescendantTrackIds = (tracks: Track[], folderId: TrackId): TrackId[] => {
  const descendants: TrackId[] = []
  const visit = (parentId: TrackId) => {
    for (const child of tracks.filter((track) => track.parentFolderId === parentId)) {
      descendants.push(child.id)
      if (isFolderTrack(child)) visit(child.id)
    }
  }

  visit(folderId)
  return descendants
}

export const sanitizeTrackFolderAssignments = (tracks: Track[]): Track[] => {
  const folderIds = new Set(tracks.filter(isFolderTrack).map((track) => track.id))

  return tracks.map((track) => {
    const parentFolderId =
      track.parentFolderId && folderIds.has(track.parentFolderId) && track.parentFolderId !== track.id
        ? track.parentFolderId
        : null

    if (isFolderTrack(track)) {
      return {
        ...track,
        parentFolderId,
        folderCollapsed: Boolean(track.folderCollapsed),
        clips: [],
        isArmed: false,
        instrument: undefined,
      }
    }

    return {
      ...track,
      parentFolderId,
      folderCollapsed: false,
    }
  })
}

export const getEffectiveTrackControls = (
  tracks: Track[],
  track: Track
): EffectiveTrackControls => {
  let muted = track.muted
  let solo = track.solo
  let volume = track.volume
  let parentId = track.parentFolderId ?? null
  const visited = new Set<TrackId>()

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId)
    const parent = tracks.find((item) => item.id === parentId && isFolderTrack(item))
    if (!parent) break
    muted = muted || parent.muted
    solo = solo || parent.solo
    volume *= parent.volume
    parentId = parent.parentFolderId ?? null
  }

  return { muted, solo, volume }
}

export const applyFolderControlsToTimeline = (timeline: TimelineState): TimelineState => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => {
    if (isFolderTrack(track)) return track
    const controls = getEffectiveTrackControls(timeline.tracks, track)
    return {
      ...track,
      muted: controls.muted,
      solo: controls.solo,
      volume: controls.volume,
    }
  }),
})
