import type { Track, TrackInstrumentKind } from './types'
import { getTrackInstrumentId } from '../audio/instruments'

export const DRUM_NOTE_PITCHES = new Set([36, 38, 42, 46, 39, 45, 47, 50, 49])

export const trackContainsDrumNotes = (track: Track): boolean =>
  track.type === 'midi' &&
  track.clips.some(
    (clip) =>
      clip.type === 'midi' && (clip.notes ?? []).some((note) => DRUM_NOTE_PITCHES.has(note.pitch))
  )

export const shouldConfirmSwitchingAwayFromDrumKit = (
  track: Track | undefined,
  nextInstrumentKind: TrackInstrumentKind | undefined
): boolean =>
  Boolean(
    track &&
    track.type === 'midi' &&
    getTrackInstrumentId(track) === 'drum-kit' &&
    nextInstrumentKind !== undefined &&
    nextInstrumentKind !== 'drumKit' &&
    trackContainsDrumNotes(track)
  )
