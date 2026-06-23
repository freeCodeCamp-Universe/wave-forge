import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type CSSProperties,
  type DragEvent,
  type RefObject,
} from 'react'
import { MapPin, SendHorizontal, ZoomIn, ZoomOut } from 'lucide-react'
import {
  TimelineCanvas,
  TRACK_HEIGHT,
  TRACK_HEADER_WIDTH,
  MARKER_LANE_HEIGHT,
  MARKER_TAB_HEIGHT,
  MARKER_TAB_MAX_WIDTH,
  getAutomationLaneHeight,
  getAutomationLaneLabel,
  getAutomationLaneTargetKey,
  getAutomationTargetsForTrack,
  useTimelineScroll,
  getDefaultViewport,
  getFitTimelineViewport,
  getFollowPlayheadScrollX,
  getTrackTop,
} from './TimelineCanvas'
import { RecordingWaveformPreview } from './RecordingWaveformPreview'
import type { AutomationTarget, Clip, TimelineState, TimePosition } from '../types'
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

interface TimelineProps {
  timeline: TimelineState
  playheadBeat?: number
  selectedClipId: string | null
  selectedClipIds?: string[]
  onSelectedClipChange: (clipId: string | null) => void
  onSelectedClipIdsChange?: (clipIds: string[]) => void
  onClipContextMenu?: (event: React.MouseEvent, clipId: string) => void
  onMarkerContextMenu?: (event: React.MouseEvent, markerId: string) => void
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
  const canvasAreaRef = useRef<HTMLDivElement>(null)
  const handledViewCommandIdRef = useRef<number | null>(null)
  const handledMarkerCommandIdRef = useRef<number | null>(null)
  const selectedTrackId = externalSelectedTrackId ?? localSelectedTrackId
  const renamingMarker = (timeline.markers ?? []).find((marker) => marker.id === renamingMarkerId)
  const visibleTracks = getVisibleTracks(timeline)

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
            const trackTop = getTrackTop(
              timeline,
              index,
              automationVisible,
              automationLaneTargetsByTrack
            )
            let laneTop = trackTop + TRACK_HEIGHT
            const targets = getAutomationTargetsForTrack(
              track,
              automationLaneTargetsByTrack[track.id]
            )
            const dropBefore =
              trackDragState?.sourceTrackId !== track.id && trackDragState?.dropIndex === index
            const dropAfter =
              trackDragState?.sourceTrackId !== track.id && trackDragState?.dropIndex === index + 1

            return (
              <div key={track.id}>
                <div
                  className={`timeline-track-controls__row${track.isArmed ? ' timeline-track-controls__row--armed' : ''}${isFolderTrack(track) ? ' timeline-track-controls__row--folder' : ''}${selectedTrackId === track.id ? ' timeline-track-controls__row--selected' : ''}${dropBefore ? ' timeline-track-controls__row--drop-before' : ''}${dropAfter ? ' timeline-track-controls__row--drop-after' : ''}`}
                  style={
                    {
                      top: trackTop,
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
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.stopPropagation()
                          setQuickSendPopover(null)
                        }
                      }}
                    >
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
                      <label className="timeline-quick-send__field">
                        <span>Level</span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={activeQuickSend?.level ?? 0}
                          disabled={!activeQuickSend}
                          aria-label={`Quick send level for ${track.name}`}
                          onChange={(event) => {
                            if (activeQuickSend) {
                              onQuickSendLevelChange?.(
                                track.id,
                                activeQuickSend.id,
                                parseFloat(event.target.value)
                              )
                            }
                          }}
                        />
                        <em>{Math.round((activeQuickSend?.level ?? 0) * 100)}%</em>
                      </label>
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
                    <select
                      className="timeline-track-controls__automation-picker"
                      aria-label={`Add automation parameter for ${track.name}`}
                      value=""
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => {
                        event.stopPropagation()
                        const target = automationParameterTargetsByTrack[track.id]?.find(
                          (item) => getAutomationLaneTargetKey(item) === event.target.value
                        )
                        if (target) {
                          onAutomationTargetAdd?.(target)
                        }
                        event.currentTarget.value = ''
                      }}
                    >
                      <option value="">Param...</option>
                      {(automationParameterTargetsByTrack[track.id] ?? [])
                        .filter(
                          (target) =>
                            !targets.some(
                              (activeTarget) =>
                                getAutomationLaneTargetKey(activeTarget) ===
                                getAutomationLaneTargetKey(target)
                            )
                        )
                        .map((target) => (
                          <option
                            key={getAutomationLaneTargetKey(target)}
                            value={getAutomationLaneTargetKey(target)}
                          >
                            {getAutomationLaneLabel(target)}
                          </option>
                        ))}
                    </select>
                  ) : null}
                </div>
                {automationVisible
                  ? targets.map((target) => {
                      const height = getAutomationLaneHeight(timeline, target)
                      const top = laneTop
                      laneTop += height
                      return (
                        <button
                          key={`${track.id}:${getAutomationLaneLabel(target)}:${top}`}
                          type="button"
                          className="timeline-track-controls__automation-lane"
                          style={{ top, height }}
                          onClick={(event) => {
                            event.stopPropagation()
                            onAutomationLaneCollapseToggle?.(target)
                          }}
                        >
                          <span aria-hidden="true">{height < 30 ? '▸' : '▾'}</span>
                          {getAutomationLaneLabel(target)}
                        </button>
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
