import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type {
  AutomationDisplayMode,
  AutomationPoint,
  AutomationTarget,
  TimelineMarker,
  TimelineState,
  TimePosition,
  Clip,
  Track,
} from '../types'
import {
  beatsToTimePosition,
  durationTimePositionToBeats,
  getClipLoopSourceDurationBeats,
  getMeasureBeatLength,
  getTimeSignatureBeatUnit,
  markerPositionToBeats,
  normalizeTimeSelection,
  setTimeSelectionInTimeline,
  timePositionToBeats,
  type TimeSignature,
} from '../operations'
import { getMarkerDisplayColor, getMarkerSectionRegions } from '../markers'
import { getVisibleTracks, isFolderTrack } from '../trackFolders'
import {
  deleteAutomationPoint,
  findAutomationLane,
  getAutomationDisplayMode,
  interpolateAutomationValue,
  setAutomationPoint,
  sortAutomationPoints,
  updateAutomationPointCurve,
  updateAutomationPoint,
} from '../automation'
import { getClipManualFadeBeats, normalizeClipGain } from '../../audio/clipEnvelope'

const TRACK_HEIGHT = 80
const AUTOMATION_LANE_EXPANDED_HEIGHT = 42
const AUTOMATION_LANE_COMPACT_HEIGHT = 22
const TRACK_HEADER_WIDTH = 180
const HEADER_HEIGHT = 42
const MARKER_LANE_HEIGHT = 22
const RULER_LANE_HEIGHT = HEADER_HEIGHT - MARKER_LANE_HEIGHT
const MARKER_TAB_HEIGHT = 16
const MARKER_TAB_MIN_WIDTH = 28
const MARKER_TAB_MAX_WIDTH = 96
const MARKER_TAB_PADDING_X = 6
const MIN_ZOOM = 0.1
const MAX_ZOOM = 10
const RESIZE_HANDLE_WIDTH = 8
const FADE_DURATION_HANDLE_HIT_WIDTH = 12
const FADE_DURATION_HANDLE_HIT_HEIGHT = 22
const FADE_HANDLE_VISUAL_RADIUS = 4
const MAX_FADE_DURATION_RATIO = 0.95
const LOOP_HANDLE_HIT_WIDTH = 18
const CLIP_LOOP_HANDLE_HIT_HEIGHT = 34
const SNAP_RESOLUTION = 0.25
const TIMELINE_TICK_EPSILON = 0.0001
const MIN_LOOP_REGION_BEATS = SNAP_RESOLUTION
const CLIP_OVERLAP_LANE_OFFSET = 5
const MAX_CLIP_OVERLAP_LANES = 3
const AUTOMATION_TOOLTIP_WIDTH = 120
const AUTOMATION_TOOLTIP_HEIGHT = 24
const AUTOMATION_TOOLTIP_OFFSET = 12
const AUTOMATION_FINE_DRAG_SCALE = 0.25
const AUTOMATION_COARSE_DRAG_SCALE = 2
interface AutomationLaneColor {
  accent: string
  line: string
  fill: string
  border: string
}

interface TimelineCanvasTheme {
  surface: string
  surfaceSoft: string
  gridBar: string
  gridBeat: string
  gridSubdivision: string
  rowDivider: string
  rulerMarkerLane: string
  rulerDivider: string
  rulerText: string
  rulerBar: string
  rulerBeat: string
  rulerSubdivision: string
  rulerCompound: string
  markerText: string
  markerStroke: string
  loopFill: string
  loopHeaderFill: string
  loopDisabledFill: string
  loopDisabledHeaderFill: string
  loopHandle: string
  loopDisabledHandle: string
  loopHandleLine: string
  loopDisabledHandleLine: string
  selection: string
  selectionGlow: string
  selectionHandle: string
  groupSelection: string
  groupSelectionGlow: string
  groupSelectionHandle: string
  timeSelectionFill: string
  timeSelectionHeaderFill: string
  timeSelectionStroke: string
  recording: string
  recordingFillStart: string
  recordingFillEnd: string
  recordingShadow: string
  recordingWaveform: string
  recordingWaveformFill: string
  clipFill: string
  clipText: string
  clipLabelBackground: string
  clipGainBackground: string
  clipGainText: string
  clipWaveform: string
  waveformCenter: string
  waveformFillEdge: string
  waveformFill: string
  midi: string
  midiFillStart: string
  midiFillEnd: string
  midiShadow: string
  midiNote: string
  midiNoteEmpty: string
  midiBadgeBackground: string
  midiBadgeBorder: string
  midiOverlap: string
  darkStroke: string
  loopOverlayFill: string
  loopOverlayStroke: string
  loopOverlayStripe: string
  loopHandleFill: string
  loopHandleIdleFill: string
  fadeFill: string
  fadeStroke: string
  crossfadeFill: string
  crossfadeStroke: string
  automationLane: string
  automationLaneCollapsed: string
  automationMidline: string
  automationPointSelectedStroke: string
  folderFill: string
  folderSelectedFill: string
  folderAccent: string
  laneDivider: string
  marqueeFill: string
  marqueeStroke: string
  playhead: string
  automation: Record<AutomationLaneColorKey, AutomationLaneColor>
}

type AutomationLaneColorKey =
  | 'volume'
  | 'pan'
  | 'eq'
  | 'filter'
  | 'delay'
  | 'compressor'
  | 'send'
  | 'fallback'

const readCssToken = (style: CSSStyleDeclaration, token: string): string =>
  style.getPropertyValue(token).trim()

const getTimelineCanvasTheme = (source: Element): TimelineCanvasTheme => {
  const style = getComputedStyle(source)
  const token = (name: string) => readCssToken(style, name)
  const automationColor = (name: AutomationLaneColorKey): AutomationLaneColor => ({
    accent: token(`--wf-automation-${name}`),
    line: token(`--wf-automation-${name}-line`),
    fill: token(`--wf-automation-${name}-fill`),
    border: token(`--wf-automation-${name}-border`),
  })

  return {
    surface: token('--wf-timeline-surface'),
    surfaceSoft: token('--wf-timeline-surface-soft'),
    gridBar: token('--wf-timeline-grid-bar'),
    gridBeat: token('--wf-timeline-grid-beat'),
    gridSubdivision: token('--wf-timeline-grid-subdivision'),
    rowDivider: token('--wf-timeline-row-divider'),
    rulerMarkerLane: token('--wf-timeline-ruler-marker-lane'),
    rulerDivider: token('--wf-timeline-ruler-divider'),
    rulerText: token('--wf-timeline-ruler-text'),
    rulerBar: token('--wf-timeline-ruler-bar'),
    rulerBeat: token('--wf-timeline-ruler-beat'),
    rulerSubdivision: token('--wf-timeline-ruler-subdivision'),
    rulerCompound: token('--wf-timeline-ruler-compound'),
    markerText: token('--wf-timeline-marker-text'),
    markerStroke: token('--wf-timeline-marker-stroke'),
    loopFill: token('--wf-timeline-loop-fill'),
    loopHeaderFill: token('--wf-timeline-loop-header-fill'),
    loopDisabledFill: token('--wf-timeline-loop-disabled-fill'),
    loopDisabledHeaderFill: token('--wf-timeline-loop-disabled-header-fill'),
    loopHandle: token('--wf-timeline-loop-handle'),
    loopDisabledHandle: token('--wf-timeline-loop-disabled-handle'),
    loopHandleLine: token('--wf-timeline-loop-handle-line'),
    loopDisabledHandleLine: token('--wf-timeline-loop-disabled-handle-line'),
    selection: token('--wf-timeline-selection'),
    selectionGlow: token('--wf-timeline-selection-glow'),
    selectionHandle: token('--wf-timeline-selection-handle'),
    groupSelection: token('--wf-timeline-group-selection'),
    groupSelectionGlow: token('--wf-timeline-group-selection-glow'),
    groupSelectionHandle: token('--wf-timeline-group-selection-handle'),
    timeSelectionFill: token('--wf-timeline-selection-fill'),
    timeSelectionHeaderFill: token('--wf-timeline-time-selection-header-fill'),
    timeSelectionStroke: token('--wf-timeline-time-selection-stroke'),
    recording: token('--wf-timeline-recording'),
    recordingFillStart: token('--wf-timeline-recording-fill-start'),
    recordingFillEnd: token('--wf-timeline-recording-fill-end'),
    recordingShadow: token('--wf-timeline-recording-shadow'),
    recordingWaveform: token('--wf-timeline-recording-waveform'),
    recordingWaveformFill: token('--wf-timeline-recording-waveform-fill'),
    clipFill: token('--wf-timeline-clip-fill'),
    clipText: token('--wf-timeline-clip-text'),
    clipLabelBackground: token('--wf-timeline-clip-label-background'),
    clipGainBackground: token('--wf-timeline-clip-gain-background'),
    clipGainText: token('--wf-timeline-clip-gain-text'),
    clipWaveform: token('--wf-timeline-clip-waveform'),
    waveformCenter: token('--wf-timeline-waveform-center'),
    waveformFillEdge: token('--wf-timeline-waveform-fill-edge'),
    waveformFill: token('--wf-timeline-waveform-fill'),
    midi: token('--wf-timeline-midi'),
    midiFillStart: token('--wf-timeline-midi-fill-start'),
    midiFillEnd: token('--wf-timeline-midi-fill-end'),
    midiShadow: token('--wf-timeline-midi-shadow'),
    midiNote: token('--wf-timeline-midi-note'),
    midiNoteEmpty: token('--wf-timeline-midi-note-empty'),
    midiBadgeBackground: token('--wf-timeline-midi-badge-background'),
    midiBadgeBorder: token('--wf-timeline-midi-badge-border'),
    midiOverlap: token('--wf-timeline-midi-overlap'),
    darkStroke: token('--wf-timeline-dark-stroke'),
    loopOverlayFill: token('--wf-timeline-loop-overlay-fill'),
    loopOverlayStroke: token('--wf-timeline-loop-overlay-stroke'),
    loopOverlayStripe: token('--wf-timeline-loop-overlay-stripe'),
    loopHandleFill: token('--wf-timeline-loop-handle-fill'),
    loopHandleIdleFill: token('--wf-timeline-loop-handle-idle-fill'),
    fadeFill: token('--wf-timeline-fade-fill'),
    fadeStroke: token('--wf-timeline-fade-stroke'),
    crossfadeFill: token('--wf-timeline-crossfade-fill'),
    crossfadeStroke: token('--wf-timeline-crossfade-stroke'),
    automationLane: token('--wf-timeline-automation-lane'),
    automationLaneCollapsed: token('--wf-timeline-automation-lane-collapsed'),
    automationMidline: token('--wf-timeline-automation-midline'),
    automationPointSelectedStroke: token('--wf-timeline-automation-point-selected-stroke'),
    folderFill: token('--wf-timeline-folder-fill'),
    folderSelectedFill: token('--wf-timeline-folder-selected-fill'),
    folderAccent: token('--wf-timeline-folder-accent'),
    laneDivider: token('--wf-timeline-lane-divider'),
    marqueeFill: token('--wf-timeline-marquee-fill'),
    marqueeStroke: token('--wf-timeline-marquee-stroke'),
    playhead: token('--wf-timeline-playhead'),
    automation: {
      volume: automationColor('volume'),
      pan: automationColor('pan'),
      eq: automationColor('eq'),
      filter: automationColor('filter'),
      delay: automationColor('delay'),
      compressor: automationColor('compressor'),
      send: automationColor('send'),
      fallback: automationColor('fallback'),
    },
  }
}

export interface TimelineViewport {
  scrollX: number
  zoom: number
  pixelsPerBeat: number
  beatsPerBar: number
  timeSignature: TimeSignature
}

export interface ClipHitResult {
  clip: Clip
  trackIndex: number
  edge: 'left' | 'right' | 'body' | 'fade-in' | 'fade-out' | 'loop' | null
}

export interface TimelineClipRect {
  clipId: string
  trackIndex: number
  left: number
  top: number
  right: number
  bottom: number
}

export interface TimelineMarqueeRect {
  left: number
  top: number
  right: number
  bottom: number
}

interface ClipOverlapVisual {
  lane: number
  hasOverlap: boolean
  crossfadeInBeats: number
  crossfadeOutBeats: number
}

interface MidiNotePreviewRect {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export const getDefaultViewport = (
  beatsPerBar = 4,
  timeSignature: TimeSignature = [4, 4]
): TimelineViewport => ({
  scrollX: 0,
  zoom: 1,
  pixelsPerBeat: 50,
  beatsPerBar,
  timeSignature,
})

export const visibleGridLeft = TRACK_HEADER_WIDTH

const AUTOMATION_EFFECT_LABELS: Record<string, string> = {
  compressor: 'Compressor',
  delay: 'Delay',
  filter: 'Filter',
  reverb: 'Reverb',
}

const AUTOMATION_PARAMETER_LABELS: Record<string, string> = {
  cutoff: 'Cutoff',
  feedback: 'Feedback',
  resonance: 'Resonance',
  ratio: 'Ratio',
  delayTime: 'Time',
  threshold: 'Threshold',
  wet: 'Mix',
}

const AUTOMATION_LANE_COLOR_TOKENS: Record<AutomationLaneColorKey, AutomationLaneColor> = {
  volume: {
    accent: 'var(--wf-automation-volume)',
    line: 'var(--wf-automation-volume-line)',
    fill: 'var(--wf-automation-volume-fill)',
    border: 'var(--wf-automation-volume-border)',
  },
  pan: {
    accent: 'var(--wf-automation-pan)',
    line: 'var(--wf-automation-pan-line)',
    fill: 'var(--wf-automation-pan-fill)',
    border: 'var(--wf-automation-pan-border)',
  },
  eq: {
    accent: 'var(--wf-automation-eq)',
    line: 'var(--wf-automation-eq-line)',
    fill: 'var(--wf-automation-eq-fill)',
    border: 'var(--wf-automation-eq-border)',
  },
  filter: {
    accent: 'var(--wf-automation-filter)',
    line: 'var(--wf-automation-filter-line)',
    fill: 'var(--wf-automation-filter-fill)',
    border: 'var(--wf-automation-filter-border)',
  },
  delay: {
    accent: 'var(--wf-automation-delay)',
    line: 'var(--wf-automation-delay-line)',
    fill: 'var(--wf-automation-delay-fill)',
    border: 'var(--wf-automation-delay-border)',
  },
  compressor: {
    accent: 'var(--wf-automation-compressor)',
    line: 'var(--wf-automation-compressor-line)',
    fill: 'var(--wf-automation-compressor-fill)',
    border: 'var(--wf-automation-compressor-border)',
  },
  send: {
    accent: 'var(--wf-automation-send)',
    line: 'var(--wf-automation-send-line)',
    fill: 'var(--wf-automation-send-fill)',
    border: 'var(--wf-automation-send-border)',
  },
  fallback: {
    accent: 'var(--wf-automation-fallback)',
    line: 'var(--wf-automation-fallback-line)',
    fill: 'var(--wf-automation-fallback-fill)',
    border: 'var(--wf-automation-fallback-border)',
  },
}

export const getAutomationLaneColor = (target: AutomationTarget) => {
  if (target.type === 'track-volume' || target.type === 'master-volume') {
    return AUTOMATION_LANE_COLOR_TOKENS.volume
  }
  if (target.type === 'track-pan') return AUTOMATION_LANE_COLOR_TOKENS.pan
  if (target.type === 'eq-band') return AUTOMATION_LANE_COLOR_TOKENS.eq
  if (target.type === 'send-level') return AUTOMATION_LANE_COLOR_TOKENS.send
  if (target.type === 'effect-param') {
    if (target.effectName === 'filter') return AUTOMATION_LANE_COLOR_TOKENS.filter
    if (target.effectName === 'delay') return AUTOMATION_LANE_COLOR_TOKENS.delay
    if (target.effectName === 'compressor') return AUTOMATION_LANE_COLOR_TOKENS.compressor
  }
  return AUTOMATION_LANE_COLOR_TOKENS.fallback
}

const getAutomationLaneColorKey = (target: AutomationTarget): AutomationLaneColorKey => {
  if (target.type === 'track-volume' || target.type === 'master-volume') return 'volume'
  if (target.type === 'track-pan') return 'pan'
  if (target.type === 'eq-band') return 'eq'
  if (target.type === 'send-level') return 'send'
  if (target.type === 'effect-param') {
    if (target.effectName === 'filter') return 'filter'
    if (target.effectName === 'delay') return 'delay'
    if (target.effectName === 'compressor') return 'compressor'
  }
  return 'fallback'
}

const toHumanAutomationLabel = (value: string | undefined, fallback: string): string => {
  if (!value) return fallback

  return value
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export const getAutomationLaneLabel = (target: AutomationTarget): string => {
  if (target.type === 'track-volume') return 'Volume'
  if (target.type === 'track-pan') return 'Pan'
  if (target.type === 'eq-band') return target.label ?? `EQ ${target.band}`
  if (target.type === 'send-level') return target.sendName ?? 'Send'
  if (target.type === 'master-volume') return 'Master'
  if (target.type === 'effect-param') {
    const effect =
      (target.effectName ? AUTOMATION_EFFECT_LABELS[target.effectName] : undefined) ??
      toHumanAutomationLabel(target.effectName, 'Effect')
    const parameter =
      (target.parameterId ? AUTOMATION_PARAMETER_LABELS[target.parameterId] : undefined) ??
      target.parameterName ??
      toHumanAutomationLabel(target.parameterId, 'Parameter')
    return `${effect} ${parameter}`
  }
  return 'Parameter'
}

const linearGainToDb = (gain: number): number => {
  if (gain <= 0) return -60
  return 20 * Math.log10(gain)
}

export const formatAutomationValueLabel = (target: AutomationTarget, value: number): string => {
  if (target.type === 'track-volume' || target.type === 'master-volume') {
    return `${getAutomationLaneLabel(target)}: ${linearGainToDb(value).toFixed(1)} dB`
  }

  if (target.type === 'track-pan') {
    if (Math.abs(value) < 0.005) return 'Pan: C'
    const side = value < 0 ? 'L' : 'R'
    return `Pan: ${side} ${Math.round(Math.abs(value) * 100)}%`
  }

  if (target.type === 'send-level') {
    return `${getAutomationLaneLabel(target)}: ${Math.round(value * 100)}%`
  }

  if (target.type === 'eq-band') {
    return `${getAutomationLaneLabel(target)}: ${value.toFixed(1)} dB`
  }

  if (target.type === 'effect-param') {
    if (target.parameterId === 'cutoff') {
      return `${getAutomationLaneLabel(target).replace(/^Filter\s+/, '')}: ${Math.round(value)} Hz`
    }
    if (target.parameterId === 'feedback' || target.parameterId === 'wet') {
      return `${getAutomationLaneLabel(target).replace(/^(Delay|Reverb)\s+/, '')}: ${Math.round(value * 100)}%`
    }
    if (target.parameterId === 'threshold') {
      return `${getAutomationLaneLabel(target).replace(/^Compressor\s+/, '')}: ${value.toFixed(1)} dB`
    }
  }

  return `${getAutomationLaneLabel(target)}: ${value.toFixed(2)}`
}

export const getAutomationLaneValueRange = (
  target: AutomationTarget
): { min: number; max: number; defaultValue: number } => {
  if (target.type === 'track-pan') return { min: -1, max: 1, defaultValue: 0 }
  if (target.type === 'eq-band') return { min: -12, max: 12, defaultValue: 0 }
  if (target.type === 'effect-param') {
    if (target.parameterId === 'cutoff') return { min: 20, max: 20000, defaultValue: 1200 }
    if (target.parameterId === 'feedback') return { min: 0, max: 0.95, defaultValue: 0.3 }
    if (target.parameterId === 'delayTime') return { min: 0, max: 1, defaultValue: 0.25 }
    if (target.parameterId === 'threshold') return { min: -60, max: 0, defaultValue: -24 }
    return { min: 0, max: 1, defaultValue: 0.5 }
  }
  return { min: 0, max: 1, defaultValue: 1 }
}

export const getAutomationTargetsForTrack = (
  track: Track,
  extraTargets: AutomationTarget[] = []
): AutomationTarget[] => [
  { type: 'track-volume', trackId: track.id },
  { type: 'track-pan', trackId: track.id },
  ...extraTargets.filter(
    (target) =>
      (target.type === 'eq-band' ||
        target.type === 'send-level' ||
        target.type === 'effect-param') &&
      target.trackId === track.id
  ),
]

export const getAutomationLaneTargetKey = (target: AutomationTarget): string => {
  if (target.type === 'track-volume' || target.type === 'track-pan') {
    return `${target.type}:${target.trackId}`
  }
  if (target.type === 'eq-band') {
    return `eq-band:${target.trackId}:${target.band}`
  }
  if (target.type === 'send-level') {
    return `send-level:${target.trackId}:${target.sendId}`
  }
  if (target.type === 'master-volume') return 'master-volume'
  return `effect-param:${target.trackId ?? 'master'}:${target.effectId ?? 'unknown'}:${target.parameterId ?? 'value'}`
}

export const getAutomationLaneHeight = (
  timeline: TimelineState,
  target: AutomationTarget,
  laneIndex = 0
): number =>
  isAutomationLaneCompact(timeline, target, laneIndex)
    ? AUTOMATION_LANE_COMPACT_HEIGHT
    : AUTOMATION_LANE_EXPANDED_HEIGHT

export const isAutomationLaneCompact = (
  timeline: TimelineState,
  target: AutomationTarget,
  laneIndex = 0
): boolean => findAutomationLane(timeline, target)?.collapsed ?? laneIndex > 0

export const getTrackRowHeight = (
  timeline: TimelineState,
  track: Track,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): number => {
  if (!automationVisible) return TRACK_HEIGHT

  return (
    TRACK_HEIGHT +
    getAutomationTargetsForTrack(track, automationLaneTargetsByTrack[track.id])
      .filter(
        (target) =>
          getAutomationDisplayMode(findAutomationLane(timeline, target), target) === 'lane'
      )
      .reduce((height, target, laneIndex) => {
        return height + getAutomationLaneHeight(timeline, target, laneIndex)
      }, 0)
  )
}

export const getTrackTop = (
  timeline: TimelineState,
  trackIndex: number,
  automationVisible = false,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): number =>
  getVisibleTracks(timeline)
    .filter((item) => item.index < Math.max(0, trackIndex))
    .reduce(
      (top, item) =>
        top +
        getTrackRowHeight(timeline, item.track, automationVisible, automationLaneTargetsByTrack),
      HEADER_HEIGHT
    )

export const clampTimelineScrollLeft = (scrollLeft: number): number =>
  Number.isFinite(scrollLeft) ? Math.max(0, scrollLeft) : 0

export const getTimelineScrollLeft = (viewport: TimelineViewport): number =>
  clampTimelineScrollLeft(viewport.scrollX)

const getPixelsPerBeat = (viewport: TimelineViewport): number =>
  viewport.pixelsPerBeat * viewport.zoom

export const timeToGridX = (
  beat: number,
  viewport: TimelineViewport,
  gridLeft = visibleGridLeft
): number => {
  const safeBeat = Number.isFinite(beat) ? Math.max(0, beat) : 0
  return gridLeft + safeBeat * getPixelsPerBeat(viewport) - getTimelineScrollLeft(viewport)
}

export const gridXToTime = (
  x: number,
  viewport: TimelineViewport,
  gridLeft = visibleGridLeft
): number => {
  const pixelsIntoGrid = Number.isFinite(x) ? Math.max(0, x - gridLeft) : 0
  return (getTimelineScrollLeft(viewport) + pixelsIntoGrid) / getPixelsPerBeat(viewport)
}

export const getClampedPlayheadX = (
  beat: number,
  viewport: TimelineViewport,
  gridLeft = visibleGridLeft
): number => Math.max(gridLeft, timeToGridX(beat, viewport, gridLeft))

export interface TimelineContentClipRect {
  x: number
  y: number
  width: number
  height: number
}

export const getTimelineContentClipRect = (
  viewportWidth: number,
  viewportHeight: number
): TimelineContentClipRect => ({
  x: TRACK_HEADER_WIDTH,
  y: 0,
  width: Math.max(0, viewportWidth - TRACK_HEADER_WIDTH),
  height: Math.max(0, viewportHeight),
})

export const applyTimelineContentClip = (
  ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'rect' | 'clip'>,
  viewportWidth: number,
  viewportHeight: number
): TimelineContentClipRect => {
  const clipRect = getTimelineContentClipRect(viewportWidth, viewportHeight)
  ctx.beginPath()
  ctx.rect(clipRect.x, clipRect.y, clipRect.width, clipRect.height)
  ctx.clip()
  return clipRect
}

export const getFollowPlayheadScrollX = (
  playheadBeat: number,
  viewport: TimelineViewport,
  viewportWidth: number
): number => {
  const safeBeat = Number.isFinite(playheadBeat) ? Math.max(0, playheadBeat) : 0
  const gridWidth = Math.max(0, viewportWidth - TRACK_HEADER_WIDTH)
  if (safeBeat === 0 || gridWidth === 0) return 0

  const pixelsPerBeat = getPixelsPerBeat(viewport)
  const playheadTimelineX = safeBeat * pixelsPerBeat
  const playheadVisibleX = playheadTimelineX - getTimelineScrollLeft(viewport)
  const rightThresholdX = gridWidth * 0.8
  const targetVisibleX = gridWidth * 0.3

  if (playheadVisibleX >= rightThresholdX) {
    return clampTimelineScrollLeft(playheadTimelineX - targetVisibleX)
  }

  return getTimelineScrollLeft(viewport)
}

export const timePositionToPixels = (time: TimePosition, viewport: TimelineViewport): number => {
  const totalBeats = timePositionToBeats(time, viewport.timeSignature)
  return totalBeats * viewport.pixelsPerBeat * viewport.zoom
}

export const pixelsToTimePosition = (pixels: number, viewport: TimelineViewport): TimePosition => {
  const safePixels = Number.isFinite(pixels) ? Math.max(0, pixels) : 0
  const totalBeats = safePixels / getPixelsPerBeat(viewport)
  return beatsToTimePosition(totalBeats, viewport.timeSignature)
}

const snapToGrid = (time: TimePosition, timeSignature: [number, number]): TimePosition => {
  const totalBeats = timePositionToBeats(time, timeSignature)
  const snappedBeats = Math.round(totalBeats / SNAP_RESOLUTION) * SNAP_RESOLUTION
  return beatsToTimePosition(snappedBeats, timeSignature)
}

const getClipBeatRange = (
  clip: Clip,
  timeSignature: TimeSignature
): { startBeat: number; endBeat: number } => {
  const startBeat = timePositionToBeats(clip.startTime, timeSignature)
  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)

  return {
    startBeat,
    endBeat: startBeat + durationBeats,
  }
}

export const getFitTimelineViewport = (
  timeline: TimelineState,
  viewport: TimelineViewport,
  viewportWidth: number
): TimelineViewport => {
  const ranges = timeline.tracks.flatMap((track) =>
    track.clips.map((clip) => getClipBeatRange(clip, timeline.timeSignature))
  )

  if (ranges.length === 0) {
    return { ...viewport, zoom: 1, scrollX: 0 }
  }

  const startBeat = Math.min(...ranges.map((range) => range.startBeat))
  const endBeat = Math.max(...ranges.map((range) => range.endBeat))
  const contentBeats = Math.max(SNAP_RESOLUTION, endBeat - startBeat)
  const availableWidth = Math.max(1, viewportWidth - TRACK_HEADER_WIDTH - 24)
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(MAX_ZOOM, availableWidth / (contentBeats * viewport.pixelsPerBeat))
  )
  const scrollX = clampTimelineScrollLeft(startBeat * viewport.pixelsPerBeat * zoom)

  return { ...viewport, zoom, scrollX }
}

const clipsOverlap = (
  first: { startBeat: number; endBeat: number },
  second: { startBeat: number; endBeat: number }
): boolean => first.startBeat < second.endBeat && second.startBeat < first.endBeat

const getClipOverlapVisuals = (
  clips: Clip[],
  timeSignature: TimeSignature
): Map<string, ClipOverlapVisual> => {
  const visuals = new Map<string, ClipOverlapVisual>()
  const ranges = clips.map((clip, index) => ({
    clip,
    index,
    ...getClipBeatRange(clip, timeSignature),
  }))

  const activeLaneEndBeats: number[] = []

  ranges
    .slice()
    .sort((a, b) => a.startBeat - b.startBeat || a.index - b.index)
    .forEach(({ clip, startBeat, endBeat }) => {
      let lane = activeLaneEndBeats.findIndex((laneEndBeat) => laneEndBeat <= startBeat)

      if (lane === -1) {
        lane = activeLaneEndBeats.length
      }

      activeLaneEndBeats[lane] = endBeat
      visuals.set(clip.id, {
        lane: Math.min(lane, MAX_CLIP_OVERLAP_LANES - 1),
        hasOverlap: false,
        crossfadeInBeats: 0,
        crossfadeOutBeats: 0,
      })
    })

  for (let index = 0; index < ranges.length; index++) {
    for (let compareIndex = index + 1; compareIndex < ranges.length; compareIndex++) {
      if (!clipsOverlap(ranges[index], ranges[compareIndex])) continue

      const firstVisual = visuals.get(ranges[index].clip.id)
      const secondVisual = visuals.get(ranges[compareIndex].clip.id)

      if (firstVisual) {
        firstVisual.hasOverlap = true
      }
      if (secondVisual) {
        secondVisual.hasOverlap = true
      }

      if ((ranges[index].clip.type ?? 'audio') !== 'audio') continue
      if ((ranges[compareIndex].clip.type ?? 'audio') !== 'audio') continue

      const overlapBeats =
        Math.min(ranges[index].endBeat, ranges[compareIndex].endBeat) -
        Math.max(ranges[index].startBeat, ranges[compareIndex].startBeat)
      if (overlapBeats <= 0) continue

      const earlier =
        ranges[index].startBeat <= ranges[compareIndex].startBeat
          ? ranges[index]
          : ranges[compareIndex]
      const later = earlier === ranges[index] ? ranges[compareIndex] : ranges[index]
      const earlierVisual = visuals.get(earlier.clip.id)
      const laterVisual = visuals.get(later.clip.id)

      if (earlierVisual) {
        earlierVisual.crossfadeOutBeats = Math.max(earlierVisual.crossfadeOutBeats, overlapBeats)
      }
      if (laterVisual) {
        laterVisual.crossfadeInBeats = Math.max(laterVisual.crossfadeInBeats, overlapBeats)
      }
    }
  }

  return visuals
}

export const hitTestClip = (
  x: number,
  y: number,
  timeline: TimelineState,
  viewport: TimelineViewport,
  automationVisible = false,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): ClipHitResult | null => {
  const pixelsPerBeat = getPixelsPerBeat(viewport)
  const startBeat = getTimelineScrollLeft(viewport) / pixelsPerBeat

  const visibleTrack = getVisibleTracks(timeline).find(({ index }) => {
    const top = getTrackTop(timeline, index, automationVisible, automationLaneTargetsByTrack)
    return y >= top && y <= top + TRACK_HEIGHT
  })
  const trackIndex = visibleTrack?.index ?? -1
  if (trackIndex < 0 || trackIndex >= timeline.tracks.length) {
    return null
  }

  const track = timeline.tracks[trackIndex]
  if (isFolderTrack(track)) return null
  const trackTop = getTrackTop(
    timeline,
    trackIndex,
    automationVisible,
    automationLaneTargetsByTrack
  )
  const xInTimeline = x - TRACK_HEADER_WIDTH

  if (xInTimeline < 0) {
    return null
  }

  const overlapVisuals = getClipOverlapVisuals(track.clips, viewport.timeSignature)
  const clipsByVisualStack = track.clips
    .map((clip, index) => ({ clip, index, visual: overlapVisuals.get(clip.id) }))
    .sort((a, b) => (b.visual?.lane ?? 0) - (a.visual?.lane ?? 0) || b.index - a.index)

  for (const { clip, visual } of clipsByVisualStack) {
    if (clip.isRecordingPreview) continue

    const { startBeat: clipStartBeats } = getClipBeatRange(clip, viewport.timeSignature)
    const clipDurationBeats = durationTimePositionToBeats(clip.duration, viewport.timeSignature)

    const clipX = (clipStartBeats - startBeat) * pixelsPerBeat
    const clipWidth = clipDurationBeats * pixelsPerBeat
    const laneOffset = (visual?.lane ?? 0) * CLIP_OVERLAP_LANE_OFFSET
    const clipY = trackTop + 4 + laneOffset
    const clipHeight = TRACK_HEIGHT - 8 - laneOffset

    if (y < clipY || y > clipY + clipHeight) continue

    if (xInTimeline >= clipX && xInTimeline <= clipX + clipWidth) {
      let edge: ClipHitResult['edge'] = 'body'

      if ((clip.type ?? 'audio') === 'audio' && clipWidth > 24) {
        const manualFades = getClipManualFadeBeats(clip, clipDurationBeats)
        const fadeHit = hitTestFadeControls({
          x: xInTimeline,
          y,
          clipX,
          clipY,
          clipWidth,
          fadeInWidth: manualFades.fadeInBeats * pixelsPerBeat,
          fadeOutWidth: manualFades.fadeOutBeats * pixelsPerBeat,
        })

        if (fadeHit) {
          return { clip, trackIndex, edge: fadeHit }
        }
      }

      if (
        xInTimeline >= clipX + clipWidth - LOOP_HANDLE_HIT_WIDTH &&
        y <= clipY + Math.min(CLIP_LOOP_HANDLE_HIT_HEIGHT, clipHeight)
      ) {
        edge = 'loop'
      } else if (xInTimeline <= clipX + RESIZE_HANDLE_WIDTH) {
        edge = 'left'
      } else if (xInTimeline >= clipX + clipWidth - RESIZE_HANDLE_WIDTH) {
        edge = 'right'
      }

      return { clip, trackIndex, edge }
    }
  }

  return null
}

export const getNormalizedMarqueeRect = (
  startX: number,
  startY: number,
  currentX: number,
  currentY: number
): TimelineMarqueeRect => ({
  left: Math.min(startX, currentX),
  top: Math.min(startY, currentY),
  right: Math.max(startX, currentX),
  bottom: Math.max(startY, currentY),
})

export const getTimelineClipRects = (
  timeline: TimelineState,
  viewport: TimelineViewport,
  automationVisible = false,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): TimelineClipRect[] => {
  const pixelsPerBeat = getPixelsPerBeat(viewport)

  return getVisibleTracks(timeline).flatMap(({ track, index: trackIndex }) => {
    if (isFolderTrack(track)) return []
    const overlapVisuals = getClipOverlapVisuals(track.clips, viewport.timeSignature)

    return track.clips.flatMap((clip) => {
      if (clip.isRecordingPreview) return []

      const { startBeat } = getClipBeatRange(clip, viewport.timeSignature)
      const durationBeats = durationTimePositionToBeats(clip.duration, viewport.timeSignature)
      const laneOffset = (overlapVisuals.get(clip.id)?.lane ?? 0) * CLIP_OVERLAP_LANE_OFFSET
      const left = timeToGridX(startBeat, viewport)
      const top =
        getTrackTop(timeline, trackIndex, automationVisible, automationLaneTargetsByTrack) +
        4 +
        laneOffset

      return [
        {
          clipId: clip.id,
          trackIndex,
          left,
          top,
          right: left + durationBeats * pixelsPerBeat,
          bottom: top + TRACK_HEIGHT - 8 - laneOffset,
        },
      ]
    })
  })
}

export const getClipsIntersectingMarquee = (
  timeline: TimelineState,
  viewport: TimelineViewport,
  marquee: TimelineMarqueeRect
): string[] =>
  getTimelineClipRects(timeline, viewport)
    .filter(
      (clipRect) =>
        clipRect.right >= marquee.left &&
        clipRect.left <= marquee.right &&
        clipRect.bottom >= marquee.top &&
        clipRect.top <= marquee.bottom
    )
    .map((clipRect) => clipRect.clipId)

export const getMaxFadeDurationBeats = (clipDurationBeats: number): number =>
  Math.max(0, clipDurationBeats * MAX_FADE_DURATION_RATIO)

export const clampFadeDurationBeats = (fadeBeats: number, clipDurationBeats: number): number => {
  if (!Number.isFinite(fadeBeats)) return 0
  return Math.max(0, Math.min(getMaxFadeDurationBeats(clipDurationBeats), fadeBeats))
}

export const getFadeDurationFromDrag = ({
  edge,
  originalFadeBeats,
  dragOffsetPixels,
  pixelsPerBeat,
  clipDurationBeats,
}: {
  edge: 'fade-in' | 'fade-out'
  originalFadeBeats: number
  dragOffsetPixels: number
  pixelsPerBeat: number
  clipDurationBeats: number
}): number => {
  const deltaBeats = pixelsPerBeat > 0 ? dragOffsetPixels / pixelsPerBeat : 0
  const nextFadeBeats =
    edge === 'fade-in' ? originalFadeBeats + deltaBeats : originalFadeBeats - deltaBeats

  return clampFadeDurationBeats(nextFadeBeats, clipDurationBeats)
}

type FadeHitEdge = NonNullable<ClipHitResult['edge']>

const isWithinFadeHandleY = (relativeY: number): boolean =>
  relativeY >= 6 && relativeY <= 6 + FADE_DURATION_HANDLE_HIT_HEIGHT

const hitTestFadeControls = ({
  x,
  y,
  clipX,
  clipY,
  clipWidth,
  fadeInWidth,
  fadeOutWidth,
}: {
  x: number
  y: number
  clipX: number
  clipY: number
  clipWidth: number
  fadeInWidth: number
  fadeOutWidth: number
}): FadeHitEdge | null => {
  const relativeY = y - clipY
  const fadeInHandleX = clipX + fadeInWidth
  const fadeOutHandleX = clipX + clipWidth - fadeOutWidth

  if (isWithinFadeHandleY(relativeY)) {
    if (Math.abs(x - fadeInHandleX) <= FADE_DURATION_HANDLE_HIT_WIDTH / 2) return 'fade-in'
    if (Math.abs(x - fadeOutHandleX) <= FADE_DURATION_HANDLE_HIT_WIDTH / 2) return 'fade-out'
  }

  return null
}

interface DraggedClipPosition {
  clipId: string
  originalStartBeats: number
  originalTrackIndex: number
}

export interface DragState {
  clipId: string
  edge: 'left' | 'right' | 'body' | 'fade-in' | 'fade-out' | 'loop'
  startX: number
  startY: number
  originalStartBeats: number
  originalDurationBeats: number
  originalFadeInBeats: number
  originalFadeOutBeats: number
  originalTrackIndex: number
  currentTrackIndex: number
  dragOffsetPixels: number
  dragOffsetY: number
  draggedClips: DraggedClipPosition[]
}

interface MarqueeState {
  startX: number
  startY: number
  currentX: number
  currentY: number
  baseSelectedClipIds: string[]
  additive: boolean
  didDrag: boolean
}

interface MarkerDragState {
  markerId: string
  startX: number
  originalBeat: number
  currentBeat: number
  didDrag: boolean
}

interface TimeSelectionDragState {
  startBeat: number
  currentBeat: number
  didDrag: boolean
}

interface RenderData {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedClipIds: string[]
  selectedTrackId: string | null
  playheadBeat: number
  dragState: DragState | null
  marqueeState: MarqueeState | null
  scrubBeats: number | null
  loopDragState: LoopDragState | null
  markerDragState: MarkerDragState | null
  timeSelectionDragState: TimeSelectionDragState | null
  recordingPreviewWaveforms: Map<string, Float32Array> | null
  automationVisible: boolean
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]>
  selectedAutomationPointId: string | null
  selectedMarkerId: string | null
  theme: TimelineCanvasTheme
}

interface LoopDragState {
  edge: 'start' | 'end'
  startBeat: number
  endBeat: number
  currentBeat: number
}

export interface TimelineRulerTick {
  beat: number
  beatInBar: number
  beatIndex: number
  bar: number
  label: string | null
  x: number
  isCompoundGrouping: boolean
  type: 'bar' | 'beat' | 'subdivision'
}

const isCloseToInteger = (value: number): boolean =>
  Math.abs(value - Math.round(value)) < TIMELINE_TICK_EPSILON

const isCompoundDupleMeter = ([numerator, denominator]: TimeSignature): boolean =>
  denominator === 8 && numerator > 3 && numerator % 3 === 0

export const getTimelineRulerTicks = (
  viewport: TimelineViewport,
  width: number,
  startBeat: number
): TimelineRulerTick[] => {
  const pixelsPerBeat = getPixelsPerBeat(viewport)
  const measureBeatLength = getMeasureBeatLength(viewport.timeSignature)
  const beatUnit = getTimeSignatureBeatUnit(viewport.timeSignature)
  const isCompoundMeter = isCompoundDupleMeter(viewport.timeSignature)
  const compoundGroupLength = isCompoundMeter ? beatUnit * 3 : 0
  const visibleEndBeat = startBeat + Math.max(0, width - TRACK_HEADER_WIDTH) / pixelsPerBeat
  const firstTick = Math.floor(startBeat / SNAP_RESOLUTION) * SNAP_RESOLUTION
  const ticks: TimelineRulerTick[] = []

  for (let beat = firstTick; beat <= visibleEndBeat + SNAP_RESOLUTION; beat += SNAP_RESOLUTION) {
    const roundedBeat = Math.round(beat * 1_000_000) / 1_000_000
    const x = TRACK_HEADER_WIDTH + (roundedBeat - startBeat) * pixelsPerBeat
    if (x < TRACK_HEADER_WIDTH || x > width) continue

    const barIndex = Math.floor(roundedBeat / measureBeatLength)
    const rawBeatIntoBar = roundedBeat - barIndex * measureBeatLength
    const beatIntoBar =
      Math.abs(rawBeatIntoBar - measureBeatLength) < TIMELINE_TICK_EPSILON ? 0 : rawBeatIntoBar
    const isBar =
      Math.abs(beatIntoBar) < TIMELINE_TICK_EPSILON ||
      Math.abs(beatIntoBar - measureBeatLength) < TIMELINE_TICK_EPSILON
    const isBeat = isCloseToInteger(beatIntoBar / beatUnit)
    const isCompoundGrouping =
      isCompoundMeter &&
      beatIntoBar > TIMELINE_TICK_EPSILON &&
      beatIntoBar < measureBeatLength - TIMELINE_TICK_EPSILON &&
      isCloseToInteger(beatIntoBar / compoundGroupLength)

    ticks.push({
      beat: roundedBeat,
      beatInBar: beatIntoBar,
      beatIndex: Math.round(beatIntoBar / beatUnit),
      bar: barIndex + 1,
      label: isBar ? String(barIndex + 1) : null,
      x,
      isCompoundGrouping,
      type: isBar ? 'bar' : isBeat ? 'beat' : 'subdivision',
    })
  }

  return ticks
}

const drawRuler = (
  ctx: CanvasRenderingContext2D,
  timeline: TimelineState,
  viewport: TimelineViewport,
  width: number,
  startBeat: number,
  selectedMarkerId: string | null,
  markerDragState: MarkerDragState | null,
  theme: TimelineCanvasTheme
): void => {
  const gridWidth = Math.max(0, width - TRACK_HEADER_WIDTH)
  const ticks = getTimelineRulerTicks(viewport, width, startBeat)

  ctx.fillStyle = theme.surface
  ctx.fillRect(TRACK_HEADER_WIDTH, 0, gridWidth, HEADER_HEIGHT)
  ctx.fillStyle = theme.rulerMarkerLane
  ctx.fillRect(TRACK_HEADER_WIDTH, 0, gridWidth, MARKER_LANE_HEIGHT)
  ctx.strokeStyle = theme.rulerDivider
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(TRACK_HEADER_WIDTH, MARKER_LANE_HEIGHT + 0.5)
  ctx.lineTo(width, MARKER_LANE_HEIGHT + 0.5)
  ctx.stroke()

  ctx.font = '10px "Fira Mono", monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'

  const markerBeatOverrides =
    markerDragState === null
      ? new Map<string, number>()
      : new Map([[markerDragState.markerId, markerDragState.currentBeat]])
  getMarkerSectionRegions(timeline, viewport, gridWidth, markerBeatOverrides).forEach((region) => {
    const left = Math.max(TRACK_HEADER_WIDTH, TRACK_HEADER_WIDTH + region.left)
    const right = Math.min(width, TRACK_HEADER_WIDTH + region.right)
    if (right <= left) return

    ctx.globalAlpha = 0.1
    ctx.fillStyle = region.color
    ctx.fillRect(left, 1, right - left, MARKER_LANE_HEIGHT - 2)

    ctx.globalAlpha = 0.18
    ctx.fillRect(left, MARKER_LANE_HEIGHT - 3, right - left, 1)
  })
  ctx.globalAlpha = 1
  ;(timeline.markers ?? []).forEach((marker) => {
    const previewBeat =
      markerDragState?.markerId === marker.id ? markerDragState.currentBeat : undefined
    const rect = getMarkerTabRect(ctx, marker, timeline, viewport, previewBeat)
    if (rect.right < TRACK_HEADER_WIDTH || rect.left > width) return

    const markerColor = getMarkerDisplayColor(marker)
    const isSelected = marker.id === selectedMarkerId
    ctx.globalAlpha = isSelected ? 0.94 : 0.72
    ctx.fillStyle = markerColor
    ctx.beginPath()
    ctx.roundRect(rect.left, rect.top, rect.width, rect.height, 3)
    ctx.fill()

    ctx.globalAlpha = isSelected ? 0.55 : 0.26
    ctx.strokeStyle = theme.markerStroke
    ctx.lineWidth = isSelected ? 1.25 : 1
    ctx.stroke()

    ctx.globalAlpha = isSelected ? 0.55 : 0.34
    ctx.strokeStyle = markerColor
    ctx.beginPath()
    ctx.moveTo(rect.anchorX, rect.top + rect.height)
    ctx.lineTo(rect.anchorX, HEADER_HEIGHT)
    ctx.stroke()

    ctx.globalAlpha = 1
    ctx.fillStyle = theme.markerText
    ctx.fillText(
      getTruncatedMarkerLabel(ctx, marker.name, rect.width - MARKER_TAB_PADDING_X * 2),
      rect.left + MARKER_TAB_PADDING_X,
      rect.top + rect.height / 2
    )
  })
  ctx.globalAlpha = 1
  ctx.textBaseline = 'alphabetic'

  ticks
    .filter((tick) => tick.type !== 'bar')
    .forEach((tick) => {
      ctx.strokeStyle = tick.isCompoundGrouping
        ? theme.rulerCompound
        : tick.type === 'beat'
          ? theme.rulerBeat
          : theme.rulerSubdivision
      ctx.lineWidth = tick.isCompoundGrouping ? 1.15 : 1
      ctx.beginPath()
      ctx.moveTo(
        tick.x,
        MARKER_LANE_HEIGHT +
          (tick.isCompoundGrouping
            ? RULER_LANE_HEIGHT - 11
            : tick.type === 'beat'
              ? RULER_LANE_HEIGHT - 8
              : RULER_LANE_HEIGHT - 4)
      )
      ctx.lineTo(tick.x, HEADER_HEIGHT)
      ctx.stroke()
    })

  ctx.fillStyle = theme.rulerText
  ctx.font = '12px "Fira Mono", monospace'
  ctx.textAlign = 'center'

  ticks
    .filter((tick) => tick.type === 'bar')
    .forEach((tick) => {
      ctx.fillText(tick.label ?? String(tick.bar), tick.x, MARKER_LANE_HEIGHT + 14)
      ctx.strokeStyle = theme.rulerBar
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(tick.x, MARKER_LANE_HEIGHT)
      ctx.lineTo(tick.x, HEADER_HEIGHT)
      ctx.stroke()
    })
}

const getTruncatedMarkerLabel = (
  ctx: CanvasRenderingContext2D,
  label: string,
  maxWidth: number
): string => {
  const cleanLabel = label.trim() || 'Marker'
  if (ctx.measureText(cleanLabel).width <= maxWidth) return cleanLabel
  if (maxWidth <= ctx.measureText('...').width) return ''

  let truncated = cleanLabel
  while (truncated.length > 1 && ctx.measureText(`${truncated}...`).width > maxWidth) {
    truncated = truncated.slice(0, -1)
  }

  return `${truncated}...`
}

const getMarkerTabRect = (
  ctx: CanvasRenderingContext2D,
  marker: TimelineMarker,
  timeline: TimelineState,
  viewport: TimelineViewport,
  previewBeat?: number
): { left: number; right: number; top: number; width: number; height: number; anchorX: number } => {
  const beat = previewBeat ?? markerPositionToBeats(marker, timeline.timeSignature)
  const anchorX = timeToGridX(beat, viewport)
  const labelWidth = ctx.measureText(marker.name.trim() || 'Marker').width
  const width = Math.max(
    MARKER_TAB_MIN_WIDTH,
    Math.min(MARKER_TAB_MAX_WIDTH, labelWidth + MARKER_TAB_PADDING_X * 2)
  )
  const left = anchorX
  const top = Math.floor((MARKER_LANE_HEIGHT - MARKER_TAB_HEIGHT) / 2)

  return {
    left,
    right: left + width,
    top,
    width,
    height: MARKER_TAB_HEIGHT,
    anchorX,
  }
}

const getLoopRangeBeats = (
  timeline: TimelineState,
  override: LoopDragState | null = null
): { startBeat: number; endBeat: number } | null => {
  if (override) {
    return {
      startBeat: override.edge === 'start' ? override.currentBeat : override.startBeat,
      endBeat: override.edge === 'end' ? override.currentBeat : override.endBeat,
    }
  }

  const startBeat = timePositionToBeats(timeline.loopStart, timeline.timeSignature)
  const endBeat = timePositionToBeats(timeline.loopEnd, timeline.timeSignature)
  if (!Number.isFinite(startBeat) || !Number.isFinite(endBeat) || endBeat <= startBeat) {
    return null
  }

  return { startBeat, endBeat }
}

const getLoopHandleHit = (
  x: number,
  y: number,
  timeline: TimelineState,
  viewport: TimelineViewport
): 'start' | 'end' | null => {
  if (y > HEADER_HEIGHT || x <= TRACK_HEADER_WIDTH) return null

  const loopRange = getLoopRangeBeats(timeline)
  if (!loopRange) return null

  const startX = timeToGridX(loopRange.startBeat, viewport)
  const endX = timeToGridX(loopRange.endBeat, viewport)

  if (Math.abs(x - startX) <= LOOP_HANDLE_HIT_WIDTH) return 'start'
  if (Math.abs(x - endX) <= LOOP_HANDLE_HIT_WIDTH) return 'end'

  return null
}

const getMarkerHit = (
  x: number,
  y: number,
  timeline: TimelineState,
  viewport: TimelineViewport
): TimelineMarker | null => {
  if (y > MARKER_LANE_HEIGHT || x <= TRACK_HEADER_WIDTH) return null

  const markerHits = (timeline.markers ?? [])
    .map((marker) => {
      const markerBeat = markerPositionToBeats(marker, timeline.timeSignature)
      const markerX = timeToGridX(markerBeat, viewport)
      const estimatedWidth = Math.max(
        MARKER_TAB_MIN_WIDTH,
        Math.min(MARKER_TAB_MAX_WIDTH, marker.name.length * 6 + MARKER_TAB_PADDING_X * 2)
      )

      return { marker, markerX, estimatedWidth }
    })
    .filter(({ markerX, estimatedWidth }) => x >= markerX && x <= markerX + estimatedWidth)
    .sort((a, b) => Math.abs(a.markerX - x) - Math.abs(b.markerX - x))

  return markerHits[0]?.marker ?? null
}

const drawLoopRegion = (
  ctx: CanvasRenderingContext2D,
  timeline: TimelineState,
  viewport: TimelineViewport,
  width: number,
  height: number,
  override: LoopDragState | null,
  theme: TimelineCanvasTheme
): void => {
  const loopRange = getLoopRangeBeats(timeline, override)
  if (!loopRange) return

  const startBeat = Math.min(loopRange.startBeat, loopRange.endBeat)
  const endBeat = Math.max(loopRange.startBeat, loopRange.endBeat)
  const startX = Math.max(TRACK_HEADER_WIDTH, timeToGridX(startBeat, viewport))
  const endX = Math.min(width, timeToGridX(endBeat, viewport))

  if (endX <= TRACK_HEADER_WIDTH || startX >= width || endX <= startX) return

  const isEnabled = timeline.loopEnabled
  ctx.fillStyle = isEnabled ? theme.loopFill : theme.loopDisabledFill
  ctx.fillRect(startX, HEADER_HEIGHT, endX - startX, Math.max(0, height - HEADER_HEIGHT))

  ctx.fillStyle = isEnabled ? theme.loopHeaderFill : theme.loopDisabledHeaderFill
  ctx.fillRect(startX, 0, endX - startX, HEADER_HEIGHT)

  const drawHandle = (x: number, edge: 'start' | 'end') => {
    if (x < TRACK_HEADER_WIDTH || x > width) return

    ctx.strokeStyle = isEnabled ? theme.loopHandleLine : theme.loopDisabledHandleLine
    ctx.fillStyle = isEnabled ? theme.loopHandle : theme.loopDisabledHandle
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()

    ctx.beginPath()
    if (edge === 'start') {
      ctx.moveTo(x, 2)
      ctx.lineTo(x + 8, 8)
      ctx.lineTo(x, 14)
    } else {
      ctx.moveTo(x, 2)
      ctx.lineTo(x - 8, 8)
      ctx.lineTo(x, 14)
    }
    ctx.closePath()
    ctx.fill()
  }

  drawHandle(timeToGridX(startBeat, viewport), 'start')
  drawHandle(timeToGridX(endBeat, viewport), 'end')
}

const drawTimeSelection = (
  ctx: CanvasRenderingContext2D,
  timeline: TimelineState,
  viewport: TimelineViewport,
  width: number,
  height: number,
  dragState: TimeSelectionDragState | null,
  theme: TimelineCanvasTheme
): void => {
  const range = dragState
    ? {
        startBeat: Math.min(dragState.startBeat, dragState.currentBeat),
        endBeat: Math.max(dragState.startBeat, dragState.currentBeat),
      }
    : normalizeTimeSelection(timeline.timeSelection, timeline.timeSignature)
  if (!range || range.endBeat <= range.startBeat) return

  const startX = Math.max(TRACK_HEADER_WIDTH, timeToGridX(range.startBeat, viewport))
  const endX = Math.min(width, timeToGridX(range.endBeat, viewport))
  if (endX <= TRACK_HEADER_WIDTH || startX >= width || endX <= startX) return

  ctx.save()
  ctx.fillStyle = theme.timeSelectionHeaderFill
  ctx.fillRect(startX, MARKER_LANE_HEIGHT, endX - startX, HEADER_HEIGHT - MARKER_LANE_HEIGHT)
  ctx.fillStyle = theme.timeSelectionFill
  ctx.fillRect(startX, HEADER_HEIGHT, endX - startX, Math.max(0, height - HEADER_HEIGHT))
  ctx.strokeStyle = theme.timeSelectionStroke
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(startX, MARKER_LANE_HEIGHT)
  ctx.lineTo(startX, height)
  ctx.moveTo(endX, MARKER_LANE_HEIGHT)
  ctx.lineTo(endX, height)
  ctx.stroke()
  ctx.restore()
}

const drawTimelineGridLines = (
  ctx: CanvasRenderingContext2D,
  viewport: TimelineViewport,
  width: number,
  height: number,
  startBeat: number,
  theme: TimelineCanvasTheme
): void => {
  getTimelineRulerTicks(viewport, width, startBeat).forEach((tick) => {
    ctx.strokeStyle =
      tick.type === 'bar'
        ? theme.gridBar
        : tick.isCompoundGrouping
          ? theme.rulerCompound
          : tick.type === 'beat'
            ? theme.gridBeat
            : theme.gridSubdivision
    ctx.lineWidth = tick.type === 'bar' ? 1.35 : tick.isCompoundGrouping ? 1.1 : 1
    ctx.beginPath()
    ctx.moveTo(tick.x, HEADER_HEIGHT)
    ctx.lineTo(tick.x, height)
    ctx.stroke()
  })
}

const drawClip = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  trackTop: number,
  viewport: TimelineViewport,
  isSelected: boolean,
  isGroupSelected: boolean,
  dragState: DragState | null,
  overlapVisual: ClipOverlapVisual,
  theme: TimelineCanvasTheme,
  liveWaveformData?: Float32Array
): void => {
  const pixelsPerBeat = getPixelsPerBeat(viewport)

  let clipStartBeats = timePositionToBeats(clip.startTime, viewport.timeSignature)

  if (dragState && dragState.edge === 'body') {
    const draggedClip = dragState.draggedClips.find((item) => item.clipId === clip.id)

    if (draggedClip) {
      clipStartBeats = draggedClip.originalStartBeats + dragState.dragOffsetPixels / pixelsPerBeat
    }
  }

  const clipDurationBeats = durationTimePositionToBeats(clip.duration, viewport.timeSignature)

  const x = timeToGridX(clipStartBeats, viewport)
  const laneOffset = overlapVisual.lane * CLIP_OVERLAP_LANE_OFFSET
  const y = trackTop + 4 + laneOffset
  const width = clipDurationBeats * pixelsPerBeat
  const height = TRACK_HEIGHT - 8 - laneOffset

  if (x + width < TRACK_HEADER_WIDTH && x < TRACK_HEADER_WIDTH) return

  const isRecordingPreview = clip.isRecordingPreview === true

  if (isRecordingPreview) {
    drawRecordingPreviewClip(
      ctx,
      clip,
      x,
      y,
      width,
      height,
      isSelected,
      isGroupSelected,
      overlapVisual.hasOverlap,
      theme,
      liveWaveformData
    )
    return
  }

  if (clip.type === 'midi') {
    drawMidiClip(
      ctx,
      clip,
      x,
      y,
      width,
      height,
      isSelected,
      isGroupSelected,
      overlapVisual.hasOverlap,
      viewport.timeSignature,
      theme
    )
    return
  }

  drawAudioClip(
    ctx,
    clip,
    x,
    y,
    width,
    height,
    isSelected,
    isGroupSelected,
    overlapVisual,
    dragState,
    viewport.timeSignature,
    theme
  )
}

const drawClipWaveform = (
  ctx: CanvasRenderingContext2D,
  waveformData: ArrayLike<number>,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeStyle: string,
  theme: TimelineCanvasTheme,
  fillColor = theme.waveformFill
): void => {
  if (waveformData.length === 0 || width <= 8 || height <= 8) return

  const centerY = y + height / 2
  const amplitudeScale = Math.max(1, (height - 18) / 2)
  const canvasWidth = ctx.canvas.getBoundingClientRect().width || ctx.canvas.width
  const clipLeft = x + 6
  const clipRight = x + width - 6
  const visibleLeft = Math.max(clipLeft, TRACK_HEADER_WIDTH)
  const visibleRight = Math.min(clipRight, canvasWidth)

  if (visibleRight <= visibleLeft) return

  const firstPixel = Math.ceil(visibleLeft)
  const lastPixel = Math.floor(visibleRight)
  const visiblePixelCount = Math.max(1, lastPixel - firstPixel + 1)
  const clipDrawableWidth = Math.max(1, clipRight - clipLeft)
  const upperEnvelope: number[] = []
  const lowerEnvelope: number[] = []
  const xPositions: number[] = []

  for (let pixelOffset = 0; pixelOffset < visiblePixelCount; pixelOffset++) {
    const pixelX = firstPixel + pixelOffset
    const binStartRatio = Math.max(0, (pixelX - clipLeft) / clipDrawableWidth)
    const binEndRatio = Math.min(1, (pixelX + 1 - clipLeft) / clipDrawableWidth)
    const startIndex = Math.min(
      waveformData.length - 1,
      Math.max(0, Math.floor(binStartRatio * waveformData.length))
    )
    const endIndex = Math.min(
      waveformData.length - 1,
      Math.max(startIndex, Math.ceil(binEndRatio * waveformData.length) - 1)
    )

    let minAmplitude = 1
    let maxAmplitude = -1

    for (let sampleIndex = startIndex; sampleIndex <= endIndex; sampleIndex++) {
      const amplitude = Math.max(-1, Math.min(1, waveformData[sampleIndex]))
      minAmplitude = Math.min(minAmplitude, amplitude)
      maxAmplitude = Math.max(maxAmplitude, amplitude)
    }

    xPositions.push(pixelX + 0.5)
    upperEnvelope.push(centerY - maxAmplitude * amplitudeScale)
    lowerEnvelope.push(centerY - minAmplitude * amplitudeScale)
  }

  const smoothEnvelope = (points: number[]): number[] =>
    points.map((point, index) => {
      const previous = points[Math.max(0, index - 1)]
      const next = points[Math.min(points.length - 1, index + 1)]
      return previous * 0.2 + point * 0.6 + next * 0.2
    })

  const smoothedUpperEnvelope = smoothEnvelope(upperEnvelope)
  const smoothedLowerEnvelope = smoothEnvelope(lowerEnvelope)
  const fillGradient = ctx.createLinearGradient(0, y + 4, 0, y + height - 4)

  fillGradient.addColorStop(0, theme.waveformFillEdge)
  fillGradient.addColorStop(0.5, fillColor)
  fillGradient.addColorStop(1, theme.waveformFillEdge)

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.clip()

  ctx.strokeStyle = theme.waveformCenter
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(visibleLeft, centerY)
  ctx.lineTo(visibleRight, centerY)
  ctx.stroke()

  ctx.fillStyle = fillGradient
  ctx.strokeStyle = strokeStyle
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1
  ctx.beginPath()

  smoothedUpperEnvelope.forEach((point, index) => {
    const pointX = xPositions[index]
    if (index === 0) {
      ctx.moveTo(pointX, point)
      return
    }

    const previousX = xPositions[index - 1]
    const previousY = smoothedUpperEnvelope[index - 1]
    const controlX = (previousX + pointX) / 2

    ctx.quadraticCurveTo(controlX, previousY, pointX, point)
  })

  for (let index = smoothedLowerEnvelope.length - 1; index >= 0; index--) {
    const pointX = xPositions[index]
    const point = smoothedLowerEnvelope[index]

    if (index === smoothedLowerEnvelope.length - 1) {
      ctx.lineTo(pointX, point)
      continue
    }

    const previousX = xPositions[index + 1]
    const previousY = smoothedLowerEnvelope[index + 1]
    const controlX = (previousX + pointX) / 2

    ctx.quadraticCurveTo(controlX, previousY, pointX, point)
  }

  ctx.closePath()
  ctx.fill()

  ctx.beginPath()
  smoothedUpperEnvelope.forEach((point, index) => {
    const pointX = xPositions[index]
    if (index === 0) {
      ctx.moveTo(pointX, point)
      return
    }
    ctx.lineTo(pointX, point)
  })
  smoothedLowerEnvelope.forEach((point, index) => {
    const pointX = xPositions[index]
    if (index === 0) {
      ctx.moveTo(pointX, point)
      return
    }
    ctx.lineTo(pointX, point)
  })
  ctx.stroke()
  ctx.restore()
}

const drawClipLoopOverlay = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  timeSignature: TimeSignature,
  theme: TimelineCanvasTheme
): void => {
  if (!clip.isLooped || width <= 28 || height <= 18) return

  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)
  const sourceDurationBeats = getClipLoopSourceDurationBeats(clip, timeSignature)
  if (durationBeats <= 0 || sourceDurationBeats <= 0 || sourceDurationBeats >= durationBeats) return

  const pixelsPerBeat = width / durationBeats
  const sourceWidth = sourceDurationBeats * pixelsPerBeat
  if (sourceWidth <= 1) return

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.clip()

  for (let segmentX = x + sourceWidth; segmentX < x + width - 1; segmentX += sourceWidth) {
    const segmentWidth = Math.min(sourceWidth, x + width - segmentX)
    ctx.fillStyle = theme.loopOverlayFill
    ctx.fillRect(segmentX, y, segmentWidth, height)

    ctx.strokeStyle = theme.loopOverlayStroke
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(segmentX + 0.5, y + 4)
    ctx.lineTo(segmentX + 0.5, y + height - 4)
    ctx.stroke()

    ctx.strokeStyle = theme.loopOverlayStripe
    ctx.lineWidth = 1
    for (let stripeX = segmentX - height; stripeX < segmentX + segmentWidth; stripeX += 10) {
      ctx.beginPath()
      ctx.moveTo(stripeX, y + height)
      ctx.lineTo(stripeX + height, y)
      ctx.stroke()
    }
  }

  ctx.restore()
}

const drawClipLoopHandle = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  isSelected: boolean,
  isGroupSelected: boolean,
  theme: TimelineCanvasTheme
): void => {
  if ((!isSelected && !clip.isLooped) || width <= 28 || height <= 20) return

  const handleWidth = 12
  const handleHeight = 22
  const handleX = x + width - handleWidth - 2
  const handleY = y + 4

  ctx.save()
  ctx.fillStyle = clip.isLooped ? theme.loopHandleFill : theme.loopHandleIdleFill
  ctx.strokeStyle = isGroupSelected ? theme.groupSelection : theme.darkStroke
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(handleX, handleY, handleWidth, handleHeight, 3)
  ctx.fill()
  ctx.stroke()

  ctx.strokeStyle = theme.darkStroke
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(handleX + 3.5, handleY + 6)
  ctx.lineTo(handleX + 8.5, handleY + 6)
  ctx.moveTo(handleX + 3.5, handleY + 11)
  ctx.lineTo(handleX + 8.5, handleY + 11)
  ctx.moveTo(handleX + 3.5, handleY + 16)
  ctx.lineTo(handleX + 8.5, handleY + 16)
  ctx.stroke()
  ctx.restore()
}

const drawRecordingPreviewClip = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  isSelected: boolean,
  isGroupSelected: boolean,
  hasOverlap: boolean,
  theme: TimelineCanvasTheme,
  liveWaveformData?: Float32Array
): void => {
  ctx.save()
  if (hasOverlap) {
    ctx.shadowColor = theme.recordingShadow
    ctx.shadowBlur = 8
  }

  const previewGradient = ctx.createLinearGradient(0, y, 0, y + height)
  previewGradient.addColorStop(0, theme.recordingFillStart)
  previewGradient.addColorStop(1, theme.recordingFillEnd)

  ctx.fillStyle = previewGradient
  ctx.strokeStyle = isGroupSelected
    ? theme.groupSelection
    : isSelected
      ? theme.selection
      : theme.recording
  ctx.lineWidth = isSelected || isGroupSelected ? 2 : 1.35
  ctx.setLineDash([7, 5])

  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.fill()
  ctx.stroke()
  ctx.setLineDash([])

  if (width > 30) {
    ctx.fillStyle = theme.recording
    ctx.fillRect(x + 6, y + 5, Math.min(38, width - 12), 2)
  }
  ctx.restore()

  ctx.save()
  ctx.setLineDash([])

  const waveformData = liveWaveformData ?? clip.waveformData

  if (waveformData && waveformData.length > 0) {
    drawClipWaveform(
      ctx,
      waveformData,
      x,
      y,
      width,
      height,
      theme.recordingWaveform,
      theme,
      theme.recordingWaveformFill
    )
  }

  if (width > 40) {
    ctx.fillStyle = theme.clipText
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(clip.name, x + 8, y + 22)
  }

  ctx.restore()
}

export const getMidiNotePreviewRects = (
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  timeSignature: TimeSignature
): MidiNotePreviewRect[] => {
  const notes = clip.notes ?? []
  if (notes.length === 0 || width <= 16 || height <= 24) return []

  const clipDurationBeats = Math.max(
    0.25,
    durationTimePositionToBeats(clip.duration, timeSignature)
  )
  const drawableLeft = x + 8
  const drawableTop = y + 24
  const drawableWidth = Math.max(1, width - 16)
  const drawableHeight = Math.max(8, height - 30)
  const minPitch = Math.min(...notes.map((note) => note.pitch))
  const maxPitch = Math.max(...notes.map((note) => note.pitch))
  const pitchRange = Math.max(1, maxPitch - minPitch + 1)
  const rowHeight = Math.max(3, Math.min(8, drawableHeight / pitchRange))

  return notes
    .filter((note) => note.durationBeats > 0)
    .map((note) => {
      const noteStartRatio = note.startBeat / clipDurationBeats
      const noteEndRatio = (note.startBeat + note.durationBeats) / clipDurationBeats
      const noteX = drawableLeft + noteStartRatio * drawableWidth
      const noteWidth = Math.max(3, (noteEndRatio - noteStartRatio) * drawableWidth)
      const pitchOffset = maxPitch - note.pitch
      const noteY =
        drawableTop + (pitchOffset / pitchRange) * Math.max(1, drawableHeight - rowHeight)

      return {
        id: note.id,
        x: Math.max(drawableLeft, noteX),
        y: noteY,
        width: Math.min(noteWidth, drawableLeft + drawableWidth - noteX),
        height: rowHeight,
      }
    })
    .filter((rect) => rect.width > 0)
}

const drawMidiClipPreview = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  timeSignature: TimeSignature,
  theme: TimelineCanvasTheme
): void => {
  const noteRects = getMidiNotePreviewRects(clip, x, y, width, height, timeSignature)

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.clip()

  if (noteRects.length === 0) {
    ctx.strokeStyle = theme.midiNoteEmpty
    ctx.lineWidth = 1
    ctx.setLineDash([3, 5])
    const centerY = y + height / 2
    ctx.beginPath()
    ctx.moveTo(x + 8, centerY)
    ctx.lineTo(x + width - 8, centerY)
    ctx.stroke()
    ctx.restore()
    return
  }

  ctx.fillStyle = theme.midiNote
  noteRects.forEach((rect) => {
    ctx.globalAlpha =
      0.45 +
      Math.min(0.45, (clip.notes?.find((note) => note.id === rect.id)?.velocity ?? 0.8) * 0.45)
    ctx.beginPath()
    ctx.roundRect(rect.x, rect.y, rect.width, rect.height, 2)
    ctx.fill()
  })

  ctx.restore()
}

const drawMidiClip = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  isSelected: boolean,
  isGroupSelected: boolean,
  hasOverlap: boolean,
  timeSignature: TimeSignature,
  theme: TimelineCanvasTheme
): void => {
  ctx.save()
  if (hasOverlap) {
    ctx.shadowColor = theme.midiShadow
    ctx.shadowBlur = 6
  }

  const fillGradient = ctx.createLinearGradient(0, y, 0, y + height)
  fillGradient.addColorStop(0, theme.midiFillStart)
  fillGradient.addColorStop(1, theme.midiFillEnd)

  ctx.fillStyle = fillGradient
  ctx.strokeStyle = isGroupSelected
    ? theme.groupSelection
    : isSelected
      ? theme.selection
      : theme.midi
  ctx.lineWidth = isSelected || isGroupSelected ? 2.5 : hasOverlap ? 1.4 : 1.15
  if (isSelected || isGroupSelected) {
    ctx.shadowColor = isGroupSelected
      ? theme.groupSelectionGlow
      : theme.selectionGlow
    ctx.shadowBlur = 8
  }

  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  drawClipLoopOverlay(ctx, clip, x, y, width, height, timeSignature, theme)
  drawMidiClipPreview(ctx, clip, x, y, width, height, timeSignature, theme)

  if (width > 54) {
    ctx.fillStyle = theme.midiBadgeBackground
    ctx.fillRect(x + 6, y + 6, 30, 14)
    ctx.strokeStyle = theme.midiBadgeBorder
    ctx.lineWidth = 1
    ctx.strokeRect(x + 6, y + 6, 30, 14)

    ctx.fillStyle = theme.midi
    ctx.font = '9px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText('MIDI', x + 9, y + 16)
  }

  if (width > 92) {
    ctx.fillStyle = theme.clipText
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(clip.name, x + 42, y + 18)
  } else if (width > 40) {
    ctx.fillStyle = theme.clipText
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.fillText(clip.name, x + 6, y + 36)
  }

  if (hasOverlap && width > 24) {
    ctx.fillStyle = theme.midiOverlap
    ctx.fillRect(x + 6, y + 5, Math.min(22, width - 12), 2)
  }

  if (isSelected && width > 20) {
    ctx.fillStyle = isGroupSelected ? theme.groupSelectionHandle : theme.selectionHandle
    ctx.fillRect(x, y, RESIZE_HANDLE_WIDTH, height)
    ctx.fillRect(x + width - RESIZE_HANDLE_WIDTH, y, RESIZE_HANDLE_WIDTH, height)
  }
  drawClipLoopHandle(ctx, clip, x, y, width, height, isSelected, isGroupSelected, theme)
}

const drawAudioClip = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  isSelected: boolean,
  isGroupSelected: boolean,
  overlapVisual: ClipOverlapVisual,
  dragState: DragState | null,
  timeSignature: TimeSignature,
  theme: TimelineCanvasTheme
): void => {
  const hasOverlap = overlapVisual.hasOverlap
  ctx.save()
  if (hasOverlap) {
    ctx.shadowColor = theme.groupSelectionGlow
    ctx.shadowBlur = 6
  }

  ctx.fillStyle = theme.clipFill
  ctx.strokeStyle = isGroupSelected
    ? theme.groupSelection
    : isSelected
      ? theme.selection
      : hasOverlap
        ? theme.groupSelection
        : clip.color
  ctx.lineWidth = isSelected || isGroupSelected ? 2.5 : hasOverlap ? 1.4 : 1
  if (isSelected || isGroupSelected) {
    ctx.shadowColor = isGroupSelected
      ? theme.groupSelectionGlow
      : theme.selectionGlow
    ctx.shadowBlur = 8
  }

  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  drawClipLoopOverlay(ctx, clip, x, y, width, height, timeSignature, theme)

  const titleBarHeight = width > 40 ? 24 : 0
  const waveformY = y + titleBarHeight
  const waveformHeight = Math.max(0, height - titleBarHeight)
  const durationBeats = durationTimePositionToBeats(clip.duration, timeSignature)

  if (clip.waveformData && clip.waveformData.length > 0) {
    drawClipWaveform(ctx, clip.waveformData, x, waveformY, width, waveformHeight, theme.clipWaveform, theme)
  }

  drawAudioClipFadeOverlays(
    ctx,
    clip,
    x,
    y,
    width,
    height,
    durationBeats,
    overlapVisual,
    dragState,
    isSelected,
    theme
  )

  if (width > 40) {
    ctx.fillStyle = theme.clipLabelBackground
    ctx.fillRect(x + 4, y + 4, Math.max(0, width - 8), 18)
    ctx.fillStyle = theme.clipText
    ctx.font = '12px "Fira Mono", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(clip.name, x + 6, y + 20)
  }

  const clipGain = normalizeClipGain(clip)
  if (width > 78 && Math.abs(clipGain - 1) > 0.005) {
    ctx.fillStyle = theme.clipGainBackground
    ctx.fillRect(Math.max(x + 6, x + width - 52), y + height - 18, 46, 13)
    ctx.fillStyle = theme.clipGainText
    ctx.font = '9px "Fira Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(`${Math.round(clipGain * 100)}%`, x + width - 9, y + height - 8)
  }

  if (isSelected && width > 20) {
    ctx.fillStyle = isGroupSelected ? theme.groupSelectionHandle : theme.selectionHandle
    ctx.fillRect(x, y, RESIZE_HANDLE_WIDTH, height)
    ctx.fillRect(x + width - RESIZE_HANDLE_WIDTH, y, RESIZE_HANDLE_WIDTH, height)
  }
  drawClipLoopHandle(ctx, clip, x, y, width, height, isSelected, isGroupSelected, theme)
}

const getDisplayedManualFadeBeats = (
  clip: Clip,
  durationBeats: number,
  dragState: DragState | null,
  width: number
): { fadeInBeats: number; fadeOutBeats: number } => {
  const manualFades = getClipManualFadeBeats(clip, durationBeats)
  if (!dragState || dragState.clipId !== clip.id || width <= 0) return manualFades

  const beatsPerPixel = durationBeats / width
  if (dragState.edge === 'fade-in') {
    return {
      ...manualFades,
      fadeInBeats: getFadeDurationFromDrag({
        edge: 'fade-in',
        originalFadeBeats: dragState.originalFadeInBeats,
        dragOffsetPixels: dragState.dragOffsetPixels,
        pixelsPerBeat: 1 / beatsPerPixel,
        clipDurationBeats: durationBeats,
      }),
    }
  }
  if (dragState.edge === 'fade-out') {
    return {
      ...manualFades,
      fadeOutBeats: getFadeDurationFromDrag({
        edge: 'fade-out',
        originalFadeBeats: dragState.originalFadeOutBeats,
        dragOffsetPixels: dragState.dragOffsetPixels,
        pixelsPerBeat: 1 / beatsPerPixel,
        clipDurationBeats: durationBeats,
      }),
    }
  }

  return manualFades
}

const drawAudioClipFadeOverlays = (
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  x: number,
  y: number,
  width: number,
  height: number,
  durationBeats: number,
  overlapVisual: ClipOverlapVisual,
  dragState: DragState | null,
  isSelected: boolean,
  theme: TimelineCanvasTheme
): void => {
  if (width <= 20 || height <= 20 || durationBeats <= 0) return

  const manualFades = getDisplayedManualFadeBeats(clip, durationBeats, dragState, width)
  const pixelsPerBeat = width / durationBeats
  const fadeInWidth = Math.min(width, manualFades.fadeInBeats * pixelsPerBeat)
  const fadeOutWidth = Math.min(width, manualFades.fadeOutBeats * pixelsPerBeat)
  const crossfadeInWidth = Math.min(width, overlapVisual.crossfadeInBeats * pixelsPerBeat)
  const crossfadeOutWidth = Math.min(width, overlapVisual.crossfadeOutBeats * pixelsPerBeat)
  const topY = y + 8
  const bottomY = y + height - 8

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 4)
  ctx.clip()

  const drawLinearFade = (direction: 'in' | 'out', fadeWidth: number) => {
    if (fadeWidth <= 1) return
    const startX = direction === 'in' ? x : x + width - fadeWidth
    const endX = direction === 'in' ? x + fadeWidth : x + width
    ctx.fillStyle = theme.fadeFill
    ctx.fillRect(startX, y + 3, fadeWidth, height - 6)
    ctx.strokeStyle = theme.fadeStroke
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(startX, direction === 'in' ? bottomY : topY)
    ctx.lineTo(endX, direction === 'in' ? topY : bottomY)
    ctx.stroke()
  }

  const drawCrossfade = (direction: 'in' | 'out', fadeWidth: number) => {
    if (fadeWidth <= 1) return
    const startX = direction === 'in' ? x : x + width - fadeWidth
    const endX = direction === 'in' ? x + fadeWidth : x + width
    ctx.fillStyle = theme.crossfadeFill
    ctx.fillRect(startX, y + 3, fadeWidth, height - 6)
    ctx.strokeStyle = theme.crossfadeStroke
    ctx.lineWidth = 1.15
    ctx.beginPath()
    const steps = 18
    for (let index = 0; index <= steps; index++) {
      const progress = index / steps
      const curveProgress =
        direction === 'in' ? Math.sin(progress * (Math.PI / 2)) : Math.cos(progress * (Math.PI / 2))
      const pointX = startX + progress * (endX - startX)
      const pointY = bottomY - curveProgress * (bottomY - topY)
      if (index === 0) ctx.moveTo(pointX, pointY)
      else ctx.lineTo(pointX, pointY)
    }
    ctx.stroke()
  }

  drawCrossfade('in', crossfadeInWidth)
  drawCrossfade('out', crossfadeOutWidth)
  drawLinearFade('in', fadeInWidth)
  drawLinearFade('out', fadeOutWidth)

  ctx.fillStyle = theme.selection
  ctx.strokeStyle = theme.darkStroke
  ctx.lineWidth = 1
  const fadeInHandleX = x + fadeInWidth
  const fadeOutHandleX = x + width - fadeOutWidth
  const showFadeInHandle = isSelected || fadeInWidth > 1
  const showFadeOutHandle = isSelected || fadeOutWidth > 1
  for (const handleX of [
    showFadeInHandle ? fadeInHandleX : null,
    showFadeOutHandle ? fadeOutHandleX : null,
  ]) {
    if (handleX === null) continue
    const handleWidth = FADE_HANDLE_VISUAL_RADIUS * 2
    ctx.beginPath()
    ctx.roundRect(handleX - handleWidth / 2, topY - 3, handleWidth, 18, 3)
    ctx.fill()
    ctx.stroke()
  }

  ctx.restore()
}

export interface AutomationLaneRect {
  laneId: string
  trackId: string
  target: AutomationTarget
  displayMode: AutomationDisplayMode
  top: number
  bottom: number
  height: number
  collapsed: boolean
}

export const getAutomationLaneRects = (
  timeline: TimelineState,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): AutomationLaneRect[] => {
  if (!automationVisible) return []

  return getVisibleTracks(timeline).flatMap(({ track, index: trackIndex }) => {
    if (isFolderTrack(track)) return []
    let laneTop =
      getTrackTop(timeline, trackIndex, automationVisible, automationLaneTargetsByTrack) +
      TRACK_HEIGHT

    return getAutomationTargetsForTrack(track, automationLaneTargetsByTrack[track.id])
      .filter(
        (target) =>
          getAutomationDisplayMode(findAutomationLane(timeline, target), target) === 'lane'
      )
      .map((target, laneIndex) => {
        const collapsed = isAutomationLaneCompact(timeline, target, laneIndex)
        const height = getAutomationLaneHeight(timeline, target, laneIndex)
        const rect = {
          laneId: getAutomationLaneTargetKey(target),
          trackId: track.id,
          target,
          displayMode: 'lane' as const,
          top: laneTop,
          bottom: laneTop + height,
          height,
          collapsed,
        }
        laneTop += height
        return rect
      })
  })
}

export const getAutomationOverlayRects = (
  timeline: TimelineState,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]> = {}
): AutomationLaneRect[] => {
  if (!automationVisible) return []

  return getVisibleTracks(timeline).flatMap(({ track, index: trackIndex }) => {
    if (isFolderTrack(track)) return []
    const top = getTrackTop(timeline, trackIndex, automationVisible, automationLaneTargetsByTrack)

    return getAutomationTargetsForTrack(track, automationLaneTargetsByTrack[track.id])
      .filter(
        (target) =>
          getAutomationDisplayMode(findAutomationLane(timeline, target), target) === 'overlay'
      )
      .map((target) => ({
        laneId: getAutomationLaneTargetKey(target),
        trackId: track.id,
        target,
        displayMode: 'overlay' as const,
        top,
        bottom: top + TRACK_HEIGHT,
        height: TRACK_HEIGHT,
        collapsed: false,
      }))
  })
}

export const getAutomationDefaultValue = (track: Track, target: AutomationTarget): number => {
  if (target.type === 'track-volume') return track.volume
  if (target.type === 'track-pan') return track.pan
  if (target.type === 'eq-band') {
    if (target.band === 'low') return track.eqLow
    if (target.band === 'mid') return track.eqMid
    return track.eqHigh
  }
  return getAutomationLaneValueRange(target).defaultValue
}

export const getAutomationValueFromY = (
  y: number,
  rect: Pick<AutomationLaneRect, 'top' | 'height' | 'target'>
): number => {
  const { min, max } = getAutomationLaneValueRange(rect.target)
  const padding = rect.height <= AUTOMATION_LANE_COMPACT_HEIGHT ? 4 : 8
  const drawableHeight = Math.max(1, rect.height - padding * 2)
  const progress = Math.max(0, Math.min(1, (y - rect.top - padding) / drawableHeight))
  return max - progress * (max - min)
}

export const getAutomationYFromValue = (
  value: number,
  rect: Pick<AutomationLaneRect, 'top' | 'height' | 'target'>
): number => {
  const { min, max } = getAutomationLaneValueRange(rect.target)
  const padding = rect.height <= AUTOMATION_LANE_COMPACT_HEIGHT ? 4 : 8
  const clampedValue = Math.max(min, Math.min(max, value))
  const normalized = max === min ? 0 : (clampedValue - min) / (max - min)
  return rect.top + padding + (1 - normalized) * Math.max(1, rect.height - padding * 2)
}

export const getAutomationPreviewSamples = (
  points: AutomationPoint[],
  rect: Pick<AutomationLaneRect, 'top' | 'height' | 'target'>,
  viewport: TimelineViewport,
  visibleStartBeat: number,
  visibleEndBeat: number,
  defaultValue: number,
  maxSamples = 72
): Array<{ beat: number; x: number; y: number }> => {
  const sortedPoints = sortAutomationPoints(points)
  if (sortedPoints.length === 0) return []

  const automationStartBeat = sortedPoints[0].beat
  const automationEndBeat = sortedPoints[sortedPoints.length - 1].beat
  const previewStartBeat = Math.max(visibleStartBeat, automationStartBeat)
  const previewEndBeat = Math.min(visibleEndBeat, automationEndBeat)

  if (sortedPoints.length === 1) {
    const point = sortedPoints[0]
    if (point.beat < visibleStartBeat || point.beat > visibleEndBeat) return []
    return [
      {
        beat: point.beat,
        x: timeToGridX(point.beat, viewport),
        y: getAutomationYFromValue(point.value, rect),
      },
    ]
  }

  if (previewEndBeat < previewStartBeat) return []

  const sampleCount = Math.max(
    2,
    Math.min(
      maxSamples,
      Math.ceil(
        (timeToGridX(previewEndBeat, viewport) - timeToGridX(previewStartBeat, viewport)) / 18
      )
    )
  )

  return Array.from({ length: sampleCount }, (_, index) => {
    const progress = sampleCount === 1 ? 0 : index / (sampleCount - 1)
    const beat = previewStartBeat + (previewEndBeat - previewStartBeat) * progress
    const value = interpolateAutomationValue(sortedPoints, beat, defaultValue)

    return {
      beat,
      x: timeToGridX(beat, viewport),
      y: getAutomationYFromValue(value, rect),
    }
  })
}

const getAutomationCurveAmountFromY = (
  y: number,
  current: AutomationPoint,
  next: AutomationPoint,
  rect: Pick<AutomationLaneRect, 'top' | 'height' | 'target'>
): number => {
  const valueSpan = next.value - current.value
  if (Math.abs(valueSpan) <= 0.0001) return 0

  const draggedValue = getAutomationValueFromY(y, rect)
  const linearMidValue = current.value + valueSpan * 0.5
  return Math.max(-1, Math.min(1, ((draggedValue - linearMidValue) / valueSpan) * 2))
}

const getAutomationCurveHandlePosition = (
  current: AutomationPoint,
  next: AutomationPoint,
  rect: AutomationLaneRect,
  viewport: TimelineViewport
): { x: number; y: number } => {
  const beat = current.beat + (next.beat - current.beat) * 0.5
  const value = interpolateAutomationValue([current, next], beat, current.value)
  return {
    x: timeToGridX(beat, viewport),
    y: getAutomationYFromValue(value, rect),
  }
}

const drawAutomationLanes = (
  ctx: CanvasRenderingContext2D,
  timeline: TimelineState,
  viewport: TimelineViewport,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]>,
  selectedAutomationPointId: string | null,
  theme: TimelineCanvasTheme
): void => {
  if (!automationVisible) return

  const canvasWidth = ctx.canvas.getBoundingClientRect().width || ctx.canvas.width
  const pixelsPerBeat = getPixelsPerBeat(viewport)
  const startBeat = getTimelineScrollLeft(viewport) / pixelsPerBeat
  const endBeat = startBeat + Math.max(0, canvasWidth - TRACK_HEADER_WIDTH) / pixelsPerBeat

  const automationRects = [
    ...getAutomationOverlayRects(timeline, automationVisible, automationLaneTargetsByTrack),
    ...getAutomationLaneRects(timeline, automationVisible, automationLaneTargetsByTrack),
  ]

  automationRects.forEach((rect) => {
    const track = timeline.tracks.find((item) => item.id === rect.trackId)
    if (!track) return

    const lane = findAutomationLane(timeline, rect.target)
    const points = sortAutomationPoints(lane?.points ?? [])
    const defaultValue = getAutomationDefaultValue(track, rect.target)
    const laneColor = theme.automation[getAutomationLaneColorKey(rect.target)]
    const centerY = getAutomationYFromValue(
      interpolateAutomationValue(points, startBeat, defaultValue),
      rect
    )

    ctx.fillStyle =
      rect.displayMode === 'overlay'
        ? laneColor.fill
        : rect.collapsed
          ? theme.automationLaneCollapsed
          : laneColor.fill
    ctx.fillRect(TRACK_HEADER_WIDTH, rect.top, canvasWidth - TRACK_HEADER_WIDTH, rect.height)
    ctx.strokeStyle = theme.automationMidline
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(TRACK_HEADER_WIDTH, rect.top + rect.height / 2)
    ctx.lineTo(canvasWidth, rect.top + rect.height / 2)
    ctx.stroke()

    if (rect.collapsed) {
      const previewSamples = getAutomationPreviewSamples(
        points,
        rect,
        viewport,
        startBeat,
        endBeat,
        defaultValue
      )

      if (previewSamples.length === 1) {
        const sample = previewSamples[0]
        ctx.globalAlpha = 0.78
        ctx.fillStyle = laneColor.accent
        ctx.strokeStyle = theme.darkStroke
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.rect(sample.x - 2.5, sample.y - 2.5, 5, 5)
        ctx.fill()
        ctx.stroke()
        ctx.globalAlpha = 1
      } else if (previewSamples.length > 1) {
        const first = previewSamples[0]
        const last = previewSamples[previewSamples.length - 1]
        ctx.globalAlpha = 0.24
        ctx.fillStyle = laneColor.line
        ctx.fillRect(
          first.x,
          rect.top + 3,
          Math.max(1, last.x - first.x),
          Math.max(1, rect.height - 6)
        )
        ctx.globalAlpha = 0.86
        ctx.strokeStyle = laneColor.line
        ctx.lineWidth = 1.2
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        previewSamples.forEach((sample, index) => {
          if (index === 0) {
            ctx.moveTo(sample.x, sample.y)
            return
          }
          ctx.lineTo(sample.x, sample.y)
        })
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      return
    }

    ctx.strokeStyle = laneColor.line
    ctx.globalAlpha = 0.72
    ctx.lineWidth = 1.15
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()

    if (points.length === 0) {
      ctx.moveTo(TRACK_HEADER_WIDTH, centerY)
      ctx.lineTo(canvasWidth, centerY)
    } else {
      const firstPoint = points[0]
      ctx.moveTo(TRACK_HEADER_WIDTH, getAutomationYFromValue(firstPoint.value, rect))
      ctx.lineTo(
        timeToGridX(firstPoint.beat, viewport),
        getAutomationYFromValue(firstPoint.value, rect)
      )
      for (let index = 0; index < points.length - 1; index++) {
        const current = points[index]
        const next = points[index + 1]
        const steps = Math.max(2, Math.ceil((next.beat - current.beat) * 8))
        for (let step = 1; step <= steps; step++) {
          const beat = current.beat + ((next.beat - current.beat) * step) / steps
          ctx.lineTo(
            timeToGridX(beat, viewport),
            getAutomationYFromValue(interpolateAutomationValue(points, beat, defaultValue), rect)
          )
        }
      }
      const lastPoint = points[points.length - 1]
      ctx.lineTo(canvasWidth, getAutomationYFromValue(lastPoint.value, rect))
    }
    ctx.stroke()
    ctx.globalAlpha = 1

    points
      .filter((point) => point.beat >= startBeat - 1 && point.beat <= endBeat + 1)
      .forEach((point) => {
        const pointId = `${rect.laneId}:${point.id}`
        const isSelected = pointId === selectedAutomationPointId
        const x = timeToGridX(point.beat, viewport)
        const y = getAutomationYFromValue(point.value, rect)

        ctx.fillStyle = isSelected ? theme.selection : laneColor.accent
        ctx.strokeStyle = isSelected ? theme.automationPointSelectedStroke : theme.darkStroke
        ctx.lineWidth = isSelected ? 1.75 : 1
        ctx.beginPath()
        ctx.arc(x, y, isSelected ? 4 : 2.75, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      })

    for (let index = 0; index < points.length - 1; index++) {
      const current = points[index]
      const next = points[index + 1]
      if (next.beat < startBeat - 1 || current.beat > endBeat + 1) continue
      const handle = getAutomationCurveHandlePosition(current, next, rect, viewport)

      ctx.fillStyle = laneColor.line
      ctx.strokeStyle = theme.darkStroke
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.rect(handle.x - 3, handle.y - 3, 6, 6)
      ctx.fill()
      ctx.stroke()
    }
  })
}

const drawTrackHeaders = (
  ctx: CanvasRenderingContext2D,
  _tracks: Track[],
  selectedTrackId: string | null,
  timeline: TimelineState,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]>,
  theme: TimelineCanvasTheme
): void => {
  ctx.fillStyle = theme.surface
  ctx.fillRect(0, 0, TRACK_HEADER_WIDTH, ctx.canvas.height)

  getVisibleTracks(timeline).forEach(({ track, index, depth }) => {
    const y = getTrackTop(timeline, index, automationVisible, automationLaneTargetsByTrack)
    const rowHeight = getTrackRowHeight(
      timeline,
      track,
      automationVisible,
      automationLaneTargetsByTrack
    )
    const isSelected = track.id === selectedTrackId

    if (isFolderTrack(track)) {
      ctx.fillStyle = theme.folderFill
      ctx.fillRect(0, y, TRACK_HEADER_WIDTH, rowHeight)
    }

    if (isSelected) {
      ctx.fillStyle = isFolderTrack(track)
        ? theme.folderSelectedFill
        : theme.surfaceSoft
      ctx.fillRect(0, y, TRACK_HEADER_WIDTH, rowHeight)
    }

    if (depth > 0) {
      ctx.strokeStyle = theme.folderAccent
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(10 + depth * 10, y + 8)
      ctx.lineTo(10 + depth * 10, y + rowHeight - 8)
      ctx.stroke()
    }

    ctx.strokeStyle = theme.rowDivider
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, y + rowHeight)
    ctx.lineTo(TRACK_HEADER_WIDTH, y + rowHeight)
    ctx.stroke()
  })
}

const drawTracks = (
  ctx: CanvasRenderingContext2D,
  timeline: TimelineState,
  tracks: Track[],
  viewport: TimelineViewport,
  selectedClipId: string | null,
  selectedClipIds: string[],
  dragState: DragState | null,
  recordingPreviewWaveforms: Map<string, Float32Array> | null,
  automationVisible: boolean,
  automationLaneTargetsByTrack: Record<string, AutomationTarget[]>,
  selectedAutomationPointId: string | null,
  theme: TimelineCanvasTheme
): void => {
  ctx.fillStyle = theme.surface
  ctx.fillRect(
    TRACK_HEADER_WIDTH,
    HEADER_HEIGHT,
    ctx.canvas.width - TRACK_HEADER_WIDTH,
    ctx.canvas.height - HEADER_HEIGHT
  )

  drawTimelineGridLines(
    ctx,
    viewport,
    ctx.canvas.getBoundingClientRect().width || ctx.canvas.width,
    ctx.canvas.getBoundingClientRect().height || ctx.canvas.height,
    getTimelineScrollLeft(viewport) / getPixelsPerBeat(viewport),
    theme
  )

  getVisibleTracks(timeline).forEach(({ track, index }) => {
    const trackTop = getTrackTop(timeline, index, automationVisible, automationLaneTargetsByTrack)
    const rowHeight = getTrackRowHeight(
      timeline,
      track,
      automationVisible,
      automationLaneTargetsByTrack
    )
    const y = trackTop + rowHeight
    const overlapVisuals = getClipOverlapVisuals(track.clips, viewport.timeSignature)
    const isFolder = isFolderTrack(track)

    ctx.strokeStyle = theme.rowDivider
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(TRACK_HEADER_WIDTH, y)
    ctx.lineTo(ctx.canvas.width, y)
    ctx.stroke()

    if (isFolder) {
      ctx.fillStyle = theme.folderFill
      ctx.fillRect(
        TRACK_HEADER_WIDTH,
        trackTop,
        ctx.canvas.width - TRACK_HEADER_WIDTH,
        TRACK_HEIGHT
      )
      ctx.fillStyle = theme.folderAccent
      ctx.fillRect(
        TRACK_HEADER_WIDTH,
        trackTop + TRACK_HEIGHT - 2,
        ctx.canvas.width - TRACK_HEADER_WIDTH,
        2
      )
      return
    }

    if (automationVisible) {
      const laneRects = getAutomationLaneRects(
        timeline,
        automationVisible,
        automationLaneTargetsByTrack
      ).filter((rect) => rect.trackId === track.id)
      laneRects.forEach((rect) => {
        ctx.strokeStyle = theme.laneDivider
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(TRACK_HEADER_WIDTH, rect.bottom)
        ctx.lineTo(ctx.canvas.width, rect.bottom)
        ctx.stroke()
      })
    }

    track.clips
      .map((clip, clipIndex) => ({
        clip,
        clipIndex,
        overlapVisual: overlapVisuals.get(clip.id) ?? {
          lane: 0,
          hasOverlap: false,
          crossfadeInBeats: 0,
          crossfadeOutBeats: 0,
        },
      }))
      .sort(
        (a, b) =>
          a.overlapVisual.lane - b.overlapVisual.lane ||
          Number(a.overlapVisual.hasOverlap) - Number(b.overlapVisual.hasOverlap) ||
          a.clipIndex - b.clipIndex
      )
      .forEach(({ clip, overlapVisual }) => {
        const isDragging =
          dragState?.edge === 'body' &&
          dragState.draggedClips.some((draggedClip) => draggedClip.clipId === clip.id)
        const trackDelta =
          isDragging && dragState ? dragState.currentTrackIndex - dragState.originalTrackIndex : 0
        const displayTrackIndex = Math.max(
          0,
          Math.min(tracks.length - 1, isDragging ? index + trackDelta : index)
        )
        const isSelected = selectedClipIds.includes(clip.id) || clip.id === selectedClipId
        const isGroupSelected = isSelected && selectedClipIds.length > 1

        const displayTrackTop = getTrackTop(
          timeline,
          displayTrackIndex,
          automationVisible,
          automationLaneTargetsByTrack
        )

        drawClip(
          ctx,
          clip,
          displayTrackTop,
          viewport,
          isSelected,
          isGroupSelected,
          dragState,
          overlapVisual,
          theme,
          recordingPreviewWaveforms?.get(clip.id)
        )
      })
  })

  drawAutomationLanes(
    ctx,
    timeline,
    viewport,
    automationVisible,
    automationLaneTargetsByTrack,
    selectedAutomationPointId,
    theme
  )
}

const drawMarqueeSelection = (
  ctx: CanvasRenderingContext2D,
  state: MarqueeState | null,
  theme: TimelineCanvasTheme
): void => {
  if (!state || !state.didDrag) return

  const rect = getNormalizedMarqueeRect(state.startX, state.startY, state.currentX, state.currentY)

  ctx.save()
  ctx.fillStyle = theme.marqueeFill
  ctx.strokeStyle = theme.marqueeStroke
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 4])
  ctx.fillRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
  ctx.strokeRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
  ctx.restore()
}

const drawPlayhead = (
  ctx: CanvasRenderingContext2D,
  currentBeat: number,
  viewport: TimelineViewport,
  theme: TimelineCanvasTheme
): void => {
  const x = getClampedPlayheadX(currentBeat, viewport)

  ctx.strokeStyle = theme.playhead
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, 0)
  ctx.lineTo(x, ctx.canvas.height)
  ctx.stroke()

  ctx.fillStyle = theme.playhead
  ctx.beginPath()
  ctx.moveTo(x, 0)
  ctx.lineTo(x + 5, 5)
  ctx.lineTo(x, 10)
  ctx.lineTo(x - 5, 5)
  ctx.closePath()
  ctx.fill()
}

const renderTimeline = (ctx: CanvasRenderingContext2D, data: RenderData): void => {
  const {
    timeline,
    viewport,
    dragState,
    marqueeState,
    playheadBeat,
    scrubBeats,
    loopDragState,
    timeSelectionDragState,
    theme,
  } = data
  const pixelsPerBeat = getPixelsPerBeat(viewport)
  const startBeat = getTimelineScrollLeft(viewport) / pixelsPerBeat
  const canvasWidth = ctx.canvas.getBoundingClientRect().width || ctx.canvas.width
  const canvasHeight = ctx.canvas.getBoundingClientRect().height || ctx.canvas.height

  ctx.clearRect(0, 0, canvasWidth, canvasHeight)

  ctx.save()
  applyTimelineContentClip(ctx, canvasWidth, canvasHeight)
  drawRuler(
    ctx,
    timeline,
    viewport,
    canvasWidth,
    startBeat,
    data.selectedMarkerId,
    data.markerDragState,
    theme
  )
  const marqueeSelectionIds =
    marqueeState && marqueeState.didDrag
      ? getClipsIntersectingMarquee(
          timeline,
          viewport,
          getNormalizedMarqueeRect(
            marqueeState.startX,
            marqueeState.startY,
            marqueeState.currentX,
            marqueeState.currentY
          )
        )
      : []
  const selectedClipIds = Array.from(new Set([...data.selectedClipIds, ...marqueeSelectionIds]))

  drawTracks(
    ctx,
    timeline,
    timeline.tracks,
    viewport,
    data.selectedClipId,
    selectedClipIds,
    dragState,
    data.recordingPreviewWaveforms,
    data.automationVisible,
    data.automationLaneTargetsByTrack,
    data.selectedAutomationPointId,
    theme
  )
  drawTimeSelection(ctx, timeline, viewport, canvasWidth, canvasHeight, timeSelectionDragState, theme)
  drawLoopRegion(ctx, timeline, viewport, canvasWidth, canvasHeight, loopDragState, theme)
  drawMarqueeSelection(ctx, marqueeState, theme)

  const currentBeat =
    scrubBeats !== null
      ? scrubBeats
      : playheadBeat !== undefined
        ? playheadBeat
        : timePositionToBeats(timeline.currentTime, timeline.timeSignature)
  drawPlayhead(ctx, currentBeat, viewport, theme)
  ctx.restore()

  drawTrackHeaders(
    ctx,
    timeline.tracks,
    data.selectedTrackId,
    timeline,
    data.automationVisible,
    data.automationLaneTargetsByTrack,
    theme
  )
}

interface UseTimelineScrollReturn {
  viewport: TimelineViewport
  handleWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
  setZoom: (zoom: number) => void
  setScrollX: (scrollX: number) => void
  setViewport: (viewport: TimelineViewport) => void
}

export const useTimelineScroll = (initialViewport?: TimelineViewport): UseTimelineScrollReturn => {
  const [viewport, setViewport] = useState(initialViewport ?? getDefaultViewport())

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    setViewport((prev: TimelineViewport) => {
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY > 0 ? 0.9 : 1.1
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * delta))
        return { ...prev, zoom: newZoom }
      }

      const newScrollX = clampTimelineScrollLeft(prev.scrollX + e.deltaX + e.deltaY)
      return { ...prev, scrollX: newScrollX }
    })
  }, [])

  const setZoom = useCallback((zoom: number) => {
    setViewport((prev: TimelineViewport) => ({
      ...prev,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
    }))
  }, [])

  const setScrollX = useCallback((scrollX: number) => {
    setViewport((prev: TimelineViewport) => {
      const nextScrollX = clampTimelineScrollLeft(scrollX)
      return nextScrollX === prev.scrollX ? prev : { ...prev, scrollX: nextScrollX }
    })
  }, [])

  return { viewport, handleWheel, setZoom, setScrollX, setViewport }
}

interface TimelineCanvasProps {
  timeline: TimelineState
  viewport: TimelineViewport
  selectedClipId: string | null
  selectedClipIds?: string[]
  selectedTrackId: string | null
  playheadBeat?: number
  onWheel: (e: React.WheelEvent<HTMLCanvasElement>) => void
  onClipSelect: (clipId: string | null) => void
  onClipIdsSelect?: (clipIds: string[]) => void
  onClipMove: (clipId: string, newStartTime: TimePosition, trackIndex: number) => void
  onClipGroupMove?: (
    moves: Array<{ clipId: string; newStartTime: TimePosition; trackIndex: number }>
  ) => void
  onClipResize: (clipId: string, newDuration: TimePosition, newStartTime?: TimePosition) => void
  onClipLoopResize?: (clipId: string, newDuration: TimePosition) => void
  onClipChange?: (clipId: string, patch: Partial<Clip>) => void
  onClipContextMenu?: (event: React.MouseEvent<HTMLCanvasElement>, clipId: string) => void
  onSeek?: (beat: number) => void
  onAddMarker?: (beat: number) => void
  onMarkerMove?: (markerId: string, beat: number, snapped: boolean) => void
  onMarkerContextMenu?: (event: React.MouseEvent<HTMLCanvasElement>, markerId: string) => void
  onAutomationPointContextMenu?: (
    event: { clientX: number; clientY: number; preventDefault: () => void },
    target: AutomationTarget,
    pointId: string
  ) => void
  onMarkerRenameStart?: (markerId: string) => void
  onTimeSelectionChange?: (timeline: TimelineState) => void
  onLoopRegionChange?: (...args: [TimePosition, TimePosition]) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onSnapEnabled?: boolean
  recordingPreviewWaveformsRef?: RefObject<Map<string, Float32Array>>
  automationVisible?: boolean
  automationLaneTargetsByTrack?: Record<string, AutomationTarget[]>
  onAutomationEditStart?: () => void
  onAutomationEditEnd?: () => void
  onAutomationChange?: (timeline: TimelineState) => void
  onAudioFilesDrop?: (files: File[], drop: { trackId: string | null; beat: number }) => void
}

export const TimelineCanvas = ({
  timeline,
  viewport,
  selectedClipId,
  selectedClipIds = [],
  selectedTrackId,
  playheadBeat,
  onWheel,
  onClipSelect,
  onClipIdsSelect,
  onClipMove,
  onClipGroupMove,
  onClipResize,
  onClipLoopResize,
  onClipChange,
  onClipContextMenu,
  onSeek,
  onAddMarker,
  onMarkerMove,
  onMarkerContextMenu,
  onAutomationPointContextMenu,
  onMarkerRenameStart,
  onTimeSelectionChange,
  onLoopRegionChange,
  onSnapEnabled = true,
  recordingPreviewWaveformsRef,
  automationVisible = false,
  automationLaneTargetsByTrack = {},
  onAutomationEditStart,
  onAutomationEditEnd,
  onAutomationChange,
  onAudioFilesDrop,
}: TimelineCanvasProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const automationTooltipRef = useRef<HTMLDivElement>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const dprRef = useRef(1)

  const dragRef = useRef<DragState | null>(null)
  const loopDragRef = useRef<LoopDragState | null>(null)
  const markerDragRef = useRef<MarkerDragState | null>(null)
  const timeSelectionDragRef = useRef<TimeSelectionDragState | null>(null)
  const marqueeRef = useRef<MarqueeState | null>(null)
  const scrubBeatsRef = useRef<number | null>(null)
  const isScrubbingRef = useRef(false)
  const automationDragRef = useRef<{
    target: AutomationTarget
    laneId: string
    pointId: string
    startX: number
    startY: number
  } | null>(null)
  const automationCurveDragRef = useRef<{
    target: AutomationTarget
    laneId: string
    pointId: string
    nextPointId: string
    startY: number
  } | null>(null)
  const selectedAutomationPointRef = useRef<{
    target: AutomationTarget
    laneId: string
    pointId: string
  } | null>(null)
  const selectedAutomationPointIdRef = useRef<string | null>(null)
  const selectedMarkerIdRef = useRef<string | null>(null)

  const timelineRef = useRef(timeline)
  const viewportRef = useRef(viewport)
  const selectedClipIdRef = useRef(selectedClipId)
  const selectedClipIdsRef = useRef(selectedClipIds)
  const selectedTrackIdRef = useRef(selectedTrackId)
  const playheadBeatRef = useRef(playheadBeat)
  const automationVisibleRef = useRef(automationVisible)
  const automationLaneTargetsByTrackRef = useRef(automationLaneTargetsByTrack)
  const onAutomationChangeRef = useRef(onAutomationChange)
  const onAutomationEditStartRef = useRef(onAutomationEditStart)
  const onAutomationEditEndRef = useRef(onAutomationEditEnd)
  const onTimeSelectionChangeRef = useRef(onTimeSelectionChange)
  const rafRef = useRef<number>(0)

  timelineRef.current = timeline
  viewportRef.current = viewport
  selectedClipIdRef.current = selectedClipId
  selectedClipIdsRef.current = selectedClipIds
  selectedTrackIdRef.current = selectedTrackId
  playheadBeatRef.current = playheadBeat
  automationVisibleRef.current = automationVisible
  automationLaneTargetsByTrackRef.current = automationLaneTargetsByTrack
  onAutomationChangeRef.current = onAutomationChange
  onAutomationEditStartRef.current = onAutomationEditStart
  onAutomationEditEndRef.current = onAutomationEditEnd
  onTimeSelectionChangeRef.current = onTimeSelectionChange

  const selectClipIds = useCallback(
    (clipIds: string[]) => {
      const uniqueClipIds = Array.from(new Set(clipIds))
      if (onClipIdsSelect) {
        onClipIdsSelect(uniqueClipIds)
        return
      }

      onClipSelect(uniqueClipIds[uniqueClipIds.length - 1] ?? null)
    },
    [onClipIdsSelect, onClipSelect]
  )

  const getAutomationHit = useCallback((x: number, y: number) => {
    if (!automationVisibleRef.current || x <= TRACK_HEADER_WIDTH) return null

    const laneRect = [
      ...getAutomationOverlayRects(
        timelineRef.current,
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      ),
      ...getAutomationLaneRects(
        timelineRef.current,
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      ),
    ].find((rect) => y >= rect.top && y <= rect.bottom)

    if (!laneRect) return null

    const lane = findAutomationLane(timelineRef.current, laneRect.target)
    const points = sortAutomationPoints(lane?.points ?? [])
    const point = points.find((item) => {
      const pointX = timeToGridX(item.beat, viewportRef.current)
      const pointY = getAutomationYFromValue(item.value, laneRect)
      return Math.hypot(pointX - x, pointY - y) <= 8
    })
    const curveHandle = point
      ? null
      : points.slice(0, -1).find((item, index) => {
          const nextPoint = points[index + 1]
          const handle = getAutomationCurveHandlePosition(
            item,
            nextPoint,
            laneRect,
            viewportRef.current
          )
          return Math.hypot(handle.x - x, handle.y - y) <= 8
        })
    const nextCurvePoint = curveHandle
      ? points[points.findIndex((item) => item.id === curveHandle.id) + 1]
      : undefined

    return {
      laneRect,
      point,
      curveHandle,
      nextCurvePoint,
    }
  }, [])

  const selectAutomationPoint = useCallback(
    (selection: { target: AutomationTarget; laneId: string; pointId: string } | null) => {
      selectedAutomationPointRef.current = selection
      selectedAutomationPointIdRef.current = selection
        ? `${selection.laneId}:${selection.pointId}`
        : null
      if (selection) {
        selectClipIds([])
      }
    },
    [selectClipIds]
  )

  const commitAutomationTimeline = useCallback((nextTimeline: TimelineState) => {
    timelineRef.current = nextTimeline
    onAutomationChangeRef.current?.(nextTimeline)
  }, [])

  const getAdjustedAutomationDragPosition = useCallback(
    (
      drag: { startX: number; startY: number },
      x: number,
      y: number,
      event: React.MouseEvent<HTMLCanvasElement>
    ) => {
      const scale = event.altKey
        ? AUTOMATION_FINE_DRAG_SCALE
        : event.shiftKey
          ? AUTOMATION_COARSE_DRAG_SCALE
          : 1

      return {
        x: drag.startX + (x - drag.startX) * scale,
        y: drag.startY + (y - drag.startY) * scale,
      }
    },
    []
  )

  const updateDraggedAutomationPoint = useCallback(
    (x: number, y: number, event: React.MouseEvent<HTMLCanvasElement>) => {
      const drag = automationDragRef.current
      if (!drag) return

      const laneRect = [
        ...getAutomationOverlayRects(
          timelineRef.current,
          automationVisibleRef.current,
          automationLaneTargetsByTrackRef.current
        ),
        ...getAutomationLaneRects(
          timelineRef.current,
          automationVisibleRef.current,
          automationLaneTargetsByTrackRef.current
        ),
      ].find((rect) => rect.laneId === drag.laneId)
      if (!laneRect) return

      const adjustedPos = getAdjustedAutomationDragPosition(drag, x, y, event)
      const beat = onSnapEnabled
        ? Math.round(
            Math.max(0, gridXToTime(adjustedPos.x, viewportRef.current)) / SNAP_RESOLUTION
          ) * SNAP_RESOLUTION
        : Math.max(0, gridXToTime(adjustedPos.x, viewportRef.current))
      const value = getAutomationValueFromY(adjustedPos.y, laneRect)

      commitAutomationTimeline(
        updateAutomationPoint(timelineRef.current, drag.target, drag.pointId, beat, value)
      )
    },
    [commitAutomationTimeline, getAdjustedAutomationDragPosition, onSnapEnabled]
  )

  const updateDraggedAutomationCurve = useCallback(
    (y: number, event: React.MouseEvent<HTMLCanvasElement>) => {
      const drag = automationCurveDragRef.current
      if (!drag) return

      const laneRect = [
        ...getAutomationOverlayRects(
          timelineRef.current,
          automationVisibleRef.current,
          automationLaneTargetsByTrackRef.current
        ),
        ...getAutomationLaneRects(
          timelineRef.current,
          automationVisibleRef.current,
          automationLaneTargetsByTrackRef.current
        ),
      ].find((rect) => rect.laneId === drag.laneId)
      if (!laneRect) return

      const lane = findAutomationLane(timelineRef.current, drag.target)
      const points = sortAutomationPoints(lane?.points ?? [])
      const current = points.find((point) => point.id === drag.pointId)
      const next = points.find((point) => point.id === drag.nextPointId)
      if (!current || !next) return

      const adjustedY =
        drag.startY +
        (y - drag.startY) *
          (event.altKey
            ? AUTOMATION_FINE_DRAG_SCALE
            : event.shiftKey
              ? AUTOMATION_COARSE_DRAG_SCALE
              : 1)

      commitAutomationTimeline(
        updateAutomationPointCurve(
          timelineRef.current,
          drag.target,
          drag.pointId,
          getAutomationCurveAmountFromY(adjustedY, current, next, laneRect)
        )
      )
    },
    [commitAutomationTimeline]
  )

  const commitDrag = useCallback(() => {
    const drag = dragRef.current
    if (!drag) return

    if (drag.edge === 'body') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const trackDelta = drag.currentTrackIndex - drag.originalTrackIndex

      if (drag.draggedClips.length > 1 && onClipGroupMove) {
        const moves = drag.draggedClips.map((clipPosition) => {
          const newStartBeats = Math.max(
            0,
            clipPosition.originalStartBeats + drag.dragOffsetPixels / pixelsPerBeat
          )
          const snapped = onSnapEnabled
            ? snapToGrid(
                beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature),
                viewportRef.current.timeSignature
              )
            : beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature)
          const trackIndex = Math.max(
            0,
            Math.min(
              timelineRef.current.tracks.length - 1,
              clipPosition.originalTrackIndex + trackDelta
            )
          )

          return { clipId: clipPosition.clipId, newStartTime: snapped, trackIndex }
        })

        if (moves.every((move) => move.newStartTime.bars >= 1)) {
          onClipGroupMove(moves)
        }
      } else {
        const newStartBeats = Math.max(
          0,
          drag.originalStartBeats + drag.dragOffsetPixels / pixelsPerBeat
        )
        const snapped = onSnapEnabled
          ? snapToGrid(
              beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature),
              viewportRef.current.timeSignature
            )
          : beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature)

        if (snapped.bars >= 1) {
          onClipMove(drag.clipId, snapped, drag.currentTrackIndex)
        }
      }
    } else if (drag.edge === 'left') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const originalEndBeats = drag.originalStartBeats + drag.originalDurationBeats
      const newStartBeats = Math.min(
        originalEndBeats,
        Math.max(0, drag.originalStartBeats + drag.dragOffsetPixels / pixelsPerBeat)
      )
      const snappedStart = onSnapEnabled
        ? snapToGrid(
            beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature),
            viewportRef.current.timeSignature
          )
        : beatsToTimePosition(newStartBeats, viewportRef.current.timeSignature)
      const snappedStartBeats = timePositionToBeats(snappedStart, viewportRef.current.timeSignature)
      const newDurationBeats = Math.max(0, originalEndBeats - snappedStartBeats)
      const snappedDuration = onSnapEnabled
        ? snapToGrid(
            beatsToTimePosition(newDurationBeats, viewportRef.current.timeSignature),
            viewportRef.current.timeSignature
          )
        : beatsToTimePosition(newDurationBeats, viewportRef.current.timeSignature)

      if (
        snappedStart.bars >= 1 &&
        (snappedDuration.bars > 0 || snappedDuration.beats > 0 || snappedDuration.sixteenths > 0)
      ) {
        onClipResize(drag.clipId, snappedDuration, snappedStart)
      }
    } else if (drag.edge === 'right' || drag.edge === 'loop') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const newDurationBeats = Math.max(
        0,
        drag.originalDurationBeats + drag.dragOffsetPixels / pixelsPerBeat
      )
      const snapped = onSnapEnabled
        ? snapToGrid(
            beatsToTimePosition(newDurationBeats, viewportRef.current.timeSignature),
            viewportRef.current.timeSignature
          )
        : beatsToTimePosition(newDurationBeats, viewportRef.current.timeSignature)

      if (snapped.bars > 0 || snapped.beats > 0 || snapped.sixteenths > 0) {
        if (drag.edge === 'loop' && onClipLoopResize) {
          onClipLoopResize(drag.clipId, snapped)
        } else {
          onClipResize(drag.clipId, snapped)
        }
      }
    } else if (drag.edge === 'fade-in' || drag.edge === 'fade-out') {
      const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
      const nextFadeBeats = getFadeDurationFromDrag({
        edge: drag.edge,
        originalFadeBeats:
          drag.edge === 'fade-in' ? drag.originalFadeInBeats : drag.originalFadeOutBeats,
        dragOffsetPixels: drag.dragOffsetPixels,
        pixelsPerBeat,
        clipDurationBeats: drag.originalDurationBeats,
      })

      const snappedFadeBeats = onSnapEnabled
        ? Math.round(nextFadeBeats / SNAP_RESOLUTION) * SNAP_RESOLUTION
        : nextFadeBeats

      onClipChange?.(drag.clipId, {
        [drag.edge === 'fade-in' ? 'fadeInBeats' : 'fadeOutBeats']: snappedFadeBeats,
      })
    }

    dragRef.current = null
  }, [onClipChange, onClipGroupMove, onClipLoopResize, onClipMove, onClipResize, onSnapEnabled])

  const commitLoopDrag = useCallback(() => {
    const loopDrag = loopDragRef.current
    if (!loopDrag || !onLoopRegionChange) {
      loopDragRef.current = null
      return
    }

    const rawStartBeat = loopDrag.edge === 'start' ? loopDrag.currentBeat : loopDrag.startBeat
    const rawEndBeat = loopDrag.edge === 'end' ? loopDrag.currentBeat : loopDrag.endBeat
    const startBeat = Math.min(rawStartBeat, rawEndBeat - MIN_LOOP_REGION_BEATS)
    const endBeat = Math.max(rawEndBeat, startBeat + MIN_LOOP_REGION_BEATS)
    const snappedStart = onSnapEnabled
      ? snapToGrid(
          beatsToTimePosition(startBeat, viewportRef.current.timeSignature),
          viewportRef.current.timeSignature
        )
      : beatsToTimePosition(startBeat, viewportRef.current.timeSignature)
    const snappedStartBeat = timePositionToBeats(snappedStart, viewportRef.current.timeSignature)
    const snappedEnd = onSnapEnabled
      ? snapToGrid(
          beatsToTimePosition(
            Math.max(endBeat, snappedStartBeat + MIN_LOOP_REGION_BEATS),
            viewportRef.current.timeSignature
          ),
          viewportRef.current.timeSignature
        )
      : beatsToTimePosition(
          Math.max(endBeat, snappedStartBeat + MIN_LOOP_REGION_BEATS),
          viewportRef.current.timeSignature
        )

    onLoopRegionChange(snappedStart, snappedEnd)
    loopDragRef.current = null
  }, [onLoopRegionChange, onSnapEnabled])

  const getMousePos = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [])

  const getDragEventPos = useCallback((event: React.DragEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }, [])

  const hideAutomationTooltip = useCallback(() => {
    const tooltip = automationTooltipRef.current
    if (!tooltip) return

    tooltip.classList.remove(
      'timeline-automation-tooltip--visible',
      'timeline-automation-tooltip--dragging'
    )
    tooltip.setAttribute('aria-hidden', 'true')
    tooltip.textContent = ''
  }, [])

  const updateAutomationTooltip = useCallback(
    (pos: { x: number; y: number }, rect: AutomationLaneRect, value: number, dragging = false) => {
      const tooltip = automationTooltipRef.current
      const canvas = canvasRef.current
      if (!tooltip || !canvas) return

      const tooltipWidth = tooltip.offsetWidth || AUTOMATION_TOOLTIP_WIDTH
      const tooltipHeight = tooltip.offsetHeight || AUTOMATION_TOOLTIP_HEIGHT
      const x = Math.min(
        Math.max(4, pos.x + AUTOMATION_TOOLTIP_OFFSET),
        Math.max(4, canvas.clientWidth - tooltipWidth - 4)
      )
      const y = Math.min(
        Math.max(4, pos.y - tooltipHeight - AUTOMATION_TOOLTIP_OFFSET),
        Math.max(4, canvas.clientHeight - tooltipHeight - 4)
      )

      tooltip.textContent = formatAutomationValueLabel(rect.target, value)
      tooltip.style.transform = `translate(${x}px, ${y}px)`
      tooltip.classList.add('timeline-automation-tooltip--visible')
      tooltip.classList.toggle('timeline-automation-tooltip--dragging', dragging)
      tooltip.setAttribute('aria-hidden', 'false')
    },
    []
  )

  const resolveAudioDropTarget = useCallback((pos: { x: number; y: number }) => {
    const visibleTrackItems = getVisibleTracks(timelineRef.current)
    const trackItem = visibleTrackItems.find(({ index }) => {
      const top = getTrackTop(
        timelineRef.current,
        index,
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      )
      const height = getTrackRowHeight(
        timelineRef.current,
        timelineRef.current.tracks[index],
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      )
      return pos.y >= top && pos.y <= top + height
    })

    return {
      trackId: trackItem?.track.id ?? null,
      beat: gridXToTime(pos.x, viewportRef.current),
    }
  }, [])

  const handleDragOver = useCallback(
    (event: React.DragEvent<HTMLCanvasElement>) => {
      if (!onAudioFilesDrop) return
      const hasAudioFile = Array.from(event.dataTransfer.items).some((item) =>
        item.type.startsWith('audio/')
      )
      if (!hasAudioFile) return

      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    },
    [onAudioFilesDrop]
  )

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLCanvasElement>) => {
      if (!onAudioFilesDrop) return
      const files = Array.from(event.dataTransfer.files).filter((file) =>
        file.type.startsWith('audio/')
      )
      if (files.length === 0) return

      const pos = getDragEventPos(event)
      if (!pos) return

      event.preventDefault()
      event.stopPropagation()
      onAudioFilesDrop(files, resolveAudioDropTarget(pos))
    },
    [getDragEventPos, onAudioFilesDrop, resolveAudioDropTarget]
  )

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.currentTarget.focus()
      const pos = getMousePos(e)
      if (!pos) return

      const beginScrub = () => {
        isScrubbingRef.current = true
        const beats = gridXToTime(pos.x, viewportRef.current)
        scrubBeatsRef.current = Math.max(0, beats)
        canvasRef.current!.style.cursor = 'ew-resize'
        if (onSeek) onSeek(Math.max(0, beats))
      }

      const beginTimeSelection = () => {
        const beat = Math.max(0, gridXToTime(pos.x, viewportRef.current))
        timeSelectionDragRef.current = {
          startBeat: beat,
          currentBeat: beat,
          didDrag: false,
        }
        canvasRef.current!.style.cursor = 'crosshair'
      }

      const markerHit = getMarkerHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
      if (markerHit) {
        selectedMarkerIdRef.current = markerHit.id
        const markerBeat = markerPositionToBeats(markerHit, timelineRef.current.timeSignature)
        markerDragRef.current = {
          markerId: markerHit.id,
          startX: pos.x,
          originalBeat: markerBeat,
          currentBeat: markerBeat,
          didDrag: false,
        }
        canvasRef.current!.style.cursor = 'grabbing'
        return
      }

      const loopHandle = getLoopHandleHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
      if (loopHandle) {
        const loopRange = getLoopRangeBeats(timelineRef.current)
        if (!loopRange) return

        loopDragRef.current = {
          edge: loopHandle,
          startBeat: loopRange.startBeat,
          endBeat: loopRange.endBeat,
          currentBeat: loopHandle === 'start' ? loopRange.startBeat : loopRange.endBeat,
        }
        canvasRef.current!.style.cursor = 'ew-resize'
        return
      }

      if (pos.y > MARKER_LANE_HEIGHT && pos.y <= HEADER_HEIGHT && pos.x > TRACK_HEADER_WIDTH) {
        beginTimeSelection()
        return
      }

      if (pos.y <= HEADER_HEIGHT && pos.x > TRACK_HEADER_WIDTH) {
        beginScrub()
        return
      }

      const automationHit = getAutomationHit(pos.x, pos.y)
      if (automationHit) {
        const { laneRect, point, curveHandle, nextCurvePoint } = automationHit
        if (laneRect.collapsed) {
          selectAutomationPoint(null)
          return
        }

        onAutomationEditStartRef.current?.()
        if (curveHandle && nextCurvePoint) {
          automationCurveDragRef.current = {
            target: laneRect.target,
            laneId: laneRect.laneId,
            pointId: curveHandle.id,
            nextPointId: nextCurvePoint.id,
            startY: pos.y,
          }
          updateDraggedAutomationCurve(pos.y, e)
          canvasRef.current!.style.cursor = 'ns-resize'
          return
        }

        const pointId = point?.id ?? crypto.randomUUID()
        const nextTimeline = point
          ? timelineRef.current
          : setAutomationPoint(timelineRef.current, laneRect.target, {
              id: pointId,
              beat: onSnapEnabled
                ? Math.round(
                    Math.max(0, gridXToTime(pos.x, viewportRef.current)) / SNAP_RESOLUTION
                  ) * SNAP_RESOLUTION
                : Math.max(0, gridXToTime(pos.x, viewportRef.current)),
              value: getAutomationValueFromY(pos.y, laneRect),
            })

        if (!point) {
          commitAutomationTimeline(nextTimeline)
        }

        selectAutomationPoint({
          target: laneRect.target,
          laneId: laneRect.laneId,
          pointId,
        })
        automationDragRef.current = {
          target: laneRect.target,
          laneId: laneRect.laneId,
          pointId,
          startX: pos.x,
          startY: pos.y,
        }
        updateAutomationTooltip(
          pos,
          laneRect,
          point?.value ?? getAutomationValueFromY(pos.y, laneRect),
          true
        )
        canvasRef.current!.style.cursor = 'crosshair'
        return
      }

      const hit = hitTestClip(
        pos.x,
        pos.y,
        timelineRef.current,
        viewportRef.current,
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      )
      if (hit) {
        const existingSelectedClipIds =
          selectedClipIdsRef.current.length > 0
            ? selectedClipIdsRef.current
            : selectedClipIdRef.current
              ? [selectedClipIdRef.current]
              : []
        const isToggleSelection = e.metaKey || e.ctrlKey
        const isAdditiveSelection = e.shiftKey

        let nextSelectedClipIds: string[]

        if (isToggleSelection) {
          nextSelectedClipIds = existingSelectedClipIds.includes(hit.clip.id)
            ? existingSelectedClipIds.filter((clipId) => clipId !== hit.clip.id)
            : [...existingSelectedClipIds, hit.clip.id]
        } else if (isAdditiveSelection) {
          nextSelectedClipIds = existingSelectedClipIds.includes(hit.clip.id)
            ? existingSelectedClipIds
            : [...existingSelectedClipIds, hit.clip.id]
        } else if (
          existingSelectedClipIds.length > 1 &&
          existingSelectedClipIds.includes(hit.clip.id)
        ) {
          nextSelectedClipIds = existingSelectedClipIds
        } else {
          nextSelectedClipIds = [hit.clip.id]
        }

        selectClipIds(nextSelectedClipIds)

        if (isToggleSelection && !nextSelectedClipIds.includes(hit.clip.id)) {
          dragRef.current = null
          return
        }

        const originalStartBeats = timePositionToBeats(
          hit.clip.startTime,
          viewportRef.current.timeSignature
        )
        const originalDurationBeats = durationTimePositionToBeats(
          hit.clip.duration,
          viewportRef.current.timeSignature
        )
        const originalFades = getClipManualFadeBeats(hit.clip, originalDurationBeats)

        dragRef.current = {
          clipId: hit.clip.id,
          edge: hit.edge || 'body',
          startX: pos.x,
          startY: pos.y,
          originalStartBeats,
          originalDurationBeats,
          originalFadeInBeats: originalFades.fadeInBeats,
          originalFadeOutBeats: originalFades.fadeOutBeats,
          originalTrackIndex: hit.trackIndex,
          currentTrackIndex: hit.trackIndex,
          dragOffsetPixels: 0,
          dragOffsetY: 0,
          draggedClips:
            (hit.edge || 'body') === 'body'
              ? timelineRef.current.tracks.flatMap((track, trackIndex) =>
                  nextSelectedClipIds.flatMap((clipId) => {
                    const clip = track.clips.find((item) => item.id === clipId)
                    if (!clip) return []

                    return [
                      {
                        clipId,
                        originalStartBeats: timePositionToBeats(
                          clip.startTime,
                          viewportRef.current.timeSignature
                        ),
                        originalTrackIndex: trackIndex,
                      },
                    ]
                  })
                )
              : [
                  {
                    clipId: hit.clip.id,
                    originalStartBeats,
                    originalTrackIndex: hit.trackIndex,
                  },
                ],
        }
      } else {
        if (!(e.shiftKey || e.metaKey || e.ctrlKey)) {
          selectClipIds([])
          selectAutomationPoint(null)
        }
        dragRef.current = null

        if (pos.x > TRACK_HEADER_WIDTH && pos.y > HEADER_HEIGHT) {
          marqueeRef.current = {
            startX: pos.x,
            startY: pos.y,
            currentX: pos.x,
            currentY: pos.y,
            baseSelectedClipIds:
              e.shiftKey || e.metaKey || e.ctrlKey ? selectedClipIdsRef.current : [],
            additive: e.shiftKey || e.metaKey || e.ctrlKey,
            didDrag: false,
          }
        }
      }
    },
    [
      commitAutomationTimeline,
      getAutomationHit,
      getMousePos,
      onSeek,
      onSnapEnabled,
      selectAutomationPoint,
      selectClipIds,
      updateAutomationTooltip,
      updateDraggedAutomationCurve,
    ]
  )

  const handleContextMenu = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(event)
      if (!pos) return

      const markerHit = getMarkerHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
      if (markerHit) {
        event.preventDefault()
        selectedMarkerIdRef.current = markerHit.id
        onMarkerContextMenu?.(event, markerHit.id)
        return
      }

      const automationHit = getAutomationHit(pos.x, pos.y)
      if (automationHit?.point && !automationHit.laneRect.collapsed) {
        event.preventDefault()
        selectAutomationPoint({
          target: automationHit.laneRect.target,
          laneId: automationHit.laneRect.laneId,
          pointId: automationHit.point.id,
        })
        onAutomationPointContextMenu?.(event, automationHit.laneRect.target, automationHit.point.id)
        return
      }

      const hit = hitTestClip(
        pos.x,
        pos.y,
        timelineRef.current,
        viewportRef.current,
        automationVisibleRef.current,
        automationLaneTargetsByTrackRef.current
      )

      if (!hit) return

      event.preventDefault()
      selectClipIds(
        selectedClipIdsRef.current.includes(hit.clip.id)
          ? selectedClipIdsRef.current
          : [hit.clip.id]
      )
      selectAutomationPoint(null)
      onClipContextMenu?.(event, hit.clip.id)
    },
    [
      getAutomationHit,
      getMousePos,
      onAutomationPointContextMenu,
      onClipContextMenu,
      onMarkerContextMenu,
      selectAutomationPoint,
      selectClipIds,
    ]
  )

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(event)
      if (!pos || pos.y > HEADER_HEIGHT || pos.x <= TRACK_HEADER_WIDTH) return

      const markerHit = getMarkerHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
      if (markerHit) {
        event.preventDefault()
        selectedMarkerIdRef.current = markerHit.id
        onMarkerRenameStart?.(markerHit.id)
        return
      }

      event.preventDefault()
      onAddMarker?.(Math.max(0, gridXToTime(pos.x, viewportRef.current)))
    },
    [getMousePos, onAddMarker, onMarkerRenameStart]
  )

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const pos = getMousePos(e)
      if (!pos) return

      if (isScrubbingRef.current) {
        const beats = gridXToTime(pos.x, viewportRef.current)
        scrubBeatsRef.current = Math.max(0, beats)
        if (onSeek) onSeek(Math.max(0, beats))
        return
      }

      if (loopDragRef.current) {
        const beat = Math.max(0, gridXToTime(pos.x, viewportRef.current))
        if (loopDragRef.current.edge === 'start') {
          loopDragRef.current.currentBeat = Math.min(
            beat,
            loopDragRef.current.endBeat - MIN_LOOP_REGION_BEATS
          )
        } else {
          loopDragRef.current.currentBeat = Math.max(
            beat,
            loopDragRef.current.startBeat + MIN_LOOP_REGION_BEATS
          )
        }
        canvasRef.current!.style.cursor = 'ew-resize'
        return
      }

      if (automationDragRef.current) {
        const drag = automationDragRef.current
        const laneRect = [
          ...getAutomationOverlayRects(
            timelineRef.current,
            automationVisibleRef.current,
            automationLaneTargetsByTrackRef.current
          ),
          ...getAutomationLaneRects(
            timelineRef.current,
            automationVisibleRef.current,
            automationLaneTargetsByTrackRef.current
          ),
        ].find((rect) => rect.laneId === drag.laneId)
        updateDraggedAutomationPoint(pos.x, pos.y, e)
        if (laneRect) {
          const adjustedPos = getAdjustedAutomationDragPosition(drag, pos.x, pos.y, e)
          updateAutomationTooltip(
            pos,
            laneRect,
            getAutomationValueFromY(adjustedPos.y, laneRect),
            true
          )
        }
        canvasRef.current!.style.cursor = 'crosshair'
        return
      }

      if (automationCurveDragRef.current) {
        updateDraggedAutomationCurve(pos.y, e)
        canvasRef.current!.style.cursor = 'ns-resize'
        return
      }

      if (markerDragRef.current) {
        const markerDrag = markerDragRef.current
        const pixelsPerBeat = viewportRef.current.pixelsPerBeat * viewportRef.current.zoom
        const rawBeat = Math.max(
          0,
          markerDrag.originalBeat + (pos.x - markerDrag.startX) / pixelsPerBeat
        )
        markerDrag.currentBeat = onSnapEnabled
          ? Math.round(rawBeat / SNAP_RESOLUTION) * SNAP_RESOLUTION
          : rawBeat
        markerDrag.didDrag = markerDrag.didDrag || Math.abs(pos.x - markerDrag.startX) > 3
        canvasRef.current!.style.cursor = 'grabbing'
        return
      }

      if (timeSelectionDragRef.current) {
        const selectionDrag = timeSelectionDragRef.current
        selectionDrag.currentBeat = Math.max(0, gridXToTime(pos.x, viewportRef.current))
        selectionDrag.didDrag =
          selectionDrag.didDrag ||
          Math.abs(
            timeToGridX(selectionDrag.currentBeat, viewportRef.current) -
              timeToGridX(selectionDrag.startBeat, viewportRef.current)
          ) > 4
        canvasRef.current!.style.cursor = 'crosshair'
        return
      }

      if (marqueeRef.current) {
        const marquee = marqueeRef.current
        marquee.currentX = Math.max(TRACK_HEADER_WIDTH, pos.x)
        marquee.currentY = Math.max(HEADER_HEIGHT, pos.y)
        marquee.didDrag =
          marquee.didDrag ||
          Math.abs(marquee.currentX - marquee.startX) > 4 ||
          Math.abs(marquee.currentY - marquee.startY) > 4
        canvasRef.current!.style.cursor = marquee.didDrag ? 'crosshair' : 'default'
        return
      }

      if (!dragRef.current) {
        const markerHit = getMarkerHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
        if (markerHit) {
          canvasRef.current!.style.cursor = 'pointer'
          canvasRef.current!.title = markerHit.name
          return
        }

        canvasRef.current!.title = ''

        const loopHandle = getLoopHandleHit(pos.x, pos.y, timelineRef.current, viewportRef.current)
        if (loopHandle) {
          canvasRef.current!.style.cursor = 'ew-resize'
          return
        }

        if (pos.y > MARKER_LANE_HEIGHT && pos.y <= HEADER_HEIGHT && pos.x > TRACK_HEADER_WIDTH) {
          canvasRef.current!.style.cursor = 'text'
          return
        }

        const automationHit = getAutomationHit(pos.x, pos.y)
        if (automationHit && !automationHit.laneRect.collapsed) {
          if (automationHit.point) {
            updateAutomationTooltip(pos, automationHit.laneRect, automationHit.point.value)
          } else {
            hideAutomationTooltip()
          }
          canvasRef.current!.style.cursor = automationHit.point
            ? 'grab'
            : automationHit.curveHandle
              ? 'ns-resize'
              : 'crosshair'
          return
        }

        hideAutomationTooltip()

        const hit = hitTestClip(
          pos.x,
          pos.y,
          timelineRef.current,
          viewportRef.current,
          automationVisibleRef.current,
          automationLaneTargetsByTrackRef.current
        )
        if (hit?.edge) {
          canvasRef.current!.style.cursor = hit.edge === 'body' ? 'move' : 'ew-resize'
          canvasRef.current!.title =
            hit.edge === 'loop'
              ? 'Drag to loop clip'
              : hit.edge === 'right' || hit.edge === 'left'
                ? 'Drag to resize clip'
                : ''
        } else if (hit) {
          canvasRef.current!.style.cursor = 'move'
          canvasRef.current!.title = ''
        } else {
          canvasRef.current!.style.cursor = 'default'
          canvasRef.current!.title = ''
        }
        return
      }

      const drag = dragRef.current
      const deltaPixels = pos.x - drag.startX

      if (drag.edge === 'body') {
        drag.dragOffsetPixels = deltaPixels
        drag.currentTrackIndex = Math.max(
          0,
          Math.min(
            timelineRef.current.tracks.length - 1,
            getVisibleTracks(timelineRef.current).find(({ index }) => {
              const top = getTrackTop(
                timelineRef.current,
                index,
                automationVisibleRef.current,
                automationLaneTargetsByTrackRef.current
              )
              return pos.y >= top && pos.y <= top + TRACK_HEIGHT
            })?.index ?? drag.currentTrackIndex
          )
        )
      } else if (drag.edge === 'right' || drag.edge === 'loop') {
        drag.dragOffsetPixels = deltaPixels
      } else if (drag.edge === 'left') {
        drag.dragOffsetPixels = deltaPixels
      } else if (drag.edge === 'fade-in' || drag.edge === 'fade-out') {
        drag.dragOffsetPixels = deltaPixels
      }
    },
    [
      getAutomationHit,
      getMousePos,
      hideAutomationTooltip,
      onSeek,
      onSnapEnabled,
      updateAutomationTooltip,
      updateDraggedAutomationCurve,
      updateDraggedAutomationPoint,
    ]
  )

  const handleMouseUp = useCallback(() => {
    if (markerDragRef.current) {
      const markerDrag = markerDragRef.current
      markerDragRef.current = null
      canvasRef.current!.style.cursor = 'default'

      if (markerDrag.didDrag) {
        onMarkerMove?.(markerDrag.markerId, markerDrag.currentBeat, onSnapEnabled)
      } else {
        const marker = (timelineRef.current.markers ?? []).find(
          (item) => item.id === markerDrag.markerId
        )
        const markerBeat = marker
          ? markerPositionToBeats(marker, timelineRef.current.timeSignature)
          : markerDrag.originalBeat
        onSeek?.(markerBeat)
        playheadBeatRef.current = markerBeat
      }
      return
    }

    if (timeSelectionDragRef.current) {
      const selectionDrag = timeSelectionDragRef.current
      timeSelectionDragRef.current = null
      canvasRef.current!.style.cursor = 'default'

      if (selectionDrag.didDrag) {
        const nextTimeline = setTimeSelectionInTimeline(
          timelineRef.current,
          selectionDrag.startBeat,
          selectionDrag.currentBeat
        )
        timelineRef.current = nextTimeline
        onTimeSelectionChangeRef.current?.(nextTimeline)
      } else {
        const beat = Math.max(0, selectionDrag.startBeat)
        onSeek?.(beat)
        playheadBeatRef.current = beat
      }
      return
    }

    if (automationDragRef.current) {
      automationDragRef.current = null
      onAutomationEditEndRef.current?.()
      hideAutomationTooltip()
      canvasRef.current!.style.cursor = 'default'
      return
    }

    if (automationCurveDragRef.current) {
      automationCurveDragRef.current = null
      onAutomationEditEndRef.current?.()
      hideAutomationTooltip()
      canvasRef.current!.style.cursor = 'default'
      return
    }

    if (isScrubbingRef.current) {
      const finalBeat = scrubBeatsRef.current
      isScrubbingRef.current = false
      scrubBeatsRef.current = null
      canvasRef.current!.style.cursor = 'default'

      if (finalBeat !== null && onSeek) {
        onSeek(finalBeat)
        playheadBeatRef.current = finalBeat
      }
      return
    }

    if (dragRef.current) {
      commitDrag()
    }

    if (loopDragRef.current) {
      commitLoopDrag()
      canvasRef.current!.style.cursor = 'default'
    }

    if (marqueeRef.current) {
      const marquee = marqueeRef.current
      marqueeRef.current = null
      canvasRef.current!.style.cursor = 'default'

      if (marquee.didDrag) {
        const marqueeClipIds = getClipsIntersectingMarquee(
          timelineRef.current,
          viewportRef.current,
          getNormalizedMarqueeRect(
            marquee.startX,
            marquee.startY,
            marquee.currentX,
            marquee.currentY
          )
        )
        selectClipIds(
          marquee.additive ? [...marquee.baseSelectedClipIds, ...marqueeClipIds] : marqueeClipIds
        )
      } else if (onSeek) {
        const beat = Math.max(0, gridXToTime(marquee.startX, viewportRef.current))
        onSeek(beat)
        playheadBeatRef.current = beat
      }
    }
  }, [
    commitDrag,
    commitLoopDrag,
    hideAutomationTooltip,
    onMarkerMove,
    onSeek,
    onSnapEnabled,
    selectClipIds,
  ])

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLCanvasElement>) => {
      const selection = selectedAutomationPointRef.current
      if (!selection) return

      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        const laneRect = [
          ...getAutomationOverlayRects(
            timelineRef.current,
            automationVisibleRef.current,
            automationLaneTargetsByTrackRef.current
          ),
          ...getAutomationLaneRects(
            timelineRef.current,
            automationVisibleRef.current,
            automationLaneTargetsByTrackRef.current
          ),
        ].find((rect) => rect.laneId === selection.laneId)
        const lane = findAutomationLane(timelineRef.current, selection.target)
        const point = sortAutomationPoints(lane?.points ?? []).find(
          (item) => item.id === selection.pointId
        )
        const canvasRect = canvasRef.current?.getBoundingClientRect()
        if (!laneRect || !point || !canvasRect) return

        event.preventDefault()
        onAutomationPointContextMenu?.(
          {
            clientX: canvasRect.left + timeToGridX(point.beat, viewportRef.current),
            clientY: canvasRect.top + getAutomationYFromValue(point.value, laneRect),
            preventDefault: () => event.preventDefault(),
          },
          selection.target,
          selection.pointId
        )
        return
      }

      if (event.key !== 'Delete' && event.key !== 'Backspace') return

      event.preventDefault()
      onAutomationEditStartRef.current?.()
      commitAutomationTimeline(
        deleteAutomationPoint(timelineRef.current, selection.target, selection.pointId)
      )
      onAutomationEditEndRef.current?.()
      selectAutomationPoint(null)
    },
    [commitAutomationTimeline, onAutomationPointContextMenu, selectAutomationPoint]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctxRef.current = ctx
    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1
      dprRef.current = dpr

      const rect = canvas.getBoundingClientRect()
      const newWidth = Math.max(1, Math.round(rect.width * dpr))
      const newHeight = Math.max(1, Math.round(rect.height * dpr))

      if (canvas.width !== newWidth || canvas.height !== newHeight) {
        canvas.width = newWidth
        canvas.height = newHeight
      }
    }

    resizeCanvas()
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null
    resizeObserver?.observe(canvas)

    const renderLoop = () => {
      const ctx = ctxRef.current
      if (!ctx) return

      resizeCanvas()
      const dpr = dprRef.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      renderTimeline(ctx, {
        timeline: timelineRef.current,
        viewport: viewportRef.current,
        selectedClipId: selectedClipIdRef.current,
        selectedClipIds: selectedClipIdsRef.current,
        selectedTrackId: selectedTrackIdRef.current,
        playheadBeat: playheadBeatRef.current ?? 0,
        dragState: dragRef.current,
        marqueeState: marqueeRef.current,
        scrubBeats: scrubBeatsRef.current,
        loopDragState: loopDragRef.current,
        markerDragState: markerDragRef.current,
        timeSelectionDragState: timeSelectionDragRef.current,
        recordingPreviewWaveforms: recordingPreviewWaveformsRef?.current ?? null,
        automationVisible: automationVisibleRef.current,
        automationLaneTargetsByTrack: automationLaneTargetsByTrackRef.current,
        selectedAutomationPointId: selectedAutomationPointIdRef.current,
        selectedMarkerId: selectedMarkerIdRef.current,
        theme: getTimelineCanvasTheme(canvas),
      })

      rafRef.current = requestAnimationFrame(renderLoop)
    }

    renderLoop()

    return () => {
      resizeObserver?.disconnect()
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [recordingPreviewWaveformsRef])

  useEffect(() => {
    const handleGlobalMouseUp = () => handleMouseUp()
    window.addEventListener('mouseup', handleGlobalMouseUp)
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp)
  }, [handleMouseUp])

  return (
    <div className="timeline-canvas-wrap">
      <canvas
        ref={canvasRef}
        onWheel={onWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={hideAutomationTooltip}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: 'default',
          background: 'var(--wf-timeline-surface)',
        }}
      />
      <div
        ref={automationTooltipRef}
        className="timeline-automation-tooltip"
        role="tooltip"
        aria-hidden="true"
      />
    </div>
  )
}

export {
  TRACK_HEIGHT,
  TRACK_HEADER_WIDTH,
  HEADER_HEIGHT,
  MARKER_LANE_HEIGHT,
  MARKER_TAB_HEIGHT,
  MARKER_TAB_MAX_WIDTH,
}
