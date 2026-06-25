import type { AudioBufferRecord } from '../storage/types'
import type { TimelineState } from '../timeline/types'
import {
  getClipAudioAssetId,
  getInstrumentSampleAssetId,
  isObjectUrl,
} from '../audio/export/audioAssetResolver'
import { getTrackInstrumentId } from '../audio/instruments'

export type ProjectAssetKind = 'imported-audio' | 'recording' | 'sample'
export type ProjectAssetStatus = 'used' | 'unused' | 'missing'

export interface ProjectAssetReference {
  id: string
  kind: ProjectAssetKind
  name: string
  trackName: string
  usageCount: number
  runtimeUrl?: string
  duration?: number
  sampleRate?: number
}

export interface ProjectAssetManagerItem {
  id: string
  kind: ProjectAssetKind
  name: string
  trackName?: string
  size: number
  duration: number
  sampleRate: number
  usageCount: number
  status: ProjectAssetStatus
  runtimeUrl?: string
}

const getClipKind = (name: string): ProjectAssetKind =>
  name.trim().toLowerCase().startsWith('recording') ? 'recording' : 'imported-audio'

export const collectProjectAssetReferences = (
  timeline: TimelineState
): Map<string, ProjectAssetReference> => {
  const references = new Map<string, ProjectAssetReference>()
  const addReference = (reference: Omit<ProjectAssetReference, 'usageCount'>) => {
    const existing = references.get(reference.id)

    if (existing) {
      references.set(reference.id, {
        ...existing,
        usageCount: existing.usageCount + 1,
        runtimeUrl: existing.runtimeUrl ?? reference.runtimeUrl,
        duration: existing.duration ?? reference.duration,
        sampleRate: existing.sampleRate ?? reference.sampleRate,
      })
      return
    }

    references.set(reference.id, { ...reference, usageCount: 1 })
  }

  for (const track of timeline.tracks) {
    if (getTrackInstrumentId(track) === 'sampler' && track.instrument) {
      const assetId = getInstrumentSampleAssetId(track.instrument)
      const runtimeUrl = track.instrument.sampleBufferId

      if (assetId) {
        addReference({
          id: assetId,
          kind: 'sample',
          name: track.instrument.sampleName ?? 'Sampler sample',
          trackName: track.name,
          runtimeUrl,
          duration: track.instrument.sampleDuration,
        })
      }
    }

    for (const clip of track.clips) {
      if ((clip.type ?? 'audio') !== 'audio') continue

      const assetId = getClipAudioAssetId(clip)
      if (!assetId) continue

      addReference({
        id: assetId,
        kind: getClipKind(clip.name),
        name: clip.name,
        trackName: track.name,
        runtimeUrl: clip.audioBufferId,
      })
    }
  }

  return references
}

export const getTimelineObjectUrls = (timeline: TimelineState): Set<string> => {
  const urls = new Set<string>()

  for (const track of timeline.tracks) {
    if (isObjectUrl(track.instrument?.sampleBufferId)) {
      urls.add(track.instrument.sampleBufferId)
    }

    for (const clip of track.clips) {
      if (isObjectUrl(clip.audioBufferId)) {
        urls.add(clip.audioBufferId)
      }
    }
  }

  return urls
}

export const createProjectAssetManagerItems = (
  timeline: TimelineState,
  records: AudioBufferRecord[]
): ProjectAssetManagerItem[] => {
  const references = collectProjectAssetReferences(timeline)
  const recordsById = new Map(records.map((record) => [record.id, record]))
  const items: ProjectAssetManagerItem[] = []

  for (const reference of references.values()) {
    const record = recordsById.get(reference.id)
    items.push({
      id: reference.id,
      kind: reference.kind,
      name: reference.name,
      trackName: reference.trackName,
      size: record?.blob.size ?? 0,
      duration: record?.duration || reference.duration || 0,
      sampleRate: record?.sampleRate || reference.sampleRate || 0,
      usageCount: reference.usageCount,
      status: record || isObjectUrl(reference.runtimeUrl) ? 'used' : 'missing',
      runtimeUrl: reference.runtimeUrl,
    })
  }

  for (const record of records) {
    if (references.has(record.id)) continue

    items.push({
      id: record.id,
      kind: 'imported-audio',
      name: record.id,
      size: record.blob.size,
      duration: record.duration,
      sampleRate: record.sampleRate,
      usageCount: 0,
      status: 'unused',
    })
  }

  return items.sort((first, second) => {
    const statusOrder: Record<ProjectAssetStatus, number> = { missing: 0, unused: 1, used: 2 }
    return (
      statusOrder[first.status] - statusOrder[second.status] ||
      first.name.localeCompare(second.name)
    )
  })
}

export const getUnusedProjectAssetIds = (
  timeline: TimelineState,
  records: AudioBufferRecord[]
): string[] => {
  const references = collectProjectAssetReferences(timeline)
  return records.filter((record) => !references.has(record.id)).map((record) => record.id)
}
