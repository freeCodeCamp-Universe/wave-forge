import type { TimelineState } from '../../timeline/types'
import { getTrackInstrumentId } from '../instruments'

type Clip = TimelineState['tracks'][number]['clips'][number]
type Track = TimelineState['tracks'][number]
type Instrument = Track['instrument']

export interface TimelineAudioBlobResolverOptions {
  fetchBlob?: (url: string) => Promise<Blob>
  loadAudioAssetBlob?: (assetId: string) => Promise<Blob | null>
  requirePlayableAudio?: boolean
}

interface MissingAssetDetail {
  kind: 'clip' | 'sample'
  name: string
  trackName: string
  assetId?: string
}

export class MissingAudioAssetError extends Error {
  constructor(detail: MissingAssetDetail) {
    const subject =
      detail.kind === 'sample'
        ? `sample "${detail.name}" on track "${detail.trackName}"`
        : `clip "${detail.name}" on track "${detail.trackName}"`
    const assetSuffix = detail.assetId ? ` (asset id: ${detail.assetId})` : ''
    super(`Missing audio asset for ${subject}${assetSuffix}.`)
    this.name = 'MissingAudioAssetError'
  }
}

export const isObjectUrl = (value: string | undefined): value is string =>
  typeof value === 'string' && value.startsWith('blob:')

export const getClipAudioAssetId = (clip: Clip): string | null =>
  clip.audioAssetId ??
  (clip.audioBufferId && !isObjectUrl(clip.audioBufferId) ? clip.audioBufferId : null)

export const getClipAudioRenderId = (clip: Clip): string | undefined =>
  clip.audioBufferId ?? clip.audioAssetId

export const getInstrumentSampleAssetId = (instrument: Instrument): string | null =>
  instrument?.sampleAssetId ??
  (instrument?.sampleBufferId && !isObjectUrl(instrument.sampleBufferId)
    ? instrument.sampleBufferId
    : null)

export const getInstrumentSampleRenderId = (instrument: Instrument): string | undefined =>
  instrument?.sampleBufferId ?? instrument?.sampleAssetId

const defaultFetchBlob = async (url: string): Promise<Blob> => {
  const response = await fetch(url)
  return response.blob()
}

const shouldCollectTrack = (track: Track): boolean => !track.muted

const shouldCollectClip = (clip: Clip): boolean =>
  (clip.type ?? 'audio') === 'audio' && !clip.hidden && !clip.muted

const resolveAudioBlob = async ({
  runtimeId,
  assetId,
  fetchBlob,
  loadAudioAssetBlob,
}: {
  runtimeId?: string
  assetId?: string | null
  fetchBlob: (url: string) => Promise<Blob>
  loadAudioAssetBlob?: (assetId: string) => Promise<Blob | null>
}): Promise<Blob | null> => {
  if (runtimeId && isObjectUrl(runtimeId)) {
    const blob = await fetchBlob(runtimeId).catch(() => null)
    if (blob) return blob
  }

  if (assetId && loadAudioAssetBlob) {
    const blob = await loadAudioAssetBlob(assetId).catch(() => null)
    if (blob) return blob
  }

  if (runtimeId && !isObjectUrl(runtimeId)) {
    if (loadAudioAssetBlob) {
      const blob = await loadAudioAssetBlob(runtimeId).catch(() => null)
      if (blob) return blob
    }

    const blob = await fetchBlob(runtimeId).catch(() => null)
    if (blob) return blob
  }

  return null
}

export const collectTimelineAudioBlobs = async (
  timeline: TimelineState,
  options: TimelineAudioBlobResolverOptions = {}
): Promise<Map<string, Blob>> => {
  const blobMap = new Map<string, Blob>()
  const fetchBlob = options.fetchBlob ?? defaultFetchBlob

  const addBlob = async (
    renderId: string | undefined,
    assetId: string | null,
    missingDetail: MissingAssetDetail
  ) => {
    if (!renderId && !assetId) {
      if (options.requirePlayableAudio) throw new MissingAudioAssetError(missingDetail)
      return
    }

    const blob = await resolveAudioBlob({
      runtimeId: renderId,
      assetId,
      fetchBlob,
      loadAudioAssetBlob: options.loadAudioAssetBlob,
    })

    if (!blob) {
      if (options.requirePlayableAudio) {
        throw new MissingAudioAssetError({
          ...missingDetail,
          assetId: assetId ?? renderId,
        })
      }
      return
    }

    blobMap.set(renderId ?? assetId!, blob)
  }

  for (const track of timeline.tracks) {
    if (!shouldCollectTrack(track)) continue

    if (getTrackInstrumentId(track) === 'sampler' && track.instrument) {
      const renderId = getInstrumentSampleRenderId(track.instrument)
      const assetId = getInstrumentSampleAssetId(track.instrument)

      await addBlob(renderId, assetId, {
        kind: 'sample',
        name: track.instrument.sampleName ?? 'Sampler sample',
        trackName: track.name,
        assetId: assetId ?? renderId,
      })
    }

    for (const clip of track.clips) {
      if (!shouldCollectClip(clip)) continue

      const renderId = getClipAudioRenderId(clip)
      const assetId = getClipAudioAssetId(clip)

      await addBlob(renderId, assetId, {
        kind: 'clip',
        name: clip.name,
        trackName: track.name,
        assetId: assetId ?? renderId,
      })
    }
  }

  return blobMap
}
