import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  memo,
  useRef,
  useState,
} from 'react'
import { ChevronDown, ChevronRight, Folder, Route, Snowflake } from 'lucide-react'
import { TrackMeter } from './TrackMeter'
import { MixerInsertSlots, type MixerInsertEffectOption } from './MixerInsertSlots'
import { MixerFader } from './MixerFader'
import type {
  MixerInsertParams,
  MixerInsertSlot,
  MixerSend,
  MixerSendMode,
} from '../../mixer/types'
import type { EffectType } from '../../audio/effects/types'
import type { MeterLevel } from '../../audio/hooks/meterLevel'
import type { TrackInstrumentSettings, TrackType } from '../../timeline/types'

const INSERT_EFFECT_OPTIONS: MixerInsertEffectOption[] = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
  { value: 'compressor', label: 'CompressorEffect' },
  { value: 'filter', label: 'FilterEffect' },
]

const TRACK_COLORS = [
  'var(--accent-blue)',
  'var(--accent-purple)',
  'var(--accent-green)',
  'var(--accent-yellow)',
  'var(--accent-red)',
]

const MIXER_STRIP_CONTROL_SELECTOR = [
  'button:not(:disabled)',
  '[role="slider"]',
  'select:not(:disabled)',
  'summary',
  'input:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const isTextEntryTarget = (target: HTMLElement): boolean => {
  const tagName = target.tagName.toLowerCase()

  return (
    tagName === 'input' ||
    tagName === 'select' ||
    tagName === 'textarea' ||
    target.isContentEditable ||
    target.getAttribute('contenteditable') === 'true'
  )
}

const shouldPreserveArrowKeyBehavior = (target: HTMLElement): boolean =>
  Boolean(target.closest('[role="slider"]')) || isTextEntryTarget(target)

const getMixerStripControls = (strip: HTMLElement): HTMLElement[] =>
  Array.from(strip.querySelectorAll<HTMLElement>(MIXER_STRIP_CONTROL_SELECTOR)).filter(
    (control) => control !== strip && !control.closest('.track-strip')?.isSameNode(control)
  )

const getClosestMixerStripControl = (target: HTMLElement): HTMLElement | null =>
  target.closest<HTMLElement>(MIXER_STRIP_CONTROL_SELECTOR)

const focusSiblingMixerStrip = (strip: HTMLElement, direction: 1 | -1): void => {
  const panel = strip.closest('.daw-tracks-panel')
  const strips = Array.from(
    panel?.querySelectorAll<HTMLElement>('.track-strip[tabindex="0"]') ?? []
  )
  const currentIndex = strips.indexOf(strip)
  if (currentIndex === -1 || strips.length === 0) return

  const nextIndex = (currentIndex + direction + strips.length) % strips.length
  strips[nextIndex]?.focus()
}

const focusMixerStripControl = (
  strip: HTMLElement,
  target: HTMLElement,
  direction: 1 | -1
): boolean => {
  if (shouldPreserveArrowKeyBehavior(target)) return false

  const controls = getMixerStripControls(strip)
  if (controls.length === 0) return false

  const currentControl = getClosestMixerStripControl(target)
  const currentIndex = currentControl ? controls.indexOf(currentControl) : -1
  const nextIndex =
    currentIndex === -1
      ? direction === 1
        ? 0
        : controls.length - 1
      : Math.max(0, Math.min(controls.length - 1, currentIndex + direction))

  if (nextIndex === currentIndex) return false

  controls[nextIndex]?.focus()
  return true
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

const PAN_CENTER_SNAP_THRESHOLD = 0.06
const PAN_CENTER_FINE_SNAP_THRESHOLD = 0.025
const PAN_CENTER_RESISTANCE_BAND = 0.2
const PAN_CENTER_FINE_RESISTANCE_BAND = 0.1
const PAN_CENTER_RESISTANCE_AMOUNT = 0.42

const getPanPercent = (pan: number): number => ((clamp(pan, -1, 1) + 1) / 2) * 100

const formatPanValue = (pan: number): string => {
  const normalizedPan = Number(clamp(pan, -1, 1).toFixed(2))
  if (normalizedPan === 0) return 'Center'

  const side = normalizedPan < 0 ? 'L' : 'R'
  return `${Math.round(Math.abs(normalizedPan) * 100)}% ${side}`
}

const formatCompactPanValue = (pan: number): string => {
  const normalizedPan = Number(clamp(pan, -1, 1).toFixed(2))
  if (normalizedPan === 0) return 'Center'

  const side = normalizedPan < 0 ? 'L' : 'R'
  return `${side}${Math.round(Math.abs(normalizedPan) * 100)}`
}

const getLevelPercent = (value: number): number => clamp(value, 0, 1) * 100

const formatLevelPercent = (value: number): string => `${Math.round(getLevelPercent(value))}%`

const applyPanCenterDetent = (pan: number, fine: boolean): number => {
  const clampedPan = clamp(pan, -1, 1)
  const distanceFromCenter = Math.abs(clampedPan)
  const snapThreshold = fine ? PAN_CENTER_FINE_SNAP_THRESHOLD : PAN_CENTER_SNAP_THRESHOLD
  const resistanceBand = fine ? PAN_CENTER_FINE_RESISTANCE_BAND : PAN_CENTER_RESISTANCE_BAND

  if (distanceFromCenter <= snapThreshold) return 0
  if (distanceFromCenter > resistanceBand) return clampedPan

  const resistanceRange = resistanceBand - snapThreshold
  const normalizedDistance = (distanceFromCenter - snapThreshold) / resistanceRange
  const resistedDistance =
    snapThreshold + normalizedDistance * resistanceRange * PAN_CENTER_RESISTANCE_AMOUNT

  return Math.sign(clampedPan) * resistedDistance
}

type TrackListSend = MixerSend & {
  destinationName?: string
  destinationColor?: string
}

export interface SendVisualization {
  amount: number
  color?: string
  label: string
  role?: 'source' | 'destination'
}

export type MixerDisplayMode = 'compact' | 'expanded'

export interface TrackListItem {
  id: string
  name: string
  type?: TrackType
  color?: string
  volume: number
  volumeDb?: number
  pan: number
  muted: boolean
  solo: boolean
  isArmed: boolean
  frozen?: boolean
  parentFolderId?: string | null
  folderCollapsed?: boolean
  folderDepth?: number
  folderChildCount?: number
  instrument?: TrackInstrumentSettings
  eqLow: number
  eqMid: number
  eqHigh: number
  inserts?: MixerInsertSlot[]
  sends?: TrackListSend[]
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean; color?: string }>
}

export interface TrackListProps {
  tracks: TrackListItem[]
  displayMode?: MixerDisplayMode
  searchQuery?: string
  levels?: Record<string, MeterLevel>
  sendVisualizationByTrackId?: Record<string, SendVisualization>
  selectedTrackId?: string | null
  onTrackHover?: (trackId: string | null) => void
  onSelectTrack?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onPanChange?: (trackId: string, pan: number) => void
  onEqLowChange?: (trackId: string, value: number) => void
  onEqMidChange?: (trackId: string, value: number) => void
  onEqHighChange?: (trackId: string, value: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onToggleInsertEnabled?: (trackId: string, insertId: string) => void
  onAddInsertEffect?: (trackId: string, insertId: string, effectType: EffectType) => void
  onInsertParamsChange?: (trackId: string, insertId: string, params: MixerInsertParams) => void
  onRemoveInsertEffect?: (trackId: string, insertId: string) => void
  onSendLevelChange?: (trackId: string, sendId: string, level: number) => void
  onSendModeChange?: (trackId: string, sendId: string, mode: MixerSendMode) => void
  onChannelOutputChange?: (channelId: string, destinationChannelId: string) => void
}

export interface TrackControlButtonsProps {
  track: Pick<
    TrackListItem,
    'id' | 'name' | 'type' | 'muted' | 'solo' | 'isArmed' | 'folderCollapsed' | 'instrument'
  >
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
}

interface TrackPanControlProps {
  label: string
  value: number
  variant?: MixerDisplayMode
  showValue?: boolean
  onChange?: (pan: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
}

interface MixerSendLevelControlProps {
  label: string
  value: number
  onChange?: (level: number) => void
}

const MixerSendLevelControl = ({ label, value, onChange }: MixerSendLevelControlProps) => {
  const railRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)
  const dragStartRef = useRef({ clientX: 0, value: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const levelValue = Number(clamp(value, 0, 1).toFixed(2))
  const levelPercent = getLevelPercent(levelValue)
  const valueText = formatLevelPercent(levelValue)

  const commitLevel = (nextLevel: number) => {
    onChange?.(Number(clamp(nextLevel, 0, 1).toFixed(2)))
  }

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rail = railRef.current
    if (!rail) return

    const rect = rail.getBoundingClientRect()
    const width = rect.width || 1
    const nextLevel = event.altKey
      ? dragStartRef.current.value + ((event.clientX - dragStartRef.current.clientX) / width) * 0.35
      : (event.clientX - rect.left) / width

    commitLevel(nextLevel)
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    isDraggingRef.current = true
    dragStartRef.current = { clientX: event.clientX, value: levelValue }
    setIsDragging(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (!event.altKey) updateFromPointer(event)
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    event.stopPropagation()
    isDraggingRef.current = false
    setIsDragging(false)
    event.currentTarget.releasePointerCapture?.(event.pointerId)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextLevel: number | null = null
    const step = event.altKey ? 0.01 : event.shiftKey ? 0.1 : 0.05

    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextLevel = levelValue - step
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextLevel = levelValue + step
    } else if (event.key === 'Home') {
      nextLevel = 0
    } else if (event.key === 'End') {
      nextLevel = 1
    }

    if (nextLevel === null) return

    event.preventDefault()
    event.stopPropagation()
    commitLevel(nextLevel)
  }

  const resetLevel = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    commitLevel(0)
  }

  return (
    <div
      className={`mixer-send-level${isDragging ? ' mixer-send-level--dragging' : ''}`}
      style={{ '--send-level-percent': `${levelPercent}%` } as CSSProperties}
    >
      <div
        ref={railRef}
        className="mixer-send-level__rail"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={levelValue}
        aria-valuetext={valueText}
        title={`Send level: ${valueText}`}
        onPointerDown={handlePointerDown}
        onPointerMove={(event) => {
          if (!isDraggingRef.current) return
          event.stopPropagation()
          updateFromPointer(event)
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onBlur={() => {
          if (!isDraggingRef.current) return
          isDraggingRef.current = false
          setIsDragging(false)
        }}
        onDoubleClick={resetLevel}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="mixer-send-level__line" aria-hidden="true" />
        <span className="mixer-send-level__fill" aria-hidden="true" />
        <span className="mixer-send-level__indicator" aria-hidden="true" />
        <span className="mixer-send-level__tooltip" aria-hidden="true">
          {valueText}
        </span>
      </div>
    </div>
  )
}

const TrackPanControl = ({
  label,
  value,
  variant = 'expanded',
  showValue = true,
  onChange,
  onContinuousChangeStart,
  onContinuousChangeEnd,
}: TrackPanControlProps) => {
  const railRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)
  const dragStartRef = useRef({ clientX: 0, value: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [isReturningToCenter, setIsReturningToCenter] = useState(false)
  const panValue = Number(clamp(value, -1, 1).toFixed(2))
  const panPercent = getPanPercent(panValue)
  const valueText = formatPanValue(panValue)
  const compactValueText = formatCompactPanValue(panValue)

  const commitPan = (nextPan: number) => {
    onChange?.(Number(clamp(nextPan, -1, 1).toFixed(2)))
  }

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rail = railRef.current
    if (!rail) return

    const rect = rail.getBoundingClientRect()
    const width = rect.width || 1
    const rawPan = event.altKey
      ? dragStartRef.current.value + ((event.clientX - dragStartRef.current.clientX) / width) * 0.5
      : ((event.clientX - rect.left) / width) * 2 - 1

    commitPan(applyPanCenterDetent(rawPan, event.altKey))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    isDraggingRef.current = true
    dragStartRef.current = { clientX: event.clientX, value: panValue }
    setIsDragging(true)
    setIsReturningToCenter(false)
    event.currentTarget.setPointerCapture?.(event.pointerId)
    onContinuousChangeStart?.()
    if (!event.altKey) updateFromPointer(event)
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    event.stopPropagation()
    isDraggingRef.current = false
    setIsDragging(false)
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    onContinuousChangeEnd?.()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let nextPan: number | null = null
    const step = event.altKey ? 0.01 : event.shiftKey ? 0.1 : 0.05

    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextPan = panValue - step
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextPan = panValue + step
    } else if (event.key === 'Home') {
      nextPan = -1
    } else if (event.key === 'End') {
      nextPan = 1
    }

    if (nextPan === null) return

    event.preventDefault()
    event.stopPropagation()
    commitPan(nextPan)
  }

  const resetToCenter = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsReturningToCenter(true)
    commitPan(0)
    window.setTimeout(() => setIsReturningToCenter(false), 190)
  }

  return (
    <div
      className={`track-pan-control track-pan-control--${variant}${isDragging ? ' track-pan-control--dragging' : ''}${isReturningToCenter ? ' track-pan-control--returning' : ''}`}
      style={{ '--pan-percent': `${panPercent}%` } as CSSProperties}
    >
      <div
        ref={railRef}
        className="track-pan-control__rail"
        role="slider"
        tabIndex={0}
        aria-label={`${label} pan`}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={panValue}
        aria-valuetext={valueText}
        title={valueText}
        onPointerDown={handlePointerDown}
        onPointerMove={(event) => {
          if (!isDraggingRef.current) return
          event.stopPropagation()
          updateFromPointer(event)
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onBlur={() => {
          if (!isDraggingRef.current) return
          isDraggingRef.current = false
          setIsDragging(false)
          onContinuousChangeEnd?.()
        }}
        onDoubleClick={resetToCenter}
        onKeyDown={handleKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="track-pan-control__line" aria-hidden="true" />
        <span className="track-pan-control__detent" aria-hidden="true" />
        <span className="track-pan-control__indicator" aria-hidden="true" />
        <span className="track-pan-control__tooltip" aria-hidden="true">
          {valueText}
        </span>
      </div>
      {showValue ? <div className="track-pan-control__value">{compactValueText}</div> : null}
    </div>
  )
}

export const TrackControlButtons = ({
  track,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
  onToggleFolderCollapse,
}: TrackControlButtonsProps) => {
  const handleButtonClick =
    (handler: ((trackId: string) => void) | undefined) =>
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      handler?.(track.id)
    }

  const isFolder = track.type === 'folder'
  const trackTypeLabel = isFolder ? 'Folder' : track.type === 'midi' ? 'MIDI' : 'Audio'

  return (
    <div className="track-strip__buttons">
      <span
        className={`track-type-badge track-type-badge--${track.type ?? 'audio'}`}
        title={`${trackTypeLabel} track`}
        aria-label={`${trackTypeLabel} track`}
        onClick={(event) => event.stopPropagation()}
      >
        {trackTypeLabel}
      </span>
      {isFolder ? (
        <button
          className="track-btn"
          title={track.folderCollapsed ? 'Expand folder' : 'Collapse folder'}
          aria-label={`${track.folderCollapsed ? 'Expand' : 'Collapse'} folder: ${track.name}`}
          aria-expanded={!track.folderCollapsed}
          onClick={handleButtonClick(onToggleFolderCollapse)}
          type="button"
        >
          {track.folderCollapsed ? (
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <ChevronDown size={13} strokeWidth={2.2} aria-hidden="true" />
          )}
        </button>
      ) : (
        <button
          className={`track-btn track-btn--arm${track.isArmed ? ' track-btn--active' : ''}`}
          title="Arm track for recording"
          aria-label={`Arm track for recording: ${track.name}`}
          aria-pressed={track.isArmed}
          onClick={handleButtonClick(onToggleArm)}
          type="button"
        >
          R
        </button>
      )}
      <button
        className={`track-btn track-btn--mute${track.muted ? ' track-btn--active' : ''}`}
        title="Mute"
        aria-label={`Mute ${track.name}`}
        aria-pressed={track.muted}
        onClick={handleButtonClick(onToggleMute)}
        type="button"
      >
        M
      </button>
      <button
        className={`track-btn track-btn--solo${track.solo ? ' track-btn--active' : ''}`}
        title="Solo"
        aria-label={`Solo ${track.name}`}
        aria-pressed={track.solo}
        onClick={handleButtonClick(onToggleSolo)}
        type="button"
      >
        S
      </button>
    </div>
  )
}

export const TrackList = memo(
  ({
    tracks,
    displayMode = 'expanded',
    searchQuery = '',
    levels = {},
    sendVisualizationByTrackId = {},
    selectedTrackId,
    onTrackHover,
    onSelectTrack,
    onToggleMute,
    onToggleSolo,
    onToggleArm,
    onToggleFolderCollapse,
    onVolumeChange,
    onPanChange,
    onEqLowChange,
    onEqMidChange,
    onEqHighChange,
    onContinuousChangeStart,
    onContinuousChangeEnd,
    onToggleInsertEnabled,
    onAddInsertEffect,
    onInsertParamsChange,
    onRemoveInsertEffect,
    onSendLevelChange,
    onSendModeChange,
    onChannelOutputChange,
  }: TrackListProps) => {
    const isCompact = displayMode === 'compact'
    const trimmedSearchQuery = searchQuery.trim()

    const handleEqLowChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqLowChange?.(trackId, value)
    }

    const handleEqMidChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqMidChange?.(trackId, value)
    }

    const handleEqHighChange = (trackId: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      onEqHighChange?.(trackId, value)
    }

    const renderTrackName = (name: string) => {
      if (!trimmedSearchQuery) return name

      const matchIndex = name.toLowerCase().indexOf(trimmedSearchQuery.toLowerCase())
      if (matchIndex === -1) return name

      const beforeMatch = name.slice(0, matchIndex)
      const match = name.slice(matchIndex, matchIndex + trimmedSearchQuery.length)
      const afterMatch = name.slice(matchIndex + trimmedSearchQuery.length)

      return (
        <>
          {beforeMatch}
          <mark className="track-strip__name-match">{match}</mark>
          {afterMatch}
        </>
      )
    }

    return (
      <div className="daw-tracks-panel">
        {tracks.length === 0 ? (
          <div className="mixer-search-empty" role="status">
            No tracks match
          </div>
        ) : null}
        {tracks.map((track, index) => {
          const trackColor = track.color ?? TRACK_COLORS[index % TRACK_COLORS.length]
          const isFolder = track.type === 'folder'
          const folderChildCount = track.folderChildCount ?? 0
          const folderChildLabel = `${folderChildCount} ${folderChildCount === 1 ? 'track' : 'tracks'}`
          const sendVisualization = sendVisualizationByTrackId[track.id]
          const sendAmountLabel = sendVisualization
            ? `${Math.round(sendVisualization.amount * 100)}%`
            : ''

          return (
            <div
              className={`track-strip track-strip--${displayMode}${track.isArmed ? ' track-strip--armed' : ''}${track.frozen ? ' track-strip--frozen' : ''}${isFolder ? ` track-strip--folder track-strip--folder-${track.folderCollapsed ? 'collapsed' : 'expanded'}` : ''}${selectedTrackId === track.id ? ' track-strip--selected' : ''}${sendVisualization ? ` track-strip--send-highlight track-strip--send-${sendVisualization.role ?? 'source'}` : ''}`}
              key={track.id}
              data-send-role={sendVisualization ? (sendVisualization.role ?? 'source') : undefined}
              style={
                {
                  '--track-color': trackColor,
                  ...(sendVisualization
                    ? {
                        '--send-color': sendVisualization.color ?? 'var(--accent-blue)',
                        '--send-amount': `${Math.round(sendVisualization.amount * 100)}%`,
                      }
                    : {}),
                } as React.CSSProperties
              }
              onClick={() => onSelectTrack?.(track.id)}
              onMouseEnter={() => onTrackHover?.(track.id)}
              onMouseLeave={() => onTrackHover?.(null)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault()
                  e.stopPropagation()
                  focusSiblingMixerStrip(e.currentTarget, e.shiftKey ? -1 : 1)
                  return
                }

                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelectTrack?.(track.id)
                  return
                }

                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  const didFocusControl = focusMixerStripControl(
                    e.currentTarget,
                    e.target as HTMLElement,
                    e.key === 'ArrowDown' ? 1 : -1
                  )

                  if (didFocusControl) {
                    e.preventDefault()
                    e.stopPropagation()
                  }
                }
              }}
            >
              <div className="track-strip__name">
                <div
                  className="track-strip__color-bar"
                  style={{
                    backgroundColor: trackColor,
                  }}
                />
                <span
                  className="track-strip__folder-indent"
                  style={{ width: `${(track.folderDepth ?? 0) * 14}px` }}
                  aria-hidden="true"
                />
                {isFolder ? <Folder size={14} strokeWidth={2.1} aria-hidden="true" /> : null}
                <span className="track-strip__name-text">{renderTrackName(track.name)}</span>
                {!isCompact && track.frozen && (
                  <span
                    className="track-strip__frozen"
                    title="Track is frozen"
                    aria-label="Track is frozen"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Snowflake size={12} strokeWidth={2.2} aria-hidden="true" />
                    Frozen
                  </span>
                )}
                {!isCompact && sendVisualization ? (
                  <span
                    className="track-strip__send-amount"
                    aria-label={`${track.name} send to ${sendVisualization.label}: ${sendAmountLabel}`}
                    title={`Send to ${sendVisualization.label}: ${sendAmountLabel}`}
                  >
                    {sendAmountLabel}
                  </span>
                ) : null}
              </div>

              <div className="track-strip__body">
                <div className="track-strip__section track-strip__section--utilities">
                  <TrackControlButtons
                    track={track}
                    onToggleArm={onToggleArm}
                    onToggleMute={onToggleMute}
                    onToggleSolo={onToggleSolo}
                    onToggleFolderCollapse={onToggleFolderCollapse}
                  />
                </div>

                {isFolder ? (
                  <button
                    className="track-strip__section track-strip__folder-summary"
                    type="button"
                    aria-label={`Folder ${track.name}: ${folderChildLabel}, ${
                      track.folderCollapsed ? 'collapsed' : 'expanded'
                    }`}
                    aria-expanded={!track.folderCollapsed}
                    onClick={(event) => {
                      event.stopPropagation()
                      onToggleFolderCollapse?.(track.id)
                    }}
                  >
                    <span className="track-strip__folder-summary-icon" aria-hidden="true">
                      {track.folderCollapsed ? (
                        <ChevronRight size={16} strokeWidth={2.3} />
                      ) : (
                        <ChevronDown size={16} strokeWidth={2.3} />
                      )}
                    </span>
                    <span className="track-strip__folder-count" aria-label={folderChildLabel}>
                      <strong>{folderChildCount}</strong>
                      <span>{folderChildCount === 1 ? 'track' : 'tracks'}</span>
                    </span>
                    <span className="track-strip__folder-state">
                      {track.folderCollapsed ? 'Collapsed' : 'Expanded'}
                    </span>
                  </button>
                ) : (
                  <div className="track-strip__section track-strip__section--meter">
                    <TrackMeter level={levels[track.id] ?? 0} />
                  </div>
                )}

                {!isFolder ? (
                  <div className="track-strip__section track-strip__section--fader">
                    <MixerFader
                      label={track.name}
                      value={track.volume}
                      volumeDb={track.volumeDb}
                      onChange={(volume) => onVolumeChange?.(track.id, volume)}
                      onContinuousChangeStart={onContinuousChangeStart}
                      onContinuousChangeEnd={onContinuousChangeEnd}
                    />
                  </div>
                ) : null}

                {!isFolder ? (
                  <div className="track-strip__section track-strip__section--pan">
                    <div className="track-strip__control-header">
                      <div className="track-strip__label">Pan</div>
                    </div>
                    <TrackPanControl
                      label={track.name}
                      value={track.pan}
                      variant={displayMode}
                      showValue={!isCompact}
                      onChange={(pan) => onPanChange?.(track.id, pan)}
                      onContinuousChangeStart={onContinuousChangeStart}
                      onContinuousChangeEnd={onContinuousChangeEnd}
                    />
                  </div>
                ) : null}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--advanced" open>
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>Inserts</span>
                    </summary>
                    <MixerInsertSlots
                      channelName={track.name}
                      inserts={track.inserts ?? []}
                      effectOptions={INSERT_EFFECT_OPTIONS}
                      onToggleInsertEnabled={(insertId) =>
                        onToggleInsertEnabled?.(track.id, insertId)
                      }
                      onAddInsertEffect={(insertId, effectType) =>
                        onAddInsertEffect?.(track.id, insertId, effectType)
                      }
                      onInsertParamsChange={(insertId, params) =>
                        onInsertParamsChange?.(track.id, insertId, params)
                      }
                      onRemoveInsertEffect={(insertId) =>
                        onRemoveInsertEffect?.(track.id, insertId)
                      }
                    />
                  </details>
                ) : null}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--advanced" open>
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>Sends</span>
                    </summary>
                    {track.sends && track.sends.length > 0 ? (
                      track.sends.map((send) => {
                        const destinationLabel = send.destinationName ?? send.destinationChannelId
                        const currentSendMode = send.mode ?? 'post'
                        const commitSendMode = (mode: MixerSendMode) => {
                          onSendModeChange?.(track.id, send.id, mode)
                        }
                        const handleSendModeKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
                          let nextMode: MixerSendMode | null = null

                          if (event.key === 'ArrowLeft') {
                            nextMode = 'pre'
                          } else if (event.key === 'ArrowRight') {
                            nextMode = 'post'
                          } else if (event.key === ' ' || event.key === 'Spacebar') {
                            nextMode = currentSendMode === 'pre' ? 'post' : 'pre'
                          } else if (event.key === 'Enter') {
                            const focusedMode = (event.target as HTMLElement).closest<HTMLElement>(
                              '[data-send-mode]'
                            )?.dataset.sendMode
                            nextMode =
                              focusedMode === 'pre' || focusedMode === 'post'
                                ? focusedMode
                                : currentSendMode
                          }

                          if (!nextMode) return

                          event.preventDefault()
                          event.stopPropagation()
                          commitSendMode(nextMode)
                          event.currentTarget
                            .querySelector<HTMLElement>(`[data-send-mode="${nextMode}"]`)
                            ?.focus()
                        }
                        const destinationStyle = {
                          '--send-destination-color':
                            send.destinationColor ?? 'var(--accent-blue, #99c9ff)',
                        } as CSSProperties

                        return (
                          <label className="mixer-send" key={send.id}>
                            <span className="mixer-send__header">
                              <span className="mixer-send__destination" style={destinationStyle}>
                                <span className="mixer-send__destination-chip" aria-hidden="true" />
                                {destinationLabel}
                              </span>
                              <span className="mixer-send__value">
                                {formatLevelPercent(send.level)}
                              </span>
                            </span>
                            <MixerSendLevelControl
                              value={send.level}
                              label={`${track.name} send to ${destinationLabel}`}
                              onChange={(level) => onSendLevelChange?.(track.id, send.id, level)}
                            />
                            <span
                              className="mixer-send__mode"
                              role="group"
                              aria-label={`${track.name} ${destinationLabel} send mode`}
                              onKeyDown={handleSendModeKeyDown}
                            >
                              {(['pre', 'post'] as const).map((mode) => (
                                <button
                                  className={`mixer-send__mode-option${currentSendMode === mode ? ' mixer-send__mode-option--active' : ''}`}
                                  type="button"
                                  data-send-mode={mode}
                                  aria-label={`${track.name} ${destinationLabel} ${mode} send mode`}
                                  aria-pressed={currentSendMode === mode}
                                  key={mode}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    commitSendMode(mode)
                                  }}
                                >
                                  {mode.toUpperCase()}
                                </button>
                              ))}
                            </span>
                          </label>
                        )
                      })
                    ) : (
                      <div className="mixer-slot mixer-slot--placeholder">None</div>
                    )}
                    <div className="mixer-routing-block">
                      <div className="mixer-routing-block__label">
                        <Route size={13} strokeWidth={2.1} aria-hidden="true" />
                        Output
                      </div>
                      <label className="mixer-routing-row">
                        <select
                          className="mixer-routing-select"
                          value={track.outputChannelId}
                          title={`Output: ${
                            (track.outputDestinations ?? []).find(
                              (destination) => destination.id === track.outputChannelId
                            )?.name ?? 'None'
                          }`}
                          aria-label={`${track.name} output routing`}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            event.stopPropagation()
                            onChannelOutputChange?.(track.id, event.target.value)
                          }}
                        >
                          {(track.outputDestinations ?? []).map((destination) => (
                            <option
                              key={destination.id}
                              value={destination.id}
                              disabled={destination.disabled}
                            >
                              {destination.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </details>
                ) : null}

                {!isCompact && !isFolder ? (
                  <details className="track-strip__section track-strip__section--eq">
                    <summary
                      className="track-strip__section-header"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span>EQ</span>
                    </summary>
                    <div className="track-strip__eq-controls">
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">Low</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqLow}
                          title={`EQ Low: ${track.eqLow}dB`}
                          aria-label={`${track.name} low EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqLowChange(track.id)}
                          className="track-eq-slider track-eq-slider--low"
                        />
                      </div>
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">Mid</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqMid}
                          title={`EQ Mid: ${track.eqMid}dB`}
                          aria-label={`${track.name} mid EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqMidChange(track.id)}
                          className="track-eq-slider track-eq-slider--mid"
                        />
                      </div>
                      <div className="track-strip__eq-band">
                        <label className="track-strip__label">High</label>
                        <input
                          type="range"
                          min="-12"
                          max="12"
                          step="0.1"
                          value={track.eqHigh}
                          title={`EQ High: ${track.eqHigh}dB`}
                          aria-label={`${track.name} high EQ`}
                          onPointerDown={() => onContinuousChangeStart?.()}
                          onPointerUp={() => onContinuousChangeEnd?.()}
                          onPointerCancel={() => onContinuousChangeEnd?.()}
                          onBlur={() => onContinuousChangeEnd?.()}
                          onChange={handleEqHighChange(track.id)}
                          className="track-eq-slider track-eq-slider--high"
                        />
                      </div>
                    </div>
                  </details>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    )
  }
)
