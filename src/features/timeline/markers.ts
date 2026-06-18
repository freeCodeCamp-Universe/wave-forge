import type { TimelineMarker, TimelineState } from './types'
import { markerPositionToBeats } from './operations'
import type { TimelineViewport } from './components/TimelineCanvas'

export const SONG_SECTION_MARKER_NAMES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro'] as const

export type SongSectionMarkerName = (typeof SONG_SECTION_MARKER_NAMES)[number]

const SONG_SECTION_MARKER_COLORS: Record<SongSectionMarkerName, string> = {
  Intro: '#f1be32',
  Verse: '#99c9ff',
  Chorus: '#acd157',
  Bridge: '#dbb8ff',
  Outro: '#ffadad',
}

export const isSongSectionMarkerName = (name: string): name is SongSectionMarkerName =>
  SONG_SECTION_MARKER_NAMES.includes(name.trim() as SongSectionMarkerName)

export const getSongSectionMarkerColor = (name: string): string | null => {
  const cleanName = name.trim()
  return isSongSectionMarkerName(cleanName) ? SONG_SECTION_MARKER_COLORS[cleanName] : null
}

export const getMarkerDisplayColor = (marker: Pick<TimelineMarker, 'name' | 'color'>): string =>
  getSongSectionMarkerColor(marker.name) ?? marker.color ?? '#f1be32'

export interface MarkerSectionRegion {
  markerId: string
  name: string
  color: string
  left: number
  right: number
}

export const getMarkerSectionRegions = (
  timeline: TimelineState,
  viewport: TimelineViewport,
  viewportWidth: number,
  markerBeatOverrides: ReadonlyMap<string, number> = new Map()
): MarkerSectionRegion[] => {
  const markers = (timeline.markers ?? [])
    .map((marker) => ({
      marker,
      beat: markerBeatOverrides.get(marker.id) ?? markerPositionToBeats(marker, timeline.timeSignature),
    }))
    .filter(({ beat }) => Number.isFinite(beat))
    .sort((first, second) => first.beat - second.beat)

  return markers.flatMap(({ marker, beat }, index) => {
    const left = Math.max(0, beat * viewport.pixelsPerBeat * viewport.zoom - viewport.scrollX)
    const nextBeat = markers[index + 1]?.beat
    const rawRight =
      nextBeat === undefined
        ? viewportWidth
        : nextBeat * viewport.pixelsPerBeat * viewport.zoom - viewport.scrollX
    const right = Math.min(viewportWidth, rawRight)

    if (right <= left) return []

    return [
      {
        markerId: marker.id,
        name: marker.name,
        color: getMarkerDisplayColor(marker),
        left,
        right,
      },
    ]
  })
}
