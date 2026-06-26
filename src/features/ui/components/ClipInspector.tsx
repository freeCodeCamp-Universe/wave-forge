import type {
  Clip,
  ClipFadeCurveType,
  TimePosition,
  TrackInstrumentKind,
} from '../../timeline/types'
import { getClipLoopSourceDuration } from '../../timeline/operations'
import { getInstrumentIdFromKind, type InstrumentId } from '../../audio/instruments'

export interface ClipInspectorTrack {
  id: string
  name: string
  instrumentId?: InstrumentId
  instrument?: {
    kind?: TrackInstrumentKind
  }
}

export type ClipEditorDestinationId = 'piano' | 'drum'

export interface ClipEditorDestination {
  id: ClipEditorDestinationId
  label: string
}

export interface ClipInspectorProps {
  clip: Clip
  track: ClipInspectorTrack
  onClipChange?: (patch: Partial<Clip>) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onOpenEditor?: (destination: ClipEditorDestination) => void
}

type TimeField = 'bars' | 'beats' | 'sixteenths'

const getClipType = (clip: Clip): 'audio' | 'midi' => (clip.type === 'midi' ? 'midi' : 'audio')

const formatClipType = (clip: Clip): string => (getClipType(clip) === 'midi' ? 'MIDI' : 'Audio')

const CLIP_EDITOR_DESTINATIONS: Record<ClipEditorDestinationId, ClipEditorDestination> = {
  piano: {
    id: 'piano',
    label: 'Open in Piano Roll',
  },
  drum: {
    id: 'drum',
    label: 'Open in Drum Editor',
  },
}

export const getClipEditorDestination = (track: ClipInspectorTrack): ClipEditorDestination =>
  (track.instrumentId ?? getInstrumentIdFromKind(track.instrument?.kind)) === 'drum-kit'
    ? CLIP_EDITOR_DESTINATIONS.drum
    : CLIP_EDITOR_DESTINATIONS.piano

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

const formatTimePosition = (time: TimePosition): string =>
  `${time.bars}:${time.beats}:${time.sixteenths}`

const FADE_CURVE_OPTIONS: Array<{ value: ClipFadeCurveType; label: string }> = [
  { value: 'linear', label: 'Linear' },
  { value: 'slow', label: 'Slow' },
  { value: 'fast', label: 'Fast' },
  { value: 'equal-power', label: 'Equal Power' },
]

const getAudioClipFadeCurve = (value: ClipFadeCurveType | undefined): ClipFadeCurveType =>
  value && FADE_CURVE_OPTIONS.some((option) => option.value === value) ? value : 'linear'

const sanitizeTimeValue = (field: TimeField, value: string, minBars = 1): number => {
  const parsed = Number.parseInt(value, 10)
  const fallback = field === 'bars' ? minBars : 0
  return Math.max(field === 'bars' ? minBars : 0, Number.isFinite(parsed) ? parsed : fallback)
}

const updateTimePosition = (
  position: TimePosition,
  field: TimeField,
  value: string,
  minBars = 1
): TimePosition => ({
  ...position,
  [field]: sanitizeTimeValue(field, value, minBars),
})

const TimePositionEditor = ({
  label,
  value,
  onChange,
  minBars = 1,
}: {
  label: string
  value: TimePosition
  onChange: (next: TimePosition) => void
  minBars?: number
}) => (
  <fieldset className="clip-inspector__time-group">
    <legend>{label}</legend>
    <label className="clip-inspector__time-control">
      <span>Bar</span>
      <input
        type="number"
        min={minBars}
        value={value.bars}
        onChange={(event) =>
          onChange(updateTimePosition(value, 'bars', event.target.value, minBars))
        }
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
  onContinuousChangeStart,
  onContinuousChangeEnd,
  onOpenEditor,
}: ClipInspectorProps) => {
  const isMidi = getClipType(clip) === 'midi'
  const editorDestination = getClipEditorDestination(track)
  const loopSourceDuration = getClipLoopSourceDuration(clip)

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
          minBars={0}
          onChange={(duration) => onClipChange?.({ duration })}
        />
      </section>

      <section className="instrument-panel" aria-label="Clip loop settings">
        <label className="clip-inspector__control">
          <span>Loop</span>
          <input
            type="checkbox"
            aria-label="Loop"
            checked={clip.isLooped === true}
            onChange={(event) =>
              onClipChange?.(
                event.target.checked
                  ? {
                      isLooped: true,
                      loopSourceDuration,
                    }
                  : {
                      isLooped: false,
                      loopSourceDuration: undefined,
                      loopEndTime: undefined,
                    }
              )
            }
          />
        </label>
        <div className="clip-inspector__meta">
          <span>Source Length</span>
          <strong>{formatTimePosition(loopSourceDuration)}</strong>
        </div>
        <div className="clip-inspector__meta">
          <span>Loop Length</span>
          <strong>{formatTimePosition(clip.duration)}</strong>
        </div>
        <TimePositionEditor
          label="Source Length"
          value={loopSourceDuration}
          minBars={0}
          onChange={(loopSourceDuration) => onClipChange?.({ loopSourceDuration })}
        />
        <TimePositionEditor
          label="Loop Length"
          value={clip.duration}
          minBars={0}
          onChange={(duration) => onClipChange?.({ duration })}
        />
      </section>

      <section className="instrument-panel" aria-label={`${formatClipType(clip)} clip details`}>
        {isMidi ? (
          <>
            <div className="clip-inspector__meta">
              <span>Notes</span>
              <strong>{clip.notes?.length ?? 0}</strong>
            </div>
            <button
              type="button"
              className="clip-inspector__action"
              onClick={() => onOpenEditor?.(editorDestination)}
            >
              {editorDestination.label}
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
                aria-label="Clip Gain"
                min="0"
                max="2"
                step="0.01"
                value={getAudioClipGain(clip)}
                onPointerDown={() => onContinuousChangeStart?.()}
                onPointerUp={() => onContinuousChangeEnd?.()}
                onPointerCancel={() => onContinuousChangeEnd?.()}
                onBlur={() => onContinuousChangeEnd?.()}
                onChange={(event) =>
                  onClipChange?.({ clipGain: Number.parseFloat(event.target.value) })
                }
              />
              <strong>{formatGain(getAudioClipGain(clip))}</strong>
            </label>
            <label className="clip-inspector__control">
              <span>Fade In duration</span>
              <input
                type="number"
                aria-label="Fade In duration"
                min="0"
                step="0.25"
                value={getAudioClipFade(clip.fadeInBeats)}
                onChange={(event) =>
                  onClipChange?.({ fadeInBeats: Number.parseFloat(event.target.value) || 0 })
                }
              />
            </label>
            <label className="clip-inspector__control">
              <span>Fade Out duration</span>
              <input
                type="number"
                aria-label="Fade Out duration"
                min="0"
                step="0.25"
                value={getAudioClipFade(clip.fadeOutBeats)}
                onChange={(event) =>
                  onClipChange?.({ fadeOutBeats: Number.parseFloat(event.target.value) || 0 })
                }
              />
            </label>
            <label className="clip-inspector__control">
              <span>Fade In curve type</span>
              <select
                aria-label="Fade In curve type"
                value={getAudioClipFadeCurve(clip.fadeInCurve)}
                onChange={(event) =>
                  onClipChange?.({ fadeInCurve: event.target.value as ClipFadeCurveType })
                }
              >
                {FADE_CURVE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="clip-inspector__control">
              <span>Fade Out curve type</span>
              <select
                aria-label="Fade Out curve type"
                value={getAudioClipFadeCurve(clip.fadeOutCurve)}
                onChange={(event) =>
                  onClipChange?.({ fadeOutCurve: event.target.value as ClipFadeCurveType })
                }
              >
                {FADE_CURVE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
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
