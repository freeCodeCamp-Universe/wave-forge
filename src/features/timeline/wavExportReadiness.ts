import type { TimelineState } from './types'

export const MIDI_WAV_EXPORT_WARNING = 'MIDI clips are not included in WAV export yet.'
export const MIDI_ONLY_WAV_EXPORT_UNSUPPORTED =
  'WAV export for MIDI-only projects is not supported yet.'

export interface WavExportReadiness {
  hasAudioClips: boolean
  hasMidiClipsWithNotes: boolean
  canExport: boolean
  message: string | null
}

export const getWavExportReadiness = (timeline: TimelineState): WavExportReadiness => {
  let hasAudioClips = false
  let hasMidiClipsWithNotes = false

  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.type === 'midi') {
        if ((clip.notes?.length ?? 0) > 0) {
          hasMidiClipsWithNotes = true
        }
        continue
      }

      if (clip.audioBufferId) {
        hasAudioClips = true
      }
    }
  }

  if (hasMidiClipsWithNotes && !hasAudioClips) {
    return {
      hasAudioClips,
      hasMidiClipsWithNotes,
      canExport: false,
      message: MIDI_ONLY_WAV_EXPORT_UNSUPPORTED,
    }
  }

  return {
    hasAudioClips,
    hasMidiClipsWithNotes,
    canExport: hasAudioClips,
    message: hasMidiClipsWithNotes ? MIDI_WAV_EXPORT_WARNING : null,
  }
}
