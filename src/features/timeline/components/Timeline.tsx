import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { ChevronDown, MapPin, Search, SendHorizontal, ZoomIn, ZoomOut } from 'lucide-react'
import {
  TimelineCanvas,
  TRACK_HEADER_WIDTH,
  MARKER_LANE_HEIGHT,
  MARKER_TAB_HEIGHT,
  MARKER_TAB_MAX_WIDTH,
  getAutomationLaneHeight,
  getAutomationLaneLabel,
  getAutomationLaneColor,
  getAutomationLaneTargetKey,
  getAutomationTargetsForTrack,
  useTimelineScroll,
  getDefaultViewport,
  getFitTimelineViewport,
  getFollowPlayheadScrollX,
  getTrackTop,
} from './TimelineCanvas'
import { RecordingWaveformPreview } from './RecordingWaveformPreview'
import type {
  AutomationTarget,
  Clip,
  TimelineState,
  TimePosition,
} from '../types'
import {
  getMeasureBeatLength,
  beatsToTimePosition,
  timePositionToBeats,
  addMarkerToTimeline,
  updateMarkerInTimeline,
  moveClipInTrack,
  moveClipToTrack,
  resolveMidiClipOverlap,
  reorderTrackInTimeline,
  resizeClipInTrack,
} from '../operations'
import { SONG_SECTION_MARKER_NAMES, getSongSectionMarkerColor } from '../markers'
import { getFolderChildTrackIds, getVisibleTracks, isFolderTrack } from '../trackFolders'
import type { RecordingStateName } from '../../ui/hooks/useRecording'
import { TrackControlButtons } from '../../ui/components/TrackList'

export type TimelineViewCommandAction = 'zoom-in' | 'zoom-out' | 'fit'

export interface TimelineViewCommand {
  id: number
  action: TimelineViewCommandAction
}

export type TimelineMarkerCommandAction = 'add-marker' | 'rename-marker'

export interface TimelineMarkerCommand {
  id: number
  action: TimelineMarkerCommandAction
}

type TimelineRoutingIndicator = {
  name: string
  color?: string
}

type TimelineQuickSend = {
  id: string
  destinationChannelId: string
  destinationName: string
  destinationColor?: string
  level: number
  mode: 'pre' | 'post'
}

type TimelineQuickSendDestination = {
  id: string
  name: string
  color?: string
}

type TimelineQuickSendControls = {
  sends: TimelineQuickSend[]
  destinations: TimelineQuickSendDestination[]
}

type AutomationPickerGroupName =
  | 'Track'
  | 'EQ'
  | 'Sends'
  | 'Devices'
  | 'Other'

type AutomationPickerOption = {
  target: AutomationTarget
  key: string
  group: AutomationPickerGroupName
  label: string
  searchText: string
  isActive: boolean
}

const AUTOMATION_PICKER_GROUPS: AutomationPickerGroupName[] = [
  'Track',
  'EQ',
  'Sends',
  'Devices',
  'Other',
]
const QUICK_SEND_LEVEL_PRESETS = [0, 0.25, 0.5, 1] as const
const TRACK_DRAG_BLOCKING_SELECTOR = [
  'button',
  'input',
  'select',
  'textarea',
  '[role="slider"]',
  '[role="button"]',
  '[contenteditable="true"]',
  '.timeline-quick-send',
  '.timeline-track-controls__send',
  '.timeline-track-controls__automation-stack',
  '.timeline-track-controls__automation-lane',
  '.track-strip__buttons',
].join(',')

const getAutomationPickerGroup = (target: AutomationTarget): AutomationPickerGroupName => {
  if (target.type === 'track-volume' || target.type === 'track-pan') return 'Track'
  if (target.type === 'eq-band') return 'EQ'
  if (target.type === 'send-level') return 'Sends'
  if (target.type === 'effect-param') return 'Devices'
  return 'Other'
}

const formatQuickSendLevel = (level: number): string =>
  `${Math.round(Math.max(0, Math.min(1, level)) * 100)}%`

const clampQuickSendLevel = (level: number): number => {
  if (!Number.isFinite(level)) return 0
  return Math.max(0, Math.min(1, Math.round(level * 100) / 100))
}

const getQuickSendLevelFromPointer = (
  event: ReactPointerEvent<HTMLElement>,
  element: HTMLElement
): number => {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0) return 0
  return clampQuickSendLevel((event.clientX - rect.left) / rect.width)
}

const shouldBlockTrackDrag = (target: EventTarget | null, dragRoot: Element): boolean => {
  if (!(target instanceof Element)) return false
  const blocker = target.closest(TRACK_DRAG_BLOCKING_SELECTOR)
  return Boolean(blocker && blocker !== dragRoot)
}

const getAutomationPickerLabel = (target: AutomationTarget): string => {
  if (target.type === 'track-volume') return 'Volume'
  if (target.type === 'track-pan') return 'Pan'
  if (target.type === 'eq-band') {
    if (target.band === 'low') return 'Low'
    if (target.band === 'mid') return 'Mid'
    return 'High'
  }
  if (target.type === 'send-level') return target.sendName ?? 'Send'
  if (target.type === 'effect-param') {
    if (target.parameterId === 'delayTime') return 'Time'
    return (
      target.parameterName ??
      getAutomationLaneLabel(target).replace(/^(Delay|Filter|Compressor)\s+/, '')
    )
  }
  return getAutomationLaneLabel(target)
}

const getAutomationPickerOptions = (
  track: TimelineState['tracks'][number],
  automationLaneTargets: AutomationTarget[] = [],
  automationParameterTargets: AutomationTarget[] = []
): AutomationPickerOption[] => {
  const activeKeys = new Set(
    getAutomationTargetsForTrack(track, automationLaneTargets).map((target) =>
      getAutomationLaneTargetKey(target)
    )
  )
  const availableTargets = [
    { type: 'track-volume' as const, trackId: track.id },
    { type: 'track-pan' as const, trackId: track.id },
    ...automationParameterTargets,
    ...automationLaneTargets.filter((target) => target.type === 'send-level'),
  ]
  const seenKeys = new Set<string>()

  return availableTargets
    .map((target) => {
      const key = getAutomationLaneTargetKey(target)
      const group = getAutomationPickerGroup(target)
      const label = getAutomationPickerLabel(target)

      return {
        target,
        key,
        group,
        label,
        searchText: `${group} ${label} ${getAutomationLaneLabel(target)} ${key}`.toLowerCase(),
        isActive: activeKeys.has(key),
      }
    })
    .filter((option) => {
      if (seenKeys.has(option.key)) return false
      seenKeys.add(option.key)
      return true
    })
}

const getAutomationLaneColorStyle = (target: AutomationTarget): CSSProperties => {
  const color = getAutomationLaneColor(target)

  return {
    '--automation-color': color.accent,
    '--automation-color-line': color.line,
    '--automation-color-fill': color.fill,
    '--automation-color-border': color.border,
  } as CSSProperties
}

interface TimelineProps {
  timeline: TimelineState
  playheadBeat?: number
  selectedClipId: string | null
  selectedClipIds?: string[]
  onSelectedClipChange: (clipId: string | null) => void
  onSelectedClipIdsChange?: (clipIds: string[]) => void
  onClipContextMenu?: (event: React.MouseEvent, clipId: string) => void
  onMarkerContextMenu?: (event: React.MouseEvent, markerId: string) => void
  onAutomationPointContextMenu?: (
    event: { clientX: number; clientY: number; preventDefault: () => void },
    target: AutomationTarget,
    pointId: string
  ) => void
  onClipChange?: (clipId: string, patch: Partial<Clip>) => void
  onTimelineChange?: (timeline: TimelineState) => void
  onTimeSelectionChange?: (timeline: TimelineState) => void
  onCreateMidiClip?: () => void
  onSeek?: (beat: number) => void
  onLoopRegionChange?: (...args: [TimePosition, TimePosition]) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  onSelectTrack?: (trackId: string) => void
  onTrackContextMenu?: (event: React.MouseEvent, trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
  selectedTrackId?: string | null
  routingIndicatorsByTrackId?: Record<string, TimelineRoutingIndicator>
  quickSendControlsByTrackId?: Record<string, TimelineQuickSendControls>
  onQuickSendCreate?: (trackId: string, destinationChannelId: string) => void
  onQuickSendLevelChange?: (trackId: string, sendId: string, level: number) => void
  onQuickSendModeChange?: (trackId: string, sendId: string, mode: 'pre' | 'post') => void
  recordingPreviewWaveformsRef?: RefObject<Map<string, Float32Array>>
  recordingState?: RecordingStateName
  mediaRecorder?: MediaRecorder | null
  viewCommand?: TimelineViewCommand | null
  markerCommand?: TimelineMarkerCommand | null
  isPlayheadFollowActive?: boolean
  playheadFollowResetKey?: number
  automationVisible?: boolean
  automationLaneTargetsByTrack?: Record<string, AutomationTarget[]>
  automationParameterTargetsByTrack?: Record<string, AutomationTarget[]>
  onAutomationToggle?: () => void
  onAutomationChange?: (timeline: TimelineState) => void
  onAutomationEditStart?: () => void
  onAutomationEditEnd?: () => void
  onAutomationLaneCollapseToggle?: (target: AutomationTarget) => void
  onAutomationTargetAdd?: (target: AutomationTarget) => void
  onSampleDrop?: (trackId: string, file: File) => void
  onAudioFilesDrop?: (files: File[], drop: { trackId: string | null; beat: number }) => void
  snapEnabled?: boolean
}

export const Timeline = ({
  timeline,
  playheadBeat,
  selectedClipId,
  selectedClipIds,
  onSelectedClipChange,
  onSelectedClipIdsChange,
  onClipContextMenu,
  onMarkerContextMenu,
  onAutomationPointContextMenu,
  onClipChange,
  onTimelineChange,
  onTimeSelectionChange,
  onCreateMidiClip,
  onSeek,
  onLoopRegionChange,
  onVolumeChange,
  onSelectTrack,
  onTrackContextMenu,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
  onToggleFolderCollapse,
  selectedTrackId: externalSelectedTrackId,
  routingIndicatorsByTrackId = {},
  quickSendControlsByTrackId = {},
  onQuickSendCreate,
  onQuickSendLevelChange,
  onQuickSendModeChange,
  recordingPreviewWaveformsRef,
  recordingState = 'idle',
  mediaRecorder = null,
  viewCommand = null,
  markerCommand = null,
  isPlayheadFollowActive = false,
  playheadFollowResetKey = 0,
  automationVisible = false,
  automationLaneTargetsByTrack = {},
  automationParameterTargetsByTrack = {},
  onAutomationToggle,
  onAutomationChange,
  onAutomationEditStart,
  onAutomationEditEnd,
  onAutomationLaneCollapseToggle,
  onAutomationTargetAdd,
  onSampleDrop,
  onAudioFilesDrop,
  snapEnabled = true,
}: TimelineProps) => {
  const { viewport, handleWheel, setZoom, setScrollX, setViewport } = useTimelineScroll(
    getDefaultViewport(getMeasureBeatLength(timeline.timeSignature), timeline.timeSignature)
  )
  const [localSelectedTrackId, setLocalSelectedTrackId] = useState<string | null>(null)
  const [renamingMarkerId, setRenamingMarkerId] = useState<string | null>(null)
  const [draftMarkerName, setDraftMarkerName] = useState('')
  const [trackDragState, setTrackDragState] = useState<{
    sourceTrackId: string
    dropIndex: number
  } | null>(null)
  const [quickSendPopover, setQuickSendPopover] = useState<{
    trackId: string
    destinationChannelId: string
  } | null>(null)
  const [quickSendLevelDrag, setQuickSendLevelDrag] = useState<{
    trackId: string
    sendId: string
  } | null>(null)
  const [automationPickerTrackId, setAutomationPickerTrackId] = useState<string | null>(null)
  const [automationPickerSearch, setAutomationPickerSearch] = useState('')
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const handledViewCommandIdRef = useRef<number | null>(null)
  const handledMarkerCommandIdRef = useRef<number | null>(null)
  const selectedTrackId = externalSelectedTrackId ?? localSelectedTrackId
  const renamingMarker = (timeline.markers ?? []).find((marker) => marker.id === renamingMarkerId)
  const visibleTracks = getVisibleTracks(timeline)

  const closeAutomationPicker = useCallback(() => {
    setAutomationPickerTrackId(null)
    setAutomationPickerSearch('')
  }, [])

  const handleZoomIn = useCallback(() => {
    setZoom(viewport.zoom * 1.25)
  }, [viewport.zoom, setZoom])

  const handleZoomOut = useCallback(() => {
    setZoom(viewport.zoom / 1.25)
  }, [viewport.zoom, setZoom])

  useEffect(() => {
    if (!viewCommand) return
    if (handledViewCommandIdRef.current === viewCommand.id) return
    handledViewCommandIdRef.current = viewCommand.id

    if (viewCommand.action === 'zoom-in') {
      setZoom(viewport.zoom * 1.25)
      return
    }

    if (viewCommand.action === 'zoom-out') {
      setZoom(viewport.zoom / 1.25)
      return
    }

    const width = canvasAreaRef.current?.getBoundingClientRect().width ?? 0
    setViewport(getFitTimelineViewport(timeline, viewport, width))
  }, [setViewport, setZoom, timeline, viewCommand, viewport])

  useEffect(() => {
    const beatsPerBar = getMeasureBeatLength(timeline.timeSignature)
    if (
      viewport.beatsPerBar === beatsPerBar &&
      viewport.timeSignature[0] === timeline.timeSignature[0] &&
      viewport.timeSignature[1] === timeline.timeSignature[1]
    ) {
      return
    }

    setViewport({ ...viewport, beatsPerBar, timeSignature: timeline.timeSignature })
  }, [setViewport, timeline.timeSignature, viewport])

  useEffect(() => {
    if (!automationPickerTrackId) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (target?.closest('.timeline-track-controls__automation-picker-wrap')) return
      closeAutomationPicker()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAutomationPicker()
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [automationPickerTrackId, closeAutomationPicker])

  useEffect(() => {
    if (!quickSendPopover) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (
        target?.closest('.timeline-quick-send') ||
        target?.closest('.timeline-track-controls__send')
      ) {
        return
      }
      setQuickSendPopover(null)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuickSendPopover(null)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [quickSendPopover])

  useEffect(() => {
    setScrollX(0)
  }, [playheadFollowResetKey, setScrollX])

  useEffect(() => {
    if (!isPlayheadFollowActive) return
    if (playheadBeat === undefined) return

    const width = canvasAreaRef.current?.getBoundingClientRect().width ?? 0
    if (width <= 0) return

    // Manual wheel scrolling stays simple: follow resumes on the next transport tick.
    setScrollX(getFollowPlayheadScrollX(playheadBeat, viewport, width))
  }, [isPlayheadFollowActive, playheadBeat, setScrollX, viewport])

  const handleClipSelect = useCallback(
    (clipId: string | null) => {
      onSelectedClipChange(clipId)
    },
    [onSelectedClipChange]
  )

  const handleClipIdsSelect = useCallback(
    (clipIds: string[]) => {
      if (onSelectedClipIdsChange) {
        onSelectedClipIdsChange(clipIds)
        return
      }

      onSelectedClipChange(clipIds[clipIds.length - 1] ?? null)
    },
    [onSelectedClipIdsChange, onSelectedClipChange]
  )

  const handleTrackSelect = useCallback(
    (trackId: string) => {
      setLocalSelectedTrackId(trackId)
      onSelectTrack?.(trackId)
    },
    [onSelectTrack]
  )

  const getTrackDropIndex = useCallback((event: DragEvent, trackIndex: number): number => {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY < rect.top + rect.height / 2 ? trackIndex : trackIndex + 1
  }, [])

  const handleTrackDragStart = useCallback((event: DragEvent, trackId: string) => {
    if (shouldBlockTrackDrag(event.target, event.currentTarget)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }

    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-waveforge-track', trackId)
    setTrackDragState({ sourceTrackId: trackId, dropIndex: -1 })
  }, [])

  const handleTrackDragOver = useCallback(
    (event: DragEvent, trackIndex: number) => {
      const sourceTrackId =
        trackDragState?.sourceTrackId || event.dataTransfer.getData('application/x-waveforge-track')
      if (!sourceTrackId) return

      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setTrackDragState({ sourceTrackId, dropIndex: getTrackDropIndex(event, trackIndex) })
    },
    [getTrackDropIndex, trackDragState?.sourceTrackId]
  )

  const handleTrackDrop = useCallback(
    (event: DragEvent, trackIndex: number) => {
      const sourceTrackId =
        trackDragState?.sourceTrackId || event.dataTransfer.getData('application/x-waveforge-track')
      if (!sourceTrackId || !onTimelineChange) return

      event.preventDefault()
      const dropIndex = getTrackDropIndex(event, trackIndex)
      setTrackDragState(null)
      onTimelineChange(reorderTrackInTimeline(timeline, sourceTrackId, dropIndex))
    },
    [getTrackDropIndex, onTimelineChange, timeline, trackDragState?.sourceTrackId]
  )

  const handleTrackDragEnd = useCallback(() => {
    setTrackDragState(null)
  }, [])

  const handleClipMove = useCallback(
    (clipId: string, newStartTime: TimePosition, trackIndex: number) => {
      if (!onTimelineChange) return

      const sourceTrackIndex = timeline.tracks.findIndex((t) =>
        t.clips.some((c) => c.id === clipId)
      )
      if (sourceTrackIndex === -1) return

      if (sourceTrackIndex === trackIndex) {
        const newTimeline = {
          ...timeline,
          tracks: timeline.tracks.map((track, i) =>
            i === sourceTrackIndex
              ? moveClipInTrack(track, clipId, newStartTime, timeline.timeSignature)
              : track
          ),
        }
        onTimelineChange(newTimeline)
      } else {
        const newTimeline = moveClipToTrack(timeline, clipId, newStartTime, trackIndex)
        onTimelineChange(newTimeline)
      }
    },
    [timeline, onTimelineChange]
  )

  const handleClipGroupMove = useCallback(
    (moves: Array<{ clipId: string; newStartTime: TimePosition; trackIndex: number }>) => {
      if (!onTimelineChange || moves.length === 0) return

      const moveByClipId = new Map(moves.map((move) => [move.clipId, move]))
      const movedClips = new Map(
        timeline.tracks.flatMap((track) =>
          track.clips.flatMap((clip) => (moveByClipId.has(clip.id) ? [[clip.id, clip]] : []))
        )
      )

      if (movedClips.size === 0) return

      const tracksWithoutMovedClips = timeline.tracks.map((track) => ({
        ...track,
        clips: track.clips.filter((clip) => !moveByClipId.has(clip.id)),
      }))

      const nextTracks = tracksWithoutMovedClips.map((track, trackIndex) => {
        const incomingClips = moves.flatMap((move) => {
          if (move.trackIndex !== trackIndex) return []

          const clip = movedClips.get(move.clipId)
          return clip ? [{ ...clip, startTime: move.newStartTime }] : []
        })

        return incomingClips.length > 0
          ? resolveMidiClipOverlap(track, incomingClips, timeline.timeSignature)
          : track
      })

      onTimelineChange({ ...timeline, tracks: nextTracks })
    },
    [timeline, onTimelineChange]
  )

  const handleClipResize = useCallback(
    (clipId: string, newDuration: TimePosition, newStartTime?: TimePosition) => {
      if (!onTimelineChange) return

      const trackIndex = timeline.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId))
      if (trackIndex === -1) return

      const newTimeline = {
        ...timeline,
        tracks: timeline.tracks.map((track, i) =>
          i === trackIndex
            ? resizeClipInTrack(
                newStartTime
                  ? moveClipInTrack(track, clipId, newStartTime, timeline.timeSignature)
                  : track,
                clipId,
                newDuration,
                timeline.timeSignature
              )
            : track
        ),
      }

      onTimelineChange(newTimeline)
    },
    [timeline, onTimelineChange]
  )

  const handleSeek = useCallback(
    (beat: number) => {
      if (!onSeek) return
      onSeek(Number.isFinite(beat) ? Math.max(0, beat) : 0)
    },
    [onSeek]
  )

  const handleAddMarker = useCallback(
    (beat?: number) => {
      if (!onTimelineChange) return

      const markerBeat =
        beat ??
        (playheadBeat !== undefined
          ? playheadBeat
          : timePositionToBeats(timeline.currentTime, timeline.timeSignature))
      const markers = timeline.markers ?? []
      const marker = {
        id: crypto.randomUUID(),
        name: `Marker ${markers.length + 1}`,
        time: beatsToTimePosition(Math.max(0, markerBeat), timeline.timeSignature),
        color: '#f1be32',
      }

      onTimelineChange(addMarkerToTimeline(timeline, marker))
    },
    [onTimelineChange, playheadBeat, timeline]
  )

  const handleMarkerMove = useCallback(
    (markerId: string, beat: number, snapped: boolean) => {
      if (!onTimelineChange) return

      const safeBeat = Number.isFinite(beat) ? Math.max(0, beat) : 0
      onTimelineChange(
        updateMarkerInTimeline(timeline, markerId, (marker) => ({
          ...marker,
          time: beatsToTimePosition(safeBeat, timeline.timeSignature),
          beat: snapped ? undefined : safeBeat,
        }))
      )
    },
    [onTimelineChange, timeline]
  )

  const beginMarkerRename = useCallback(
    (markerId: string) => {
      const marker = (timeline.markers ?? []).find((item) => item.id === markerId)
      if (!marker) return

      setRenamingMarkerId(markerId)
      setDraftMarkerName(marker.name)
    },
    [timeline.markers]
  )

  const handleRenameMarkerAtPlayhead = useCallback(() => {
    if (!onTimelineChange) return

    const markerBeat =
      playheadBeat !== undefined
        ? playheadBeat
        : timePositionToBeats(timeline.currentTime, timeline.timeSignature)
    const safeBeat = Math.max(0, markerBeat)
    const existingMarker = (timeline.markers ?? []).find(
      (marker) =>
        Math.abs(timePositionToBeats(marker.time, timeline.timeSignature) - safeBeat) < 0.001
    )

    if (existingMarker) {
      beginMarkerRename(existingMarker.id)
      return
    }

    const markers = timeline.markers ?? []
    const marker = {
      id: crypto.randomUUID(),
      name: `Marker ${markers.length + 1}`,
      time: beatsToTimePosition(safeBeat, timeline.timeSignature),
      color: '#f1be32',
    }

    onTimelineChange(addMarkerToTimeline(timeline, marker))
    setRenamingMarkerId(marker.id)
    setDraftMarkerName(marker.name)
  }, [beginMarkerRename, onTimelineChange, playheadBeat, timeline])

  const commitMarkerRename = useCallback(() => {
    if (!renamingMarkerId || !renamingMarker) return

    const nextName = draftMarkerName.trim() || renamingMarker.name || 'Marker'
    setRenamingMarkerId(null)
    setDraftMarkerName('')

    if (nextName === renamingMarker.name) return

    onTimelineChange?.(
      updateMarkerInTimeline(timeline, renamingMarkerId, (marker) => ({
        ...marker,
        name: nextName,
        color: getSongSectionMarkerColor(nextName) ?? marker.color,
      }))
    )
  }, [draftMarkerName, onTimelineChange, renamingMarker, renamingMarkerId, timeline])

  const cancelMarkerRename = useCallback(() => {
    setRenamingMarkerId(null)
    setDraftMarkerName('')
  }, [])

  useEffect(() => {
    if (!markerCommand) return
    if (handledMarkerCommandIdRef.current === markerCommand.id) return
    handledMarkerCommandIdRef.current = markerCommand.id

    if (markerCommand.action === 'add-marker') {
      handleAddMarker()
      return
    }

    handleRenameMarkerAtPlayhead()
  }, [handleAddMarker, handleRenameMarkerAtPlayhead, markerCommand])

  const markerRenameLeft = renamingMarker
    ? TRACK_HEADER_WIDTH +
      timePositionToBeats(renamingMarker.time, timeline.timeSignature) *
        viewport.pixelsPerBeat *
        viewport.zoom -
      viewport.scrollX
    : 0

  const handleTrackSampleDrop = useCallback(
    (trackId: string, event: DragEvent<HTMLDivElement>) => {
      const track = timeline.tracks.find((item) => item.id === trackId)
      if (track?.type !== 'midi') return

      const file = Array.from(event.dataTransfer.files).find((item) =>
        item.type.startsWith('audio/')
      )
      if (!file) return

      event.preventDefault()
      event.stopPropagation()
      onSampleDrop?.(trackId, file)
    },
    [onSampleDrop, timeline.tracks]
  )

  const handleTrackAudioDrop = useCallback(
    (trackId: string, event: DragEvent<HTMLDivElement>) => {
      if (!onAudioFilesDrop) return false

      const files = Array.from(event.dataTransfer.files).filter((item) =>
        item.type.startsWith('audio/')
      )
      if (files.length === 0) return false

      event.preventDefault()
      event.stopPropagation()
      onAudioFilesDrop(files, { trackId, beat: playheadBeat ?? 0 })
      return true
    },
    [onAudioFilesDrop, playheadBeat]
  )

  return (
    <div className="timeline">
      <div className="timeline__toolbar">
        <span className="timeline__toolbar-label">Zoom:</span>
        <button
          type="button"
          onClick={handleZoomOut}
          className="timeline__toolbar-btn"
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut size={13} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <span className="timeline__toolbar-value">{Math.round(viewport.zoom * 100)}%</span>
        <button
          type="button"
          onClick={handleZoomIn}
          className="timeline__toolbar-btn"
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn size={13} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <div className="timeline__toolbar-actions">
          <button
            type="button"
            onClick={() => handleAddMarker()}
            className="timeline__toolbar-command"
          >
            <MapPin size={12} strokeWidth={2.2} aria-hidden="true" />
            Add Marker
          </button>
          <button type="button" onClick={onCreateMidiClip} className="timeline__toolbar-command">
            New MIDI Clip
          </button>
          <button
            type="button"
            onClick={onAutomationToggle}
            className={`timeline__toolbar-command timeline__toolbar-command--automation${automationVisible ? ' timeline__toolbar-command--active' : ''}`}
            aria-pressed={automationVisible}
          >
            {automationVisible ? 'Hide Automation' : 'Show Automation'}
          </button>
        </div>
      </div>
      <div className="timeline__canvas-area" ref={canvasAreaRef}>
        {renamingMarker ? (
          <input
            className="timeline-marker-rename"
            aria-label={`Marker name for ${renamingMarker.name}`}
            list="timeline-marker-section-names"
            value={draftMarkerName}
            autoFocus
            style={{
              left: markerRenameLeft,
              top: Math.floor((MARKER_LANE_HEIGHT - MARKER_TAB_HEIGHT) / 2),
              width: MARKER_TAB_MAX_WIDTH,
              height: MARKER_TAB_HEIGHT,
            }}
            onChange={(event) => setDraftMarkerName(event.target.value)}
            onBlur={commitMarkerRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }

              if (event.key === 'Escape') {
                event.preventDefault()
                cancelMarkerRename()
              }
            }}
          />
        ) : null}
        <datalist id="timeline-marker-section-names">
          {SONG_SECTION_MARKER_NAMES.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="timeline-track-controls" aria-label="Timeline track controls">
          {visibleTracks.map(({ track, index, depth }) => {
            const routingIndicator = routingIndicatorsByTrackId[track.id]
            const quickSendControls = quickSendControlsByTrackId[track.id]
            const quickSendDestinations = quickSendControls?.destinations ?? []
            const defaultQuickSendDestinationId =
              quickSendControls?.sends.find((send) => send.level > 0)?.destinationChannelId ??
              quickSendControls?.sends[0]?.destinationChannelId ??
              quickSendDestinations[0]?.id ??
              ''
            const activeQuickSendDestinationId =
              quickSendPopover?.trackId === track.id
                ? quickSendPopover.destinationChannelId
                : defaultQuickSendDestinationId
            const activeQuickSend = quickSendControls?.sends.find(
              (send) => send.destinationChannelId === activeQuickSendDestinationId
            )
            const activeQuickSendDestination = quickSendDestinations.find(
              (destination) => destination.id === activeQuickSendDestinationId
            )
            const activeQuickSendDestinationName =
              activeQuickSend?.destinationName ?? activeQuickSendDestination?.name ?? 'bus'
            const trackTop = getTrackTop(
              timeline,
              index,
              automationVisible,
              automationLaneTargetsByTrack
            )
            const targets = getAutomationTargetsForTrack(
              track,
              automationLaneTargetsByTrack[track.id]
            )
            const laneTargets = targets
            const automationPickerOptions = getAutomationPickerOptions(
              track,
              automationLaneTargetsByTrack[track.id],
              automationParameterTargetsByTrack[track.id]
            )
            const automationPickerQuery = automationPickerSearch.trim().toLowerCase()
            const automationPickerGroups = AUTOMATION_PICKER_GROUPS.map((group) => ({
              group,
              options: automationPickerOptions.filter(
                (option) =>
                  option.group === group &&
                  (!automationPickerQuery || option.searchText.includes(automationPickerQuery))
              ),
            })).filter(({ options }) => options.length > 0)
            const dropBefore =
              trackDragState?.sourceTrackId !== track.id && trackDragState?.dropIndex === index
            const dropAfter =
              trackDragState?.sourceTrackId !== track.id && trackDragState?.dropIndex === index + 1

            return (
              <div
                key={track.id}
                className="timeline-track-controls__track"
                style={{ top: trackTop } as CSSProperties}
              >
                <div
                  className={`timeline-track-controls__row${automationVisible && !isFolderTrack(track) ? ' timeline-track-controls__row--automation-visible' : ''}${track.isArmed ? ' timeline-track-controls__row--armed' : ''}${isFolderTrack(track) ? ' timeline-track-controls__row--folder' : ''}${selectedTrackId === track.id ? ' timeline-track-controls__row--selected' : ''}${dropBefore ? ' timeline-track-controls__row--drop-before' : ''}${dropAfter ? ' timeline-track-controls__row--drop-after' : ''}`}
                  style={
                    {
                      '--track-color': track.color ?? 'var(--accent-blue)',
                    } as CSSProperties
                  }
                  draggable
                  onDragStart={(event) => handleTrackDragStart(event, track.id)}
                  onDragEnd={handleTrackDragEnd}
                  onClick={() => handleTrackSelect(track.id)}
                  onDoubleClick={() => handleTrackSelect(track.id)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    handleTrackSelect(track.id)
                    onTrackContextMenu?.(event, track.id)
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select track: ${track.name}`}
                  aria-pressed={selectedTrackId === track.id}
                  onDragOver={(event) => {
                    if (trackDragState?.sourceTrackId) {
                      handleTrackDragOver(event, index)
                      return
                    }
                    if (
                      Array.from(event.dataTransfer.items).some((item) =>
                        item.type.startsWith('audio/')
                      )
                    ) {
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'copy'
                    }
                  }}
                  onDrop={(event) => {
                    if (trackDragState?.sourceTrackId) {
                      handleTrackDrop(event, index)
                      return
                    }
                    if ((track.type ?? 'audio') === 'audio') {
                      handleTrackAudioDrop(track.id, event)
                      return
                    }
                    handleTrackSampleDrop(track.id, event)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleTrackSelect(track.id)
                    }
                  }}
                >
                  <div
                    className="timeline-track-controls__top"
                    onClick={(event) => {
                      event.stopPropagation()
                      handleTrackSelect(track.id)
                    }}
                  >
                    <span className="timeline-track-controls__color" aria-hidden="true" />
                    <span className="timeline-track-controls__name" title={track.name}>
                      <span
                        className="timeline-track-controls__indent"
                        style={{ width: `${depth * 12}px` }}
                        aria-hidden="true"
                      />
                      {track.name}
                      {routingIndicator && !isFolderTrack(track) ? (
                        <span
                          className="timeline-track-controls__route"
                          style={
                            routingIndicator.color ? { color: routingIndicator.color } : undefined
                          }
                          title={`Output: ${routingIndicator.name}`}
                          aria-label={`Output: ${routingIndicator.name}`}
                        >
                          &rarr; {routingIndicator.name}
                        </span>
                      ) : null}
                      {isFolderTrack(track) ? (
                        <span className="timeline-track-controls__folder-count">
                          {getFolderChildTrackIds(timeline.tracks, track.id).length}
                        </span>
                      ) : null}
                    </span>
                    {!isFolderTrack(track) && quickSendDestinations.length > 0 ? (
                      <button
                        type="button"
                        className={`timeline-track-controls__send${quickSendPopover?.trackId === track.id ? ' timeline-track-controls__send--active' : ''}`}
                        aria-label={`Quick sends for ${track.name}`}
                        aria-expanded={quickSendPopover?.trackId === track.id}
                        onClick={(event) => {
                          event.stopPropagation()
                          setQuickSendPopover((current) =>
                            current?.trackId === track.id
                              ? null
                              : {
                                  trackId: track.id,
                                  destinationChannelId: defaultQuickSendDestinationId,
                                }
                          )
                        }}
                      >
                        <SendHorizontal size={12} strokeWidth={2.2} aria-hidden="true" />
                        Send
                      </button>
                    ) : null}
                  </div>
                  <TrackControlButtons
                    track={track}
                    onToggleArm={onToggleArm}
                    onToggleMute={onToggleMute}
                    onToggleSolo={onToggleSolo}
                    onToggleFolderCollapse={onToggleFolderCollapse}
                  />
                  {quickSendPopover?.trackId === track.id && quickSendControls ? (
                    <div
                      className="timeline-quick-send"
                      role="dialog"
                      aria-label={`Quick sends for ${track.name}`}
                      draggable={false}
                      onDragStart={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.stopPropagation()
                          setQuickSendPopover(null)
                        }
                      }}
                    >
                      <div className="timeline-quick-send__header">
                        <span>Destination</span>
                        <strong>{activeQuickSendDestinationName}</strong>
                      </div>
                      <label className="timeline-quick-send__field">
                        <span>Bus</span>
                        <select
                          value={activeQuickSendDestinationId}
                          aria-label={`Quick send bus for ${track.name}`}
                          onChange={(event) => {
                            const destinationChannelId = event.target.value
                            setQuickSendPopover({
                              trackId: track.id,
                              destinationChannelId,
                            })
                            if (
                              destinationChannelId &&
                              !quickSendControls.sends.some(
                                (send) => send.destinationChannelId === destinationChannelId
                              )
                            ) {
                              onQuickSendCreate?.(track.id, destinationChannelId)
                            }
                          }}
                        >
                          {quickSendDestinations.map((destination) => (
                            <option key={destination.id} value={destination.id}>
                              {destination.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="timeline-quick-send__level">
                        <div className="timeline-quick-send__level-head">
                          <span>Send Level</span>
                          <strong>{formatQuickSendLevel(activeQuickSend?.level ?? 0)}</strong>
                        </div>
                        <div
                          className={`timeline-quick-send__level-slider${
                            quickSendLevelDrag?.sendId === activeQuickSend?.id
                              ? ' timeline-quick-send__level-slider--dragging'
                              : ''
                          }`}
                          role="slider"
                          tabIndex={activeQuickSend ? 0 : -1}
                          aria-label={`Send level to ${activeQuickSendDestinationName}`}
                          aria-disabled={!activeQuickSend}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round((activeQuickSend?.level ?? 0) * 100)}
                          aria-valuetext={formatQuickSendLevel(activeQuickSend?.level ?? 0)}
                          style={
                            {
                              '--quick-send-level': activeQuickSend?.level ?? 0,
                            } as CSSProperties
                          }
                          draggable={false}
                          onDragStart={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                          }}
                          onPointerDown={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (!activeQuickSend) return

                            event.currentTarget.setPointerCapture?.(event.pointerId)
                            setQuickSendLevelDrag({
                              trackId: track.id,
                              sendId: activeQuickSend.id,
                            })
                            onQuickSendLevelChange?.(
                              track.id,
                              activeQuickSend.id,
                              getQuickSendLevelFromPointer(event, event.currentTarget)
                            )
                          }}
                          onPointerUp={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (
                              activeQuickSend &&
                              event.currentTarget.hasPointerCapture?.(event.pointerId)
                            ) {
                              event.currentTarget.releasePointerCapture?.(event.pointerId)
                            }
                            setQuickSendLevelDrag(null)
                          }}
                          onPointerCancel={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setQuickSendLevelDrag(null)
                          }}
                          onPointerLeave={(event) => {
                            if (
                              activeQuickSend &&
                              event.currentTarget.hasPointerCapture?.(event.pointerId)
                            ) {
                              return
                            }
                            setQuickSendLevelDrag(null)
                          }}
                          onClick={(event) => event.stopPropagation()}
                          onDoubleClick={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (activeQuickSend) {
                              onQuickSendLevelChange?.(track.id, activeQuickSend.id, 0.5)
                            }
                          }}
                          onPointerMove={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (
                              !activeQuickSend ||
                              quickSendLevelDrag?.trackId !== track.id ||
                              quickSendLevelDrag.sendId !== activeQuickSend.id
                            ) {
                              return
                            }

                            onQuickSendLevelChange?.(
                              track.id,
                              activeQuickSend.id,
                              getQuickSendLevelFromPointer(event, event.currentTarget)
                            )
                          }}
                          onKeyDown={(event) => {
                            if (!activeQuickSend) return

                            const smallStep = event.shiftKey ? 0.1 : 0.01
                            let nextLevel: number | null = null

                            if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                              nextLevel = activeQuickSend.level - smallStep
                            } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                              nextLevel = activeQuickSend.level + smallStep
                            } else if (event.key === 'Home') {
                              nextLevel = 0
                            } else if (event.key === 'End') {
                              nextLevel = 1
                            }

                            if (nextLevel === null) return
                            event.preventDefault()
                            event.stopPropagation()
                            onQuickSendLevelChange?.(
                              track.id,
                              activeQuickSend.id,
                              clampQuickSendLevel(nextLevel)
                            )
                          }}
                        >
                          <span className="timeline-quick-send__level-track" aria-hidden="true">
                            <span className="timeline-quick-send__level-fill" />
                            <span className="timeline-quick-send__level-thumb" />
                          </span>
                        </div>
                        <div className="timeline-quick-send__presets" aria-label="Send level presets">
                          {QUICK_SEND_LEVEL_PRESETS.map((level) => (
                            <button
                              key={level}
                              type="button"
                              disabled={!activeQuickSend}
                              onClick={() => {
                                if (activeQuickSend) {
                                  onQuickSendLevelChange?.(track.id, activeQuickSend.id, level)
                                }
                              }}
                            >
                              {formatQuickSendLevel(level)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div
                        className="timeline-quick-send__mode"
                        role="group"
                        aria-label={`Quick send mode for ${track.name}`}
                      >
                        {(['post', 'pre'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            className={
                              activeQuickSend?.mode === mode
                                ? 'timeline-quick-send__mode-btn timeline-quick-send__mode-btn--active'
                                : 'timeline-quick-send__mode-btn'
                            }
                            aria-pressed={activeQuickSend?.mode === mode}
                            disabled={!activeQuickSend}
                            onClick={() => {
                              if (activeQuickSend) {
                                onQuickSendModeChange?.(track.id, activeQuickSend.id, mode)
                              }
                            }}
                          >
                            {mode === 'pre' ? 'Pre' : 'Post'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {automationVisible && !isFolderTrack(track) ? (
                    <div className="timeline-track-controls__automation-stack">
                      <div
                        className="timeline-track-controls__automation-picker-wrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="timeline-track-controls__automation-picker"
                          aria-label={`Add automation parameter for ${track.name}`}
                          aria-expanded={automationPickerTrackId === track.id}
                          aria-haspopup="dialog"
                          onClick={() => {
                            setAutomationPickerTrackId((current) =>
                              current === track.id ? null : track.id
                            )
                            setAutomationPickerSearch('')
                          }}
                        >
                          <span>Add Automation</span>
                          <ChevronDown size={12} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                        {automationPickerTrackId === track.id ? (
                          <div
                            className="timeline-automation-picker timeline-automation-picker--track-param"
                            role="dialog"
                            aria-label={`Automation parameter picker for ${track.name}`}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') {
                                event.stopPropagation()
                                closeAutomationPicker()
                              }
                            }}
                          >
                            <label className="timeline-automation-picker__search">
                              <Search size={12} strokeWidth={2.2} aria-hidden="true" />
                              <input
                                type="search"
                                value={automationPickerSearch}
                                aria-label={`Search automation parameters for ${track.name}`}
                                placeholder="Search"
                                autoFocus
                                onChange={(event) => setAutomationPickerSearch(event.target.value)}
                              />
                            </label>
                            <div className="timeline-automation-picker__groups">
                              {automationPickerGroups.length > 0 ? (
                                automationPickerGroups.map(({ group, options }) => {
                                  const renderOption = (option: AutomationPickerOption) => (
                                    <button
                                      key={option.key}
                                      type="button"
                                      className={
                                        option.isActive
                                          ? 'timeline-automation-picker__option timeline-automation-picker__option--active'
                                          : 'timeline-automation-picker__option'
                                      }
                                      style={getAutomationLaneColorStyle(option.target)}
                                      disabled={option.isActive}
                                      aria-disabled={option.isActive}
                                      aria-label={
                                        option.isActive
                                          ? `${option.label} automation already added for ${track.name}`
                                          : `Add ${getAutomationLaneLabel(option.target)} automation for ${track.name}`
                                      }
                                      onClick={() => {
                                        if (option.isActive) return
                                        onAutomationTargetAdd?.(option.target)
                                        closeAutomationPicker()
                                      }}
                                    >
                                      <span>{option.label}</span>
                                      {option.isActive ? <em>Added</em> : null}
                                    </button>
                                  )

                                  if (group === 'Sends') {
                                    return (
                                      <section
                                        key={group}
                                        className="timeline-automation-picker__group timeline-automation-picker__group--submenu"
                                        role="region"
                                        aria-label={group}
                                      >
                                        <h4>{group}</h4>
                                        <div className="timeline-automation-picker__submenu-shell">
                                          <button
                                            type="button"
                                            className="timeline-automation-picker__submenu-trigger"
                                            aria-haspopup="menu"
                                            aria-label={`Open ${group} automation submenu for ${track.name}`}
                                          >
                                            <span>Send</span>
                                            <span aria-hidden="true">›</span>
                                          </button>
                                          <div
                                            className="timeline-automation-picker__submenu timeline-automation-picker__submenu--right"
                                            role="menu"
                                            aria-label={`${group} automation options`}
                                          >
                                            {options.map(renderOption)}
                                          </div>
                                        </div>
                                      </section>
                                    )
                                  }

                                  return (
                                    <section
                                      key={group}
                                      className="timeline-automation-picker__group"
                                      role="region"
                                      aria-label={group}
                                    >
                                      <h4>{group}</h4>
                                      <div className="timeline-automation-picker__options">
                                        {options.map(renderOption)}
                                      </div>
                                    </section>
                                  )
                                })
                              ) : (
                                <p className="timeline-automation-picker__empty">No parameters</p>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
                {automationVisible
                  ? laneTargets.map((target, laneIndex) => {
                      const height = getAutomationLaneHeight(timeline, target, laneIndex)
                      return (
                        <div
                          key={`${track.id}:${getAutomationLaneLabel(target)}:${laneIndex}`}
                          className={`timeline-track-controls__automation-lane${
                            height < 30 ? ' timeline-track-controls__automation-lane--compact' : ''
                          }`}
                          style={{ height, ...getAutomationLaneColorStyle(target) }}
                        >
                          <button
                            type="button"
                            className="timeline-track-controls__automation-lane-toggle"
                            aria-expanded={height >= 30}
                            onClick={(event) => {
                              event.stopPropagation()
                              onAutomationLaneCollapseToggle?.(target)
                            }}
                          >
                            <span aria-hidden="true">{height < 30 ? '▸' : '▾'}</span>
                            <span className="timeline-track-controls__automation-lane-label">
                              {getAutomationLaneLabel(target)}
                            </span>
                          </button>
                        </div>
                      )
                    })
                  : null}
              </div>
            )
          })}
        </div>
        <TimelineCanvas
          timeline={timeline}
          viewport={viewport}
          selectedClipId={selectedClipId}
          selectedClipIds={selectedClipIds}
          selectedTrackId={selectedTrackId}
          playheadBeat={playheadBeat}
          onWheel={handleWheel}
          onClipSelect={handleClipSelect}
          onClipIdsSelect={handleClipIdsSelect}
          onClipMove={handleClipMove}
          onClipGroupMove={handleClipGroupMove}
          onClipResize={handleClipResize}
          onClipChange={onClipChange}
          onClipContextMenu={onClipContextMenu}
          onAutomationPointContextMenu={onAutomationPointContextMenu}
          onSeek={handleSeek}
          onAddMarker={handleAddMarker}
          onMarkerMove={handleMarkerMove}
          onMarkerContextMenu={onMarkerContextMenu}
          onMarkerRenameStart={beginMarkerRename}
          onTimeSelectionChange={onTimeSelectionChange}
          onLoopRegionChange={onLoopRegionChange}
          onVolumeChange={onVolumeChange}
          onSnapEnabled={snapEnabled}
          recordingPreviewWaveformsRef={recordingPreviewWaveformsRef}
          automationVisible={automationVisible}
          automationLaneTargetsByTrack={automationLaneTargetsByTrack}
          onAutomationChange={onAutomationChange}
          onAutomationEditStart={onAutomationEditStart}
          onAutomationEditEnd={onAutomationEditEnd}
          onAudioFilesDrop={onAudioFilesDrop}
        />
        <RecordingWaveformPreview
          timeline={timeline}
          viewport={viewport}
          recordingState={recordingState}
          mediaRecorder={mediaRecorder}
        />
      </div>
    </div>
  )
}

export type { TimelineProps }
export { getDefaultViewport }
