import { memo, type RefObject } from 'react'
import type {
  AutomationDisplayMode,
  AutomationTarget,
  Clip,
  TimelineState,
  TimePosition,
} from '../../timeline/types'
import { Timeline } from '../../timeline/components'
import type { TimelineMarkerCommand, TimelineViewCommand } from '../../timeline/components'
import type { RecordingStateName } from '../hooks/useRecording'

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

export interface TimelineContainerProps {
  timeline: TimelineState
  onTimelineChange?: (timeline: TimelineState) => void
  emptyHint?: string
  /** Live playhead position in seconds from the audio transport */
  playheadSeconds?: number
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
  onTimeSelectionChange?: (timeline: TimelineState) => void
  onCreateMidiClip?: () => void
  onSeek?: (beat: number) => void
  onLoopRegionChange?: (...args: [TimePosition, TimePosition]) => void
  onVolumeChange?: (trackId: string, volume: number) => void
  selectedTrackId?: string | null
  routingIndicatorsByTrackId?: Record<string, TimelineRoutingIndicator>
  quickSendControlsByTrackId?: Record<string, TimelineQuickSendControls>
  onSelectTrack?: (trackId: string) => void
  onTrackContextMenu?: (event: React.MouseEvent, trackId: string) => void
  onToggleArm?: (trackId: string) => void
  onToggleMute?: (trackId: string) => void
  onToggleSolo?: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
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
  onAutomationLaneDisplayModeChange?: (
    target: AutomationTarget,
    displayMode: AutomationDisplayMode
  ) => void
  onAutomationTargetAdd?: (target: AutomationTarget) => void
  onSampleDrop?: (trackId: string, file: File) => void
  onAudioFilesDrop?: (files: File[], drop: { trackId: string | null; beat: number }) => void
  snapEnabled?: boolean
}

export const TimelineContainer = memo(function TimelineContainer({
  timeline,
  onTimelineChange,
  emptyHint = 'Add tracks to begin',
  playheadSeconds,
  selectedClipId,
  selectedClipIds,
  onSelectedClipChange,
  onSelectedClipIdsChange,
  onClipContextMenu,
  onMarkerContextMenu,
  onAutomationPointContextMenu,
  onClipChange,
  onTimeSelectionChange,
  onCreateMidiClip,
  onSeek,
  onLoopRegionChange,
  onVolumeChange,
  selectedTrackId,
  routingIndicatorsByTrackId,
  quickSendControlsByTrackId,
  onSelectTrack,
  onTrackContextMenu,
  onToggleArm,
  onToggleMute,
  onToggleSolo,
  onToggleFolderCollapse,
  onQuickSendCreate,
  onQuickSendLevelChange,
  onQuickSendModeChange,
  recordingPreviewWaveformsRef,
  recordingState,
  mediaRecorder,
  viewCommand,
  markerCommand,
  isPlayheadFollowActive,
  playheadFollowResetKey,
  automationVisible,
  automationLaneTargetsByTrack,
  automationParameterTargetsByTrack,
  onAutomationToggle,
  onAutomationChange,
  onAutomationEditStart,
  onAutomationEditEnd,
  onAutomationLaneCollapseToggle,
  onAutomationLaneDisplayModeChange,
  onAutomationTargetAdd,
  onSampleDrop,
  onAudioFilesDrop,
  snapEnabled,
}: TimelineContainerProps) {
  const playheadBeat =
    playheadSeconds !== undefined ? playheadSeconds * (timeline.bpm / 60) : undefined

  if (timeline.tracks.length === 0) {
    return (
      <div className="daw-timeline-panel">
        <div className="timeline-empty">
          <span className="timeline-hint">{emptyHint}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="daw-timeline-panel daw-timeline-panel--canvas">
      <Timeline
        timeline={timeline}
        playheadBeat={playheadBeat}
        selectedClipId={selectedClipId}
        selectedClipIds={selectedClipIds}
        onSelectedClipChange={onSelectedClipChange}
        onSelectedClipIdsChange={onSelectedClipIdsChange}
        onClipContextMenu={onClipContextMenu}
        onMarkerContextMenu={onMarkerContextMenu}
        onAutomationPointContextMenu={onAutomationPointContextMenu}
        onClipChange={onClipChange}
        onTimeSelectionChange={onTimeSelectionChange}
        onCreateMidiClip={onCreateMidiClip}
        onTimelineChange={onTimelineChange}
        onSeek={onSeek}
        onLoopRegionChange={onLoopRegionChange}
        onVolumeChange={onVolumeChange}
        selectedTrackId={selectedTrackId}
        routingIndicatorsByTrackId={routingIndicatorsByTrackId}
        quickSendControlsByTrackId={quickSendControlsByTrackId}
        onSelectTrack={onSelectTrack}
        onTrackContextMenu={onTrackContextMenu}
        onToggleArm={onToggleArm}
        onToggleMute={onToggleMute}
        onToggleSolo={onToggleSolo}
        onToggleFolderCollapse={onToggleFolderCollapse}
        onQuickSendCreate={onQuickSendCreate}
        onQuickSendLevelChange={onQuickSendLevelChange}
        onQuickSendModeChange={onQuickSendModeChange}
        recordingPreviewWaveformsRef={recordingPreviewWaveformsRef}
        recordingState={recordingState}
        mediaRecorder={mediaRecorder}
        viewCommand={viewCommand}
        markerCommand={markerCommand}
        isPlayheadFollowActive={isPlayheadFollowActive}
        playheadFollowResetKey={playheadFollowResetKey}
        automationVisible={automationVisible}
        automationLaneTargetsByTrack={automationLaneTargetsByTrack}
        automationParameterTargetsByTrack={automationParameterTargetsByTrack}
        onAutomationToggle={onAutomationToggle}
        onAutomationChange={onAutomationChange}
        onAutomationEditStart={onAutomationEditStart}
        onAutomationEditEnd={onAutomationEditEnd}
        onAutomationLaneCollapseToggle={onAutomationLaneCollapseToggle}
        onAutomationLaneDisplayModeChange={onAutomationLaneDisplayModeChange}
        onAutomationTargetAdd={onAutomationTargetAdd}
        onSampleDrop={onSampleDrop}
        onAudioFilesDrop={onAudioFilesDrop}
        snapEnabled={snapEnabled}
      />
    </div>
  )
})
