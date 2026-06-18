import type { Clip, TimePosition } from '../../timeline/types'

export interface ClipInspectorTrack {
  id: string
  name: string
}

export interface ClipInspectorProps {
  clip: Clip
  track: ClipInspectorTrack
  onClipChange?: (patch: Partial<Clip>) => void
  onOpenPianoRoll?: () => void
}

type TimeField = 'bars' | 'beats' | 'sixteenths'

const getClipType = (clip: Clip): 'audio' | 'midi' => (clip.type === 'midi' ? 'midi' : 'audio')

const formatClipType = (clip: Clip): string => (getClipType(clip) === 'midi' ? 'MIDI' : 'Audio')

const getAudioAssetStatus = (clip: Clip): string => {
  if (clip.audioMissing) return 'Missing'
  if (clip.audioAssetId) return 'Saved'
  if (clip.audioBufferId) return 'Loaded'
  return 'Missing'
}

const getWaveformStatus = (clip: Clip): string =>
  clip.waveformData && clip.waveformData.length > 0 ? 'Available' : 'Missing'

const getSafeNumberValue = (value: number | undefined, fallback: number): number =>
  Number.isFinite(value) ? (value ?? fallback) : fallback

const getAudioClipGain = (clip: Clip): number =>
  Math.max(0, Math.min(2, getSafeNumberValue(clip.clipGain, 1)))

const getAudioClipFade = (value: number | undefined): number =>
  Math.max(0, getSafeNumberValue(value, 0))

const formatGain = (gain: number): string => `${Math.round(gain * 100)}%`

const sanitizeTimeValue = (field: TimeField, value: string): number => {
  const parsed = Number.parseInt(value, 10)
  const fallback = field === 'bars' ? 1 : 0
  return Math.max(field === 'bars' ? 1 : 0, Number.isFinite(parsed) ? parsed : fallback)
}

const updateTimePosition = (
  position: TimePosition,
  field: TimeField,
  value: string
): TimePosition => ({
  ...position,
  [field]: sanitizeTimeValue(field, value),
})

const TimePositionEditor = ({
  label,
  value,
  onChange,
}: {
  label: string
  value: TimePosition
  onChange: (next: TimePosition) => void
}) => (
  <fieldset className="clip-inspector__time-group">
    <legend>{label}</legend>
    <label className="clip-inspector__time-control">
      <span>Bar</span>
      <input
        type="number"
        min="1"
        value={value.bars}
        onChange={(event) => onChange(updateTimePosition(value, 'bars', event.target.value))}
      />
    </label>
    <label className="clip-inspector__time-control">
      <span>Beat</span>
      <input
        type="number"
        min="0"
        value={value.beats}
        onChange={(event) => onChange(updateTimePosition(value, 'beats', event.target.value))}
      />
    </label>
    <label className="clip-inspector__time-control">
      <span>16th</span>
      <input
        type="number"
        min="0"
        value={value.sixteenths}
        onChange={(event) => onChange(updateTimePosition(value, 'sixteenths', event.target.value))}
      />
    </label>
  </fieldset>
)

export const ClipInspector = ({
  clip,
  track,
  onClipChange,
  onOpenPianoRoll,
}: ClipInspectorProps) => {
  const isMidi = getClipType(clip) === 'midi'

  return (
    <div className="track-inspector clip-inspector">
      <h2 className="track-inspector__title">Clip Inspector</h2>

      <section className="instrument-panel" aria-label="Clip details">
        <label className="clip-inspector__control">
          <span>Name</span>
          <input
            type="text"
            value={clip.name}
            onChange={(event) => onClipChange?.({ name: event.target.value })}
          />
        </label>

        <div className="clip-inspector__meta">
          <span>Type</span>
          <strong>{formatClipType(clip)}</strong>
        </div>
        <div className="clip-inspector__meta">
          <span>Track</span>
          <strong>{track.name}</strong>
        </div>

        <TimePositionEditor
          label="Start time"
          value={clip.startTime}
          onChange={(startTime) => onClipChange?.({ startTime })}
        />
        <TimePositionEditor
          label="Duration"
          value={clip.duration}
          onChange={(duration) => onClipChange?.({ duration })}
        />

        <label className="clip-inspector__control clip-inspector__control--color">
          <span>Color</span>
          <input
            type="color"
            value={clip.color}
            onChange={(event) => onClipChange?.({ color: event.target.value })}
          />
        </label>
      </section>

      <section className="instrument-panel" aria-label={`${formatClipType(clip)} clip details`}>
        {isMidi ? (
          <>
            <div className="clip-inspector__meta">
              <span>Notes</span>
              <strong>{clip.notes?.length ?? 0}</strong>
            </div>
            <button type="button" className="clip-inspector__action" onClick={onOpenPianoRoll}>
              Open in Piano Roll
            </button>
          </>
        ) : (
          <>
            <div className="clip-inspector__meta">
              <span>Waveform</span>
              <strong>{getWaveformStatus(clip)}</strong>
            </div>
            <div className="clip-inspector__meta">
              <span>Audio asset</span>
              <strong>{getAudioAssetStatus(clip)}</strong>
            </div>
            <label className="clip-inspector__control clip-inspector__control--stacked">
              <span>Clip Gain</span>
              <input
                type="range"
                min="0"
                max="2"
                step="0.01"
                value={getAudioClipGain(clip)}
                onChange={(event) =>
                  onClipChange?.({ clipGain: Number.parseFloat(event.target.value) })
                }
              />
              <strong>{formatGain(getAudioClipGain(clip))}</strong>
            </label>
            <label className="clip-inspector__control">
              <span>Fade in</span>
              <input
                type="number"
                min="0"
                step="0.25"
                value={getAudioClipFade(clip.fadeInBeats)}
                onChange={(event) =>
                  onClipChange?.({ fadeInBeats: Number.parseFloat(event.target.value) || 0 })
                }
              />
            </label>
            <label className="clip-inspector__control">
              <span>Fade out</span>
              <input
                type="number"
                min="0"
                step="0.25"
                value={getAudioClipFade(clip.fadeOutBeats)}
                onChange={(event) =>
                  onClipChange?.({ fadeOutBeats: Number.parseFloat(event.target.value) || 0 })
                }
              />
            </label>
            <div className="clip-inspector__meta">
              <span>Fade unit</span>
              <strong>Beats</strong>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

export default ClipInspector
