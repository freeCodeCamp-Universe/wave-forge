import './App.css'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Download,
  Drum,
  FileJson,
  FolderPlus,
  Mic,
  Music,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react'
import type {
  AutomationPoint,
  AutomationTarget,
  Clip,
  MidiNote,
  TimelineMarker,
  TimelineState,
  TrackInstrumentSettings,
} from './features/timeline/types'
import {
  createClip,
  createDefaultInstrumentSettings,
  createDrumTrack,
  createFolderTrack,
  createMidiClip,
  createTrack,
} from './features/timeline/types'
import {
  getInstrumentIdFromKind,
  getTrackInstrumentId,
  instrumentManager,
  type InstrumentId,
} from './features/audio/instruments'
import { getFolderDescendantTrackIds, isFolderTrack } from './features/timeline/trackFolders'
import { shouldConfirmSwitchingAwayFromDrumKit } from './features/timeline/drumNotes'
import {
  beatsToTimePosition,
  addMarkerToTimeline,
  deleteTimeSelectionInTimeline,
  duplicateTimeSelectionInTimeline,
  durationTimePositionToBeats,
  markerPositionToBeats,
  normalizeTimeSelection,
  removeMarkerFromTimeline,
  resolveMidiClipOverlap,
  secondsToTimePosition,
  setLoopFromTimeSelection,
  setTimeSignature,
  toggleClipLoop,
  toggleTrackArmInTimeline,
  timePositionToBeats,
  updateMarkerInTimeline,
} from './features/timeline/operations'
import {
  EMPTY_PLAYBACK_MESSAGE,
  timelineHasPlayableContent,
} from './features/timeline/playbackEligibility'
import {
  bounceTrackInPlaceWithRenderedAudio,
  createTrackRenderTimeline,
  freezeTrackWithRenderedAudio,
  getTrackRenderDurationSeconds,
  unfreezeTrack,
} from './features/timeline/freeze'
import { TopBar } from './features/ui/components/TopBar'
import { AppHeader } from './features/ui/components/AppHeader'
import { StartupProjectModal } from './features/ui/components/StartupProjectModal'
import { TimelineContainer } from './features/ui/components/TimelineContainer'
import { ClipInspector, type ClipEditorDestination } from './features/ui/components/ClipInspector'
import TrackInspector from './features/ui/components/TrackInspector'
import { ProjectAssetManager } from './features/ui/components/ProjectAssetManager'
import { RenderManager } from './features/ui/components/RenderManager'
import { ContextMenu, type ContextMenuItem } from './features/ui/components/ContextMenu'
import type { PianoRollGhostNote } from './features/ui/components/PianoRoll'
import { useModalAccessibilityManager } from './features/ui/modalAccessibility'
import { createMixerStateFromTracks } from './features/mixer'
import {
  addMixerSendToChannel,
  addMixerBusChannel,
  addMixerBusChannelFromPreset,
  applyMixerBusPreset,
  deleteMixerBusChannel,
  duplicateMixerBusChannel,
  type MixerBusTemplateId,
  getMixerOutputDestinations,
  reconcileMixerStateWithTracks,
  renameMixerBusChannel,
  removeMixerSendFromChannel,
  removeInsertEffect,
  setChannelPan,
  setChannelOutput,
  setChannelVolume,
  setInsertEffect,
  setInsertParams,
  setSendDestination,
  setMasterVolume as setMixerMasterVolume,
  setSendLevel,
  setSendMode,
  toggleChannelMute,
  toggleChannelSolo,
  toggleInsertEnabled,
} from './features/mixer/operations'
import {
  createUserBusPresetFromChannel,
  getAvailableBusPresets,
  loadUserBusPresets,
  persistUserBusPresets,
  type MixerBusPreset,
} from './features/mixer/busPresets'
import type { EffectType } from './features/audio/effects/types'
import { getTimelineEndSeconds } from './features/audio/scheduler'
import type { MixerInsertParams, MixerSendMode } from './features/mixer/types'
import { useTransport } from './features/ui/hooks/useTransport'
import { useRecording } from './features/ui/hooks/useRecording'
import { decodeAudioPreviewData, extractWaveformData } from './features/audio/recording'
import { useStorage } from './features/ui/hooks/useStorage'
import type { ProjectRecoveryPrompt } from './features/ui/hooks/useStorage'
import { useExport } from './features/ui/hooks/useExport'
import type { RenderProgress } from './features/audio/export/types'
import { getOfflineRenderTailSeconds } from './features/audio/export/OfflineRenderer'
import { RenderWorkerClient } from './features/audio/export/RenderWorkerClient'
import {
  MissingAudioAssetError,
  collectTimelineAudioBlobs as collectAudioBlobsForTimeline,
  getClipAudioAssetId,
  getInstrumentSampleAssetId,
} from './features/audio/export/audioAssetResolver'
import {
  createCountInSchedule,
  LightweightMetronome,
  type CountInMode,
  type MetronomeClick,
} from './features/audio/metronome'
import {
  beginMidiRecordingSession,
  DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES,
  finalizeMidiRecordingSession,
  MidiCaptureBuffer,
  recordMidiNoteOff,
  recordMidiNoteOn,
  useLiveMidiMonitoring,
  useMidiDevices,
  type LiveMidiNoteMessage,
  type MidiRecordingSession,
} from './features/audio/midi'
import { useTransportShortcuts } from './features/ui/hooks/useTransportShortcuts'
import { normalizeProject, type Project, type ProjectListItem } from './features/storage'
import {
  SAMPLED_STRINGS_UNAVAILABLE_MESSAGE,
  timelineReferencesRemovedSampledStrings,
} from './features/storage/types'
import type {
  TimelineMarkerCommand,
  TimelineMarkerCommandAction,
  TimelineViewCommand,
  TimelineViewCommandAction,
} from './features/timeline/components'
import { isEditableTransportShortcutTarget } from './features/ui/transportShortcuts'
import {
  AUTOMATION_SHAPE_PRESETS,
  deleteAutomationPoint,
  findAutomationLane,
  insertAutomationShapePreset,
  setAutomationLaneCollapsed,
  updateAutomationPoint,
  updateAutomationPointCurve,
  updateAutomationLane,
  type AutomationShapePresetId,
} from './features/timeline/automation'
import {
  getAutomationLaneValueRange,
  getAutomationTargetsForTrack,
} from './features/timeline/components/TimelineCanvas'
import {
  SONG_SECTION_MARKER_NAMES,
  getMarkerDisplayColor,
  getSongSectionMarkerColor,
} from './features/timeline/markers'
import { createProjectMetadata, type ProjectMetadata } from './features/project/state'
import {
  findProjectNameDuplicate,
  getDuplicateProjectNameCounts,
  getNextAvailableProjectName,
} from './features/project/projectNames'
import {
  createProjectAssetManagerItems,
  getTimelineObjectUrls,
  getUnusedProjectAssetIds,
  type ProjectAssetManagerItem,
} from './features/assets/projectAssets'
import {
  cancelRenderQueueJob,
  completeRenderQueueJob,
  createRenderQueueJob,
  failRenderQueueJob,
  updateRenderQueueJobProgress,
  type RenderJobKind,
  type RenderQueueJob,
} from './features/render/renderQueue'
import {
  addBrowserRecentProject,
  addImportedRecentProject,
  parseImportedRecentProject,
  pruneMissingBrowserRecentProjects,
  readRecentProjects,
  writeRecentProjects,
  type RecentProjectEntry,
} from './features/recent/recentProjects'
import { debug, error as logError } from './features/logging/logger'
import { analyzeProjectComplexity } from './features/project/complexity'
import { ProjectComplexityStatus } from './features/ui/components/ProjectComplexityStatus'
import {
  StatusMessageStack,
  type StatusMessage,
  type StatusMessageTone,
} from './features/ui/components/StatusMessageStack'

const PianoRoll = lazy(() => import('./features/ui/components/PianoRoll'))
const DrumEditor = lazy(() => import('./features/ui/components/DrumEditor'))
const MixerWorkspace = lazy(() => import('./features/ui/components/MixerWorkspace'))

const MARKER_COLOR_CHOICES = [
  { id: 'yellow', label: 'Yellow', color: '#f1be32' },
  { id: 'green', label: 'Green', color: '#acd157' },
  { id: 'blue', label: 'Blue', color: '#99c9ff' },
  { id: 'purple', label: 'Purple', color: '#dbb8ff' },
  { id: 'red', label: 'Red', color: '#ffadad' },
] as const

const TRANSIENT_STATUS_DURATION_MS = 4000
const UNSAVED_STATUS_DELAY_MS = 9000
const SAVED_STATUS_DURATION_MS = 2000
const SHORTCUT_OVERLAY_HOLD_DELAY_MS = 280

interface StatusNotice {
  id: string
  text: string
}

type TransientStatusKind = 'general' | 'unsaved' | 'saved'

const createStatusNotice = (text: string): StatusNotice => ({
  id: `status-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  text,
})

const shortcutOverlaySections = [
  {
    id: 'transport',
    title: 'Transport',
    hints: [
      ['Space', 'Play/Pause'],
      ['Return', 'Start'],
      ['.', 'Stop + return'],
      ['R', 'Arm track'],
      ['Shift+R', 'Record'],
    ],
  },
  {
    id: 'timeline',
    title: 'Timeline',
    hints: [
      ['1', 'Timeline'],
      ['Esc', 'Clear'],
      ['Shift+Click', 'Add'],
      ['Cmd+Click', 'Toggle'],
      ['Cmd+Shift+A', 'Deselect'],
    ],
  },
  {
    id: 'mixer',
    title: 'Mixer',
    hints: [
      ['4', 'Mixer'],
      ['Tab', 'Next strip'],
      ['Shift+Tab', 'Previous'],
      ['Enter', 'Select'],
      ['Alt+Drag', 'Fine'],
    ],
  },
  {
    id: 'piano',
    title: 'Piano Roll',
    hints: [
      ['2', 'Piano Roll'],
      ['3', 'Drum Editor'],
      ['Arrows', 'Move notes'],
      ['Shift+Arrows', 'Coarse'],
      ['Alt', 'Fine edits'],
    ],
  },
] as const

interface KeyboardShortcutOverlayProps {
  activeWorkspace: 'arrangement' | 'piano' | 'drum' | 'mixer'
}

interface ShortcutReferenceItem {
  shortcut: string
  description: string
}

interface ShortcutReferenceSection {
  title: string
  items: ShortcutReferenceItem[]
}

interface QuickStartGuideSection {
  title: string
  Icon: LucideIcon
  steps: string[]
}

const quickStartGuideSections: QuickStartGuideSection[] = [
  {
    title: 'Creating a project',
    Icon: FolderPlus,
    steps: [
      'Use File > New Project to start clean, or rename the current project from the header.',
      'Add audio, MIDI, drum, folder, or bus tracks from the Track menu.',
    ],
  },
  {
    title: 'Recording audio',
    Icon: Mic,
    steps: [
      'Select an audio track, arm it with R, then choose your input in the transport.',
      'Press Shift+R to record, and Space to stop.',
    ],
  },
  {
    title: 'Recording MIDI',
    Icon: Music,
    steps: [
      'Select a MIDI track and choose a MIDI input from the transport.',
      'Arm the track, record with Shift+R, then edit captured notes in Piano Roll.',
    ],
  },
  {
    title: 'Creating drum tracks',
    Icon: Drum,
    steps: [
      'Use Track > Add Drum Track to create a drum kit track.',
      'Open Drum Editor to place hits, adjust velocity, and build patterns.',
    ],
  },
  {
    title: 'Using the mixer',
    Icon: SlidersHorizontal,
    steps: [
      'Press 4 or open Mixer to balance volume, pan, sends, buses, and inserts.',
      'Use Alt for fine adjustments and Shift for coarse adjustments on mixer controls.',
    ],
  },
  {
    title: 'Exporting audio',
    Icon: Download,
    steps: [
      'Use File > Export WAV for a full mix, or Export Stems for separated tracks.',
      'Review the export preview, then render and download the finished audio.',
    ],
  },
]

const appTechStack = ['React', 'TypeScript', 'Vite', 'Web Audio API']

const formatAboutBuildDate = (value: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Development build'

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

const appVersion = typeof __APP_VERSION__ === 'undefined' ? '0.0.1' : __APP_VERSION__
const appBuildDate = typeof __APP_BUILD_DATE__ === 'undefined' ? '' : __APP_BUILD_DATE__
const appBuildDateLabel = formatAboutBuildDate(appBuildDate)
const appCopyrightYear = Number.isNaN(new Date(appBuildDate).getTime())
  ? new Date().getFullYear()
  : new Date(appBuildDate).getFullYear()

const keyboardShortcutReference: ShortcutReferenceSection[] = [
  {
    title: 'General',
    items: [
      { shortcut: '?', description: 'Open Keyboard Shortcuts' },
      { shortcut: 'Shift hold', description: 'Show contextual keyboard hints' },
      { shortcut: 'Esc', description: 'Close open menus, dialogs, popovers, or clear selection' },
      { shortcut: 'Enter / Space', description: 'Activate focused buttons and selectable rows' },
      { shortcut: 'Tab / Shift+Tab', description: 'Move keyboard focus forward or backward' },
    ],
  },
  {
    title: 'Project',
    items: [
      { shortcut: 'Cmd/Ctrl+N', description: 'New project' },
      { shortcut: 'Cmd/Ctrl+O', description: 'Open project' },
      { shortcut: 'Cmd/Ctrl+S', description: 'Save project' },
      { shortcut: 'Cmd/Ctrl+Shift+S', description: 'Save project copy' },
      { shortcut: 'Cmd/Ctrl+Z', description: 'Undo' },
      { shortcut: 'Cmd/Ctrl+Shift+Z', description: 'Redo' },
      { shortcut: 'Cmd/Ctrl+Y', description: 'Redo' },
    ],
  },
  {
    title: 'Transport',
    items: [
      { shortcut: 'Space', description: 'Play / pause' },
      { shortcut: 'Shift+Space', description: 'Play from selection' },
      { shortcut: 'Space during recording', description: 'Stop recording' },
      { shortcut: 'Return', description: 'Go to project start' },
      { shortcut: 'Home', description: 'Move playhead to beginning' },
      { shortcut: 'End', description: 'Move playhead to project end' },
      { shortcut: '.', description: 'Stop and return to play start' },
      { shortcut: 'R', description: 'Arm selected track' },
      { shortcut: 'Shift+R', description: 'Start recording' },
      { shortcut: 'T', description: 'Tap tempo' },
      { shortcut: 'BPM ArrowUp / ArrowDown', description: 'Adjust BPM input' },
      { shortcut: 'BPM Shift+ArrowUp / Shift+ArrowDown', description: 'Adjust BPM by 10' },
      { shortcut: 'BPM Alt+ArrowUp / Alt+ArrowDown', description: 'Adjust BPM by 0.1' },
      { shortcut: 'BPM Enter', description: 'Commit BPM edit' },
      { shortcut: 'BPM Esc', description: 'Cancel BPM edit' },
    ],
  },
  {
    title: 'Timeline',
    items: [
      { shortcut: '1', description: 'Switch to Timeline' },
      { shortcut: 'Cmd/Ctrl+A', description: 'Select all clips' },
      { shortcut: 'Cmd/Ctrl+Shift+A', description: 'Deselect all' },
      { shortcut: 'Esc', description: 'Clear selection' },
      { shortcut: 'Shift+Click', description: 'Add clip to selection' },
      { shortcut: 'Cmd/Ctrl+Click', description: 'Toggle clip selection' },
      { shortcut: 'Cmd/Ctrl+C', description: 'Copy selected clips' },
      { shortcut: 'Cmd/Ctrl+X', description: 'Cut selected clips' },
      { shortcut: 'Cmd/Ctrl+V', description: 'Paste clips' },
      { shortcut: 'Cmd/Ctrl+D', description: 'Duplicate selected clips' },
      { shortcut: 'Cmd/Ctrl+E', description: 'Split selected clip at playhead' },
      { shortcut: 'Delete / Backspace', description: 'Delete selected clips' },
      { shortcut: 'ArrowLeft / ArrowRight', description: 'Nudge selected clips by a small step' },
      {
        shortcut: 'Shift+ArrowLeft / Shift+ArrowRight',
        description: 'Nudge selected clips by a larger step',
      },
      { shortcut: 'L', description: 'Toggle loop' },
      { shortcut: 'S', description: 'Toggle timeline snap' },
      { shortcut: 'Cmd/Ctrl+=', description: 'Zoom timeline in' },
      { shortcut: 'Cmd/Ctrl+-', description: 'Zoom timeline out' },
      { shortcut: 'Cmd/Ctrl+0', description: 'Fit timeline to window' },
      { shortcut: 'Enter / Space on track row', description: 'Select focused track' },
    ],
  },
  {
    title: 'Markers',
    items: [
      { shortcut: 'M', description: 'Create marker at playhead' },
      { shortcut: 'Shift+M', description: 'Open Marker Manager' },
      { shortcut: '[', description: 'Jump to previous marker' },
      { shortcut: ']', description: 'Jump to next marker' },
      { shortcut: 'Marker Enter', description: 'Commit marker rename' },
      { shortcut: 'Marker Esc', description: 'Cancel marker rename' },
    ],
  },
  {
    title: 'Automation',
    items: [
      { shortcut: 'A', description: 'Show or hide automation lanes' },
      { shortcut: 'Delete / Backspace', description: 'Delete selected automation point' },
      { shortcut: 'ContextMenu', description: 'Open automation point context menu' },
      { shortcut: 'Shift+F10', description: 'Open automation point context menu' },
      { shortcut: 'Esc', description: 'Close automation picker' },
      { shortcut: 'Alt+Drag', description: 'Fine automation point adjustment' },
      { shortcut: 'Shift+Drag', description: 'Coarse automation point adjustment' },
    ],
  },
  {
    title: 'Piano Roll',
    items: [
      { shortcut: '2', description: 'Switch to Piano Roll' },
      { shortcut: 'Cmd/Ctrl+D', description: 'Duplicate selected notes' },
      { shortcut: 'Delete / Backspace', description: 'Delete selected note' },
      { shortcut: 'ArrowLeft / ArrowRight', description: 'Nudge selected notes' },
      { shortcut: 'ArrowUp / ArrowDown', description: 'Transpose selected notes by semitone' },
      {
        shortcut: 'Shift+ArrowUp / Shift+ArrowDown',
        description: 'Transpose selected notes by octave',
      },
      { shortcut: '] / [', description: 'Adjust selected note velocity' },
      { shortcut: 'Q', description: 'Quantize selected notes' },
    ],
  },
  {
    title: 'Drum Editor',
    items: [
      { shortcut: '3', description: 'Switch to Drum Editor' },
      { shortcut: 'Cmd/Ctrl+D', description: 'Duplicate selected drum hits' },
      { shortcut: 'Delete / Backspace', description: 'Delete selected drum hit' },
      { shortcut: 'ArrowLeft / ArrowRight', description: 'Nudge selected drum hits' },
      { shortcut: '] / [', description: 'Adjust selected drum hit velocity' },
      { shortcut: 'Q', description: 'Quantize selected drum hits' },
    ],
  },
  {
    title: 'Mixer',
    items: [
      { shortcut: '4', description: 'Switch to Mixer' },
      { shortcut: 'Tab', description: 'Focus next mixer strip' },
      { shortcut: 'Shift+Tab', description: 'Focus previous mixer strip' },
      { shortcut: 'Enter / Space', description: 'Select focused mixer strip' },
      { shortcut: 'ArrowUp / ArrowDown', description: 'Move between controls in a strip' },
      { shortcut: 'Fader Arrow keys', description: 'Adjust volume' },
      { shortcut: 'Pan Arrow keys', description: 'Adjust pan' },
      { shortcut: 'Send Arrow keys', description: 'Adjust send level' },
      { shortcut: 'Shift+Arrow keys', description: 'Coarse adjustment for focused mixer control' },
      { shortcut: 'Alt+Arrow keys', description: 'Fine adjustment for focused mixer control' },
      { shortcut: 'Home', description: 'Set focused mixer slider to minimum or hard left' },
      { shortcut: 'End', description: 'Set focused mixer slider to maximum or hard right' },
      { shortcut: 'Double-click fader', description: 'Reset volume to unity' },
      { shortcut: 'Double-click pan', description: 'Reset pan to center' },
      { shortcut: 'Double-click send', description: 'Reset send level' },
      { shortcut: 'PRE/POST ArrowLeft', description: 'Set send mode to PRE' },
      { shortcut: 'PRE/POST ArrowRight', description: 'Set send mode to POST' },
      { shortcut: 'PRE/POST Space', description: 'Toggle send mode' },
      { shortcut: 'PRE/POST Enter', description: 'Activate focused send mode' },
    ],
  },
  {
    title: 'Track Inspector',
    items: [
      { shortcut: 'Track name Enter', description: 'Commit track name edit' },
      { shortcut: 'Track name Esc', description: 'Cancel track name edit' },
      { shortcut: 'Esc', description: 'Close send destination popover' },
      {
        shortcut: 'Parameter Arrow keys',
        description: 'Adjust focused instrument or effect control',
      },
      { shortcut: 'Alt+Arrow keys', description: 'Fine parameter adjustment' },
      { shortcut: 'Shift+Arrow keys', description: 'Coarse parameter adjustment' },
    ],
  },
  {
    title: 'Project Browser',
    items: [
      { shortcut: 'Cmd/Ctrl+O', description: 'Open project chooser from anywhere' },
      { shortcut: 'Enter / Space', description: 'Activate focused browser buttons or menu items' },
      { shortcut: 'Esc', description: 'Close project browser or action menu' },
      { shortcut: 'Tab / Shift+Tab', description: 'Move through project browser controls' },
    ],
  },
]

function KeyboardShortcutOverlay({ activeWorkspace }: KeyboardShortcutOverlayProps) {
  return (
    <div
      className={`keyboard-shortcut-overlay keyboard-shortcut-overlay--${activeWorkspace}`}
      data-testid="keyboard-shortcut-overlay"
      aria-hidden="true"
    >
      {shortcutOverlaySections.map((section) => (
        <section
          key={section.id}
          className={`keyboard-shortcut-overlay__panel keyboard-shortcut-overlay__panel--${section.id}`}
        >
          <div className="keyboard-shortcut-overlay__title">{section.title}</div>
          <div className="keyboard-shortcut-overlay__hints">
            {section.hints.map(([key, label]) => (
              <div className="keyboard-shortcut-overlay__hint" key={`${section.id}-${key}`}>
                <kbd>{key}</kbd>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

const isPersistentStatusText = (text: string): boolean =>
  /\b(missing|unavailable|denied|failed|could not|error)\b/i.test(text)

const isContextualTrackRenderStatus = (text: string): boolean => /^(Freezing|Bouncing)\b/.test(text)

const getTransientStatusTone = (text: string): StatusMessageTone =>
  /\b(saved|imported|added|frozen|bounced|complete|captured|created|loaded|removed|relinked|unfrozen)\b/i.test(
    text
  )
    ? 'success'
    : 'info'

type AppContextMenuState =
  | { kind: 'clip'; x: number; y: number; clipId: string }
  | { kind: 'track'; x: number; y: number; trackId: string }
  | { kind: 'marker'; x: number; y: number; markerId: string }
  | {
      kind: 'automation-point'
      x: number
      y: number
      target: AutomationTarget
      pointId: string
    }

const AUTOMATABLE_INSERT_PARAMS: Partial<
  Record<EffectType, Array<{ parameterId: string; parameterName: string }>>
> = {
  filter: [
    { parameterId: 'cutoff', parameterName: 'Cutoff' },
    { parameterId: 'resonance', parameterName: 'Resonance' },
  ],
  reverb: [{ parameterId: 'wet', parameterName: 'Mix' }],
  delay: [
    { parameterId: 'delayTime', parameterName: 'Time' },
    { parameterId: 'feedback', parameterName: 'Feedback' },
    { parameterId: 'wet', parameterName: 'Mix' },
  ],
  compressor: [
    { parameterId: 'threshold', parameterName: 'Threshold' },
    { parameterId: 'ratio', parameterName: 'Ratio' },
  ],
}

const getAutomationTargetKey = (target: AutomationTarget): string => {
  if (target.type === 'track-volume' || target.type === 'track-pan')
    return `${target.type}:${target.trackId}`
  if (target.type === 'eq-band') return `eq-band:${target.trackId}:${target.band}`
  if (target.type === 'send-level') return `send-level:${target.trackId}:${target.sendId}`
  if (target.type === 'master-volume') return 'master-volume'
  return `effect-param:${target.trackId ?? 'master'}:${target.effectId ?? 'unknown'}:${target.parameterId ?? 'value'}`
}

const dedupeAutomationTargets = (targets: AutomationTarget[]): AutomationTarget[] => {
  const seen = new Set<string>()
  return targets.filter((target) => {
    const key = getAutomationTargetKey(target)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const createInitialTimeline = (): TimelineState => ({
  tracks: [
    createTrack('track-1', 'Audio Track 1', 'audio'),
    createTrack('track-2', 'MIDI Track 1', 'midi'),
    createDrumTrack('track-3', 'Drum Track 1'),
  ],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
})

const initialTimeline: TimelineState = createInitialTimeline()

const JSON_AUDIO_ASSET_MESSAGE =
  'Project JSON files do not include recorded audio assets. Save the project in this browser to preserve recordings.'
const RECOVERY_SNAPSHOT_INTERVAL_MS = 30_000
const STARTUP_PROJECT_MODAL_SESSION_KEY = 'waveforge-startup-project-modal-complete'
const DEFAULT_RECORDING_COUNTDOWN_SECONDS = 3
const MIN_PROJECT_BPM = 20
const MAX_PROJECT_BPM = 300
const TIME_SIGNATURE_DENOMINATORS = [2, 4, 8, 16] as const
const AUDIO_IMPORT_ACCEPT = [
  '.wav',
  '.mp3',
  '.m4a',
  '.ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/ogg',
].join(',')
const AUDIO_IMPORT_ERROR_MESSAGE =
  'Could not import audio file. Choose a browser-supported WAV, MP3, M4A, or OGG file.'

const isSupportedAudioImportFile = (file: File): boolean => {
  if (file.type.startsWith('audio/')) return true

  const filename = file.name.toLowerCase()
  return ['.wav', '.mp3', '.m4a', '.ogg', '.flac', '.aac'].some((extension) =>
    filename.endsWith(extension)
  )
}

const timelineHasRecordedAudioAssets = (timeline: TimelineState): boolean =>
  timeline.tracks.some((track) =>
    track.clips.some((clip) => clip.audioAssetId || clip.audioBufferId?.startsWith('blob:'))
  )

const relinkProjectAudioAsset = ({
  timeline,
  assetId,
  fileName,
  runtimeUrl,
  duration,
  waveformData,
}: {
  timeline: TimelineState
  assetId: string
  fileName: string
  runtimeUrl: string
  duration: number
  waveformData: number[]
}): TimelineState => {
  let didRelink = false

  const tracks = timeline.tracks.map((track) => {
    const currentInstrument = {
      ...createDefaultInstrumentSettings(),
      ...(track.instrument ?? {}),
    }
    const instrument =
      getTrackInstrumentId(track) === 'sampler' &&
      getInstrumentSampleAssetId(currentInstrument) === assetId
        ? {
            ...currentInstrument,
            sampleAssetId: assetId,
            sampleBufferId: runtimeUrl,
            sampleName: fileName.trim() || currentInstrument.sampleName || 'Relinked sample',
            sampleMissing: false,
            sampleWaveformData: waveformData,
            sampleDuration: duration,
            trimStartSeconds: Math.min(currentInstrument.trimStartSeconds ?? 0, duration),
            trimEndSeconds: Math.min(currentInstrument.trimEndSeconds ?? duration, duration),
          }
        : track.instrument

    if (instrument !== track.instrument) {
      didRelink = true
    }

    let didRelinkTrackClip = false
    const clips = track.clips.map((clip) => {
      if ((clip.type ?? 'audio') !== 'audio' || getClipAudioAssetId(clip) !== assetId) {
        return clip
      }

      didRelink = true
      didRelinkTrackClip = true
      return {
        ...clip,
        audioAssetId: assetId,
        audioBufferId: runtimeUrl,
        audioMissing: false,
        waveformData,
      }
    })

    return instrument !== track.instrument || didRelinkTrackClip
      ? {
          ...track,
          instrument,
          clips,
        }
      : track
  })

  return didRelink ? { ...timeline, tracks } : timeline
}

const linearGainToDb = (gain: number): number => {
  if (gain <= 0) {
    return -60
  }

  return Math.max(-60, Math.min(6, 20 * Math.log10(gain)))
}

const createMixerAudioState = (
  state: ReturnType<typeof createMixerStateFromTracks>
): ReturnType<typeof createMixerStateFromTracks> => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) => ({
    ...channel,
    inputLevel: 0,
    outputLevel: 0,
  })),
  auxBusChannels: state.auxBusChannels.map((channel) => ({
    ...channel,
    outputLevel: 0,
  })),
  masterChannel: {
    ...state.masterChannel,
    outputLevel: 0,
  },
})

const createMixerAudioSignature = (state: ReturnType<typeof createMixerStateFromTracks>): string =>
  JSON.stringify(createMixerAudioState(state))

const formatProjectModifiedDate = (timestamp: number): string =>
  new Date(timestamp).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

const formatProjectRelativeDate = (timestamp: number): string => {
  const now = Date.now()
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const date = new Date(timestamp)
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  const dayDifference = Math.round((today.getTime() - day.getTime()) / 86_400_000)

  if (dayDifference === 0) return 'Today'
  if (dayDifference === 1) return 'Yesterday'
  if (dayDifference > 1 && dayDifference < 7) return `${dayDifference} days ago`
  if (dayDifference >= 7 && dayDifference < 14) return '1 week ago'
  if (dayDifference >= 14 && dayDifference < 35) {
    return `${Math.floor(dayDifference / 7)} weeks ago`
  }

  return formatProjectModifiedDate(timestamp)
}

const formatProjectMetadataDate = (value: string | undefined): string => {
  if (!value) return '-'
  const timestamp = new Date(value).getTime()
  return Number.isNaN(timestamp) ? '-' : formatProjectModifiedDate(timestamp)
}

const formatRecoveryDelay = (savedAt: number | null, recoveredAt: number): string | null => {
  if (savedAt === null || recoveredAt <= savedAt) return null

  const differenceMs = recoveredAt - savedAt
  const minuteDifference = Math.round(differenceMs / 60_000)
  if (minuteDifference < 1) return 'Recovered less than a minute after your last save.'
  if (minuteDifference === 1) return 'Recovered 1 minute after your last save.'
  if (minuteDifference < 60) {
    return `Recovered ${minuteDifference} minutes after your last save.`
  }

  const hourDifference = Math.round(minuteDifference / 60)
  if (hourDifference === 1) return 'Recovered 1 hour after your last save.'
  return `Recovered ${hourDifference} hours after your last save.`
}

const formatProjectDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00'

  const totalSeconds = Math.round(seconds)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainingSeconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

const getProjectWavFilename = (name: string): string => {
  const safeName =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-project'

  return `${safeName}.wav`
}

const getHasCompletedStartupProjectModal = (): boolean => {
  try {
    return sessionStorage.getItem(STARTUP_PROJECT_MODAL_SESSION_KEY) === 'true'
  } catch {
    return false
  }
}

const markStartupProjectModalComplete = (): void => {
  try {
    sessionStorage.setItem(STARTUP_PROJECT_MODAL_SESSION_KEY, 'true')
  } catch {
    // Session storage is a convenience guard; the in-memory state still handles this session.
  }
}

const clearStoredStartupProjectModalComplete = (): void => {
  try {
    sessionStorage.removeItem(STARTUP_PROJECT_MODAL_SESSION_KEY)
    localStorage.removeItem(STARTUP_PROJECT_MODAL_SESSION_KEY)
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}

interface UndoableProjectSnapshot {
  timeline: TimelineState
  mixerState: ReturnType<typeof createMixerStateFromTracks>
  projectName: string
  masterVolume: number
}

interface ProjectSettingsDraft {
  projectName: string
  author: string
  notes: string
  genre: string
  createdDate: string
  lastModified: string
  bpm: string
  numerator: string
  denominator: string
  countInMode: CountInMode
  metronomeEnabled: boolean
  autoSaveIntervalSeconds: AutoSaveIntervalSeconds
}

type ProjectBrowserSort = 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc'

type AutoSaveIntervalSeconds = 0 | 30 | 60 | 300

type LastSaveSource = 'manual' | 'auto' | 'creation' | null

interface PendingSaveAsDuplicate {
  requestedName: string
  existingProject: ProjectListItem
  projects: ProjectListItem[]
}

interface AudioImportPreviewItem {
  id: string
  file: File
  filename: string
  duration: number
  waveformData: number[]
}

interface PendingAudioImport {
  items: AudioImportPreviewItem[]
  targetTrackId: string | null
  startBeat: number
}

const AUTO_SAVE_INTERVAL_OPTIONS: Array<{
  label: string
  value: AutoSaveIntervalSeconds
}> = [
  { label: 'Off', value: 0 },
  { label: '30 sec', value: 30 },
  { label: '1 min', value: 60 },
  { label: '5 min', value: 300 },
]

export const canAutoSaveProject = ({
  isDirty,
  isExporting,
  isRecording,
  intervalSeconds,
}: {
  isDirty: boolean
  isExporting: boolean
  isRecording: boolean
  intervalSeconds: AutoSaveIntervalSeconds
}): boolean => intervalSeconds > 0 && isDirty && !isExporting && !isRecording

const createProjectMetadataPatch = (
  metadata: Partial<ProjectMetadata>,
  timeline: TimelineState,
  createdAt: number,
  updatedAt: number
): Partial<ProjectMetadata> => ({
  ...metadata,
  createdDate: metadata.createdDate ?? new Date(createdAt).toISOString(),
  lastModified: new Date(updatedAt).toISOString(),
  bpm: timeline.bpm,
  timeSignature: timeline.timeSignature,
})

const getProjectMetadataDraftValue = (value: string | undefined): string => value ?? ''

interface ClipboardClipEntry {
  clip: Clip
  sourceTrackId: string
  sourceTrackIndex: number
  startBeats: number
}

type TimeSignatureChangeMode = 'preserve-musical' | 'preserve-absolute'

interface PendingTimeSignatureChange {
  nextTimeSignature: TimelineState['timeSignature']
}

interface PendingInstrumentChange {
  trackId: string
  patch: Partial<TrackInstrumentSettings> & { instrumentId?: InstrumentId }
}

const INSTRUMENT_AUDITION_VELOCITY = 100
const INSTRUMENT_AUDITION_DURATION_SECONDS = 0.9

const timelineNeedsTimeSignatureConfirmation = (timeline: TimelineState): boolean => {
  const hasClips = timeline.tracks.some((track) => track.clips.length > 0)
  const hasMarkers = (timeline.markers ?? []).length > 0
  const hasTrackAutomation = timeline.tracks.some((track) =>
    (track.automationLanes ?? []).some((lane) => lane.points.length > 0)
  )
  const hasMasterAutomation = (timeline.masterAutomationLanes ?? []).some(
    (lane) => lane.points.length > 0
  )

  return hasClips || hasMarkers || hasTrackAutomation || hasMasterAutomation
}

const reencodeTimePositionForSignature = (
  time: TimelineState['currentTime'],
  fromSignature: TimelineState['timeSignature'],
  toSignature: TimelineState['timeSignature']
): TimelineState['currentTime'] =>
  beatsToTimePosition(timePositionToBeats(time, fromSignature), toSignature)

const reencodeDurationForSignature = (
  duration: TimelineState['currentTime'],
  fromSignature: TimelineState['timeSignature'],
  toSignature: TimelineState['timeSignature']
): TimelineState['currentTime'] =>
  beatsToTimePosition(durationTimePositionToBeats(duration, fromSignature), toSignature)

const applyTimeSignatureChangeToTimeline = (
  timeline: TimelineState,
  nextTimeSignature: TimelineState['timeSignature'],
  mode: TimeSignatureChangeMode
): TimelineState => {
  const timelineWithSignature = setTimeSignature(timeline, nextTimeSignature)
  const sanitizedTimeSignature = timelineWithSignature.timeSignature
  if (mode === 'preserve-musical') return timelineWithSignature

  const currentTimeSignature = timeline.timeSignature

  return {
    ...timelineWithSignature,
    currentTime: reencodeTimePositionForSignature(
      timeline.currentTime,
      currentTimeSignature,
      sanitizedTimeSignature
    ),
    loopStart: reencodeTimePositionForSignature(
      timeline.loopStart,
      currentTimeSignature,
      sanitizedTimeSignature
    ),
    loopEnd: reencodeTimePositionForSignature(
      timeline.loopEnd,
      currentTimeSignature,
      sanitizedTimeSignature
    ),
    timeSelection: timeline.timeSelection
      ? {
          start: reencodeTimePositionForSignature(
            timeline.timeSelection.start,
            currentTimeSignature,
            sanitizedTimeSignature
          ),
          end: reencodeTimePositionForSignature(
            timeline.timeSelection.end,
            currentTimeSignature,
            sanitizedTimeSignature
          ),
        }
      : timeline.timeSelection,
    markers: (timeline.markers ?? []).map((marker) => ({
      ...marker,
      time: beatsToTimePosition(
        markerPositionToBeats(marker, currentTimeSignature),
        sanitizedTimeSignature
      ),
    })),
    tracks: timeline.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => ({
        ...clip,
        startTime: reencodeTimePositionForSignature(
          clip.startTime,
          currentTimeSignature,
          sanitizedTimeSignature
        ),
        duration: reencodeDurationForSignature(
          clip.duration,
          currentTimeSignature,
          sanitizedTimeSignature
        ),
      })),
    })),
  }
}

const splitMidiNotes = (
  notes: MidiNote[] | undefined,
  splitOffsetBeats: number
): { leftNotes: MidiNote[]; rightNotes: MidiNote[] } => {
  const leftNotes: MidiNote[] = []
  const rightNotes: MidiNote[] = []

  for (const note of notes ?? []) {
    const noteStart = note.startBeat
    const noteEnd = note.startBeat + note.durationBeats

    if (noteEnd <= splitOffsetBeats) {
      leftNotes.push(note)
      continue
    }

    if (noteStart >= splitOffsetBeats) {
      rightNotes.push({
        ...note,
        startBeat: noteStart - splitOffsetBeats,
      })
      continue
    }

    leftNotes.push({
      ...note,
      durationBeats: Math.max(0, splitOffsetBeats - noteStart),
    })
    rightNotes.push({
      ...note,
      id: crypto.randomUUID(),
      startBeat: 0,
      durationBeats: Math.max(0, noteEnd - splitOffsetBeats),
    })
  }

  return {
    leftNotes: leftNotes.filter((note) => note.durationBeats > 0),
    rightNotes: rightNotes.filter((note) => note.durationBeats > 0),
  }
}

const cloneClipForDuplicate = (clip: Clip): Clip => ({
  ...clip,
  id: crypto.randomUUID(),
  notes: clip.notes?.map((note) => ({
    ...note,
    id: crypto.randomUUID(),
  })),
})

const HISTORY_LIMIT = 100

const cloneUndoableSnapshot = (snapshot: UndoableProjectSnapshot): UndoableProjectSnapshot =>
  JSON.parse(JSON.stringify(snapshot)) as UndoableProjectSnapshot

const normalizeTimelineForHistory = (timeline: TimelineState): TimelineState => ({
  ...timeline,
  currentTime: initialTimeline.currentTime,
  timeSelection: null,
  tracks: timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.filter((clip) => !clip.isRecordingPreview),
  })),
})

const areSnapshotsEqual = (
  first: UndoableProjectSnapshot,
  second: UndoableProjectSnapshot
): boolean => JSON.stringify(first) === JSON.stringify(second)

const getFallbackSelectedTrackId = (
  tracks: TimelineState['tracks'],
  deletedTrackId: string
): string | null => {
  const deletedIndex = tracks.findIndex((track) => track.id === deletedTrackId)
  const remainingTracks = tracks.filter((track) => track.id !== deletedTrackId)
  if (remainingTracks.length === 0) return null

  return remainingTracks[Math.min(Math.max(0, deletedIndex), remainingTracks.length - 1)].id
}

function formatMarkerManagerTime(
  marker: TimelineMarker,
  timeSignature: TimelineState['timeSignature']
) {
  const position = beatsToTimePosition(markerPositionToBeats(marker, timeSignature), timeSignature)
  return `${position.bars + 1}.${position.beats + 1}.${position.sixteenths + 1}`
}

const createProjectSettingsDraft = ({
  projectName,
  metadata,
  timeline,
  countInMode,
  metronomeEnabled,
  autoSaveIntervalSeconds,
}: {
  projectName: string
  metadata: Partial<ProjectMetadata>
  timeline: TimelineState
  countInMode: CountInMode
  metronomeEnabled: boolean
  autoSaveIntervalSeconds: AutoSaveIntervalSeconds
}): ProjectSettingsDraft => ({
  projectName,
  author: getProjectMetadataDraftValue(metadata.author),
  notes: getProjectMetadataDraftValue(metadata.notes),
  genre: getProjectMetadataDraftValue(metadata.genre),
  createdDate: metadata.createdDate ?? '',
  lastModified: metadata.lastModified ?? '',
  bpm: String(timeline.bpm),
  numerator: String(timeline.timeSignature[0]),
  denominator: String(timeline.timeSignature[1]),
  countInMode,
  metronomeEnabled,
  autoSaveIntervalSeconds,
})

function App() {
  useModalAccessibilityManager()

  const [timeline, setTimeline] = useState<TimelineState>(initialTimeline)
  const [mixerState, setMixerState] = useState(() =>
    createMixerStateFromTracks(initialTimeline.tracks)
  )
  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('Untitled Project')
  const [projectMetadata, setProjectMetadata] = useState<ProjectMetadata>(() => {
    const now = new Date().toISOString()
    return createProjectMetadata({
      author: '',
      notes: '',
      genre: '',
      createdDate: now,
      lastModified: now,
      bpm: initialTimeline.bpm,
      timeSignature: initialTimeline.timeSignature,
    })
  })
  const [hasActiveProject, setHasActiveProject] = useState(false)
  const [isStartupProjectModalComplete, setIsStartupProjectModalComplete] = useState(
    getHasCompletedStartupProjectModal
  )
  const [isStartupSavedProjectPickerOpen, setIsStartupSavedProjectPickerOpen] = useState(false)
  const [isRecoveryCheckComplete, setIsRecoveryCheckComplete] = useState(false)
  const [pendingRecoveryPrompt, setPendingRecoveryPrompt] = useState<ProjectRecoveryPrompt | null>(
    null
  )
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  const [isNewProjectConfirmOpen, setIsNewProjectConfirmOpen] = useState(false)
  const [isNewProjectNameModalOpen, setIsNewProjectNameModalOpen] = useState(false)
  const [isCreatingNewProject, setIsCreatingNewProject] = useState(false)
  const [newProjectCreateError, setNewProjectCreateError] = useState<string | null>(null)
  const [hasSaveFailedStatus, setHasSaveFailedStatus] = useState(false)
  const [isOpenProjectChooserOpen, setIsOpenProjectChooserOpen] = useState(false)
  const [isOpenProjectConfirmOpen, setIsOpenProjectConfirmOpen] = useState(false)
  const [pendingTimeSignatureChange, setPendingTimeSignatureChange] =
    useState<PendingTimeSignatureChange | null>(null)
  const [pendingInstrumentChange, setPendingInstrumentChange] =
    useState<PendingInstrumentChange | null>(null)
  const [timeSignatureControlResetKey, setTimeSignatureControlResetKey] = useState(0)
  const [isQuickStartGuideOpen, setIsQuickStartGuideOpen] = useState(false)
  const [isShortcutCheatSheetOpen, setIsShortcutCheatSheetOpen] = useState(false)
  const [isAboutDialogOpen, setIsAboutDialogOpen] = useState(false)
  const [shortcutSearchQuery, setShortcutSearchQuery] = useState('')
  const [isMarkerManagerOpen, setIsMarkerManagerOpen] = useState(false)
  const [isBusManagerOpen, setIsBusManagerOpen] = useState(false)
  const [userBusPresets, setUserBusPresets] = useState<MixerBusPreset[]>(loadUserBusPresets)
  const [busManagerJumpTargetId, setBusManagerJumpTargetId] = useState<string | null>(null)
  const [pendingDeleteBusId, setPendingDeleteBusId] = useState<string | null>(null)
  const [deleteBusReassignTargetId, setDeleteBusReassignTargetId] = useState('')
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState(false)
  const [assetManagerItems, setAssetManagerItems] = useState<ProjectAssetManagerItem[]>([])
  const [isAssetManagerLoading, setIsAssetManagerLoading] = useState(false)
  const [pendingDeleteTrackId, setPendingDeleteTrackId] = useState<string | null>(null)
  const [isSavedProjectPickerOpen, setIsSavedProjectPickerOpen] = useState(false)
  const [savedProjectItems, setSavedProjectItems] = useState<ProjectListItem[]>([])
  const [isSavedProjectListLoading, setIsSavedProjectListLoading] = useState(false)
  const [projectBrowserSearch, setProjectBrowserSearch] = useState('')
  const [projectBrowserSort] = useState<ProjectBrowserSort>('date-desc')
  const [selectedProjectDetailsId, setSelectedProjectDetailsId] = useState<string | null>(null)
  const [pendingSavedProjectId, setPendingSavedProjectId] = useState<string | null>(null)
  const [pendingRecentProjectId, setPendingRecentProjectId] = useState<string | null>(null)
  const [recentProjects, setRecentProjects] = useState<RecentProjectEntry[]>(readRecentProjects)
  const [pendingDeleteSavedProjectId, setPendingDeleteSavedProjectId] = useState<string | null>(
    null
  )
  const [renamingSavedProjectId, setRenamingSavedProjectId] = useState<string | null>(null)
  const [renamingSavedProjectName, setRenamingSavedProjectName] = useState('')
  const [renamingSavedProjectError, setRenamingSavedProjectError] = useState<string | null>(null)
  const [isSaveAsOpen, setIsSaveAsOpen] = useState(false)
  const [saveAsName, setSaveAsName] = useState('Untitled Project')
  const [saveAsError, setSaveAsError] = useState<string | null>(null)
  const [pendingSaveAsDuplicate, setPendingSaveAsDuplicate] =
    useState<PendingSaveAsDuplicate | null>(null)
  const [shouldDownloadSaveAsJson, setShouldDownloadSaveAsJson] = useState(false)
  const [pendingProjectExport, setPendingProjectExport] = useState(false)
  const [pendingAudioImport, setPendingAudioImport] = useState<PendingAudioImport | null>(null)
  const [audioImportProgress, setAudioImportProgress] = useState<string | null>(null)
  const [playbackMessage, setPlaybackMessageState] = useState<StatusNotice | null>(null)
  const [trackRenderMessage, setTrackRenderMessageState] = useState<StatusNotice | null>(null)
  const [transientStatus, setTransientStatus] = useState<{
    id: string
    text: string
    tone: StatusMessageTone
    durationMs: number | null
    kind: TransientStatusKind
  } | null>(null)
  const [dirtySessionId, setDirtySessionId] = useState(0)
  const [renderJobs, setRenderJobs] = useState<RenderQueueJob[]>([])
  const renderJobStatusRef = useRef<Record<string, RenderQueueJob['status']>>({})
  const [lastSaveSource, setLastSaveSource] = useState<LastSaveSource>(null)
  const lastSavedStatusKeyRef = useRef<string | null>(null)
  const isCreatingNewProjectRef = useRef(false)
  const isDirtyRef = useRef(isDirty)
  const dirtyNoticeTimerRef = useRef<number | null>(null)
  const dirtyNoticeSessionRef = useRef(0)
  const dirtyNoticeProjectKeyRef = useRef<string | null>(null)
  const showTransientStatus = useCallback(
    (
      text: string,
      tone = getTransientStatusTone(text),
      options?: { durationMs?: number | null; id?: string; kind?: TransientStatusKind }
    ) => {
      setTransientStatus({
        id: options?.id ?? `transient-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        text,
        tone,
        durationMs:
          options && 'durationMs' in options
            ? (options.durationMs ?? null)
            : TRANSIENT_STATUS_DURATION_MS,
        kind: options?.kind ?? 'general',
      })
    },
    []
  )
  const clearDirtyNoticeTimer = useCallback(() => {
    if (dirtyNoticeTimerRef.current === null) return

    window.clearTimeout(dirtyNoticeTimerRef.current)
    dirtyNoticeTimerRef.current = null
  }, [])
  const markProjectCleanState = useCallback(() => {
    isDirtyRef.current = false
    clearDirtyNoticeTimer()
    dirtyNoticeProjectKeyRef.current = null
    setIsDirty(false)
    setTransientStatus((current) =>
      current?.kind === 'unsaved' || current?.kind === 'saved' ? null : current
    )
  }, [clearDirtyNoticeTimer])
  const setPlaybackMessage = useCallback((text: string | null) => {
    setPlaybackMessageState(text ? createStatusNotice(text) : null)
  }, [])
  const setTrackRenderMessage = useCallback((text: string | null) => {
    setTrackRenderMessageState(text ? createStatusNotice(text) : null)
  }, [])
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null)
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null)
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([])
  const [contextMenu, setContextMenu] = useState<AppContextMenuState | null>(null)
  const [automationValueClipboard, setAutomationValueClipboard] = useState<number | null>(null)
  const [pendingRenameClipId, setPendingRenameClipId] = useState<string | null>(null)
  const [renameClipName, setRenameClipName] = useState('')
  const [renameClipError, setRenameClipError] = useState<string | null>(null)
  const [clipboardClips, setClipboardClips] = useState<ClipboardClipEntry[]>([])
  const [isMetronomeEnabled, setIsMetronomeEnabled] = useState(false)
  const [countInMode, setCountInMode] = useState<CountInMode>('off')
  const [autoSaveIntervalSeconds, setAutoSaveIntervalSeconds] =
    useState<AutoSaveIntervalSeconds>(60)
  const [isProjectSettingsOpen, setIsProjectSettingsOpen] = useState(false)
  const [projectSettingsDraft, setProjectSettingsDraft] = useState<ProjectSettingsDraft>(() =>
    createProjectSettingsDraft({
      projectName: 'Untitled Project',
      metadata: projectMetadata,
      timeline: initialTimeline,
      countInMode: 'off',
      metronomeEnabled: false,
      autoSaveIntervalSeconds: 60,
    })
  )
  const [projectSettingsError, setProjectSettingsError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'arrangement' | 'piano' | 'drum' | 'mixer'>(
    'arrangement'
  )
  const [isShortcutOverlayVisible, setIsShortcutOverlayVisible] = useState(false)
  const shortcutOverlayTimerRef = useRef<number | null>(null)
  const [isAutomationVisible, setIsAutomationVisible] = useState(false)
  const [isTimelineSnapEnabled, setIsTimelineSnapEnabled] = useState(true)
  const [timelineViewCommand, setTimelineViewCommand] = useState<TimelineViewCommand | null>(null)
  const [timelineMarkerCommand, setTimelineMarkerCommand] = useState<TimelineMarkerCommand | null>(
    null
  )
  const [playheadFollowResetKey, setPlayheadFollowResetKey] = useState(0)
  const [midiCaptureBufferMinutes, setMidiCaptureBufferMinutes] = useState(
    DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES
  )
  const midiCaptureBufferRef = useRef(new MidiCaptureBuffer(DEFAULT_MIDI_CAPTURE_BUFFER_MINUTES))
  const {
    availableMidiInputs,
    selectedMidiInputId,
    connectionStatus: midiConnectionStatus,
    message: midiMessage,
    selectMidiInput,
  } = useMidiDevices()
  const mixerAudioSignature = useMemo(() => createMixerAudioSignature(mixerState), [mixerState])
  const mixerAudioState = useMemo(
    () => createMixerAudioState(mixerState),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mixerAudioSignature]
  )
  const projectComplexityReport = useMemo(
    () => analyzeProjectComplexity(timeline, mixerState),
    [mixerState, timeline]
  )
  const automationLaneTargetsByTrack = useMemo<Record<string, AutomationTarget[]>>(() => {
    const targets: Record<string, AutomationTarget[]> = {}

    for (const channel of mixerState.trackChannels) {
      const existingTargets =
        timeline.tracks
          .find((track) => track.id === channel.trackId)
          ?.automationLanes?.map((lane) => lane.target)
          .filter((target) => target.type === 'eq-band' || target.type === 'effect-param') ?? []

      targets[channel.trackId] = dedupeAutomationTargets([
        ...channel.sends.map((send, index) => ({
          type: 'send-level' as const,
          trackId: channel.trackId,
          sendId: send.id,
          sendName: `Send ${index + 1}`,
        })),
        ...existingTargets,
      ])
    }

    return targets
  }, [mixerState.trackChannels, timeline.tracks])

  const automationParameterTargetsByTrack = useMemo<Record<string, AutomationTarget[]>>(() => {
    const targets: Record<string, AutomationTarget[]> = {}

    for (const channel of mixerState.trackChannels) {
      const eqTargets: AutomationTarget[] = [
        { type: 'eq-band', trackId: channel.trackId, band: 'low', label: 'EQ Low' },
        { type: 'eq-band', trackId: channel.trackId, band: 'mid', label: 'EQ Mid' },
        { type: 'eq-band', trackId: channel.trackId, band: 'high', label: 'EQ High' },
      ]
      const insertTargets = channel.inserts.flatMap((insert) => {
        const effectType = insert.effectType
        if (!effectType) return []
        return (AUTOMATABLE_INSERT_PARAMS[effectType] ?? []).map((parameter) => ({
          type: 'effect-param' as const,
          trackId: channel.trackId,
          effectId: insert.id,
          effectName: effectType,
          parameterId: parameter.parameterId,
          parameterName: parameter.parameterName,
        }))
      })

      targets[channel.trackId] = [...eqTargets, ...insertTargets]
    }

    return targets
  }, [mixerState.trackChannels])

  const issueTimelineViewCommand = useCallback((action: TimelineViewCommandAction) => {
    setActiveTab('arrangement')
    setTimelineViewCommand((current) => ({
      id: (current?.id ?? 0) + 1,
      action,
    }))
  }, [])

  const issueTimelineMarkerCommand = useCallback((action: TimelineMarkerCommandAction) => {
    setActiveTab('arrangement')
    setTimelineMarkerCommand((current) => ({
      id: (current?.id ?? 0) + 1,
      action,
    }))
  }, [])

  const showTimelineTab = useCallback(() => {
    setActiveTab('arrangement')
  }, [])
  const showPianoRollTab = useCallback(() => {
    setActiveTab('piano')
  }, [])
  const showDrumEditorTab = useCallback(() => {
    setActiveTab('drum')
  }, [])
  const showMixerTab = useCallback(() => {
    setActiveTab('mixer')
  }, [])

  const handleTimelineZoomIn = useCallback(
    () => issueTimelineViewCommand('zoom-in'),
    [issueTimelineViewCommand]
  )
  const handleTimelineZoomOut = useCallback(
    () => issueTimelineViewCommand('zoom-out'),
    [issueTimelineViewCommand]
  )
  const handleTimelineFitToWindow = useCallback(
    () => issueTimelineViewCommand('fit'),
    [issueTimelineViewCommand]
  )
  const handleShowQuickStartGuide = useCallback(() => setIsQuickStartGuideOpen(true), [])
  const handleCloseQuickStartGuide = useCallback(() => setIsQuickStartGuideOpen(false), [])
  const handleShowShortcuts = useCallback(() => setIsShortcutCheatSheetOpen(true), [])
  const handleCloseShortcuts = useCallback(() => {
    setIsShortcutCheatSheetOpen(false)
    setShortcutSearchQuery('')
  }, [])
  const handleShowAboutDialog = useCallback(() => setIsAboutDialogOpen(true), [])
  const handleCloseAboutDialog = useCallback(() => setIsAboutDialogOpen(false), [])
  const handleShowProjectSettings = useCallback(() => {
    setProjectSettingsDraft(
      createProjectSettingsDraft({
        projectName,
        metadata: projectMetadata,
        timeline,
        countInMode,
        metronomeEnabled: isMetronomeEnabled,
        autoSaveIntervalSeconds,
      })
    )
    setProjectSettingsError(null)
    setIsProjectSettingsOpen(true)
  }, [
    autoSaveIntervalSeconds,
    countInMode,
    isMetronomeEnabled,
    projectMetadata,
    projectName,
    timeline,
  ])
  const handleProjectSettingsDraftChange = useCallback(
    <Key extends keyof ProjectSettingsDraft>(key: Key, value: ProjectSettingsDraft[Key]) => {
      setProjectSettingsDraft((current) => ({
        ...current,
        [key]: value,
      }))
      setProjectSettingsError(null)
    },
    []
  )
  const handleCancelProjectSettings = useCallback(() => {
    setIsProjectSettingsOpen(false)
    setProjectSettingsError(null)
  }, [])
  const handleShowMarkerManager = useCallback(() => setIsMarkerManagerOpen(true), [])
  const handleCloseMarkerManager = useCallback(() => setIsMarkerManagerOpen(false), [])
  const handleShowBusManager = useCallback(() => setIsBusManagerOpen(true), [])
  const handleCloseBusManager = useCallback(() => setIsBusManagerOpen(false), [])
  const handleCloseAssetManager = useCallback(() => setIsAssetManagerOpen(false), [])
  const objectUrlRegistryRef = useRef<Set<string>>(new Set())
  const renderCancelersRef = useRef<Map<string, () => void>>(new Map())
  const cancelledRenderJobIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (activeTab !== 'mixer' || !busManagerJumpTargetId) return

    window.requestAnimationFrame(() => {
      document
        .querySelector(`[data-bus-id="${busManagerJumpTargetId}"]`)
        ?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
      setBusManagerJumpTargetId(null)
    })
  }, [activeTab, busManagerJumpTargetId])

  const registerTimelineObjectUrls = useCallback((sourceTimeline: TimelineState) => {
    for (const url of getTimelineObjectUrls(sourceTimeline)) {
      objectUrlRegistryRef.current.add(url)
    }
  }, [])
  const createManagedObjectUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob)
    objectUrlRegistryRef.current.add(url)
    return url
  }, [])
  const revokeUnusedObjectUrls = useCallback((sourceTimeline: TimelineState) => {
    const referencedUrls = getTimelineObjectUrls(sourceTimeline)

    for (const url of [...objectUrlRegistryRef.current]) {
      if (referencedUrls.has(url)) continue
      URL.revokeObjectURL(url)
      objectUrlRegistryRef.current.delete(url)
    }
  }, [])
  const revokeAllManagedObjectUrls = useCallback(() => {
    for (const url of objectUrlRegistryRef.current) {
      URL.revokeObjectURL(url)
    }
    objectUrlRegistryRef.current.clear()
  }, [])
  const createRenderJob = useCallback(
    (kind: RenderJobKind, label: string, cancel?: () => void, cancellable = true): string => {
      const id = `render-${Date.now()}-${Math.random().toString(16).slice(2)}`
      setRenderJobs((current) => [
        createRenderQueueJob({
          id,
          kind,
          label,
          cancellable,
        }),
        ...current,
      ])

      if (cancel) {
        renderCancelersRef.current.set(id, cancel)
      }
      cancelledRenderJobIdsRef.current.delete(id)

      return id
    },
    []
  )
  const updateRenderJobProgress = useCallback((jobId: string, progress: RenderProgress) => {
    setRenderJobs((current) =>
      current.map((job) => (job.id === jobId ? updateRenderQueueJobProgress(job, progress) : job))
    )
  }, [])
  const completeRenderJob = useCallback((jobId: string) => {
    renderCancelersRef.current.delete(jobId)
    cancelledRenderJobIdsRef.current.delete(jobId)
    setRenderJobs((current) =>
      current.map((job) => (job.id === jobId ? completeRenderQueueJob(job) : job))
    )
  }, [])
  const cancelRenderJob = useCallback((jobId: string) => {
    cancelledRenderJobIdsRef.current.add(jobId)
    renderCancelersRef.current.get(jobId)?.()
    renderCancelersRef.current.delete(jobId)
    setRenderJobs((current) =>
      current.map((job) => (job.id === jobId ? cancelRenderQueueJob(job) : job))
    )
  }, [])
  const failRenderJob = useCallback((jobId: string, message: string) => {
    renderCancelersRef.current.delete(jobId)
    cancelledRenderJobIdsRef.current.delete(jobId)
    setRenderJobs((current) =>
      current.map((job) => (job.id === jobId ? failRenderQueueJob(job, message) : job))
    )
  }, [])
  const clearCompletedRenderJobs = useCallback(() => {
    setRenderJobs((current) =>
      current.filter((job) => job.status !== 'complete' && job.status !== 'cancelled')
    )
  }, [])
  const handleTimelineSnapToggle = useCallback(() => {
    setActiveTab('arrangement')
    setIsTimelineSnapEnabled((current) => !current)
  }, [])

  useEffect(() => () => revokeAllManagedObjectUrls(), [revokeAllManagedObjectUrls])

  const {
    isPlaying,
    currentTime,
    bpm,
    play,
    pause,
    stop,
    rewind,
    setBpm: setTransportBpm,
    ensureAudioReady,
    updateTrackVolume,
    updateTrackPan,
    auditionMidiNote,
    releaseAuditionNotes,
    engine,
    seekToSeconds,
  } = useTransport({
    timeline,
    mixerState: mixerAudioState,
    initialBpm: timeline.bpm,
    metronomeEnabled: isMetronomeEnabled,
  })

  const instrumentAuditionTimeoutsRef = useRef<number[]>([])
  const instrumentAuditionDebounceRef = useRef<number | null>(null)
  const [pendingInstrumentAuditionTrackId, setPendingInstrumentAuditionTrackId] = useState<
    string | null
  >(null)
  const clearInstrumentAuditionTimeouts = useCallback(() => {
    if (instrumentAuditionDebounceRef.current !== null) {
      window.clearTimeout(instrumentAuditionDebounceRef.current)
      instrumentAuditionDebounceRef.current = null
    }
    for (const timeoutId of instrumentAuditionTimeoutsRef.current) {
      window.clearTimeout(timeoutId)
    }
    instrumentAuditionTimeoutsRef.current = []
  }, [])
  const playInstrumentAuditionPhrase = useCallback(
    (trackId: string) => {
      clearInstrumentAuditionTimeouts()
      releaseAuditionNotes(trackId)

      instrumentAuditionDebounceRef.current = window.setTimeout(() => {
        instrumentAuditionDebounceRef.current = null

        void auditionMidiNote(
          trackId,
          60,
          INSTRUMENT_AUDITION_VELOCITY,
          INSTRUMENT_AUDITION_DURATION_SECONDS
        )
      }, 160)
    },
    [auditionMidiNote, clearInstrumentAuditionTimeouts, releaseAuditionNotes]
  )

  useEffect(() => clearInstrumentAuditionTimeouts, [clearInstrumentAuditionTimeouts])

  const [masterVolume, setMasterVolume] = useState(1)
  const historyRef = useRef<{
    past: UndoableProjectSnapshot[]
    future: UndoableProjectSnapshot[]
  }>({ past: [], future: [] })
  const [, setHistoryVersion] = useState(0)
  const undoGroupInProgressRef = useRef(false)
  const undoGroupSnapshotPushedRef = useRef(false)
  const automationEditInProgressRef = useRef(false)

  const createUndoSnapshot = useCallback(
    (): UndoableProjectSnapshot =>
      cloneUndoableSnapshot({
        timeline: normalizeTimelineForHistory(timeline),
        mixerState: createMixerAudioState(mixerState),
        projectName,
        masterVolume,
      }),
    [masterVolume, mixerState, projectName, timeline]
  )

  const refreshHistoryState = useCallback(() => {
    setHistoryVersion((version) => version + 1)
  }, [])

  const selectClip = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId)
    setSelectedClipIds(clipId ? [clipId] : [])
  }, [])

  const selectClips = useCallback((clipIds: string[]) => {
    setSelectedClipIds(clipIds)
    setSelectedClipId(clipIds[clipIds.length - 1] ?? null)
  }, [])

  const recordUndoSnapshot = useCallback(() => {
    if (undoGroupInProgressRef.current) return

    const currentSnapshot = createUndoSnapshot()
    const history = historyRef.current
    const previousSnapshot = history.past[history.past.length - 1]

    if (previousSnapshot && areSnapshotsEqual(previousSnapshot, currentSnapshot)) {
      return
    }

    history.past = [...history.past, currentSnapshot].slice(-HISTORY_LIMIT)
    history.future = []
    refreshHistoryState()
  }, [createUndoSnapshot, refreshHistoryState])

  const beginUndoGroup = useCallback(() => {
    if (undoGroupInProgressRef.current) return

    const currentSnapshot = createUndoSnapshot()
    const history = historyRef.current
    const previousSnapshot = history.past[history.past.length - 1]

    undoGroupSnapshotPushedRef.current = false
    if (!previousSnapshot || !areSnapshotsEqual(previousSnapshot, currentSnapshot)) {
      history.past = [...history.past, currentSnapshot].slice(-HISTORY_LIMIT)
      history.future = []
      refreshHistoryState()
      undoGroupSnapshotPushedRef.current = true
    }

    undoGroupInProgressRef.current = true
  }, [createUndoSnapshot, refreshHistoryState])

  const endUndoGroup = useCallback(() => {
    if (undoGroupSnapshotPushedRef.current) {
      const currentSnapshot = createUndoSnapshot()
      const history = historyRef.current
      const groupSnapshot = history.past[history.past.length - 1]

      if (groupSnapshot && areSnapshotsEqual(groupSnapshot, currentSnapshot)) {
        history.past = history.past.slice(0, -1)
        refreshHistoryState()
      }
    }

    undoGroupSnapshotPushedRef.current = false
    undoGroupInProgressRef.current = false
  }, [createUndoSnapshot, refreshHistoryState])

  const markProjectDirtyState = useCallback(() => {
    if (!isDirtyRef.current) {
      isDirtyRef.current = true
      setDirtySessionId((sessionId) => sessionId + 1)
    }

    setIsDirty(true)
  }, [])

  const applyUndoSnapshot = useCallback((snapshot: UndoableProjectSnapshot) => {
    const nextSnapshot = cloneUndoableSnapshot(snapshot)

    setTimeline((current) => ({
      ...nextSnapshot.timeline,
      currentTime: current.currentTime,
    }))
    setMixerState(nextSnapshot.mixerState)
    setProjectName(nextSnapshot.projectName)
    setMasterVolume(nextSnapshot.masterVolume)
    markProjectDirtyState()
  }, [markProjectDirtyState])

  const handleUndo = useCallback(() => {
    const history = historyRef.current
    const previousSnapshot = history.past[history.past.length - 1]
    if (!previousSnapshot) return

    const currentSnapshot = createUndoSnapshot()
    history.past = history.past.slice(0, -1)
    history.future = [currentSnapshot, ...history.future].slice(0, HISTORY_LIMIT)
    applyUndoSnapshot(previousSnapshot)
    refreshHistoryState()
  }, [applyUndoSnapshot, createUndoSnapshot, refreshHistoryState])

  const handleRedo = useCallback(() => {
    const history = historyRef.current
    const nextSnapshot = history.future[0]
    if (!nextSnapshot) return

    const currentSnapshot = createUndoSnapshot()
    history.past = [...history.past, currentSnapshot].slice(-HISTORY_LIMIT)
    history.future = history.future.slice(1)
    applyUndoSnapshot(nextSnapshot)
    refreshHistoryState()
  }, [applyUndoSnapshot, createUndoSnapshot, refreshHistoryState])

  const canUndo = historyRef.current.past.length > 0
  const canRedo = historyRef.current.future.length > 0

  const markProjectDirty = useCallback(() => {
    markProjectDirtyState()
  }, [markProjectDirtyState])

  const handleProjectNameChange = useCallback(
    (nextName: string) => {
      const safeName = nextName.trim() || 'Untitled Project'
      if (projectName === safeName) return

      recordUndoSnapshot()
      setProjectName(safeName)
      markProjectDirtyState()
    },
    [markProjectDirtyState, projectName, recordUndoSnapshot]
  )

  useEffect(() => {
    setMixerState((current) => reconcileMixerStateWithTracks(timeline.tracks, current))
  }, [timeline.tracks])

  const handleMasterVolumeChange = useCallback(
    (volume: number) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMasterVolume(volume)
      setMixerState((current) => setMixerMasterVolume(current, linearGainToDb(volume)))
      if (engine) {
        engine.setMasterVolume(volume)
      }
    },
    [engine, markProjectDirty, recordUndoSnapshot]
  )

  const {
    recordingState,
    isRecording,
    duration: recordingDuration,
    countdownValue,
    mediaRecorder,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useRecording()
  const [recordingError, setRecordingError] = useState<string | null>(null)
  const [recordingTargetTrackIds, setRecordingTargetTrackIds] = useState<string[]>([])
  const [midiCountdownValue, setMidiCountdownValue] = useState<number | null>(null)
  const [isMidiRecording, setIsMidiRecording] = useState(false)
  const recordStartSecondsRef = useRef(0)
  const midiRecordStartTimestampRef = useRef(0)
  const midiRecordingSessionRef = useRef<MidiRecordingSession | null>(null)
  const midiCountdownIntervalRef = useRef<number | null>(null)
  const recoveryProjectIdRef = useRef<string>(crypto.randomUUID())
  const recordingPreviewClipIdsRef = useRef<string[]>([])
  const countInMetronomeRef = useRef<LightweightMetronome | null>(null)
  const currentTimeRef = useRef(currentTime)
  const transportPlayStartSecondsRef = useRef(0)
  const bpmRef = useRef(bpm)
  const recordingDurationRef = useRef(recordingDuration)
  const previousRecordingStateRef = useRef(recordingState)
  const isAutoSaveInProgressRef = useRef(false)
  const isRecoverySnapshotInProgressRef = useRef(false)

  const resolveRecordingTargetTrackIds = useCallback((): string[] => {
    const armedAudioTrackIds = timeline.tracks
      .filter((track) => track.isArmed && track.type !== 'midi')
      .map((track) => track.id)
    const selectedArmedMidiTrack = timeline.tracks.find(
      (track) => track.id === selectedTrackId && track.type === 'midi' && track.isArmed
    )
    const armedMidiTrack =
      selectedArmedMidiTrack ??
      timeline.tracks.find((track) => track.isArmed && track.type === 'midi') ??
      null

    return armedMidiTrack ? [...armedAudioTrackIds, armedMidiTrack.id] : armedAudioTrackIds
  }, [selectedTrackId, timeline.tracks])

  const getRecordingTargetLabel = useCallback(
    (trackIds: string[]): string => {
      const tracks = trackIds
        .map((id) => timeline.tracks.find((track) => track.id === id))
        .filter((track): track is TimelineState['tracks'][number] => Boolean(track))

      if (tracks.length === 0) return ''
      if (tracks.length === 1) return tracks[0].name

      return tracks.map((track) => track.name).join(', ')
    },
    [timeline.tracks]
  )

  const armedRecordingTargetTrackIds = useMemo(
    () => resolveRecordingTargetTrackIds(),
    [resolveRecordingTargetTrackIds]
  )
  const armedRecordingTargetLabel = useMemo(
    () => getRecordingTargetLabel(armedRecordingTargetTrackIds),
    [armedRecordingTargetTrackIds, getRecordingTargetLabel]
  )
  const effectiveRecordingState =
    midiCountdownValue !== null ? 'countdown' : isMidiRecording ? 'recording' : recordingState
  const effectiveIsRecording = isRecording || isMidiRecording
  const effectiveCountdownValue = midiCountdownValue ?? countdownValue
  const selectedClip = useMemo<Clip | null>(() => {
    if (!selectedClipId) return null

    for (const track of timeline.tracks) {
      const clip = track.clips.find((item) => item.id === selectedClipId)
      if (clip) return clip
    }

    return null
  }, [selectedClipId, timeline.tracks])
  const selectedClipTrack = useMemo(
    () =>
      selectedClipId
        ? (timeline.tracks.find((track) =>
            track.clips.some((clip) => clip.id === selectedClipId)
          ) ?? null)
        : null,
    [selectedClipId, timeline.tracks]
  )
  const pianoRollGhostNotes = useMemo<PianoRollGhostNote[]>(() => {
    if (!selectedClip || selectedClip.type !== 'midi' || !selectedClipTrack) return []

    const selectedClipStartBeat = timePositionToBeats(
      selectedClip.startTime,
      timeline.timeSignature
    )

    return timeline.tracks.flatMap((track) => {
      if (track.type !== 'midi') return []
      const source = track.id === selectedClipTrack.id ? 'same-track' : 'other-track'

      return track.clips.flatMap((clip) => {
        if (clip.id === selectedClip.id || clip.type !== 'midi' || clip.hidden) return []

        const clipStartBeat = timePositionToBeats(clip.startTime, timeline.timeSignature)
        return (clip.notes ?? []).map((note) => ({
          ...note,
          id: note.id,
          clipId: clip.id,
          trackId: track.id,
          source,
          startBeat: clipStartBeat + note.startBeat - selectedClipStartBeat,
        }))
      })
    })
  }, [selectedClip, selectedClipTrack, timeline.timeSignature, timeline.tracks])
  const activeSelectedClipIds = useMemo(() => {
    const selectedIds =
      selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : []
    const timelineClipIds = new Set(
      timeline.tracks.flatMap((track) => track.clips.map((clip) => clip.id))
    )

    return selectedIds.filter((clipId) => timelineClipIds.has(clipId))
  }, [selectedClipId, selectedClipIds, timeline.tracks])
  const fileMenuRecentProjects = useMemo(
    () =>
      recentProjects.map((project) => ({
        id: project.id,
        name: project.name,
        detail: project.kind === 'browser' ? 'Browser project' : project.source,
      })),
    [recentProjects]
  )
  const visibleProjectItems = useMemo(() => {
    const query = projectBrowserSearch.trim().toLowerCase()
    const filtered = query
      ? savedProjectItems.filter((item) => item.name.toLowerCase().includes(query))
      : savedProjectItems

    return [...filtered].sort((a, b) => {
      switch (projectBrowserSort) {
        case 'date-asc':
          return a.updatedAt - b.updatedAt
        case 'name-asc':
          return a.name.localeCompare(b.name)
        case 'name-desc':
          return b.name.localeCompare(a.name)
        case 'date-desc':
        default:
          return b.updatedAt - a.updatedAt
      }
    })
  }, [projectBrowserSearch, projectBrowserSort, savedProjectItems])
  const duplicateProjectNameCounts = useMemo(
    () => getDuplicateProjectNameCounts(savedProjectItems),
    [savedProjectItems]
  )
  const selectedProjectDetails = useMemo(
    () =>
      selectedProjectDetailsId
        ? (savedProjectItems.find((item) => item.id === selectedProjectDetailsId) ?? null)
        : null,
    [savedProjectItems, selectedProjectDetailsId]
  )
  const selectedProjectDetailsHasDuplicateName =
    selectedProjectDetails !== null &&
    (duplicateProjectNameCounts.get(selectedProjectDetails.name.trim()) ?? 0) > 1
  useEffect(() => {
    if (visibleProjectItems.length === 0) {
      if (selectedProjectDetailsId) {
        setSelectedProjectDetailsId(null)
      }
      return
    }

    if (
      !selectedProjectDetailsId ||
      !visibleProjectItems.some((item) => item.id === selectedProjectDetailsId)
    ) {
      setSelectedProjectDetailsId(visibleProjectItems[0].id)
    }
  }, [selectedProjectDetailsId, visibleProjectItems])
  const selectedTrack = useMemo(
    () => timeline.tracks.find((track) => track.id === selectedTrackId) ?? null,
    [selectedTrackId, timeline.tracks]
  )
  const selectedEditorTrack = selectedClipTrack ?? selectedTrack
  const selectedEditorInstrumentMetadata = useMemo(() => {
    if (!selectedEditorTrack) return null
    return instrumentManager.getDefinition(getTrackInstrumentId(selectedEditorTrack)).metadata
  }, [selectedEditorTrack])
  const isSelectedEditorTrackDrumKit =
    selectedEditorTrack !== null && getTrackInstrumentId(selectedEditorTrack) === 'drum-kit'
  const pendingRenameClip = useMemo(
    () =>
      pendingRenameClipId
        ? (timeline.tracks
            .flatMap((track) => track.clips)
            .find((clip) => clip.id === pendingRenameClipId) ?? null)
        : null,
    [pendingRenameClipId, timeline.tracks]
  )
  const selectedClipBounds = useMemo(() => {
    if (!selectedClip) return null

    const startBeat = timePositionToBeats(selectedClip.startTime, timeline.timeSignature)
    const durationBeats = durationTimePositionToBeats(selectedClip.duration, timeline.timeSignature)

    return {
      startBeat,
      endBeat: startBeat + durationBeats,
      durationBeats,
    }
  }, [selectedClip, timeline.timeSignature])
  const currentPlayheadBeat = currentTime * (bpm / 60)
  const canSplitSelectedClip =
    selectedClip !== null &&
    selectedClipTrack !== null &&
    selectedClipBounds !== null &&
    currentPlayheadBeat > selectedClipBounds.startBeat &&
    currentPlayheadBeat < selectedClipBounds.endBeat
  const activeTimeSelection = useMemo(
    () => normalizeTimeSelection(timeline.timeSelection, timeline.timeSignature),
    [timeline.timeSelection, timeline.timeSignature]
  )
  const hasTimeSelection = activeTimeSelection !== null
  const pendingDeleteTrack = useMemo(
    () => timeline.tracks.find((track) => track.id === pendingDeleteTrackId) ?? null,
    [pendingDeleteTrackId, timeline.tracks]
  )
  const recordingTargetLabel = useMemo(
    () => getRecordingTargetLabel(recordingTargetTrackIds),
    [getRecordingTargetLabel, recordingTargetTrackIds]
  )
  const recordingDestinationLabel = useMemo(() => {
    if (effectiveRecordingState === 'countdown') {
      return recordingTargetLabel
        ? `Recording to: ${recordingTargetLabel}`
        : 'No track armed for recording.'
    }

    if (effectiveRecordingState === 'recording' || effectiveRecordingState === 'stopping') {
      return recordingTargetLabel
        ? `Recording to: ${recordingTargetLabel}`
        : 'No track armed for recording.'
    }

    return armedRecordingTargetLabel ? `Ready to record: ${armedRecordingTargetLabel}` : ''
  }, [armedRecordingTargetLabel, effectiveRecordingState, recordingTargetLabel])

  useEffect(() => {
    currentTimeRef.current = currentTime
  }, [currentTime])
  useEffect(() => {
    bpmRef.current = bpm
  }, [bpm])
  useEffect(() => {
    recordingDurationRef.current = recordingDuration
  }, [recordingDuration])

  const clearMidiCountdown = useCallback(() => {
    if (midiCountdownIntervalRef.current !== null) {
      clearInterval(midiCountdownIntervalRef.current)
      midiCountdownIntervalRef.current = null
    }
    setMidiCountdownValue(null)
  }, [])

  const clearCountInMetronome = useCallback(() => {
    countInMetronomeRef.current?.clearClockClicks()
  }, [])

  const scheduleCountInMetronome = useCallback((clicks: MetronomeClick[]) => {
    if (clicks.length === 0) return
    if (!countInMetronomeRef.current) {
      countInMetronomeRef.current = new LightweightMetronome()
    }
    countInMetronomeRef.current.scheduleClockClicks(clicks)
  }, [])

  const getCountInPlan = useCallback(() => {
    const clicks = createCountInSchedule({
      bpm: timeline.bpm,
      timeSignature: timeline.timeSignature,
      mode: countInMode,
    })
    const firstIntervalSeconds =
      clicks.length > 1 ? clicks[1].transportTimeSeconds - clicks[0].transportTimeSeconds : 0
    const intervalMs = Math.max(1, firstIntervalSeconds * 1000 || 1000)

    return {
      clicks,
      ticks: clicks.length,
      intervalMs,
    }
  }, [countInMode, timeline.bpm, timeline.timeSignature])

  const getRecordingCountdownPlan = useCallback(() => {
    const countInPlan = getCountInPlan()

    if (countInPlan.ticks > 0) {
      return countInPlan
    }

    return {
      clicks: [],
      ticks: DEFAULT_RECORDING_COUNTDOWN_SECONDS,
      intervalMs: 1000,
    }
  }, [getCountInPlan])

  const beginMidiRecording = useCallback(
    (trackId: string): boolean => {
      clearMidiCountdown()
      recordStartSecondsRef.current = currentTimeRef.current
      midiRecordStartTimestampRef.current = performance.now()
      const result = beginMidiRecordingSession(
        timeline,
        trackId,
        recordStartSecondsRef.current,
        bpmRef.current
      )
      if (!result) {
        return false
      }

      midiRecordingSessionRef.current = result.session
      setTimeline(result.timeline)
      selectClip(result.session.clipId)
      setIsMidiRecording(true)
      markProjectDirty()
      return true
    },
    [clearMidiCountdown, markProjectDirty, selectClip, timeline]
  )

  const startMidiCountdown = useCallback(
    (trackId: string) => {
      clearMidiCountdown()
      clearCountInMetronome()
      const countInPlan = getRecordingCountdownPlan()

      if (countInPlan.ticks <= 0) {
        beginMidiRecording(trackId)
        return
      }

      scheduleCountInMetronome(countInPlan.clicks)
      setMidiCountdownValue(countInPlan.ticks)

      let nextValue = countInPlan.ticks
      midiCountdownIntervalRef.current = window.setInterval(() => {
        nextValue -= 1

        if (nextValue <= 0) {
          clearMidiCountdown()
          beginMidiRecording(trackId)
          return
        }

        setMidiCountdownValue(nextValue)
      }, countInPlan.intervalMs)
    },
    [
      beginMidiRecording,
      clearCountInMetronome,
      clearMidiCountdown,
      getRecordingCountdownPlan,
      scheduleCountInMetronome,
    ]
  )

  useEffect(() => {
    return () => {
      if (midiCountdownIntervalRef.current !== null) {
        clearInterval(midiCountdownIntervalRef.current)
      }
      countInMetronomeRef.current?.clear()
    }
  }, [])

  const finalizeMidiRecording = useCallback((): boolean => {
    const session = midiRecordingSessionRef.current
    if (!session) {
      setIsMidiRecording(false)
      return false
    }

    const elapsedSeconds = Math.max(
      0,
      (performance.now() - midiRecordStartTimestampRef.current) / 1000
    )
    setTimeline((prev) => {
      const result = finalizeMidiRecordingSession(prev, session, elapsedSeconds, bpmRef.current)
      midiRecordingSessionRef.current = null
      return result.timeline
    })
    setIsMidiRecording(false)
    markProjectDirty()
    return true
  }, [markProjectDirty])

  const handleLiveMidiNoteMessage = useCallback(
    (message: LiveMidiNoteMessage) => {
      const timestampMs = performance.now()
      midiCaptureBufferRef.current.addEvent({
        type: message.type,
        pitch: message.pitch,
        velocity: message.velocity,
        timestampMs,
      })

      const session = midiRecordingSessionRef.current
      if (!session || !isMidiRecording) return

      const elapsedSeconds = Math.max(0, (timestampMs - midiRecordStartTimestampRef.current) / 1000)
      setTimeline((prev) => {
        const result =
          message.type === 'note-on'
            ? recordMidiNoteOn(
                prev,
                session,
                message.pitch,
                message.velocity,
                elapsedSeconds,
                bpmRef.current
              )
            : recordMidiNoteOff(prev, session, message.pitch, elapsedSeconds, bpmRef.current)

        midiRecordingSessionRef.current = result.session
        return result.timeline
      })
    },
    [isMidiRecording]
  )

  const handleMidiCaptureBufferMinutesChange = useCallback((minutes: number) => {
    midiCaptureBufferRef.current.setBufferLengthMinutes(minutes)
    setMidiCaptureBufferMinutes(midiCaptureBufferRef.current.getBufferLengthMinutes())
  }, [])

  const handleCaptureLastMidiPerformance = useCallback(() => {
    const captured = midiCaptureBufferRef.current.capture(bpmRef.current)
    if (captured.notes.length === 0) {
      setPlaybackMessage('No recent MIDI performance to capture.')
      return
    }

    const clipId = crypto.randomUUID()
    const targetTrackId =
      timeline.tracks.find((track) => track.id === selectedTrackId && track.type === 'midi')?.id ??
      timeline.tracks.find((track) => track.type === 'midi' && track.isArmed)?.id ??
      timeline.tracks.find((track) => track.type === 'midi')?.id ??
      null

    if (!targetTrackId) {
      setPlaybackMessage('Add or select a MIDI track before capturing MIDI.')
      return
    }

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => {
      const clip = createMidiClip(
        clipId,
        'MIDI Capture',
        secondsToTimePosition(currentTimeRef.current, bpmRef.current, current.timeSignature),
        beatsToTimePosition(captured.durationBeats, current.timeSignature),
        '#dbb8ff',
        captured.notes
      )

      return {
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === targetTrackId
            ? resolveMidiClipOverlap(track, clip, current.timeSignature)
            : track
        ),
      }
    })
    selectClip(clipId)
    setPlaybackMessage(
      `Captured ${captured.notes.length} MIDI note${captured.notes.length === 1 ? '' : 's'}.`
    )
  }, [markProjectDirty, recordUndoSnapshot, selectClip, selectedTrackId, timeline.tracks])

  const { activeMidiNotes } = useLiveMidiMonitoring({
    availableMidiInputs,
    selectedMidiInputId,
    timeline,
    isInitialized: true,
    onMidiNoteMessage: handleLiveMidiNoteMessage,
  })

  const removeRecordingPreviewClips = useCallback(() => {
    const previewClipIds = recordingPreviewClipIdsRef.current
    if (previewClipIds.length === 0) return

    setTimeline((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) => ({
        ...track,
        clips: track.clips.filter((clip) => !previewClipIds.includes(clip.id)),
      })),
    }))
    recordingPreviewClipIdsRef.current = []
  }, [])

  useEffect(() => {
    if (previousRecordingStateRef.current !== 'recording' && recordingState === 'recording') {
      recordStartSecondsRef.current = currentTimeRef.current
      const startPos = secondsToTimePosition(
        recordStartSecondsRef.current,
        bpmRef.current,
        timeline.timeSignature
      )
      const previewDuration = secondsToTimePosition(0.05, bpmRef.current, timeline.timeSignature)
      const midiRecordingTrackId =
        recordingTargetTrackIds.find((trackId) =>
          timeline.tracks.some((track) => track.id === trackId && track.type === 'midi')
        ) ?? null
      if (midiRecordingTrackId) {
        beginMidiRecording(midiRecordingTrackId)
      }

      const previewTargets = recordingTargetTrackIds
        .filter((trackId) =>
          timeline.tracks.some((track) => track.id === trackId && track.type !== 'midi')
        )
        .map((trackId) => ({
          trackId,
          clipId: crypto.randomUUID(),
        }))
      recordingPreviewClipIdsRef.current = previewTargets.map((target) => target.clipId)

      setTimeline((prev) => {
        const validPreviewTargets = previewTargets.filter((target) =>
          prev.tracks.some((track) => track.id === target.trackId)
        )
        if (validPreviewTargets.length === 0) {
          recordingPreviewClipIdsRef.current = []
          return prev
        }

        const tracks = prev.tracks.map((track) => {
          const previewTarget = validPreviewTargets.find((target) => target.trackId === track.id)
          if (!previewTarget) return track

          const previewClip = {
            ...createClip(
              previewTarget.clipId,
              'Recording...',
              startPos,
              previewDuration,
              '#ffadad'
            ),
            isRecordingPreview: true,
          }

          return {
            ...track,
            clips: [...track.clips, previewClip],
          }
        })

        return { ...prev, tracks }
      })

      debug('[App] recording started', {
        startTime: recordStartSecondsRef.current,
      })
    }

    if (recordingState === 'error') {
      removeRecordingPreviewClips()
      setRecordingTargetTrackIds([])
    }

    previousRecordingStateRef.current = recordingState
  }, [
    beginMidiRecording,
    recordingState,
    recordingTargetTrackIds,
    removeRecordingPreviewClips,
    timeline.timeSignature,
    timeline.tracks,
  ])

  useEffect(() => {
    if (recordingState !== 'recording') return

    const previewClipIds = recordingPreviewClipIdsRef.current
    if (previewClipIds.length === 0) return

    const previewDuration = secondsToTimePosition(
      Math.max(recordingDuration, 0.05),
      bpmRef.current,
      timeline.timeSignature
    )

    setTimeline((prev) => ({
      ...prev,
      tracks: prev.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) =>
          previewClipIds.includes(clip.id) ? { ...clip, duration: previewDuration } : clip
        ),
      })),
    }))
  }, [recordingDuration, recordingState, timeline.timeSignature])

  const {
    status: storageStatus,
    error: storageError,
    clearError: clearStorageError,
    saveProject,
    downloadProjectJson,
    loadProjectFromFile,
    listProjects,
    loadSavedProject,
    deleteSavedProject,
    loadAudioAssetBlob,
    listProjectAudioAssets,
    deleteAudioAssets,
    saveRecoverySnapshot,
    getRecoverableSnapshot,
    deleteRecoverySnapshot,
    cleanupRecoverySnapshots,
  } = useStorage()

  const persistRecentProjects = useCallback((nextProjects: RecentProjectEntry[]) => {
    const persisted = writeRecentProjects(nextProjects)
    setRecentProjects(persisted)
    return persisted
  }, [])

  const addBrowserProjectToRecent = useCallback(
    (project: Pick<Project | ProjectListItem, 'id' | 'name' | 'updatedAt'>) => {
      setRecentProjects((current) => {
        const nextProjects = addBrowserRecentProject(current, project)
        writeRecentProjects(nextProjects)
        return nextProjects
      })
    },
    []
  )

  const addImportedProjectToRecent = useCallback(
    (
      project: Project,
      source: Parameters<typeof addImportedRecentProject>[2],
      openProjectId: string | null
    ) => {
      setRecentProjects((current) => {
        const nextProjects = addImportedRecentProject(current, project, source, openProjectId)
        writeRecentProjects(nextProjects)
        return nextProjects
      })
    },
    []
  )

  const refreshRecentProjects = useCallback(async () => {
    const projects = await listProjects()
    if (!projects) return

    setRecentProjects((current) => {
      const nextProjects = pruneMissingBrowserRecentProjects(current, projects)
      writeRecentProjects(nextProjects)
      return nextProjects
    })
  }, [listProjects])

  const applyLoadedProject = useCallback(
    (loaded: Project, nextProjectId: string | null) => {
      const hadRemovedSampledStrings =
        Boolean(loaded.metadata.sampledStringsReplaced) ||
        timelineReferencesRemovedSampledStrings(loaded.timeline)
      const normalizedLoaded = hadRemovedSampledStrings ? normalizeProject(loaded) : loaded
      const missingAudioCount = normalizedLoaded.timeline.tracks.reduce(
        (count, track) => count + track.clips.filter((clip) => clip.audioMissing).length,
        0
      )

      stop()
      revokeAllManagedObjectUrls()
      registerTimelineObjectUrls(normalizedLoaded.timeline)
      historyRef.current = { past: [], future: [] }
      refreshHistoryState()
      recoveryProjectIdRef.current = nextProjectId ?? normalizedLoaded.id
      setProjectId(nextProjectId)
      setHasActiveProject(true)
      setProjectName(normalizedLoaded.name?.trim() || 'Untitled Project')
      setProjectMetadata(normalizedLoaded.metadata)
      setLastSavedAt(normalizedLoaded.updatedAt ?? null)
      setLastSaveSource(normalizedLoaded.updatedAt ? 'manual' : null)
      markProjectCleanState()
      setHasSaveFailedStatus(false)
      if (hadRemovedSampledStrings) {
        showTransientStatus(SAMPLED_STRINGS_UNAVAILABLE_MESSAGE, 'info')
      }
      setPlaybackMessage(
        missingAudioCount > 0
          ? `${missingAudioCount} recorded audio ${missingAudioCount === 1 ? 'asset is' : 'assets are'} missing. Affected clips will stay visible but cannot play.`
          : null
      )
      setSelectedTrackId(null)
      selectClip(null)
      setTimeline(normalizedLoaded.timeline)
      setMixerState(
        reconcileMixerStateWithTracks(normalizedLoaded.timeline.tracks, normalizedLoaded.mixerState)
      )
    },
    [
      markProjectCleanState,
      refreshHistoryState,
      registerTimelineObjectUrls,
      revokeAllManagedObjectUrls,
      selectClip,
      showTransientStatus,
      stop,
    ]
  )

  const handleSave = useCallback(async () => {
    setPlaybackMessage(null)
    const nextProjectId = projectId ?? recoveryProjectIdRef.current
    const nextProjectName = projectName.trim() || 'Untitled Project'
    const saved = await saveProject(
      nextProjectId,
      nextProjectName,
      timeline,
      mixerState,
      projectMetadata
    )

    if (!saved) {
      setHasSaveFailedStatus(true)
      return
    }

    setHasSaveFailedStatus(false)
    void deleteRecoverySnapshot(`recovery:${nextProjectId}`)
    setProjectId(nextProjectId)
    setHasActiveProject(true)
    setProjectName(nextProjectName)
    setProjectMetadata(saved.metadata)
    setLastSavedAt(saved.updatedAt)
    setLastSaveSource('manual')
    markProjectCleanState()
    addBrowserProjectToRecent(saved)
  }, [
    addBrowserProjectToRecent,
    deleteRecoverySnapshot,
    mixerState,
    projectId,
    projectMetadata,
    projectName,
    markProjectCleanState,
    saveProject,
    timeline,
  ])

  const handleSaveAs = useCallback(() => {
    setPlaybackMessage(null)
    setSaveAsName(projectName.trim() || 'Untitled Project')
    setSaveAsError(null)
    setPendingSaveAsDuplicate(null)
    setShouldDownloadSaveAsJson(false)
    setIsSaveAsOpen(true)
  }, [projectName])

  const cancelSaveAs = useCallback(() => {
    setIsSaveAsOpen(false)
    setSaveAsError(null)
    setPendingSaveAsDuplicate(null)
  }, [])

  const saveProjectAs = useCallback(
    async (nextProjectId: string, nextProjectName: string) => {
      const saved = await saveProject(
        nextProjectId,
        nextProjectName,
        timeline,
        mixerState,
        projectMetadata
      )

      if (!saved) {
        setHasSaveFailedStatus(true)
        return
      }

      setHasSaveFailedStatus(false)
      const shouldShowJsonAudioWarning =
        shouldDownloadSaveAsJson && timelineHasRecordedAudioAssets(timeline)

      if (shouldDownloadSaveAsJson) {
        if (shouldShowJsonAudioWarning) {
          setPlaybackMessage(JSON_AUDIO_ASSET_MESSAGE)
        }
        downloadProjectJson(saved)
      }

      setProjectId(nextProjectId)
      setHasActiveProject(true)
      setProjectName(nextProjectName)
      setProjectMetadata(saved.metadata)
      setLastSavedAt(saved.updatedAt)
      setLastSaveSource('manual')
      markProjectCleanState()
      addBrowserProjectToRecent(saved)
      const projects = await listProjects()
      setSavedProjectItems(projects ?? [])
      void deleteRecoverySnapshot(`recovery:${nextProjectId}`)
      void deleteRecoverySnapshot(`recovery:${projectId ?? recoveryProjectIdRef.current}`)
      setIsSaveAsOpen(false)
      setPendingSaveAsDuplicate(null)
      setSaveAsError(null)
      if (!shouldShowJsonAudioWarning) {
        setPlaybackMessage(null)
      }
    },
    [
      addBrowserProjectToRecent,
      deleteRecoverySnapshot,
      downloadProjectJson,
      listProjects,
      markProjectCleanState,
      mixerState,
      projectId,
      projectMetadata,
      saveProject,
      shouldDownloadSaveAsJson,
      timeline,
    ]
  )

  const confirmSaveAs = useCallback(async () => {
    const nextProjectName = saveAsName.trim()

    if (!nextProjectName) {
      setSaveAsError('Enter a project name.')
      return
    }

    const projects = (await listProjects()) ?? []
    const duplicate = findProjectNameDuplicate(nextProjectName, projects)

    if (duplicate) {
      setPendingSaveAsDuplicate({
        requestedName: nextProjectName,
        existingProject: duplicate,
        projects,
      })
      setIsSaveAsOpen(false)
      return
    }

    await saveProjectAs(crypto.randomUUID(), nextProjectName)
  }, [listProjects, saveAsName, saveProjectAs])

  const confirmSaveAsNewProject = useCallback(async () => {
    if (!pendingSaveAsDuplicate) return

    await saveProjectAs(
      crypto.randomUUID(),
      getNextAvailableProjectName(
        pendingSaveAsDuplicate.requestedName,
        pendingSaveAsDuplicate.projects
      )
    )
  }, [pendingSaveAsDuplicate, saveProjectAs])

  const confirmReplaceExistingSaveAsProject = useCallback(async () => {
    if (!pendingSaveAsDuplicate) return

    await saveProjectAs(
      pendingSaveAsDuplicate.existingProject.id,
      pendingSaveAsDuplicate.requestedName
    )
  }, [pendingSaveAsDuplicate, saveProjectAs])

  const cancelSaveAsDuplicate = useCallback(() => {
    setPendingSaveAsDuplicate(null)
    setSaveAsError(null)
  }, [])

  const createProjectForExport = useCallback((): Project => {
    const now = Date.now()
    const timestamp = lastSavedAt ?? now

    return normalizeProject({
      id: projectId ?? crypto.randomUUID(),
      name: projectName.trim() || 'Untitled Project',
      timeline,
      mixerState,
      metadata: createProjectMetadataPatch(projectMetadata, timeline, timestamp, now),
      createdAt: timestamp,
      updatedAt: now,
    })
  }, [lastSavedAt, mixerState, projectId, projectMetadata, projectName, timeline])

  const handleExportProjectFile = useCallback(() => {
    setPendingProjectExport(true)
  }, [])

  const cancelProjectExportPreview = useCallback(() => {
    setPendingProjectExport(false)
  }, [])

  const confirmProjectExportPreview = useCallback(() => {
    if (!pendingProjectExport) return

    const exportProject = createProjectForExport()

    if (timelineHasRecordedAudioAssets(timeline)) {
      setPlaybackMessage(JSON_AUDIO_ASSET_MESSAGE)
    } else {
      setPlaybackMessage(null)
    }

    downloadProjectJson(exportProject)
    setPendingProjectExport(false)
  }, [createProjectForExport, downloadProjectJson, pendingProjectExport, timeline])

  const openProjectFromFile = useCallback(async (): Promise<boolean> => {
    const loaded = await loadProjectFromFile()
    if (!loaded) return false

    applyLoadedProject(loaded, null)
    addImportedProjectToRecent(loaded, 'Project JSON', null)
    return true
  }, [addImportedProjectToRecent, applyLoadedProject, loadProjectFromFile])

  const handleLoad = useCallback(() => {
    if (isDirty) {
      setIsOpenProjectConfirmOpen(true)
      return
    }

    void openProjectFromFile()
  }, [isDirty, openProjectFromFile])

  const handleOpenProjectChooser = useCallback(() => {
    setPlaybackMessage(null)
    setIsOpenProjectChooserOpen(true)
  }, [])

  const closeOpenProjectChooser = useCallback(() => {
    setIsOpenProjectChooserOpen(false)
  }, [])

  const handleChooseComputerProjectSource = useCallback(() => {
    setIsOpenProjectChooserOpen(false)
    handleLoad()
  }, [handleLoad])

  const loadRecentProjectById = useCallback(
    async (recentProjectId: string) => {
      const entry = recentProjects.find((project) => project.id === recentProjectId)
      if (!entry) return

      if (entry.kind === 'browser') {
        const loaded = await loadSavedProject(entry.projectId)
        if (!loaded) {
          persistRecentProjects(recentProjects.filter((project) => project.id !== entry.id))
          return
        }

        applyLoadedProject(loaded, entry.projectId)
        addBrowserProjectToRecent(loaded)
        return
      }

      const loaded = parseImportedRecentProject(entry)
      if (!loaded) {
        persistRecentProjects(recentProjects.filter((project) => project.id !== entry.id))
        return
      }

      applyLoadedProject(loaded, entry.openProjectId)
      addImportedProjectToRecent(loaded, entry.source, entry.openProjectId)
    },
    [
      addBrowserProjectToRecent,
      addImportedProjectToRecent,
      applyLoadedProject,
      loadSavedProject,
      persistRecentProjects,
      recentProjects,
    ]
  )

  const handleOpenRecentProject = useCallback(
    (recentProjectId: string) => {
      if (isDirty) {
        setPendingRecentProjectId(recentProjectId)
        setIsOpenProjectConfirmOpen(true)
        return
      }

      void loadRecentProjectById(recentProjectId)
    },
    [isDirty, loadRecentProjectById]
  )

  const cancelOpenProject = useCallback(() => {
    setIsOpenProjectConfirmOpen(false)
    setPendingSavedProjectId(null)
    setPendingRecentProjectId(null)
  }, [])

  const confirmOpenProject = useCallback(() => {
    setIsOpenProjectConfirmOpen(false)
    if (pendingSavedProjectId) {
      const projectIdToLoad = pendingSavedProjectId
      setPendingSavedProjectId(null)
      void (async () => {
        const loaded = await loadSavedProject(projectIdToLoad)
        if (!loaded) return
        setIsSavedProjectPickerOpen(false)
        applyLoadedProject(loaded, projectIdToLoad)
        addBrowserProjectToRecent(loaded)
        if (isStartupSavedProjectPickerOpen) {
          setIsStartupSavedProjectPickerOpen(false)
          markStartupProjectModalComplete()
          setIsStartupProjectModalComplete(true)
        }
      })()
      return
    }

    if (pendingRecentProjectId) {
      const recentProjectId = pendingRecentProjectId
      setPendingRecentProjectId(null)
      void loadRecentProjectById(recentProjectId)
      return
    }

    void openProjectFromFile()
  }, [
    applyLoadedProject,
    addBrowserProjectToRecent,
    isStartupSavedProjectPickerOpen,
    loadSavedProject,
    loadRecentProjectById,
    openProjectFromFile,
    pendingSavedProjectId,
    pendingRecentProjectId,
  ])

  const handleOpenSavedProjects = useCallback(async () => {
    setPlaybackMessage(null)
    setIsSavedProjectPickerOpen(true)
    setIsSavedProjectListLoading(true)
    const projects = await listProjects()
    setSavedProjectItems(projects ?? [])
    if (projects) {
      setRecentProjects((current) => {
        const nextProjects = pruneMissingBrowserRecentProjects(current, projects)
        writeRecentProjects(nextProjects)
        return nextProjects
      })
    }
    setIsSavedProjectListLoading(false)
  }, [listProjects])

  const handleChooseSavedProjectSource = useCallback(() => {
    setIsOpenProjectChooserOpen(false)
    void handleOpenSavedProjects()
  }, [handleOpenSavedProjects])

  const refreshSavedProjectItems = useCallback(async () => {
    setIsSavedProjectListLoading(true)
    const projects = await listProjects()
    setSavedProjectItems(projects ?? [])
    if (projects) {
      setRecentProjects((current) => {
        const nextProjects = pruneMissingBrowserRecentProjects(current, projects)
        writeRecentProjects(nextProjects)
        return nextProjects
      })
    }
    setIsSavedProjectListLoading(false)
  }, [listProjects])

  const closeSavedProjectPicker = useCallback(() => {
    setIsSavedProjectPickerOpen(false)
    setIsStartupSavedProjectPickerOpen(false)
    setPendingSavedProjectId(null)
    setPendingDeleteSavedProjectId(null)
    setRenamingSavedProjectId(null)
    setRenamingSavedProjectName('')
    setRenamingSavedProjectError(null)
    setSelectedProjectDetailsId(null)
  }, [])

  useEffect(() => {
    if (!isSavedProjectPickerOpen || pendingDeleteSavedProjectId) return

    const closeProjectsOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSavedProjectPicker()
      }
    }

    document.addEventListener('keydown', closeProjectsOnEscape)
    return () => {
      document.removeEventListener('keydown', closeProjectsOnEscape)
    }
  }, [closeSavedProjectPicker, isSavedProjectPickerOpen, pendingDeleteSavedProjectId])

  const loadSavedProjectById = useCallback(
    async (savedProjectId: string) => {
      const loaded = await loadSavedProject(savedProjectId)
      if (!loaded) return

      setIsSavedProjectPickerOpen(false)
      applyLoadedProject(loaded, savedProjectId)
      addBrowserProjectToRecent(loaded)
      if (isStartupSavedProjectPickerOpen) {
        setIsStartupSavedProjectPickerOpen(false)
        markStartupProjectModalComplete()
        setIsStartupProjectModalComplete(true)
      }
    },
    [
      addBrowserProjectToRecent,
      applyLoadedProject,
      isStartupSavedProjectPickerOpen,
      loadSavedProject,
    ]
  )

  const handleSavedProjectSelect = useCallback(
    (savedProjectId: string) => {
      if (isDirty) {
        setPendingSavedProjectId(savedProjectId)
        setIsSavedProjectPickerOpen(false)
        setIsOpenProjectConfirmOpen(true)
        return
      }

      void loadSavedProjectById(savedProjectId)
    },
    [isDirty, loadSavedProjectById]
  )

  const handleSavedProjectDeleteRequest = useCallback((savedProjectId: string) => {
    setPendingDeleteSavedProjectId(savedProjectId)
  }, [])

  const handleSavedProjectRenameRequest = useCallback((item: ProjectListItem) => {
    setRenamingSavedProjectId(item.id)
    setRenamingSavedProjectName(item.name)
    setRenamingSavedProjectError(null)
  }, [])

  const cancelRenameSavedProject = useCallback(() => {
    setRenamingSavedProjectId(null)
    setRenamingSavedProjectName('')
    setRenamingSavedProjectError(null)
  }, [])

  const confirmRenameSavedProject = useCallback(async () => {
    if (!renamingSavedProjectId) return

    const nextName = renamingSavedProjectName.trim()
    if (!nextName) {
      setRenamingSavedProjectError('Enter a project name.')
      return
    }

    const loaded = await loadSavedProject(renamingSavedProjectId)
    if (!loaded) return

    const saved = await saveProject(
      renamingSavedProjectId,
      nextName,
      loaded.timeline,
      loaded.mixerState,
      loaded.metadata
    )
    if (!saved) return

    if (projectId === renamingSavedProjectId) {
      setProjectName(nextName)
      setProjectMetadata(saved.metadata)
      setLastSavedAt(saved.updatedAt)
      setLastSaveSource('manual')
      markProjectCleanState()
    }

    cancelRenameSavedProject()
    addBrowserProjectToRecent(saved)
    await refreshSavedProjectItems()
  }, [
    addBrowserProjectToRecent,
    cancelRenameSavedProject,
    loadSavedProject,
    markProjectCleanState,
    projectId,
    refreshSavedProjectItems,
    renamingSavedProjectId,
    renamingSavedProjectName,
    saveProject,
  ])

  const handleSavedProjectDuplicate = useCallback(
    async (savedProjectId: string) => {
      const loaded = await loadSavedProject(savedProjectId)
      if (!loaded) return

      const duplicateName = `${loaded.name.trim() || 'Untitled Project'} Copy`
      const saved = await saveProject(
        crypto.randomUUID(),
        duplicateName,
        loaded.timeline,
        loaded.mixerState,
        loaded.metadata
      )
      if (!saved) {
        setHasSaveFailedStatus(true)
        return
      }

      setHasSaveFailedStatus(false)
      await refreshSavedProjectItems()
      setPlaybackMessage(`Duplicated ${duplicateName}.`)
    },
    [loadSavedProject, refreshSavedProjectItems, saveProject]
  )

  const cancelDeleteSavedProject = useCallback(() => {
    setPendingDeleteSavedProjectId(null)
  }, [])

  const confirmDeleteSavedProject = useCallback(async () => {
    if (!pendingDeleteSavedProjectId) return

    const deletedProjectId = pendingDeleteSavedProjectId
    const didDelete = await deleteSavedProject(deletedProjectId)
    if (!didDelete) return

    if (projectId === deletedProjectId) {
      setProjectId(null)
      recoveryProjectIdRef.current = crypto.randomUUID()
      setLastSavedAt(null)
      setLastSaveSource(null)
      markProjectDirtyState()
    }

    setPendingDeleteSavedProjectId(null)
    setRecentProjects((current) => {
      const nextProjects = current.filter(
        (item) => !(item.kind === 'browser' && item.projectId === deletedProjectId)
      )
      writeRecentProjects(nextProjects)
      return nextProjects
    })
    await refreshSavedProjectItems()
  }, [
    deleteSavedProject,
    markProjectDirtyState,
    pendingDeleteSavedProjectId,
    projectId,
    refreshSavedProjectItems,
  ])

  const {
    status: exportStatus,
    phase: exportPhase,
    progress: exportProgress,
    error: exportError,
    clearError: clearExportError,
    resetExport,
    cancelExport,
    exportWAV,
    exportStems,
  } = useExport()

  const runAutoSave = useCallback(async () => {
    if (
      !canAutoSaveProject({
        isDirty,
        isExporting: exportStatus === 'exporting',
        isRecording: effectiveIsRecording,
        intervalSeconds: autoSaveIntervalSeconds,
      }) ||
      storageStatus === 'saving' ||
      isAutoSaveInProgressRef.current
    ) {
      return
    }

    isAutoSaveInProgressRef.current = true

    try {
      const nextProjectId = projectId ?? recoveryProjectIdRef.current
      const nextProjectName = projectName.trim() || 'Untitled Project'
      const saved = await saveProject(
        nextProjectId,
        nextProjectName,
        timeline,
        mixerState,
        projectMetadata
      )

      if (!saved) {
        setHasSaveFailedStatus(true)
        return
      }

      setHasSaveFailedStatus(false)
      setProjectId(nextProjectId)
      setHasActiveProject(true)
      setProjectName(nextProjectName)
      setProjectMetadata(saved.metadata)
      setLastSavedAt(saved.updatedAt)
      setLastSaveSource('auto')
      markProjectCleanState()
      void deleteRecoverySnapshot(`recovery:${nextProjectId}`)
    } finally {
      isAutoSaveInProgressRef.current = false
    }
  }, [
    autoSaveIntervalSeconds,
    effectiveIsRecording,
    exportStatus,
    isDirty,
    mixerState,
    projectId,
    projectMetadata,
    projectName,
    deleteRecoverySnapshot,
    markProjectCleanState,
    saveProject,
    storageStatus,
    timeline,
  ])

  useEffect(() => {
    if (autoSaveIntervalSeconds === 0) return undefined

    const intervalId = window.setInterval(() => {
      void runAutoSave()
    }, autoSaveIntervalSeconds * 1000)

    return () => window.clearInterval(intervalId)
  }, [autoSaveIntervalSeconds, runAutoSave])

  const runRecoverySnapshotSave = useCallback(async () => {
    if (
      !isDirty ||
      exportStatus === 'exporting' ||
      effectiveIsRecording ||
      storageStatus === 'saving' ||
      isRecoverySnapshotInProgressRef.current
    ) {
      return
    }

    isRecoverySnapshotInProgressRef.current = true

    try {
      await saveRecoverySnapshot(
        projectId ?? recoveryProjectIdRef.current,
        projectName.trim() || 'Untitled Project',
        timeline,
        mixerState,
        projectMetadata
      )
    } finally {
      isRecoverySnapshotInProgressRef.current = false
    }
  }, [
    effectiveIsRecording,
    exportStatus,
    isDirty,
    mixerState,
    projectId,
    projectMetadata,
    projectName,
    saveRecoverySnapshot,
    storageStatus,
    timeline,
  ])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void runRecoverySnapshotSave()
    }, RECOVERY_SNAPSHOT_INTERVAL_MS)

    return () => window.clearInterval(intervalId)
  }, [runRecoverySnapshotSave])

  const resetProjectState = useCallback(
    (
      nextProjectName = 'Untitled Project',
      savedProject?: {
        id: string
        timeline: TimelineState
        mixerState: ReturnType<typeof createMixerStateFromTracks>
        metadata: ProjectMetadata
        updatedAt: number
      }
    ) => {
      const nextTimeline = savedProject?.timeline ?? createInitialTimeline()
      const nextMixerState =
        savedProject?.mixerState ?? createMixerStateFromTracks(nextTimeline.tracks)
      stop()
      cancelRecording()
      removeRecordingPreviewClips()
      resetExport()
      revokeAllManagedObjectUrls()
      setTimeline(nextTimeline)
      setMixerState(nextMixerState)
      setSelectedTrackId(null)
      selectClip(null)
      setRecordingTargetTrackIds([])
      setIsMidiRecording(false)
      clearMidiCountdown()
      setRecordingError(null)
      setPlaybackMessage(null)
      setIsOpenProjectConfirmOpen(false)
      setIsSavedProjectPickerOpen(false)
      setPendingSavedProjectId(null)
      setPendingDeleteTrackId(null)
      setIsSaveAsOpen(false)
      setSaveAsName('Untitled Project')
      setSaveAsError(null)
      setShouldDownloadSaveAsJson(false)
      recoveryProjectIdRef.current = savedProject?.id ?? crypto.randomUUID()
      setProjectId(savedProject?.id ?? null)
      setHasActiveProject(true)
      setProjectName(nextProjectName.trim() || 'Untitled Project')
      const now = new Date().toISOString()
      setProjectMetadata(
        savedProject?.metadata ??
          createProjectMetadata({
            author: '',
            notes: '',
            genre: '',
            createdDate: now,
            lastModified: now,
            bpm: nextTimeline.bpm,
            timeSignature: nextTimeline.timeSignature,
          })
      )
      setLastSavedAt(savedProject?.updatedAt ?? null)
      setLastSaveSource(savedProject ? 'creation' : null)
      markProjectCleanState()
      setHasSaveFailedStatus(false)
      setIsNewProjectConfirmOpen(false)
      setIsNewProjectNameModalOpen(false)
      setNewProjectCreateError(null)
      historyRef.current = { past: [], future: [] }
      refreshHistoryState()
      recordingPreviewClipIdsRef.current = []
      midiRecordingSessionRef.current = null
      midiRecordStartTimestampRef.current = 0
      recordStartSecondsRef.current = 0
    },
    [
      cancelRecording,
      clearMidiCountdown,
      markProjectCleanState,
      refreshHistoryState,
      selectClip,
      removeRecordingPreviewClips,
      resetExport,
      revokeAllManagedObjectUrls,
      stop,
    ]
  )

  const handleNewProject = useCallback(() => {
    setNewProjectCreateError(null)
    if (isDirty) {
      setIsNewProjectConfirmOpen(true)
      return
    }

    setIsNewProjectNameModalOpen(true)
  }, [isDirty])

  const completeStartupProjectModal = useCallback(() => {
    markStartupProjectModalComplete()
    setIsStartupProjectModalComplete(true)
  }, [])

  const createAndPersistNewProject = useCallback(
    async (nextProjectName: string): Promise<boolean> => {
      if (isCreatingNewProjectRef.current) return false

      const trimmedName = nextProjectName.trim() || 'Untitled Project'
      const nextProjectId = crypto.randomUUID()
      const nextTimeline = createInitialTimeline()
      const nextMixerState = createMixerStateFromTracks(nextTimeline.tracks)
      const now = new Date().toISOString()
      const nextMetadata = createProjectMetadata({
        author: '',
        notes: '',
        genre: '',
        createdDate: now,
        lastModified: now,
        bpm: nextTimeline.bpm,
        timeSignature: nextTimeline.timeSignature,
      })

      isCreatingNewProjectRef.current = true
      setIsCreatingNewProject(true)
      setNewProjectCreateError(null)

      try {
        const saved = await saveProject(
          nextProjectId,
          trimmedName,
          nextTimeline,
          nextMixerState,
          nextMetadata
        )

        if (!saved) {
          throw new Error('Initial project save returned no saved project.')
        }

        resetProjectState(trimmedName, {
          id: nextProjectId,
          timeline: saved.timeline,
          mixerState: saved.mixerState,
          metadata: saved.metadata,
          updatedAt: saved.updatedAt,
        })
        addBrowserProjectToRecent(saved)
        const projects = await listProjects()
        setSavedProjectItems(projects ?? [])
        void deleteRecoverySnapshot(`recovery:${nextProjectId}`)
        return true
      } catch (error) {
        console.error("WaveForge couldn't create this project.", error)
        setNewProjectCreateError("WaveForge couldn't create this project. Please try again.")
        return false
      } finally {
        isCreatingNewProjectRef.current = false
        setIsCreatingNewProject(false)
      }
    },
    [
      addBrowserProjectToRecent,
      deleteRecoverySnapshot,
      listProjects,
      resetProjectState,
      saveProject,
    ]
  )

  const handleStartupCreateProject = useCallback(
    async (nextProjectName: string) => {
      const didCreate = await createAndPersistNewProject(nextProjectName)
      if (didCreate) {
        completeStartupProjectModal()
      }
    },
    [completeStartupProjectModal, createAndPersistNewProject]
  )

  const handleStartupOpenSavedProjects = useCallback(() => {
    setIsStartupSavedProjectPickerOpen(true)
    void handleOpenSavedProjects()
  }, [handleOpenSavedProjects])

  const handleStartupOpenProjectFile = useCallback(() => {
    void (async () => {
      const didOpenProject = await openProjectFromFile()
      if (didOpenProject) {
        completeStartupProjectModal()
      }
    })()
  }, [completeStartupProjectModal, openProjectFromFile])

  const handleRecoverProject = useCallback(() => {
    if (!pendingRecoveryPrompt) return

    completeStartupProjectModal()
    applyLoadedProject(
      pendingRecoveryPrompt.snapshot.project,
      pendingRecoveryPrompt.snapshot.projectId
    )
    markProjectDirtyState()
    setLastSaveSource(null)
    setPendingRecoveryPrompt(null)
    setIsRecoveryCheckComplete(true)
  }, [applyLoadedProject, completeStartupProjectModal, markProjectDirtyState, pendingRecoveryPrompt])

  const handleOpenSavedRecoveryVersion = useCallback(() => {
    if (!pendingRecoveryPrompt?.savedProject) return

    completeStartupProjectModal()
    applyLoadedProject(pendingRecoveryPrompt.savedProject, pendingRecoveryPrompt.savedProject.id)
    void deleteRecoverySnapshot(pendingRecoveryPrompt.snapshot.id)
    setPendingRecoveryPrompt(null)
    setIsRecoveryCheckComplete(true)
  }, [
    applyLoadedProject,
    completeStartupProjectModal,
    deleteRecoverySnapshot,
    pendingRecoveryPrompt,
  ])

  const handleDiscardRecovery = useCallback(() => {
    if (pendingRecoveryPrompt) {
      void deleteRecoverySnapshot(pendingRecoveryPrompt.snapshot.id)
    }
    setPendingRecoveryPrompt(null)
    setIsRecoveryCheckComplete(true)
  }, [deleteRecoverySnapshot, pendingRecoveryPrompt])

  const handleNewProjectCreate = useCallback(
    async (nextProjectName: string) => {
      await createAndPersistNewProject(nextProjectName)
    },
    [createAndPersistNewProject]
  )

  const shouldShowStartupProjectModal =
    !hasActiveProject &&
    !isStartupProjectModalComplete &&
    !isStartupSavedProjectPickerOpen &&
    isRecoveryCheckComplete &&
    !pendingRecoveryPrompt

  useEffect(() => {
    if (hasActiveProject || isStartupProjectModalComplete) {
      setIsRecoveryCheckComplete(true)
      return
    }

    let isCanceled = false

    void (async () => {
      const recoveryPrompt = await getRecoverableSnapshot()
      await cleanupRecoverySnapshots()

      if (isCanceled) return

      if (
        recoveryPrompt?.savedProject &&
        recoveryPrompt.savedProject.updatedAt >= recoveryPrompt.snapshot.updatedAt
      ) {
        void deleteRecoverySnapshot(recoveryPrompt.snapshot.id)
        setPendingRecoveryPrompt(null)
        setIsRecoveryCheckComplete(true)
        return
      }

      setPendingRecoveryPrompt(recoveryPrompt)
      setIsRecoveryCheckComplete(true)
    })()

    return () => {
      isCanceled = true
    }
  }, [
    cleanupRecoverySnapshots,
    deleteRecoverySnapshot,
    getRecoverableSnapshot,
    hasActiveProject,
    isStartupProjectModalComplete,
  ])

  useEffect(() => {
    window.addEventListener('beforeunload', clearStoredStartupProjectModalComplete)

    return () => {
      window.removeEventListener('beforeunload', clearStoredStartupProjectModalComplete)
    }
  }, [])

  useEffect(() => {
    const handleFileShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return
      if (!event.metaKey && !event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      const key = event.key.toLowerCase()

      if (key === 'z' && event.shiftKey) {
        event.preventDefault()
        handleRedo()
        return
      }

      if (key === 'z') {
        event.preventDefault()
        handleUndo()
        return
      }

      if (key === 'y') {
        event.preventDefault()
        handleRedo()
        return
      }

      if (key === 'n') {
        event.preventDefault()
        handleNewProject()
        return
      }

      if (key === 'o') {
        event.preventDefault()
        handleOpenProjectChooser()
        return
      }

      if (key === 's' && event.shiftKey) {
        event.preventDefault()
        handleSaveAs()
        return
      }

      if (key === 's') {
        event.preventDefault()
        void handleSave()
      }
    }

    window.addEventListener('keydown', handleFileShortcut)

    return () => {
      window.removeEventListener('keydown', handleFileShortcut)
    }
  }, [handleNewProject, handleOpenProjectChooser, handleRedo, handleSave, handleSaveAs, handleUndo])

  useEffect(() => {
    const handleViewShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return
      if (!event.metaKey && !event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      if (event.shiftKey && event.key.toLowerCase() === 'm') {
        event.preventDefault()
        setIsMarkerManagerOpen(true)
        return
      }

      if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        handleTimelineZoomIn()
        return
      }

      if (event.key === '-') {
        event.preventDefault()
        handleTimelineZoomOut()
        return
      }

      if (event.key === '0') {
        event.preventDefault()
        handleTimelineFitToWindow()
      }
    }

    window.addEventListener('keydown', handleViewShortcut)

    return () => {
      window.removeEventListener('keydown', handleViewShortcut)
    }
  }, [handleTimelineFitToWindow, handleTimelineZoomIn, handleTimelineZoomOut])

  useEffect(() => {
    const workspaceShortcuts: Record<string, typeof activeTab> = {
      '1': 'arrangement',
      '2': 'piano',
      '3': 'drum',
      '4': 'mixer',
    }

    const handleWorkspaceShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      const nextWorkspace = workspaceShortcuts[event.key]
      if (!nextWorkspace) return

      event.preventDefault()
      setActiveTab(nextWorkspace)
    }

    window.addEventListener('keydown', handleWorkspaceShortcut)

    return () => {
      window.removeEventListener('keydown', handleWorkspaceShortcut)
    }
  }, [])

  useEffect(() => {
    const clearShortcutOverlayTimer = () => {
      if (shortcutOverlayTimerRef.current === null) return

      window.clearTimeout(shortcutOverlayTimerRef.current)
      shortcutOverlayTimerRef.current = null
    }

    const hideShortcutOverlay = () => {
      clearShortcutOverlayTimer()
      setIsShortcutOverlayVisible(false)
    }

    const handleShortcutOverlayKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Shift' || event.repeat) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if (shortcutOverlayTimerRef.current !== null) return

      shortcutOverlayTimerRef.current = window.setTimeout(() => {
        shortcutOverlayTimerRef.current = null
        setIsShortcutOverlayVisible(true)
      }, SHORTCUT_OVERLAY_HOLD_DELAY_MS)
    }

    const handleShortcutOverlayKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        hideShortcutOverlay()
      }
    }

    const handleShortcutOverlayVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hideShortcutOverlay()
      }
    }

    window.addEventListener('keydown', handleShortcutOverlayKeyDown)
    window.addEventListener('keyup', handleShortcutOverlayKeyUp)
    window.addEventListener('blur', hideShortcutOverlay)
    document.addEventListener('visibilitychange', handleShortcutOverlayVisibilityChange)

    return () => {
      window.removeEventListener('keydown', handleShortcutOverlayKeyDown)
      window.removeEventListener('keyup', handleShortcutOverlayKeyUp)
      window.removeEventListener('blur', hideShortcutOverlay)
      document.removeEventListener('visibilitychange', handleShortcutOverlayVisibilityChange)
      clearShortcutOverlayTimer()
    }
  }, [])

  const ensureDefaultAutomationCollapseState = useCallback(() => {
    setTimeline((current) => {
      let nextTimeline = current

      for (const track of current.tracks) {
        if (isFolderTrack(track)) continue

        const panTarget: AutomationTarget = { type: 'track-pan', trackId: track.id }
        if (!findAutomationLane(nextTimeline, panTarget)) {
          nextTimeline = setAutomationLaneCollapsed(nextTimeline, panTarget, true)
        }
      }

      return nextTimeline
    })
  }, [])

  const toggleAutomationVisibility = useCallback(() => {
    setIsAutomationVisible((current) => {
      if (!current) {
        ensureDefaultAutomationCollapseState()
      }
      return !current
    })
  }, [ensureDefaultAutomationCollapseState])

  useEffect(() => {
    const handleAutomationShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if (event.key.toLowerCase() !== 'a') return

      event.preventDefault()
      setActiveTab('arrangement')
      toggleAutomationVisibility()
    }

    window.addEventListener('keydown', handleAutomationShortcut)

    return () => {
      window.removeEventListener('keydown', handleAutomationShortcut)
    }
  }, [toggleAutomationVisibility])

  useEffect(() => {
    const handleHelpShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if (event.key !== '?' && !(event.key === '/' && event.shiftKey)) return

      event.preventDefault()
      setIsShortcutCheatSheetOpen(true)
    }

    window.addEventListener('keydown', handleHelpShortcut)

    return () => {
      window.removeEventListener('keydown', handleHelpShortcut)
    }
  }, [])

  const cancelNewProject = useCallback(() => {
    setIsNewProjectConfirmOpen(false)
    setNewProjectCreateError(null)
  }, [])

  const confirmNewProject = useCallback(() => {
    setIsNewProjectConfirmOpen(false)
    setNewProjectCreateError(null)
    setIsNewProjectNameModalOpen(true)
  }, [])

  const handleExport = useCallback(async () => {
    if (!timelineHasPlayableContent(timeline)) {
      setPlaybackMessage(EMPTY_PLAYBACK_MESSAGE)
      return
    }

    setPlaybackMessage(null)
    const renderJobId = createRenderJob('wav-export', `Export ${projectName || 'Project'} WAV`)
    renderCancelersRef.current.set(renderJobId, cancelExport)

    try {
      const blobMap = await collectAudioBlobsForTimeline(timeline, { loadAudioAssetBlob })
      const didExport = await exportWAV(
        timeline,
        blobMap,
        getProjectWavFilename(projectName),
        mixerState,
        undefined,
        (progress) => updateRenderJobProgress(renderJobId, progress)
      )

      if (didExport) {
        completeRenderJob(renderJobId)
      } else if (cancelledRenderJobIdsRef.current.has(renderJobId)) {
        cancelRenderJob(renderJobId)
      } else {
        failRenderJob(renderJobId, 'WAV export did not complete.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'WAV export failed'
      failRenderJob(renderJobId, message)
      logError('[App] WAV export failed', error)
    }
  }, [
    cancelExport,
    cancelRenderJob,
    completeRenderJob,
    createRenderJob,
    exportWAV,
    failRenderJob,
    loadAudioAssetBlob,
    mixerState,
    projectName,
    timeline,
    updateRenderJobProgress,
  ])

  const handleBounceTimeSelection = useCallback(async () => {
    if (!activeTimeSelection) return

    setPlaybackMessage(null)
    const renderJobId = createRenderJob('bounce', `Bounce selection`)
    renderCancelersRef.current.set(renderJobId, cancelExport)

    try {
      const blobMap = await collectAudioBlobsForTimeline(timeline, { loadAudioAssetBlob })
      const beatsPerSecond = timeline.bpm / 60
      const startTime = activeTimeSelection.startBeat / beatsPerSecond
      const duration =
        (activeTimeSelection.endBeat - activeTimeSelection.startBeat) / beatsPerSecond
      const filename = getProjectWavFilename(`${projectName}-selection`)

      const didExport = await exportWAV(
        timeline,
        blobMap,
        filename,
        mixerState,
        { startTime, duration },
        (progress) => updateRenderJobProgress(renderJobId, progress)
      )

      if (didExport) {
        completeRenderJob(renderJobId)
      } else if (cancelledRenderJobIdsRef.current.has(renderJobId)) {
        cancelRenderJob(renderJobId)
      } else {
        failRenderJob(renderJobId, 'Bounce export did not complete.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bounce export failed'
      failRenderJob(renderJobId, message)
      logError('[App] bounce export failed', error)
    }
  }, [
    activeTimeSelection,
    cancelExport,
    cancelRenderJob,
    collectAudioBlobsForTimeline,
    completeRenderJob,
    createRenderJob,
    exportWAV,
    failRenderJob,
    loadAudioAssetBlob,
    mixerState,
    projectName,
    timeline,
    updateRenderJobProgress,
  ])

  const collectTimelineAudioBlobs = useCallback(
    async (sourceTimeline: TimelineState, requirePlayableAudio = false) =>
      collectAudioBlobsForTimeline(sourceTimeline, {
        loadAudioAssetBlob,
        requirePlayableAudio,
      }),
    [loadAudioAssetBlob]
  )

  const handleExportStems = useCallback(async () => {
    if (!timelineHasPlayableContent(timeline)) {
      setPlaybackMessage(EMPTY_PLAYBACK_MESSAGE)
      return
    }

    setPlaybackMessage(null)
    const renderJobId = createRenderJob('stem-export', `Export ${projectName || 'Project'} stems`)
    renderCancelersRef.current.set(renderJobId, cancelExport)

    try {
      const audioBlobs = await collectTimelineAudioBlobs(timeline)
      const didExport = await exportStems(
        timeline,
        audioBlobs,
        projectName,
        mixerState,
        (progress) => updateRenderJobProgress(renderJobId, progress)
      )

      if (didExport) {
        completeRenderJob(renderJobId)
      } else if (cancelledRenderJobIdsRef.current.has(renderJobId)) {
        cancelRenderJob(renderJobId)
      } else {
        failRenderJob(renderJobId, 'Stem export did not complete.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Stem export failed'
      failRenderJob(renderJobId, message)
      logError('[App] stem export failed', error)
    }
  }, [
    cancelExport,
    cancelRenderJob,
    collectTimelineAudioBlobs,
    completeRenderJob,
    createRenderJob,
    exportStems,
    failRenderJob,
    mixerState,
    projectName,
    timeline,
    updateRenderJobProgress,
  ])

  const refreshAssetManagerItems = useCallback(async () => {
    setIsAssetManagerLoading(true)

    try {
      const records = projectId ? await listProjectAudioAssets(projectId) : []
      setAssetManagerItems(createProjectAssetManagerItems(timeline, records))
    } finally {
      setIsAssetManagerLoading(false)
    }
  }, [listProjectAudioAssets, projectId, timeline])

  const handleShowAssetManager = useCallback(() => {
    setIsAssetManagerOpen(true)
    void refreshAssetManagerItems()
  }, [refreshAssetManagerItems])

  const handleRemoveUnusedAssets = useCallback(async () => {
    const records = projectId ? await listProjectAudioAssets(projectId) : []
    const unusedAssetIds = getUnusedProjectAssetIds(timeline, records)

    if (unusedAssetIds.length > 0) {
      await deleteAudioAssets(unusedAssetIds)
    }

    revokeUnusedObjectUrls(timeline)

    const nextRecords = projectId ? await listProjectAudioAssets(projectId) : []
    setAssetManagerItems(createProjectAssetManagerItems(timeline, nextRecords))
    setPlaybackMessage(
      unusedAssetIds.length > 0
        ? `Removed ${unusedAssetIds.length} unused asset${unusedAssetIds.length === 1 ? '' : 's'}.`
        : 'No unused saved assets to remove.'
    )
  }, [deleteAudioAssets, listProjectAudioAssets, projectId, revokeUnusedObjectUrls, timeline])

  const handleRelinkMissingAsset = useCallback(
    (asset: ProjectAssetManagerItem) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = AUDIO_IMPORT_ACCEPT
      input.onchange = async () => {
        const file = input.files?.[0]
        if (!file) return

        try {
          const { duration, waveformData } = await decodeAudioPreviewData(file)
          if (!Number.isFinite(duration) || duration <= 0) {
            throw new Error('Relinked asset has no playable duration.')
          }

          const runtimeUrl = createManagedObjectUrl(file)
          const nextTimeline = relinkProjectAudioAsset({
            timeline,
            assetId: asset.id,
            fileName: file.name,
            runtimeUrl,
            duration,
            waveformData,
          })

          if (nextTimeline === timeline) {
            setPlaybackMessage('Asset reference was not found in the current project.')
            URL.revokeObjectURL(runtimeUrl)
            objectUrlRegistryRef.current.delete(runtimeUrl)
            return
          }

          recordUndoSnapshot()
          markProjectDirty()
          setTimeline(nextTimeline)
          setAssetManagerItems((current) =>
            current.map((item) =>
              item.id === asset.id
                ? {
                    ...item,
                    name: item.kind === 'sample' ? file.name.trim() || item.name : item.name,
                    size: file.size,
                    duration,
                    status: 'used',
                    runtimeUrl,
                  }
                : item
            )
          )
          setPlaybackMessage(`Relinked ${asset.name}.`)
        } catch (error) {
          logError('[App] asset relink failed', error)
          setPlaybackMessage(AUDIO_IMPORT_ERROR_MESSAGE)
        }
      }
      input.click()
    },
    [createManagedObjectUrl, markProjectDirty, recordUndoSnapshot, timeline]
  )

  useEffect(() => {
    if (!isAssetManagerOpen) return
    void refreshAssetManagerItems()
  }, [isAssetManagerOpen, refreshAssetManagerItems])

  const renderTrackToAudio = useCallback(
    async (
      trackId: string,
      options: {
        jobId?: string
        onCancelReady?: (cancel: () => void) => void
      } = {}
    ): Promise<{
      audioBufferId: string
      waveformData: number[]
      durationSeconds: number
    } | null> => {
      const track = timeline.tracks.find((item) => item.id === trackId)
      if (!track) return null

      const renderTimeline = createTrackRenderTimeline(timeline, trackId)
      const audioBlobs = await collectTimelineAudioBlobs(renderTimeline, true)
      const renderer = new RenderWorkerClient()
      options.onCancelReady?.(() => renderer.cancel())
      const duration = getTrackRenderDurationSeconds(timeline, track)
      const durationWithTail = duration + getOfflineRenderTailSeconds(mixerState)
      try {
        const result = await renderer.render(
          renderTimeline,
          audioBlobs,
          {
            sampleRate: 44100,
            startTime: 0,
            duration,
            mixerState,
          },
          options.jobId
            ? (progress) => updateRenderJobProgress(options.jobId!, progress)
            : undefined
        )
        const audioBufferId = createManagedObjectUrl(result.blob)
        const waveformData = await extractWaveformData(result.blob).catch(() => [])

        return { audioBufferId, waveformData, durationSeconds: durationWithTail }
      } finally {
        renderer.dispose()
      }
    },
    [
      collectTimelineAudioBlobs,
      createManagedObjectUrl,
      mixerState,
      timeline,
      updateRenderJobProgress,
    ]
  )

  const finishRecording = useCallback(async () => {
    finalizeMidiRecording()
    const session = await stopRecording()
    if (!session?.audioBlob || session.duration <= 0) {
      removeRecordingPreviewClips()
      setRecordingTargetTrackIds([])
      return
    }

    const waveformData = await extractWaveformData(session.audioBlob).catch((error) => {
      logError('[App] waveform extraction failed', error)
      return []
    })

    debug('[App] recording stopped', {
      duration: session.duration,
      blobSize: session.audioBlob.size,
      waveformSamples: waveformData.length,
    })
    const audioAssetId = crypto.randomUUID()
    const audioBufferId = createManagedObjectUrl(session.audioBlob)
    const startPos = secondsToTimePosition(
      recordStartSecondsRef.current,
      bpmRef.current,
      timeline.timeSignature
    )
    const durationPos = secondsToTimePosition(
      session.duration,
      bpmRef.current,
      timeline.timeSignature
    )
    const previewClipIds = recordingPreviewClipIdsRef.current
    markProjectDirty()
    setTimeline((prev) => {
      const targetTrackIds = recordingTargetTrackIds.filter((id) =>
        prev.tracks.some((track) => track.id === id)
      )

      const tracks = prev.tracks.map((t) => {
        const clipsWithoutPreview = t.clips.filter((clip) => !previewClipIds.includes(clip.id))

        return targetTrackIds.includes(t.id)
          ? {
              ...t,
              clips: [
                ...clipsWithoutPreview,
                {
                  ...createClip(
                    crypto.randomUUID(),
                    'Recording',
                    startPos,
                    durationPos,
                    '#ffadad',
                    audioBufferId,
                    waveformData
                  ),
                  audioAssetId,
                },
              ],
            }
          : { ...t, clips: clipsWithoutPreview }
      })
      return { ...prev, tracks }
    })
    recordingPreviewClipIdsRef.current = []
    setRecordingTargetTrackIds([])
  }, [
    createManagedObjectUrl,
    finalizeMidiRecording,
    markProjectDirty,
    recordingTargetTrackIds,
    removeRecordingPreviewClips,
    stopRecording,
    timeline.timeSignature,
  ])

  const handleRecord = useCallback(async () => {
    if (recordingState === 'recording' || isMidiRecording) {
      return
    }

    if (recordingState === 'countdown' || midiCountdownValue !== null) {
      cancelRecording()
      clearCountInMetronome()
      clearMidiCountdown()
      setRecordingTargetTrackIds([])
      return
    }

    if (recordingState === 'requesting-permission' || recordingState === 'stopping') {
      return
    }

    const targetTrackIds = resolveRecordingTargetTrackIds()
    if (targetTrackIds.length === 0) {
      setRecordingError('No track armed for recording. Click R on a track to arm it.')
      return
    }

    if (timeline.loopEnabled) {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        loopEnabled: false,
      }))
    }

    const targetTracks = timeline.tracks.filter((track) => targetTrackIds.includes(track.id))
    const hasAudioTargets = targetTracks.some((track) => track.type !== 'midi')
    const midiTargetTrack = targetTracks.find((track) => track.type === 'midi') ?? null
    setRecordingTargetTrackIds(targetTrackIds)
    setRecordingError(null)
    if (!hasAudioTargets && midiTargetTrack) {
      startMidiCountdown(midiTargetTrack.id)
      return
    }

    await ensureAudioReady('record')
    debug('[App] recording requested', {
      targetTracks: targetTracks.map((track) => track.name),
    })
    const countInPlan = getRecordingCountdownPlan()
    const success = await startRecording({
      countdownTicks: countInPlan.ticks,
      countdownIntervalMs: countInPlan.intervalMs,
      onCountdownStart: () => scheduleCountInMetronome(countInPlan.clicks),
    })
    if (!success) {
      setRecordingTargetTrackIds([])
      setRecordingError('Microphone access denied. Please allow microphone access and try again.')
    }
  }, [
    cancelRecording,
    clearCountInMetronome,
    clearMidiCountdown,
    ensureAudioReady,
    getRecordingCountdownPlan,
    isMidiRecording,
    midiCountdownValue,
    recordingState,
    resolveRecordingTargetTrackIds,
    markProjectDirty,
    recordUndoSnapshot,
    scheduleCountInMetronome,
    startMidiCountdown,
    startRecording,
    timeline.tracks,
    timeline.loopEnabled,
  ])

  const handlePlay = useCallback(
    async (playStartSeconds = currentTimeRef.current) => {
      if (!timelineHasPlayableContent(timeline)) {
        setPlaybackMessage(EMPTY_PLAYBACK_MESSAGE)
        return
      }

      transportPlayStartSecondsRef.current = Math.max(0, playStartSeconds)
      setPlaybackMessage(null)

      debug('[App] playback start requested', {
        trackCount: timeline.tracks.length,
        totalClips: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
      })
      await play()
    },
    [play, timeline]
  )

  const returnTimelineToStart = useCallback(() => {
    rewind()
    setPlayheadFollowResetKey((key) => key + 1)
    setTimeline((prev) => ({
      ...prev,
      currentTime: secondsToTimePosition(0, prev.bpm, prev.timeSignature),
    }))
  }, [rewind])

  const handleStop = useCallback(() => {
    setPlaybackMessage(null)

    let handledRecording = false

    if (recordingState === 'recording') {
      void finishRecording()
      handledRecording = true
    }

    if (isMidiRecording) {
      finalizeMidiRecording()
      setRecordingTargetTrackIds([])
      returnTimelineToStart()
      handledRecording = true
    }

    if (recordingState === 'countdown' || midiCountdownValue !== null) {
      cancelRecording()
      clearCountInMetronome()
      clearMidiCountdown()
      setRecordingTargetTrackIds([])
      handledRecording = true
    }

    if (isPlaying || !handledRecording) {
      stop()
    }
  }, [
    cancelRecording,
    clearCountInMetronome,
    clearMidiCountdown,
    finalizeMidiRecording,
    finishRecording,
    isMidiRecording,
    isPlaying,
    midiCountdownValue,
    recordingState,
    returnTimelineToStart,
    stop,
  ])

  const handleRewind = useCallback(() => {
    setPlaybackMessage(null)
    returnTimelineToStart()
  }, [returnTimelineToStart])

  const handleSeek = useCallback(
    (beat: number) => {
      const safeBeat = Number.isFinite(beat) ? Math.max(0, beat) : 0
      const seconds = (safeBeat / timeline.bpm) * 60

      debug('[App] seeking to beat', { beat: safeBeat, seconds })
      setTimeline((prev) => ({
        ...prev,
        currentTime: secondsToTimePosition(seconds, timeline.bpm, timeline.timeSignature),
      }))
      seekToSeconds(seconds)
    },
    [timeline.bpm, timeline.timeSignature, setTimeline, seekToSeconds]
  )

  const handleTransportGoToStart = useCallback(() => {
    setPlaybackMessage(null)
    handleSeek(0)
  }, [handleSeek])

  const handleTransportGoToEnd = useCallback(() => {
    setPlaybackMessage(null)
    const projectEndSeconds = getTimelineEndSeconds(timeline)
    handleSeek(projectEndSeconds * (timeline.bpm / 60))
  }, [handleSeek, timeline])

  const handlePlayFromSelection = useCallback(() => {
    const selectionStartBeat = activeTimeSelection?.startBeat

    if (selectionStartBeat !== undefined) {
      const selectionStartSeconds = (selectionStartBeat / timeline.bpm) * 60
      handleSeek(selectionStartBeat)
      void handlePlay(selectionStartSeconds)
      return
    }

    void handlePlay()
  }, [activeTimeSelection, handlePlay, handleSeek, timeline.bpm])

  const handleStopAndReturnToPlayStart = useCallback(() => {
    setPlaybackMessage(null)
    stop()
    handleSeek(transportPlayStartSecondsRef.current * (timeline.bpm / 60))
  }, [handleSeek, stop, timeline.bpm])

  const jumpToAdjacentMarker = useCallback(
    (direction: -1 | 1) => {
      const markers = [...(timeline.markers ?? [])]
        .map((marker) => ({
          marker,
          beat: markerPositionToBeats(marker, timeline.timeSignature),
        }))
        .filter(({ beat }) => Number.isFinite(beat))
        .sort((first, second) => first.beat - second.beat)

      if (markers.length === 0) return

      const playheadBeat = isPlaying
        ? currentTime * (timeline.bpm / 60)
        : timePositionToBeats(timeline.currentTime, timeline.timeSignature)
      const threshold = 0.001
      const target =
        direction > 0
          ? markers.find(({ beat }) => beat > playheadBeat + threshold)
          : [...markers].reverse().find(({ beat }) => beat < playheadBeat - threshold)

      if (!target) return

      handleSeek(target.beat)
    },
    [currentTime, handleSeek, isPlaying, timeline]
  )

  useEffect(() => {
    const handleMarkerShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      const key = event.key.toLowerCase()

      if (key === 'm') {
        event.preventDefault()
        issueTimelineMarkerCommand(event.shiftKey ? 'rename-marker' : 'add-marker')
        return
      }

      if (activeTab !== 'arrangement' || event.shiftKey) return

      if (key === ']') {
        event.preventDefault()
        jumpToAdjacentMarker(1)
        return
      }

      if (key === '[') {
        event.preventDefault()
        jumpToAdjacentMarker(-1)
      }
    }

    window.addEventListener('keydown', handleMarkerShortcut)

    return () => {
      window.removeEventListener('keydown', handleMarkerShortcut)
    }
  }, [activeTab, issueTimelineMarkerCommand, jumpToAdjacentMarker])

  const handleBpmChange = useCallback(
    (nextBpm: number) => {
      const safeBpm = Math.max(20, Math.min(300, nextBpm))
      setTransportBpm(safeBpm)
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((prev) => ({
        ...prev,
        bpm: safeBpm,
      }))
    },
    [markProjectDirty, recordUndoSnapshot, setTransportBpm]
  )

  const applyTimeSignatureChange = useCallback(
    (
      nextTimeSignature: TimelineState['timeSignature'],
      mode: TimeSignatureChangeMode = 'preserve-musical'
    ) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((prev) => applyTimeSignatureChangeToTimeline(prev, nextTimeSignature, mode))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleTimeSignatureChange = useCallback(
    (nextTimeSignature: [number, number]) => {
      const sanitizedTimeSignature = setTimeSignature(timeline, nextTimeSignature).timeSignature
      if (
        sanitizedTimeSignature[0] === timeline.timeSignature[0] &&
        sanitizedTimeSignature[1] === timeline.timeSignature[1]
      ) {
        return
      }

      if (!timelineNeedsTimeSignatureConfirmation(timeline)) {
        applyTimeSignatureChange(sanitizedTimeSignature)
        return
      }

      setPendingTimeSignatureChange({ nextTimeSignature: sanitizedTimeSignature })
    },
    [applyTimeSignatureChange, timeline]
  )

  const confirmProjectSettings = useCallback(() => {
    const nextProjectName = projectSettingsDraft.projectName.trim() || 'Untitled Project'
    const nextBpm = Number.parseFloat(projectSettingsDraft.bpm)
    if (!Number.isFinite(nextBpm) || nextBpm < MIN_PROJECT_BPM || nextBpm > MAX_PROJECT_BPM) {
      setProjectSettingsError(`BPM must be between ${MIN_PROJECT_BPM} and ${MAX_PROJECT_BPM}`)
      return
    }

    const nextNumerator = Number.parseInt(projectSettingsDraft.numerator, 10)
    if (!Number.isInteger(nextNumerator) || nextNumerator < 1 || nextNumerator > 32) {
      setProjectSettingsError('Time signature numerator must be between 1 and 32')
      return
    }

    const nextDenominator = Number.parseInt(projectSettingsDraft.denominator, 10)
    if (
      !TIME_SIGNATURE_DENOMINATORS.includes(
        nextDenominator as (typeof TIME_SIGNATURE_DENOMINATORS)[number]
      )
    ) {
      setProjectSettingsError('Time signature denominator must be 2, 4, 8, or 16')
      return
    }

    if (nextProjectName !== projectName) {
      handleProjectNameChange(nextProjectName)
    }

    if (nextBpm !== timeline.bpm) {
      handleBpmChange(nextBpm)
    }

    if (projectSettingsDraft.countInMode !== countInMode) {
      setCountInMode(projectSettingsDraft.countInMode)
    }

    if (projectSettingsDraft.metronomeEnabled !== isMetronomeEnabled) {
      setIsMetronomeEnabled(projectSettingsDraft.metronomeEnabled)
    }

    if (projectSettingsDraft.autoSaveIntervalSeconds !== autoSaveIntervalSeconds) {
      setAutoSaveIntervalSeconds(projectSettingsDraft.autoSaveIntervalSeconds)
    }

    const nextTimeSignature: TimelineState['timeSignature'] = [nextNumerator, nextDenominator]
    if (
      nextTimeSignature[0] !== timeline.timeSignature[0] ||
      nextTimeSignature[1] !== timeline.timeSignature[1]
    ) {
      handleTimeSignatureChange(nextTimeSignature)
    }

    const nextMetadata = createProjectMetadata({
      ...projectMetadata,
      author: projectSettingsDraft.author.trim(),
      notes: projectSettingsDraft.notes.trim(),
      genre: projectSettingsDraft.genre.trim(),
      createdDate: projectMetadata.createdDate ?? new Date().toISOString(),
      lastModified: projectMetadata.lastModified ?? new Date().toISOString(),
      bpm: nextBpm,
      timeSignature: nextTimeSignature,
    })
    const didMetadataChange = JSON.stringify(projectMetadata) !== JSON.stringify(nextMetadata)
    if (didMetadataChange) {
      setProjectMetadata(nextMetadata)
      markProjectDirty()
    }

    setIsProjectSettingsOpen(false)
    setProjectSettingsError(null)
  }, [
    countInMode,
    autoSaveIntervalSeconds,
    handleBpmChange,
    handleProjectNameChange,
    handleTimeSignatureChange,
    isMetronomeEnabled,
    markProjectDirty,
    projectMetadata,
    projectName,
    projectSettingsDraft,
    timeline.bpm,
    timeline.timeSignature,
  ])

  const cancelTimeSignatureChange = useCallback(() => {
    setPendingTimeSignatureChange(null)
    setTimeSignatureControlResetKey((key) => key + 1)
  }, [])

  const confirmTimeSignatureChange = useCallback(
    (mode: TimeSignatureChangeMode) => {
      if (!pendingTimeSignatureChange) return

      applyTimeSignatureChange(pendingTimeSignatureChange.nextTimeSignature, mode)
      setPendingTimeSignatureChange(null)
    },
    [applyTimeSignatureChange, pendingTimeSignatureChange]
  )

  const handleLoopToggle = useCallback(() => {
    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      loopEnabled: !current.loopEnabled,
    }))
  }, [markProjectDirty, recordUndoSnapshot])

  const handleClipLoopToggle = useCallback(
    (clipId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => ({
          ...track,
          clips: track.clips.map((clip) =>
            clip.id === clipId ? toggleClipLoop(clip, current.timeSignature) : clip
          ),
        })),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleLoopRegionChange = useCallback(
    (loopStart: TimelineState['loopStart'], loopEnd: TimelineState['loopEnd']) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        loopStart,
        loopEnd,
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  useTransportShortcuts({
    isPlaying,
    recordingState: effectiveRecordingState,
    onPause: pause,
    onStopRecording: handleStop,
    onPlay: () => {
      void handlePlay()
    },
    onPlayFromSelection: handlePlayFromSelection,
    onGoToStart: handleTransportGoToStart,
    onGoToEnd: handleTransportGoToEnd,
    onStopAndReturnToPlayStart: handleStopAndReturnToPlayStart,
  })

  const handleTimelineChange = useCallback(
    (nextTimeline: TimelineState) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline(nextTimeline)
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleTimeSelectionChange = useCallback((nextTimeline: TimelineState) => {
    setTimeline(nextTimeline)
  }, [])

  const handleLoopFromTimeSelection = useCallback(() => {
    if (!activeTimeSelection) return

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => setLoopFromTimeSelection(current))
    setPlaybackMessage(null)
  }, [activeTimeSelection, markProjectDirty, recordUndoSnapshot])

  const handleDuplicateTimeSelection = useCallback(() => {
    if (!activeTimeSelection) return

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => duplicateTimeSelectionInTimeline(current))
    setPlaybackMessage(null)
  }, [activeTimeSelection, markProjectDirty, recordUndoSnapshot])

  const handleDeleteTimeSelection = useCallback(() => {
    if (!activeTimeSelection) return

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => deleteTimeSelectionInTimeline(current))
    selectClip(null)
    setPlaybackMessage(null)
  }, [activeTimeSelection, markProjectDirty, recordUndoSnapshot, selectClip])

  const handleAutomationEditStart = useCallback(() => {
    if (automationEditInProgressRef.current) return

    automationEditInProgressRef.current = true
    recordUndoSnapshot()
    markProjectDirty()
  }, [markProjectDirty, recordUndoSnapshot])

  const handleAutomationChange = useCallback(
    (nextTimeline: TimelineState) => {
      if (!automationEditInProgressRef.current) {
        recordUndoSnapshot()
        markProjectDirty()
      }
      setTimeline(nextTimeline)
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAutomationEditEnd = useCallback(() => {
    automationEditInProgressRef.current = false
  }, [])

  const handleAutomationLaneCollapseToggle = useCallback(
    (target: AutomationTarget) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => {
        const trackId = 'trackId' in target ? target.trackId : undefined
        if (!trackId) {
          return setAutomationLaneCollapsed(
            current,
            target,
            !(findAutomationLane(current, target)?.collapsed ?? false)
          )
        }

        const track = current.tracks.find((item) => item.id === trackId)
        if (!track) return current

        const laneTargets = getAutomationTargetsForTrack(
          track,
          dedupeAutomationTargets([
            ...(automationLaneTargetsByTrack[trackId] ?? []),
            ...(track.automationLanes ?? []).map((lane) => lane.target),
          ])
        )
        const targetIndex = Math.max(
          0,
          laneTargets.findIndex(
            (item) => getAutomationTargetKey(item) === getAutomationTargetKey(target)
          )
        )
        const isCompact = findAutomationLane(current, target)?.collapsed ?? targetIndex > 0
        const nextCollapsed = !isCompact

        if (nextCollapsed) {
          return setAutomationLaneCollapsed(current, target, true)
        }

        return laneTargets.reduce(
          (nextTimeline, item) =>
            setAutomationLaneCollapsed(
              nextTimeline,
              item,
              getAutomationTargetKey(item) !== getAutomationTargetKey(target)
            ),
          current
        )
      })
    },
    [automationLaneTargetsByTrack, markProjectDirty, recordUndoSnapshot]
  )

  const handleAutomationTargetAdd = useCallback(
    (target: AutomationTarget) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => updateAutomationLane(current, target, (lane) => lane))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleMute = useCallback(
    (trackId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId
            ? { ...track, muted: !track.muted, solo: !track.muted ? false : track.solo }
            : track
        ),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleSolo = useCallback(
    (trackId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId
            ? { ...track, solo: !track.solo, muted: !track.solo ? false : track.muted }
            : track
        ),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleFolderCollapse = useCallback(
    (trackId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId && isFolderTrack(track)
            ? { ...track, folderCollapsed: !track.folderCollapsed }
            : track
        ),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleArm = useCallback(
    (trackId: string) => {
      if (timeline.tracks.some((track) => track.id === trackId && isFolderTrack(track))) return
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => toggleTrackArmInTimeline(current, trackId))
    },
    [markProjectDirty, recordUndoSnapshot, timeline.tracks]
  )

  useEffect(() => {
    const handleRecordingShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if (event.key.toLowerCase() !== 'r') return

      event.preventDefault()

      if (event.shiftKey) {
        void handleRecord()
        return
      }

      if (!selectedTrackId) return
      handleToggleArm(selectedTrackId)
    }

    window.addEventListener('keydown', handleRecordingShortcut)

    return () => {
      window.removeEventListener('keydown', handleRecordingShortcut)
    }
  }, [handleRecord, handleToggleArm, selectedTrackId])

  const applyInstrumentChange = useCallback(
    (
      trackId: string,
      patch: Partial<TrackInstrumentSettings> & { instrumentId?: InstrumentId }
    ) => {
      const { instrumentId, ...instrumentPatch } = patch
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId
            ? {
                ...track,
                instrument: {
                  ...createDefaultInstrumentSettings(),
                  ...(track.instrument ?? {}),
                  ...instrumentPatch,
                },
                instrumentId:
                  instrumentId ??
                  (instrumentPatch.kind
                    ? getInstrumentIdFromKind(instrumentPatch.kind)
                    : track.instrumentId),
              }
            : track
        ),
      }))

      if (instrumentId) {
        setPendingInstrumentAuditionTrackId(trackId)
      }
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  useEffect(() => {
    if (!pendingInstrumentAuditionTrackId) return

    const track = timeline.tracks.find(
      (candidate) => candidate.id === pendingInstrumentAuditionTrackId
    )
    setPendingInstrumentAuditionTrackId(null)

    if (!track || track.type !== 'midi') return
    playInstrumentAuditionPhrase(pendingInstrumentAuditionTrackId)
  }, [pendingInstrumentAuditionTrackId, playInstrumentAuditionPhrase, timeline.tracks])

  const handleInstrumentChange = useCallback(
    (
      trackId: string,
      patch: Partial<TrackInstrumentSettings> & { instrumentId?: InstrumentId }
    ) => {
      const track = timeline.tracks.find((candidate) => candidate.id === trackId)

      if (shouldConfirmSwitchingAwayFromDrumKit(track, patch.kind)) {
        setPendingInstrumentChange({ trackId, patch })
        return
      }

      applyInstrumentChange(trackId, patch)
    },
    [applyInstrumentChange, timeline.tracks]
  )

  const cancelPendingInstrumentChange = useCallback(() => {
    setPendingInstrumentChange(null)
  }, [])

  const confirmPendingInstrumentChange = useCallback(() => {
    if (!pendingInstrumentChange) return

    applyInstrumentChange(pendingInstrumentChange.trackId, pendingInstrumentChange.patch)
    setPendingInstrumentChange(null)
  }, [applyInstrumentChange, pendingInstrumentChange])

  const handleUpdateMidiNotes = useCallback(
    (notes: MidiNote[]) => {
      if (!selectedClipId) return

      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => ({
          ...track,
          clips: track.clips.map((clip) =>
            clip.id === selectedClipId && clip.type === 'midi' ? { ...clip, notes } : clip
          ),
        })),
      }))
    },
    [markProjectDirty, selectedClipId]
  )

  const handleBeginMidiEdit = useCallback(() => {
    if (!selectedClipId) return
    recordUndoSnapshot()
  }, [recordUndoSnapshot, selectedClipId])

  const handleAuditionMidiNote = useCallback(
    (pitch: number, velocity: number) => {
      if (!selectedClipTrack || selectedClipTrack.type !== 'midi') return
      void auditionMidiNote(selectedClipTrack.id, pitch, velocity)
    },
    [auditionMidiNote, selectedClipTrack]
  )

  const handleClipMetadataChange = useCallback(
    (patch: Partial<Clip>) => {
      if (!selectedClipId) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => {
          const clip = track.clips.find((item) => item.id === selectedClipId)
          if (!clip) return track

          const updatedClip = { ...clip, ...patch }
          if (updatedClip.type !== 'midi') {
            return {
              ...track,
              clips: track.clips.map((item) => (item.id === selectedClipId ? updatedClip : item)),
            }
          }

          return resolveMidiClipOverlap(
            { ...track, clips: track.clips.filter((item) => item.id !== selectedClipId) },
            updatedClip,
            current.timeSignature
          )
        }),
      }))
    },
    [markProjectDirty, recordUndoSnapshot, selectedClipId]
  )

  const handleTimelineClipChange = useCallback(
    (clipId: string, patch: Partial<Clip>) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => ({
          ...track,
          clips: track.clips.map((clip) =>
            clip.id === clipId
              ? {
                  ...clip,
                  ...patch,
                }
              : clip
          ),
        })),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleOpenSelectedClipInEditor = useCallback(
    (destination: ClipEditorDestination) => {
      if (!selectedClip || selectedClip.type !== 'midi') return
      setActiveTab(destination.id)
    },
    [selectedClip]
  )

  const handleCreateMidiClip = useCallback(() => {
    const targetTrack =
      selectedTrack?.type === 'midi'
        ? selectedTrack
        : selectedTrack
          ? null
          : (timeline.tracks.find((track) => track.isArmed && track.type === 'midi') ??
            timeline.tracks.find((track) => track.type === 'midi'))

    if (!targetTrack) {
      setPlaybackMessage(
        selectedTrack
          ? 'Selected track is an audio track. Use Track > Convert to MIDI Track, or add/select a MIDI track.'
          : 'Select or arm a MIDI track before creating a MIDI clip.'
      )
      return
    }

    const clipId = crypto.randomUUID()
    const startTime = secondsToTimePosition(currentTime, bpm, timeline.timeSignature)
    const fourBarDuration = beatsToTimePosition(
      timePositionToBeats({ bars: 5, beats: 0, sixteenths: 0 }, timeline.timeSignature),
      timeline.timeSignature
    )
    const midiClip = createMidiClip(clipId, 'MIDI Clip', startTime, fourBarDuration, '#dbb8ff', [])

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) =>
        track.id === targetTrack.id
          ? resolveMidiClipOverlap(track, midiClip, current.timeSignature)
          : track
      ),
    }))
    selectClip(clipId)
    setPlaybackMessage(null)
  }, [
    bpm,
    currentTime,
    markProjectDirty,
    recordUndoSnapshot,
    selectClip,
    selectedTrack,
    timeline.timeSignature,
    timeline.tracks,
  ])

  const prepareAudioImport = useCallback(
    async (
      files: File[],
      drop?: {
        trackId: string | null
        beat: number
      }
    ) => {
      const audioFiles = files.filter(isSupportedAudioImportFile)
      if (audioFiles.length === 0) return

      setPlaybackMessage(null)
      setPendingAudioImport(null)
      setAudioImportProgress(`Importing audio 0/${audioFiles.length}`)

      try {
        const items: AudioImportPreviewItem[] = []

        for (let index = 0; index < audioFiles.length; index += 1) {
          const file = audioFiles[index]
          setAudioImportProgress(`Importing audio ${index + 1}/${audioFiles.length}`)
          const { duration, waveformData } = await decodeAudioPreviewData(file)

          if (!Number.isFinite(duration) || duration <= 0) {
            throw new Error('Imported audio has no playable duration.')
          }

          items.push({
            id: crypto.randomUUID(),
            file,
            filename: file.name.trim() || `Imported Audio ${index + 1}`,
            duration,
            waveformData,
          })
        }

        setPendingAudioImport({
          items,
          targetTrackId: drop?.trackId ?? null,
          startBeat:
            drop && Number.isFinite(drop.beat)
              ? Math.max(0, drop.beat)
              : timePositionToBeats(
                  secondsToTimePosition(currentTime, bpm, timeline.timeSignature),
                  timeline.timeSignature
                ),
        })
        setAudioImportProgress(null)
      } catch (error) {
        logError('[App] audio import failed', error)
        setPendingAudioImport(null)
        setAudioImportProgress(null)
        setPlaybackMessage(AUDIO_IMPORT_ERROR_MESSAGE)
      }
    },
    [bpm, currentTime, timeline.timeSignature]
  )

  const cancelAudioImportPreview = useCallback(() => {
    setPendingAudioImport(null)
    setAudioImportProgress(null)
  }, [])

  const confirmAudioImportPreview = useCallback(() => {
    if (!pendingAudioImport) return

    const selectedAudioTrack =
      selectedTrack && (selectedTrack.type ?? 'audio') === 'audio' ? selectedTrack : null
    const dropTargetTrack = pendingAudioImport.targetTrackId
      ? timeline.tracks.find(
          (track) =>
            track.id === pendingAudioImport.targetTrackId && (track.type ?? 'audio') === 'audio'
        )
      : null
    const armedAudioTrack = timeline.tracks.find(
      (track) => track.isArmed && (track.type ?? 'audio') === 'audio'
    )
    const firstAudioTrack = timeline.tracks.find((track) => (track.type ?? 'audio') === 'audio')
    const existingTargetTrack =
      dropTargetTrack ?? selectedAudioTrack ?? armedAudioTrack ?? firstAudioTrack
    const newTrack = existingTargetTrack
      ? null
      : createTrack(crypto.randomUUID(), 'Imported Audio', 'audio')
    const targetTrack = existingTargetTrack ?? newTrack

    if (!targetTrack) {
      setPlaybackMessage(AUDIO_IMPORT_ERROR_MESSAGE)
      return
    }

    let nextStartBeat = pendingAudioImport.startBeat
    const importedClips = pendingAudioImport.items.map((item) => {
      const clipId = crypto.randomUUID()
      const startTime = beatsToTimePosition(nextStartBeat, timeline.timeSignature)
      nextStartBeat += item.duration * (bpm / 60)

      return {
        ...createClip(
          clipId,
          item.filename,
          startTime,
          secondsToTimePosition(item.duration, bpm, timeline.timeSignature),
          '#99c9ff',
          createManagedObjectUrl(item.file),
          item.waveformData
        ),
        audioAssetId: crypto.randomUUID(),
      }
    })

    setAudioImportProgress(
      `Creating ${importedClips.length} audio clip${importedClips.length === 1 ? '' : 's'}`
    )
    recordUndoSnapshot()
    markProjectDirty()
    setHasActiveProject(true)
    setTimeline((current) => {
      const tracks = newTrack ? [...current.tracks, newTrack] : current.tracks

      return {
        ...current,
        tracks: tracks.map((track) =>
          track.id === targetTrack.id
            ? { ...track, clips: [...track.clips, ...importedClips] }
            : track
        ),
      }
    })
    setSelectedTrackId(targetTrack.id)
    selectClip(importedClips[importedClips.length - 1]?.id ?? null)
    setPendingAudioImport(null)
    setAudioImportProgress(null)
    setPlaybackMessage(null)
  }, [
    bpm,
    createManagedObjectUrl,
    markProjectDirty,
    pendingAudioImport,
    recordUndoSnapshot,
    selectClip,
    selectedTrack,
    timeline.timeSignature,
    timeline.tracks,
  ])

  const handleImportAudio = useCallback(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = AUDIO_IMPORT_ACCEPT
    input.multiple = true
    input.onchange = () => {
      const files = Array.from(input.files ?? [])
      if (files.length === 0) return

      void prepareAudioImport(files)
    }
    input.click()
  }, [prepareAudioImport])

  const handleTimelineAudioFilesDrop = useCallback(
    (files: File[], drop: { trackId: string | null; beat: number }) => {
      void prepareAudioImport(files, drop)
    },
    [prepareAudioImport]
  )

  const assignSampleFileToTrack = useCallback(
    async (trackId: string, file: File) => {
      const track = timeline.tracks.find((item) => item.id === trackId)
      if (!track || track.type !== 'midi') {
        setPlaybackMessage('Select a MIDI track before importing a sampler instrument sample.')
        return
      }

      try {
        const { duration, waveformData } = await decodeAudioPreviewData(file)
        if (!Number.isFinite(duration) || duration <= 0) {
          throw new Error('Imported sample has no playable duration.')
        }

        const sampleAssetId = crypto.randomUUID()
        const sampleBufferId = createManagedObjectUrl(file)

        recordUndoSnapshot()
        markProjectDirty()
        setTimeline((current) => ({
          ...current,
          tracks: current.tracks.map((item) =>
            item.id === trackId
              ? {
                  ...item,
                  instrumentId: 'sampler',
                  instrument: {
                    ...createDefaultInstrumentSettings(),
                    ...(item.instrument ?? {}),
                    kind: 'sampler',
                    sampleAssetId,
                    sampleBufferId,
                    sampleName: file.name.trim() || 'Imported Sample',
                    sampleMissing: false,
                    sampleWaveformData: waveformData,
                    sampleDuration: duration,
                    trimStartSeconds: 0,
                    trimEndSeconds: duration,
                  },
                }
              : item
          ),
        }))
        setPlaybackMessage(null)
      } catch (error) {
        logError('[App] sample import failed', error)
        setPlaybackMessage(AUDIO_IMPORT_ERROR_MESSAGE)
      }
    },
    [createManagedObjectUrl, markProjectDirty, recordUndoSnapshot, timeline.tracks]
  )

  const handleImportSampleForTrack = useCallback(
    (trackId: string) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = AUDIO_IMPORT_ACCEPT
      input.onchange = async () => {
        const file = input.files?.[0]
        if (!file) return

        await assignSampleFileToTrack(trackId, file)
      }
      input.click()
    },
    [assignSampleFileToTrack]
  )

  const handlePreviewSampleForTrack = useCallback(
    (trackId: string) => {
      const track = timeline.tracks.find((candidate) => candidate.id === trackId)
      const instrument = track?.instrument
      if (
        !track ||
        getTrackInstrumentId(track) !== 'sampler' ||
        !instrument ||
        !instrument.sampleBufferId ||
        instrument.sampleMissing
      ) {
        return
      }

      const preview = new Audio(instrument.sampleBufferId)
      preview.currentTime = instrument.trimStartSeconds ?? 0
      const endTime = instrument.trimEndSeconds
      if (endTime !== undefined && endTime > preview.currentTime) {
        const stopTimer = window.setInterval(() => {
          if (preview.currentTime >= endTime || preview.paused) {
            preview.pause()
            window.clearInterval(stopTimer)
          }
        }, 25)
      }
      void preview.play().catch((error) => {
        logError('[App] sample preview failed', error)
      })
    },
    [timeline.tracks]
  )

  const getSelectedClipboardEntries = useCallback((): ClipboardClipEntry[] => {
    const selectedIds = new Set(activeSelectedClipIds)
    if (selectedIds.size === 0) return []

    return timeline.tracks.flatMap((track, sourceTrackIndex) =>
      track.clips
        .filter((clip) => selectedIds.has(clip.id))
        .map((clip) => ({
          clip,
          sourceTrackId: track.id,
          sourceTrackIndex,
          startBeats: timePositionToBeats(clip.startTime, timeline.timeSignature),
        }))
    )
  }, [activeSelectedClipIds, timeline.timeSignature, timeline.tracks])

  const handleCopyClips = useCallback(() => {
    const entries = getSelectedClipboardEntries()
    if (entries.length === 0) return

    setClipboardClips(entries)
    setPlaybackMessage(null)
  }, [getSelectedClipboardEntries])

  const handleDeleteSelectedClips = useCallback(() => {
    const entries = getSelectedClipboardEntries()
    if (entries.length === 0) return

    const deletedIds = new Set(entries.map((entry) => entry.clip.id))

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) => ({
        ...track,
        clips: track.clips.filter((clip) => !deletedIds.has(clip.id)),
      })),
    }))
    selectClip(null)
    setPlaybackMessage(null)
  }, [getSelectedClipboardEntries, markProjectDirty, recordUndoSnapshot, selectClip])

  const handleCutClips = useCallback(() => {
    const entries = getSelectedClipboardEntries()
    if (entries.length === 0) return

    setClipboardClips(entries)
    handleDeleteSelectedClips()
  }, [getSelectedClipboardEntries, handleDeleteSelectedClips])

  const handlePasteClips = useCallback(() => {
    if (clipboardClips.length === 0) return

    const baseStartBeats = Math.min(...clipboardClips.map((entry) => entry.startBeats))
    const playheadBeats = Math.max(0, currentTime * (bpm / 60))
    const pastedClipIds: string[] = []

    const nextClips = clipboardClips.map((entry) => {
      const clipId = crypto.randomUUID()
      pastedClipIds.push(clipId)

      return {
        ...entry.clip,
        id: clipId,
        startTime: beatsToTimePosition(
          playheadBeats + entry.startBeats - baseStartBeats,
          timeline.timeSignature
        ),
        notes: entry.clip.notes?.map((note) => ({
          ...note,
          id: crypto.randomUUID(),
        })),
      }
    })

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => {
      const clipsByTrackId = new Map<string, Clip[]>()

      clipboardClips.forEach((entry, index) => {
        const targetTrack =
          current.tracks.find((track) => track.id === entry.sourceTrackId) ??
          current.tracks[entry.sourceTrackIndex] ??
          current.tracks[0]

        if (!targetTrack) return

        clipsByTrackId.set(targetTrack.id, [
          ...(clipsByTrackId.get(targetTrack.id) ?? []),
          nextClips[index],
        ])
      })

      return {
        ...current,
        tracks: current.tracks.map((track) => {
          const clipsForTrack = clipsByTrackId.get(track.id) ?? []
          return clipsForTrack.length > 0
            ? resolveMidiClipOverlap(track, clipsForTrack, current.timeSignature)
            : track
        }),
      }
    })
    selectClips(pastedClipIds)
    setPlaybackMessage(null)
  }, [
    bpm,
    clipboardClips,
    currentTime,
    markProjectDirty,
    recordUndoSnapshot,
    selectClips,
    timeline.timeSignature,
  ])

  const handleDuplicateSelectedClips = useCallback(() => {
    const entries = getSelectedClipboardEntries()
    if (entries.length === 0) return

    const duplicatedClipIds: string[] = []
    const clipsByTrackId = new Map<string, Clip[]>()

    entries.forEach((entry) => {
      const duplicate = {
        ...cloneClipForDuplicate(entry.clip),
        startTime: beatsToTimePosition(entry.startBeats + 1, timeline.timeSignature),
      }
      duplicatedClipIds.push(duplicate.id)
      clipsByTrackId.set(entry.sourceTrackId, [
        ...(clipsByTrackId.get(entry.sourceTrackId) ?? []),
        duplicate,
      ])
    })

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) => {
        const duplicates = clipsByTrackId.get(track.id) ?? []
        return duplicates.length > 0
          ? resolveMidiClipOverlap(track, duplicates, current.timeSignature)
          : track
      }),
    }))
    selectClips(duplicatedClipIds)
    setPlaybackMessage(null)
  }, [
    getSelectedClipboardEntries,
    markProjectDirty,
    recordUndoSnapshot,
    selectClips,
    timeline.timeSignature,
  ])

  const handleNudgeSelectedClips = useCallback(
    (direction: -1 | 1, amountBeats = 0.25) => {
      if (activeSelectedClipIds.length === 0) return

      const selectedIds = new Set(activeSelectedClipIds)

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => ({
          ...track,
          clips: track.clips.map((clip) => {
            if (!selectedIds.has(clip.id)) return clip

            const startBeat = timePositionToBeats(clip.startTime, current.timeSignature)
            return {
              ...clip,
              startTime: beatsToTimePosition(
                Math.max(0, startBeat + direction * amountBeats),
                current.timeSignature
              ),
            }
          }),
        })),
      }))
      setPlaybackMessage(null)
    },
    [activeSelectedClipIds, markProjectDirty, recordUndoSnapshot]
  )

  const handleSplitSelectedClip = useCallback(() => {
    if (!selectedClipId || !selectedClip || !selectedClipTrack || !selectedClipBounds) return

    const playheadBeat = currentTime * (bpm / 60)
    if (
      playheadBeat <= selectedClipBounds.startBeat ||
      playheadBeat >= selectedClipBounds.endBeat
    ) {
      setPlaybackMessage('Move the playhead inside the selected clip to split it.')
      return
    }

    const splitOffsetBeats = playheadBeat - selectedClipBounds.startBeat
    const leftClipId = crypto.randomUUID()
    const rightClipId = crypto.randomUUID()
    const baseLeftClip: Clip = {
      ...selectedClip,
      id: leftClipId,
      duration: beatsToTimePosition(splitOffsetBeats, timeline.timeSignature),
    }
    const baseRightClip: Clip = {
      ...selectedClip,
      id: rightClipId,
      startTime: beatsToTimePosition(playheadBeat, timeline.timeSignature),
      duration: beatsToTimePosition(
        selectedClipBounds.durationBeats - splitOffsetBeats,
        timeline.timeSignature
      ),
    }
    const [leftClip, rightClip] =
      selectedClip.type === 'midi'
        ? (() => {
            const { leftNotes, rightNotes } = splitMidiNotes(selectedClip.notes, splitOffsetBeats)
            return [
              { ...baseLeftClip, notes: leftNotes },
              { ...baseRightClip, notes: rightNotes },
            ] as [Clip, Clip]
          })()
        : [baseLeftClip, baseRightClip]

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) =>
        track.id === selectedClipTrack.id
          ? {
              ...track,
              clips: track.clips.flatMap((clip) =>
                clip.id === selectedClipId ? [leftClip, rightClip] : [clip]
              ),
            }
          : track
      ),
    }))
    selectClips([leftClipId, rightClipId])
    setPlaybackMessage(null)
  }, [
    bpm,
    currentTime,
    markProjectDirty,
    recordUndoSnapshot,
    selectClips,
    selectedClip,
    selectedClipBounds,
    selectedClipId,
    selectedClipTrack,
    timeline.timeSignature,
  ])

  const handleSelectAllClips = useCallback(() => {
    const allClipIds = timeline.tracks.flatMap((track) => track.clips.map((clip) => clip.id))
    if (allClipIds.length === 0) return

    selectClips(allClipIds)
    setPlaybackMessage(null)
  }, [selectClips, timeline.tracks])

  const handleDeselectAll = useCallback(() => {
    setSelectedTrackId(null)
    selectClip(null)
    setPlaybackMessage(null)
  }, [selectClip])

  useEffect(() => {
    const handleClipboardShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if ((event.target as HTMLElement | null)?.closest?.('[role="dialog"], [role="menu"]')) return

      const key = event.key.toLowerCase()
      const hasCommandModifier = event.metaKey || event.ctrlKey

      if (!hasCommandModifier && !event.shiftKey && key === 'escape') {
        event.preventDefault()
        handleDeselectAll()
        return
      }

      if (hasCommandModifier && key === 'c') {
        event.preventDefault()
        handleCopyClips()
        return
      }

      if (hasCommandModifier && key === 'x') {
        event.preventDefault()
        handleCutClips()
        return
      }

      if (hasCommandModifier && key === 'v') {
        event.preventDefault()
        handlePasteClips()
        return
      }

      if (hasCommandModifier && key === 'd') {
        event.preventDefault()
        handleDuplicateSelectedClips()
        return
      }

      if (hasCommandModifier && key === 'e') {
        event.preventDefault()
        handleSplitSelectedClip()
        return
      }

      if (hasCommandModifier && key === 'a') {
        event.preventDefault()
        if (event.shiftKey) {
          handleDeselectAll()
          return
        }

        handleSelectAllClips()
        return
      }

      if (!hasCommandModifier && !event.shiftKey && key === 's') {
        event.preventDefault()
        handleTimelineSnapToggle()
        return
      }

      if (!hasCommandModifier && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        handleNudgeSelectedClips(event.key === 'ArrowLeft' ? -1 : 1, event.shiftKey ? 1 : 0.25)
        return
      }

      if (!hasCommandModifier && !event.shiftKey && key === 'l') {
        event.preventDefault()
        if (selectedClipId) {
          handleClipLoopToggle(selectedClipId)
          return
        }
        handleLoopToggle()
        return
      }

      if (!hasCommandModifier && !event.shiftKey && (key === 'delete' || key === 'backspace')) {
        event.preventDefault()
        handleDeleteSelectedClips()
      }
    }

    window.addEventListener('keydown', handleClipboardShortcut)

    return () => {
      window.removeEventListener('keydown', handleClipboardShortcut)
    }
  }, [
    handleCopyClips,
    handleCutClips,
    handleDeleteSelectedClips,
    handleDeselectAll,
    handleDuplicateSelectedClips,
    handleClipLoopToggle,
    handleLoopToggle,
    handleNudgeSelectedClips,
    handlePasteClips,
    handleSelectAllClips,
    handleSplitSelectedClip,
    handleTimelineSnapToggle,
    selectedClipId,
  ])

  const handleAddTrack = useCallback(
    (kind: 'audio' | 'midi', workflow: 'standard' | 'drum' = 'standard') => {
      const trackNumber =
        workflow === 'drum'
          ? timeline.tracks.filter((track) => getTrackInstrumentId(track) === 'drum-kit').length + 1
          : timeline.tracks.filter(
              (track) =>
                (track.type ?? 'audio') === kind &&
                (kind !== 'midi' || getTrackInstrumentId(track) !== 'drum-kit')
            ).length + 1
      const trackName =
        workflow === 'drum'
          ? `Drum Track ${trackNumber}`
          : kind === 'midi'
            ? `MIDI Track ${trackNumber}`
            : `Audio Track ${trackNumber}`
      const selectedFolder = timeline.tracks.find(
        (item) => item.id === selectedTrackId && isFolderTrack(item)
      )
      const track = {
        ...(workflow === 'drum'
          ? createDrumTrack(crypto.randomUUID(), trackName)
          : createTrack(crypto.randomUUID(), trackName, kind)),
        parentFolderId: selectedFolder?.id ?? null,
      }

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => {
        const currentFolder = selectedFolder
          ? current.tracks.find((item) => item.id === selectedFolder.id && isFolderTrack(item))
          : null
        if (!currentFolder) return { ...current, tracks: [...current.tracks, track] }

        const descendantIds = new Set(getFolderDescendantTrackIds(current.tracks, currentFolder.id))
        const folderIndex = current.tracks.findIndex((item) => item.id === currentFolder.id)
        let insertIndex = folderIndex + 1
        while (
          insertIndex < current.tracks.length &&
          descendantIds.has(current.tracks[insertIndex].id)
        ) {
          insertIndex++
        }

        return {
          ...current,
          tracks: [
            ...current.tracks.slice(0, insertIndex),
            track,
            ...current.tracks.slice(insertIndex),
          ],
        }
      })
      setSelectedTrackId(track.id)
      setSelectedClipId(null)
      setSelectedClipIds([])
      if (workflow === 'drum') {
        setActiveTab('drum')
      }
      setPlaybackMessage(null)
    },
    [markProjectDirty, recordUndoSnapshot, selectedTrackId, timeline.tracks]
  )

  const handleAddFolderTrack = useCallback(() => {
    const folderNumber = timeline.tracks.filter((track) => track.type === 'folder').length + 1
    const folder = createFolderTrack(crypto.randomUUID(), `Folder ${folderNumber}`)
    const selectedIndex = selectedTrackId
      ? timeline.tracks.findIndex((track) => track.id === selectedTrackId)
      : -1

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => {
      const currentSelectedIndex = selectedTrackId
        ? current.tracks.findIndex((track) => track.id === selectedTrackId)
        : -1
      if (currentSelectedIndex === -1) {
        return { ...current, tracks: [...current.tracks, folder] }
      }

      return {
        ...current,
        tracks: [
          ...current.tracks.slice(0, currentSelectedIndex),
          folder,
          {
            ...current.tracks[currentSelectedIndex],
            parentFolderId: folder.id,
          },
          ...current.tracks.slice(currentSelectedIndex + 1),
        ],
      }
    })
    setSelectedTrackId(folder.id)
    selectClip(null)
    setPlaybackMessage(
      selectedIndex === -1 ? 'Created folder track.' : 'Created folder track with selected track.'
    )
  }, [markProjectDirty, recordUndoSnapshot, selectClip, selectedTrackId, timeline.tracks])

  const handleAddBusTrack = useCallback(
    (templateId: MixerBusTemplateId = 'empty') => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => addMixerBusChannel(current, templateId))
      setActiveTab('mixer')
      setPlaybackMessage(null)
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const busPresets = useMemo(() => getAvailableBusPresets(userBusPresets), [userBusPresets])

  const handleAddBusFromPreset = useCallback(
    (presetId: string) => {
      const preset = busPresets.find((item) => item.id === presetId)
      if (!preset) return

      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => addMixerBusChannelFromPreset(current, preset))
      setActiveTab('mixer')
      setPlaybackMessage(`Created ${preset.name} bus.`)
    },
    [busPresets, markProjectDirty, recordUndoSnapshot]
  )

  const handleSaveBusPreset = useCallback(
    (busId: string) => {
      const bus = mixerState.auxBusChannels.find((channel) => channel.id === busId)
      if (!bus) return

      const presetName = window.prompt('Save bus preset as', bus.name)?.trim()
      if (!presetName) return

      const preset = createUserBusPresetFromChannel(bus, presetName)
      setUserBusPresets((current) => {
        const next = [...current.filter((item) => item.name !== preset.name), preset]
        persistUserBusPresets(next)
        return next
      })
      setPlaybackMessage(`Saved bus preset ${preset.name}.`)
    },
    [mixerState.auxBusChannels]
  )

  const handleLoadBusPreset = useCallback(
    (busId: string, presetId: string) => {
      const preset = busPresets.find((item) => item.id === presetId)
      if (!preset) return

      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => applyMixerBusPreset(current, busId, preset))
      setPlaybackMessage(`Loaded ${preset.name} preset.`)
    },
    [busPresets, markProjectDirty, recordUndoSnapshot]
  )

  const handleRenameBus = useCallback(
    (busId: string) => {
      const bus = mixerState.auxBusChannels.find((channel) => channel.id === busId)
      if (!bus) return

      const nextName = window.prompt('Rename bus', bus.name)?.trim()
      if (!nextName || nextName === bus.name) return

      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => renameMixerBusChannel(current, busId, nextName))
    },
    [markProjectDirty, mixerState.auxBusChannels, recordUndoSnapshot]
  )

  const handleDuplicateBus = useCallback(
    (busId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => duplicateMixerBusChannel(current, busId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleDeleteBus = useCallback(
    (busId: string) => {
      const bus = mixerState.auxBusChannels.find((channel) => channel.id === busId)
      if (!bus) return
      const fallbackTarget =
        mixerState.auxBusChannels.find((channel) => channel.id !== busId)?.id ?? ''
      setDeleteBusReassignTargetId(fallbackTarget)
      setPendingDeleteBusId(busId)
    },
    [mixerState.auxBusChannels]
  )

  const handleCancelDeleteBus = useCallback(() => {
    setPendingDeleteBusId(null)
    setDeleteBusReassignTargetId('')
  }, [])

  const handleConfirmDeleteBusAndSends = useCallback(() => {
    if (!pendingDeleteBusId) return

    recordUndoSnapshot()
    markProjectDirty()
    setMixerState((current) => deleteMixerBusChannel(current, pendingDeleteBusId))
    setPendingDeleteBusId(null)
    setDeleteBusReassignTargetId('')
  }, [markProjectDirty, pendingDeleteBusId, recordUndoSnapshot])

  const handleConfirmReassignDeleteBus = useCallback(() => {
    if (!pendingDeleteBusId || !deleteBusReassignTargetId) return

    recordUndoSnapshot()
    markProjectDirty()
    setMixerState((current) =>
      deleteMixerBusChannel(current, pendingDeleteBusId, deleteBusReassignTargetId)
    )
    setPendingDeleteBusId(null)
    setDeleteBusReassignTargetId('')
  }, [deleteBusReassignTargetId, markProjectDirty, pendingDeleteBusId, recordUndoSnapshot])

  const handleJumpToBus = useCallback((busId: string) => {
    setActiveTab('mixer')
    setIsBusManagerOpen(false)
    setBusManagerJumpTargetId(busId)
  }, [])

  const handleTrackNameChange = useCallback(
    (trackId: string, nextName: string) => {
      const track = timeline.tracks.find((item) => item.id === trackId)
      if (!track) return

      const safeName = nextName.trim() || track.name
      if (safeName === track.name) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((item) =>
          item.id === trackId ? { ...item, name: safeName } : item
        ),
      }))
      setPlaybackMessage(null)
    },
    [markProjectDirty, recordUndoSnapshot, timeline.tracks]
  )

  const handleTrackSelect = useCallback(
    (trackId: string) => {
      setSelectedTrackId(trackId)
      selectClip(null)
    },
    [selectClip]
  )

  const handleConvertSelectedTrackType = useCallback(
    (targetTrackId = selectedTrackId) => {
      if (!targetTrackId) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === targetTrackId
            ? { ...track, type: track.type === 'midi' ? 'audio' : 'midi' }
            : track
        ),
      }))
    },
    [markProjectDirty, recordUndoSnapshot, selectedTrackId]
  )

  const handleDuplicateSelectedTrack = useCallback(
    (targetTrackId = selectedTrackId) => {
      if (!targetTrackId) return

      const sourceTrack = timeline.tracks.find((track) => track.id === targetTrackId)
      if (!sourceTrack) return

      const duplicateTrack = {
        ...sourceTrack,
        id: crypto.randomUUID(),
        name: `${sourceTrack.name} Copy`,
        clips: sourceTrack.clips.map((clip) => ({
          ...clip,
          id: crypto.randomUUID(),
          notes: clip.notes?.map((note) => ({ ...note, id: crypto.randomUUID() })),
        })),
      }

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => {
        const sourceIndex = current.tracks.findIndex((track) => track.id === targetTrackId)
        if (sourceIndex === -1) return current

        return {
          ...current,
          tracks: [
            ...current.tracks.slice(0, sourceIndex + 1),
            duplicateTrack,
            ...current.tracks.slice(sourceIndex + 1),
          ],
        }
      })
      setSelectedTrackId(duplicateTrack.id)
      selectClip(null)
    },
    [markProjectDirty, recordUndoSnapshot, selectClip, selectedTrackId, timeline.tracks]
  )

  const handleFreezeSelectedTrack = useCallback(
    async (targetTrackId = selectedTrackId) => {
      if (!targetTrackId) return

      const trackName =
        timeline.tracks.find((track) => track.id === targetTrackId)?.name ?? 'Selected track'

      setPlaybackMessage(null)
      setTrackRenderMessage(`Freezing ${trackName}...`)
      const renderJobId = createRenderJob('freeze', `Freeze ${trackName}`)

      try {
        const renderedAudio = await renderTrackToAudio(targetTrackId, {
          jobId: renderJobId,
          onCancelReady: (cancel) => renderCancelersRef.current.set(renderJobId, cancel),
        })
        if (!renderedAudio) {
          failRenderJob(renderJobId, 'Track was not found.')
          setTrackRenderMessage(`Could not freeze ${trackName}. Select a track and try again.`)
          return
        }

        recordUndoSnapshot()
        markProjectDirty()
        setTimeline((current) =>
          freezeTrackWithRenderedAudio(current, targetTrackId, renderedAudio)
        )
        selectClip(null)
        completeRenderJob(renderJobId)
        setTrackRenderMessage(`${trackName} frozen.`)
      } catch (error) {
        logError('Failed to freeze track:', error)
        const message = error instanceof Error ? error.message : 'Freeze failed'
        if (message === 'Render cancelled') {
          cancelRenderJob(renderJobId)
          setTrackRenderMessage(`Freeze cancelled for ${trackName}.`)
          return
        }

        failRenderJob(renderJobId, message)
        setTrackRenderMessage(
          error instanceof MissingAudioAssetError
            ? `Could not freeze ${trackName}. ${error.message}`
            : `Could not freeze ${trackName}. Try again after audio is ready.`
        )
      }
    },
    [
      markProjectDirty,
      cancelRenderJob,
      completeRenderJob,
      createRenderJob,
      failRenderJob,
      recordUndoSnapshot,
      renderTrackToAudio,
      selectClip,
      selectedTrackId,
      timeline.tracks,
    ]
  )

  const handleUnfreezeSelectedTrack = useCallback(
    (targetTrackId = selectedTrackId) => {
      if (!targetTrackId) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => unfreezeTrack(current, targetTrackId))
      selectClip(null)
      setPlaybackMessage(null)
      setTrackRenderMessage('Track unfrozen.')
    },
    [markProjectDirty, recordUndoSnapshot, selectClip, selectedTrackId]
  )

  const handleBounceSelectedTrackInPlace = useCallback(
    async (targetTrackId = selectedTrackId) => {
      if (!targetTrackId) return

      const trackName =
        timeline.tracks.find((track) => track.id === targetTrackId)?.name ?? 'Selected track'

      setPlaybackMessage(null)
      setTrackRenderMessage(`Bouncing ${trackName}...`)
      const renderJobId = createRenderJob('bounce', `Bounce ${trackName}`)

      try {
        const renderedAudio = await renderTrackToAudio(targetTrackId, {
          jobId: renderJobId,
          onCancelReady: (cancel) => renderCancelersRef.current.set(renderJobId, cancel),
        })
        if (!renderedAudio) {
          failRenderJob(renderJobId, 'Track was not found.')
          setTrackRenderMessage(`Could not bounce ${trackName}. Select a track and try again.`)
          return
        }

        recordUndoSnapshot()
        markProjectDirty()
        setTimeline((current) =>
          bounceTrackInPlaceWithRenderedAudio(current, targetTrackId, renderedAudio)
        )
        selectClip(null)
        completeRenderJob(renderJobId)
        setTrackRenderMessage(`${trackName} bounced in place.`)
      } catch (error) {
        logError('Failed to bounce track:', error)
        const message = error instanceof Error ? error.message : 'Bounce failed'
        if (message === 'Render cancelled') {
          cancelRenderJob(renderJobId)
          setTrackRenderMessage(`Bounce cancelled for ${trackName}.`)
          return
        }

        failRenderJob(renderJobId, message)
        setTrackRenderMessage(
          error instanceof MissingAudioAssetError
            ? `Could not bounce ${trackName}. ${error.message}`
            : `Could not bounce ${trackName}. Try again after audio is ready.`
        )
      }
    },
    [
      markProjectDirty,
      cancelRenderJob,
      completeRenderJob,
      createRenderJob,
      failRenderJob,
      recordUndoSnapshot,
      renderTrackToAudio,
      selectClip,
      selectedTrackId,
      timeline.tracks,
    ]
  )

  const handleDeleteSelectedTrack = useCallback(
    (targetTrackId = selectedTrackId) => {
      if (!targetTrackId || timeline.tracks.length <= 1) return

      const track = timeline.tracks.find((item) => item.id === targetTrackId)
      if (!track) return

      if (track.clips.length > 0) {
        setPendingDeleteTrackId(track.id)
        return
      }

      const fallbackTrackId = getFallbackSelectedTrackId(timeline.tracks, targetTrackId)
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks
          .filter((item) => item.id !== targetTrackId)
          .map((item) =>
            item.parentFolderId === targetTrackId ? { ...item, parentFolderId: null } : item
          ),
      }))
      setSelectedTrackId(fallbackTrackId)
      selectClip(null)
    },
    [markProjectDirty, recordUndoSnapshot, selectClip, selectedTrackId, timeline.tracks]
  )

  const confirmDeleteTrack = useCallback(() => {
    if (!pendingDeleteTrackId || timeline.tracks.length <= 1) {
      setPendingDeleteTrackId(null)
      return
    }

    const fallbackTrackId = getFallbackSelectedTrackId(timeline.tracks, pendingDeleteTrackId)
    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks
        .filter((track) => track.id !== pendingDeleteTrackId)
        .map((track) =>
          track.parentFolderId === pendingDeleteTrackId ? { ...track, parentFolderId: null } : track
        ),
    }))
    setSelectedTrackId((current) => (current === pendingDeleteTrackId ? fallbackTrackId : current))
    selectClip(null)
    setPendingDeleteTrackId(null)
  }, [markProjectDirty, pendingDeleteTrackId, recordUndoSnapshot, selectClip, timeline.tracks])

  const cancelDeleteTrack = useCallback(() => {
    setPendingDeleteTrackId(null)
  }, [])

  const handleVolumeChange = useCallback(
    (trackId: string, volume: number) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setChannelVolume(current, channel.id, linearGainToDb(volume)) : current
      })
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId ? { ...track, volume } : track
        ),
      }))
      updateTrackVolume(trackId, volume)
    },
    [markProjectDirty, recordUndoSnapshot, updateTrackVolume]
  )

  const handlePanChange = useCallback(
    (trackId: string, pan: number) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setChannelPan(current, channel.id, pan) : current
      })
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) => (track.id === trackId ? { ...track, pan } : track)),
      }))
      updateTrackPan(trackId, pan)
    },
    [markProjectDirty, recordUndoSnapshot, updateTrackPan]
  )

  const handleToggleInsertEnabled = useCallback(
    (trackId: string, insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? toggleInsertEnabled(current, channel.id, insertId) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAddInsertEffect = useCallback(
    (trackId: string, insertId: string, effectType: EffectType) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setInsertEffect(current, channel.id, insertId, effectType) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleTrackInsertParamsChange = useCallback(
    (trackId: string, insertId: string, params: MixerInsertParams) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setInsertParams(current, channel.id, insertId, params) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleRemoveInsertEffect = useCallback(
    (trackId: string, insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? removeInsertEffect(current, channel.id, insertId) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleSendLevelChange = useCallback(
    (trackId: string, sendId: string, level: number) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setSendLevel(current, channel.id, sendId, level) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleSendModeChange = useCallback(
    (trackId: string, sendId: string, mode: MixerSendMode) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? setSendMode(current, channel.id, sendId, mode) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleSendDestinationChange = useCallback(
    (trackId: string, sendId: string, destinationChannelId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel
          ? setSendDestination(current, channel.id, sendId, destinationChannelId)
          : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleRemoveSend = useCallback(
    (trackId: string, sendId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? removeMixerSendFromChannel(current, channel.id, sendId) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleCreateSend = useCallback(
    (trackId: string, destinationChannelId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => {
        const channel = current.trackChannels.find((item) => item.trackId === trackId)
        return channel ? addMixerSendToChannel(current, channel.id, destinationChannelId) : current
      })
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleChannelOutputChange = useCallback(
    (channelId: string, destinationChannelId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => setChannelOutput(current, channelId, destinationChannelId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAuxVolumeChange = useCallback(
    (channelId: string, volume: number) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => setChannelVolume(current, channelId, linearGainToDb(volume)))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleAuxMute = useCallback(
    (channelId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => toggleChannelMute(current, channelId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleAuxSolo = useCallback(
    (channelId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => toggleChannelSolo(current, channelId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleAuxInsertEnabled = useCallback(
    (channelId: string, insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => toggleInsertEnabled(current, channelId, insertId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAddAuxInsertEffect = useCallback(
    (channelId: string, insertId: string, effectType: EffectType) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => setInsertEffect(current, channelId, insertId, effectType))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAuxInsertParamsChange = useCallback(
    (channelId: string, insertId: string, params: MixerInsertParams) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => setInsertParams(current, channelId, insertId, params))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleRemoveAuxInsertEffect = useCallback(
    (channelId: string, insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => removeInsertEffect(current, channelId, insertId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleToggleMasterInsertEnabled = useCallback(
    (insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => toggleInsertEnabled(current, current.masterChannel.id, insertId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleAddMasterInsertEffect = useCallback(
    (insertId: string, effectType: EffectType) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) =>
        setInsertEffect(current, current.masterChannel.id, insertId, effectType)
      )
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleMasterInsertParamsChange = useCallback(
    (insertId: string, params: MixerInsertParams) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) =>
        setInsertParams(current, current.masterChannel.id, insertId, params)
      )
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleRemoveMasterInsertEffect = useCallback(
    (insertId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setMixerState((current) => removeInsertEffect(current, current.masterChannel.id, insertId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleEqLowChange = useCallback(
    (trackId: string, value: number) => {
      debug('[App] EQ Low changed', { trackId, value })
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId ? { ...track, eqLow: value } : track
        ),
      }))
      if (engine) {
        const chain = engine.getTrackChain?.(trackId)
        if (chain?.effectsChain) {
          chain.effectsChain.setEqLow(value)
        }
      }
    },
    [engine, markProjectDirty, recordUndoSnapshot]
  )

  const handleEqMidChange = useCallback(
    (trackId: string, value: number) => {
      debug('[App] EQ Mid changed', { trackId, value })
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId ? { ...track, eqMid: value } : track
        ),
      }))
      if (engine) {
        const chain = engine.getTrackChain?.(trackId)
        if (chain?.effectsChain) {
          chain.effectsChain.setEqMid(value)
        }
      }
    },
    [engine, markProjectDirty, recordUndoSnapshot]
  )

  const handleEqHighChange = useCallback(
    (trackId: string, value: number) => {
      debug('[App] EQ High changed', { trackId, value })
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => ({
        ...current,
        tracks: current.tracks.map((track) =>
          track.id === trackId ? { ...track, eqHigh: value } : track
        ),
      }))
      if (engine) {
        const chain = engine.getTrackChain?.(trackId)
        if (chain?.effectsChain) {
          chain.effectsChain.setEqHigh(value)
        }
      }
    },
    [engine, markProjectDirty, recordUndoSnapshot]
  )

  const closeContextMenu = useCallback(() => {
    setContextMenu(null)
  }, [])

  const handleClipContextMenu = useCallback(
    (event: React.MouseEvent, clipId: string) => {
      const track = timeline.tracks.find((item) => item.clips.some((clip) => clip.id === clipId))
      if (track) {
        setSelectedTrackId(track.id)
      }
      selectClips(activeSelectedClipIds.includes(clipId) ? activeSelectedClipIds : [clipId])
      setContextMenu({ kind: 'clip', x: event.clientX, y: event.clientY, clipId })
    },
    [activeSelectedClipIds, selectClips, timeline.tracks]
  )

  const handleTrackContextMenu = useCallback(
    (event: React.MouseEvent, trackId: string) => {
      setSelectedTrackId(trackId)
      selectClip(null)
      setContextMenu({ kind: 'track', x: event.clientX, y: event.clientY, trackId })
    },
    [selectClip]
  )

  const handleMarkerContextMenu = useCallback((event: React.MouseEvent, markerId: string) => {
    setContextMenu({ kind: 'marker', x: event.clientX, y: event.clientY, markerId })
  }, [])

  const handleAutomationPointContextMenu = useCallback(
    (
      event: { clientX: number; clientY: number; preventDefault: () => void },
      target: AutomationTarget,
      pointId: string
    ) => {
      event.preventDefault()
      setContextMenu({
        kind: 'automation-point',
        x: event.clientX,
        y: event.clientY,
        target,
        pointId,
      })
    },
    []
  )

  const getAutomationPointDefaultValue = useCallback(
    (target: AutomationTarget): number => {
      if (target.type === 'track-volume' && target.trackId) {
        return timeline.tracks.find((track) => track.id === target.trackId)?.volume ?? 1
      }
      if (target.type === 'track-pan' && target.trackId) {
        return timeline.tracks.find((track) => track.id === target.trackId)?.pan ?? 0
      }
      if (target.type === 'eq-band' && target.trackId) {
        const track = timeline.tracks.find((item) => item.id === target.trackId)
        if (target.band === 'low') return track?.eqLow ?? 0
        if (target.band === 'mid') return track?.eqMid ?? 0
        return track?.eqHigh ?? 0
      }
      if (target.type === 'send-level' && target.trackId) {
        return (
          mixerState.trackChannels
            .find((channel) => channel.trackId === target.trackId)
            ?.sends.find((send) => send.id === target.sendId)?.level ?? 0
        )
      }
      if (target.type === 'effect-param') {
        if (target.parameterId === 'cutoff') return 1200
        if (target.parameterId === 'feedback') return 0.3
        if (target.parameterId === 'delayTime') return 0.25
        if (target.parameterId === 'threshold') return -24
        return 0.5
      }
      return target.type === 'track-pan' ? 0 : 1
    },
    [mixerState.trackChannels, timeline.tracks]
  )

  const findAutomationPointById = useCallback(
    (target: AutomationTarget, pointId: string): AutomationPoint | null =>
      findAutomationLane(timeline, target)?.points.find((point) => point.id === pointId) ?? null,
    [timeline]
  )

  const handleDeleteAutomationPoint = useCallback(
    (target: AutomationTarget, pointId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => deleteAutomationPoint(current, target, pointId))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleResetAutomationPointValue = useCallback(
    (target: AutomationTarget, pointId: string) => {
      const point = findAutomationPointById(target, pointId)
      if (!point) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) =>
        updateAutomationPoint(
          current,
          target,
          pointId,
          point.beat,
          getAutomationPointDefaultValue(target)
        )
      )
    },
    [findAutomationPointById, getAutomationPointDefaultValue, markProjectDirty, recordUndoSnapshot]
  )

  const handleConvertAutomationPointToCurve = useCallback(
    (target: AutomationTarget, pointId: string) => {
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) => updateAutomationPointCurve(current, target, pointId, 0.35))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleCopyAutomationPointValue = useCallback(
    (target: AutomationTarget, pointId: string) => {
      const point = findAutomationPointById(target, pointId)
      if (point) {
        setAutomationValueClipboard(point.value)
      }
    },
    [findAutomationPointById]
  )

  const handlePasteAutomationPointValue = useCallback(
    (target: AutomationTarget, pointId: string) => {
      if (automationValueClipboard === null) return

      const point = findAutomationPointById(target, pointId)
      if (!point) return

      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) =>
        updateAutomationPoint(current, target, pointId, point.beat, automationValueClipboard)
      )
    },
    [automationValueClipboard, findAutomationPointById, markProjectDirty, recordUndoSnapshot]
  )

  const handleInsertAutomationShapePreset = useCallback(
    (target: AutomationTarget, pointId: string, presetId: AutomationShapePresetId) => {
      const point = findAutomationPointById(target, pointId)
      if (!point) return

      const range = getAutomationLaneValueRange(target)
      recordUndoSnapshot()
      markProjectDirty()
      setTimeline((current) =>
        insertAutomationShapePreset(current, target, presetId, {
          startBeat: point.beat,
          minValue: range.min,
          maxValue: range.max,
          durationBeats: 4,
        })
      )
    },
    [findAutomationPointById, markProjectDirty, recordUndoSnapshot]
  )

  const renameClipById = useCallback(
    (clipId: string) => {
      const clip = timeline.tracks
        .flatMap((track) => track.clips)
        .find((item) => item.id === clipId)
      if (!clip) return

      setPendingRenameClipId(clipId)
      setRenameClipName(clip.name)
      setRenameClipError(null)
    },
    [timeline.tracks]
  )

  const cancelRenameClip = useCallback(() => {
    setPendingRenameClipId(null)
    setRenameClipName('')
    setRenameClipError(null)
  }, [])

  const confirmRenameClip = useCallback(() => {
    if (!pendingRenameClipId) return

    const nextName = renameClipName.trim()
    if (!nextName) {
      setRenameClipError('Clip name is required.')
      return
    }

    const clip = timeline.tracks
      .flatMap((track) => track.clips)
      .find((item) => item.id === pendingRenameClipId)
    if (!clip) {
      cancelRenameClip()
      return
    }

    if (nextName === clip.name) {
      cancelRenameClip()
      return
    }

    recordUndoSnapshot()
    markProjectDirty()
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((item) =>
          item.id === pendingRenameClipId ? { ...item, name: nextName } : item
        ),
      })),
    }))
    cancelRenameClip()
  }, [
    cancelRenameClip,
    markProjectDirty,
    pendingRenameClipId,
    recordUndoSnapshot,
    renameClipName,
    timeline.tracks,
  ])

  const handleRenameClipNameChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setRenameClipName(event.target.value)
    setRenameClipError(null)
  }, [])

  const handleRenameClipKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLFormElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancelRenameClip()
      }
    },
    [cancelRenameClip]
  )

  const renameTrackById = useCallback(
    (trackId: string) => {
      const track = timeline.tracks.find((item) => item.id === trackId)
      if (!track) return

      const nextName = window.prompt('Rename track', track.name)?.trim()
      if (!nextName || nextName === track.name) return

      handleTrackNameChange(trackId, nextName)
    },
    [handleTrackNameChange, timeline.tracks]
  )

  const renameMarkerById = useCallback(
    (markerId: string) => {
      const marker = (timeline.markers ?? []).find((item) => item.id === markerId)
      if (!marker) return

      const nextName = window.prompt('Rename marker', marker.name)?.trim()
      if (!nextName || nextName === marker.name) return

      handleTimelineChange(
        updateMarkerInTimeline(timeline, markerId, (item) => ({
          ...item,
          name: nextName,
        }))
      )
    },
    [handleTimelineChange, timeline]
  )

  const nameMarkerSectionById = useCallback(
    (markerId: string, name: string) => {
      const sectionColor = getSongSectionMarkerColor(name)

      handleTimelineChange(
        updateMarkerInTimeline(timeline, markerId, (marker) => ({
          ...marker,
          name,
          color: sectionColor ?? marker.color,
        }))
      )
    },
    [handleTimelineChange, timeline]
  )

  const changeMarkerColor = useCallback(
    (markerId: string, color: string) => {
      handleTimelineChange(
        updateMarkerInTimeline(timeline, markerId, (marker) => ({
          ...marker,
          color,
        }))
      )
    },
    [handleTimelineChange, timeline]
  )

  const duplicateMarkerById = useCallback(
    (markerId: string) => {
      const marker = (timeline.markers ?? []).find((item) => item.id === markerId)
      if (!marker) return

      const duplicateBeat = markerPositionToBeats(marker, timeline.timeSignature) + 0.25
      handleTimelineChange(
        addMarkerToTimeline(timeline, {
          ...marker,
          id: crypto.randomUUID(),
          name: `${marker.name} Copy`,
          time: beatsToTimePosition(duplicateBeat, timeline.timeSignature),
          beat: marker.beat === undefined ? undefined : duplicateBeat,
        })
      )
    },
    [handleTimelineChange, timeline]
  )

  const deleteMarkerById = useCallback(
    (markerId: string) => {
      handleTimelineChange(removeMarkerFromTimeline(timeline, markerId))
    },
    [handleTimelineChange, timeline]
  )

  const moveMarkerInManager = useCallback(
    (markerId: string, direction: -1 | 1) => {
      const markers = [...(timeline.markers ?? [])]
      const markerIndex = markers.findIndex((marker) => marker.id === markerId)
      const nextIndex = markerIndex + direction

      if (markerIndex < 0 || nextIndex < 0 || nextIndex >= markers.length) return

      const [marker] = markers.splice(markerIndex, 1)
      markers.splice(nextIndex, 0, marker)
      handleTimelineChange({
        ...timeline,
        markers,
      })
    },
    [handleTimelineChange, timeline]
  )

  const jumpToMarkerFromManager = useCallback(
    (markerId: string) => {
      const marker = (timeline.markers ?? []).find((item) => item.id === markerId)
      if (!marker) return

      handleSeek(markerPositionToBeats(marker, timeline.timeSignature))
      setIsMarkerManagerOpen(false)
    },
    [handleSeek, timeline.markers, timeline.timeSignature]
  )

  const contextMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!contextMenu) return []

    if (contextMenu.kind === 'clip') {
      const clipId = contextMenu.clipId
      const clipTrack = timeline.tracks.find((track) =>
        track.clips.some((clip) => clip.id === clipId)
      )
      const clip = clipTrack?.clips.find((item) => item.id === clipId)

      return [
        { id: 'cut', label: 'Cut', shortcut: '⌘X', onSelect: handleCutClips },
        { id: 'copy', label: 'Copy', shortcut: '⌘C', onSelect: handleCopyClips },
        {
          id: 'paste',
          label: 'Paste',
          shortcut: '⌘V',
          disabled: clipboardClips.length === 0,
          onSelect: handlePasteClips,
        },
        {
          id: 'duplicate',
          label: 'Duplicate',
          shortcut: '⌘D',
          onSelect: handleDuplicateSelectedClips,
        },
        {
          id: 'split',
          label: 'Split',
          shortcut: '⌘E',
          disabled: !canSplitSelectedClip,
          onSelect: handleSplitSelectedClip,
        },
        {
          id: 'toggle-loop-clip',
          label: clip?.isLooped ? 'Unloop Clip' : 'Loop Clip',
          shortcut: 'L',
          separatorBefore: true,
          disabled: !clip,
          onSelect: () => handleClipLoopToggle(clipId),
        },
        {
          id: 'bounce',
          label: 'Bounce',
          disabled: !clipTrack,
          onSelect: () => {
            if (clipTrack) void handleBounceSelectedTrackInPlace(clipTrack.id)
          },
        },
        {
          id: 'rename',
          label: 'Rename',
          separatorBefore: true,
          onSelect: () => renameClipById(clipId),
        },
        {
          id: 'delete',
          label: 'Delete',
          shortcut: 'Delete',
          danger: true,
          onSelect: handleDeleteSelectedClips,
        },
      ]
    }

    if (contextMenu.kind === 'marker') {
      const marker = (timeline.markers ?? []).find((item) => item.id === contextMenu.markerId)
      const markerBeat = marker ? markerPositionToBeats(marker, timeline.timeSignature) : 0

      return [
        {
          id: 'rename',
          label: 'Rename',
          disabled: !marker,
          onSelect: () => renameMarkerById(contextMenu.markerId),
        },
        {
          id: 'section-name',
          label: 'Name Section',
          disabled: !marker,
          children: SONG_SECTION_MARKER_NAMES.map((name) => ({
            id: `section-${name.toLowerCase()}`,
            label: name,
            onSelect: () => nameMarkerSectionById(contextMenu.markerId, name),
          })),
        },
        {
          id: 'jump',
          label: 'Jump To',
          disabled: !marker,
          onSelect: () => handleSeek(markerBeat),
        },
        {
          id: 'color',
          label: 'Change Color',
          disabled: !marker,
          children: MARKER_COLOR_CHOICES.map((choice) => ({
            id: `color-${choice.id}`,
            label: choice.label,
            onSelect: () => changeMarkerColor(contextMenu.markerId, choice.color),
          })),
        },
        {
          id: 'duplicate',
          label: 'Duplicate',
          disabled: !marker,
          onSelect: () => duplicateMarkerById(contextMenu.markerId),
        },
        {
          id: 'delete',
          label: 'Delete',
          danger: true,
          separatorBefore: true,
          disabled: !marker,
          onSelect: () => deleteMarkerById(contextMenu.markerId),
        },
      ]
    }

    if (contextMenu.kind === 'automation-point') {
      const point = findAutomationPointById(contextMenu.target, contextMenu.pointId)

      return [
        {
          id: 'delete-automation-point',
          label: 'Delete Point',
          shortcut: 'Delete',
          danger: true,
          disabled: !point,
          onSelect: () => handleDeleteAutomationPoint(contextMenu.target, contextMenu.pointId),
        },
        {
          id: 'reset-automation-value',
          label: 'Reset Value',
          disabled: !point,
          onSelect: () => handleResetAutomationPointValue(contextMenu.target, contextMenu.pointId),
        },
        {
          id: 'convert-automation-curve',
          label: 'Convert To Curve',
          disabled: !point,
          onSelect: () =>
            handleConvertAutomationPointToCurve(contextMenu.target, contextMenu.pointId),
        },
        {
          id: 'insert-automation-shape',
          label: 'Insert Shape',
          disabled: !point,
          children: AUTOMATION_SHAPE_PRESETS.map((preset) => ({
            id: `insert-automation-shape-${preset.id}`,
            label: preset.label,
            onSelect: () =>
              handleInsertAutomationShapePreset(contextMenu.target, contextMenu.pointId, preset.id),
          })),
        },
        {
          id: 'copy-automation-value',
          label: 'Copy Value',
          separatorBefore: true,
          disabled: !point,
          onSelect: () => handleCopyAutomationPointValue(contextMenu.target, contextMenu.pointId),
        },
        {
          id: 'paste-automation-value',
          label: 'Paste Value',
          disabled: !point || automationValueClipboard === null,
          onSelect: () => handlePasteAutomationPointValue(contextMenu.target, contextMenu.pointId),
        },
      ]
    }

    const track = timeline.tracks.find((item) => item.id === contextMenu.trackId)
    const frozen = Boolean(track?.frozen)

    return [
      {
        id: 'rename',
        label: 'Rename',
        onSelect: () => renameTrackById(contextMenu.trackId),
      },
      {
        id: 'duplicate',
        label: 'Duplicate',
        onSelect: () => handleDuplicateSelectedTrack(contextMenu.trackId),
      },
      {
        id: 'freeze',
        label: frozen ? 'Unfreeze' : 'Freeze',
        onSelect: () =>
          frozen
            ? handleUnfreezeSelectedTrack(contextMenu.trackId)
            : void handleFreezeSelectedTrack(contextMenu.trackId),
      },
      {
        id: 'convert',
        label: track?.type === 'midi' ? 'Convert to Audio Track' : 'Convert to MIDI Track',
        onSelect: () => handleConvertSelectedTrackType(contextMenu.trackId),
      },
      {
        id: 'delete',
        label: 'Delete',
        danger: true,
        separatorBefore: true,
        disabled: timeline.tracks.length <= 1,
        onSelect: () => handleDeleteSelectedTrack(contextMenu.trackId),
      },
    ]
  }, [
    canSplitSelectedClip,
    clipboardClips.length,
    contextMenu,
    changeMarkerColor,
    deleteMarkerById,
    duplicateMarkerById,
    handleBounceSelectedTrackInPlace,
    handleConvertSelectedTrackType,
    handleConvertAutomationPointToCurve,
    handleCopyClips,
    handleCopyAutomationPointValue,
    handleCutClips,
    handleDeleteAutomationPoint,
    handleDeleteSelectedClips,
    handleDeleteSelectedTrack,
    handleDuplicateSelectedClips,
    handleDuplicateSelectedTrack,
    handleFreezeSelectedTrack,
    handleClipLoopToggle,
    handleInsertAutomationShapePreset,
    handleSeek,
    handlePasteClips,
    handlePasteAutomationPointValue,
    handleResetAutomationPointValue,
    handleSplitSelectedClip,
    handleUnfreezeSelectedTrack,
    findAutomationPointById,
    automationValueClipboard,
    nameMarkerSectionById,
    renameClipById,
    renameMarkerById,
    renameTrackById,
    timeline.markers,
    timeline.timeSignature,
    timeline.tracks,
  ])

  const getOutputRoutingChain = (trackName: string, outputChannelId?: string) => {
    const chain: Array<{ id: string; name: string; color?: string }> = [
      { id: 'track', name: trackName },
    ]
    let nextChannelId = outputChannelId ?? mixerState.masterChannel.id
    const visitedChannelIds = new Set<string>()

    while (nextChannelId && !visitedChannelIds.has(nextChannelId)) {
      visitedChannelIds.add(nextChannelId)

      if (nextChannelId === mixerState.masterChannel.id) {
        chain.push({ id: mixerState.masterChannel.id, name: mixerState.masterChannel.name })
        break
      }

      const bus = mixerState.auxBusChannels.find((channel) => channel.id === nextChannelId)
      if (!bus) {
        chain.push({ id: nextChannelId, name: nextChannelId })
        break
      }

      chain.push({ id: bus.id, name: bus.name, color: bus.color })
      nextChannelId = bus.outputChannelId
    }

    return chain
  }

  const workspaceInspector =
    selectedClip && selectedClipTrack ? (
      <div className="daw-workspace__inspector" role="complementary" aria-label="Inspector">
        <ClipInspector
          clip={selectedClip}
          track={{
            id: selectedClipTrack.id,
            name: selectedClipTrack.name,
            instrumentId: selectedClipTrack.instrumentId,
            instrument: selectedClipTrack.instrument,
          }}
          onClipChange={handleClipMetadataChange}
          onContinuousChangeStart={beginUndoGroup}
          onContinuousChangeEnd={endUndoGroup}
          onOpenEditor={handleOpenSelectedClipInEditor}
        />
      </div>
    ) : selectedTrack ? (
      <div className="daw-workspace__inspector" role="complementary" aria-label="Inspector">
        {(() => {
          const track = selectedTrack
          const mixerChannel = mixerState.trackChannels.find(
            (channel) => channel.trackId === track.id
          )
          const auxBusNames = new Map(
            mixerState.auxBusChannels.map((channel) => [channel.id, channel.name])
          )
          const auxBusColors = new Map(
            mixerState.auxBusChannels.map((channel) => [channel.id, channel.color])
          )
          return (
            <TrackInspector
              track={{
                id: track.id,
                name: track.name,
                type: track.type,
                color: track.color,
                volume: track.volume,
                pan: track.pan,
                eqLow: track.eqLow,
                eqMid: track.eqMid,
                eqHigh: track.eqHigh,
                inserts: mixerChannel?.inserts ?? [],
                sends:
                  mixerChannel?.sends.map((send) => ({
                    ...send,
                    destinationName: auxBusNames.get(send.destinationChannelId),
                    destinationColor: auxBusColors.get(send.destinationChannelId),
                  })) ?? [],
                outputChannelId: mixerChannel?.outputChannelId ?? mixerState.masterChannel.id,
                outputDestinations: mixerChannel
                  ? getMixerOutputDestinations(mixerState, mixerChannel.id)
                  : [],
                outputRoutingChain: getOutputRoutingChain(
                  track.name,
                  mixerChannel?.outputChannelId ?? mixerState.masterChannel.id
                ),
                availableSendDestinations: mixerState.auxBusChannels
                  .filter(
                    (bus) =>
                      !(mixerChannel?.sends ?? []).some(
                        (send) => send.destinationChannelId === bus.id
                      )
                  )
                  .map((bus) => ({ id: bus.id, name: bus.name, color: bus.color })),
                instrumentId: track.instrumentId,
                instrument: track.instrument ?? createDefaultInstrumentSettings(),
              }}
              onTrackNameChange={(name) => handleTrackNameChange(track.id, name)}
              onInstrumentChange={(patch) => handleInstrumentChange(track.id, patch)}
              onImportSample={() => handleImportSampleForTrack(track.id)}
              onPreviewSample={() => handlePreviewSampleForTrack(track.id)}
              onVolumeChange={(value) => handleVolumeChange(track.id, value)}
              onPanChange={(value) => handlePanChange(track.id, value)}
              onEqLowChange={(value) => handleEqLowChange(track.id, value)}
              onEqMidChange={(value) => handleEqMidChange(track.id, value)}
              onEqHighChange={(value) => handleEqHighChange(track.id, value)}
              onContinuousChangeStart={beginUndoGroup}
              onContinuousChangeEnd={endUndoGroup}
              onAddDevice={(insertId, effectType) =>
                handleAddInsertEffect(track.id, insertId, effectType)
              }
              onToggleDevice={(insertId) => handleToggleInsertEnabled(track.id, insertId)}
              onRemoveDevice={(insertId) => handleRemoveInsertEffect(track.id, insertId)}
              onDeviceParamChange={(insertId, params) =>
                handleTrackInsertParamsChange(track.id, insertId, params)
              }
              onCreateSend={(destinationChannelId) =>
                handleCreateSend(track.id, destinationChannelId)
              }
              onRemoveSend={(sendId) => handleRemoveSend(track.id, sendId)}
              onSendDestinationChange={(sendId, destinationChannelId) =>
                handleSendDestinationChange(track.id, sendId, destinationChannelId)
              }
              onSendLevelChange={(sendId, level) => handleSendLevelChange(track.id, sendId, level)}
              onSendModeChange={(sendId, mode) => handleSendModeChange(track.id, sendId, mode)}
              onOutputChange={(destinationChannelId) =>
                mixerChannel && handleChannelOutputChange(mixerChannel.id, destinationChannelId)
              }
            />
          )
        })()}
      </div>
    ) : null
  const shouldShowWorkspaceInspector = activeTab !== 'mixer'

  const busManagerRows = mixerState.auxBusChannels.map((bus) => {
    const activeSends = mixerState.trackChannels.flatMap((channel) =>
      channel.sends
        .filter((send) => send.destinationChannelId === bus.id && send.level > 0 && !send.muted)
        .map((send) => ({ channel, send }))
    )
    const feedingTrackIds = new Set(activeSends.map(({ channel }) => channel.trackId))
    const outputName =
      bus.outputChannelId === mixerState.masterChannel.id
        ? mixerState.masterChannel.name
        : (mixerState.auxBusChannels.find((channel) => channel.id === bus.outputChannelId)?.name ??
          bus.outputChannelId)
    const inserts = bus.inserts
      .filter((insert) => insert.effectType)
      .map((insert) => insert.effectType)
      .join(', ')

    return {
      bus,
      inserts: inserts || 'None',
      outputName,
      activeSendCount: activeSends.length,
      feedingTrackCount: feedingTrackIds.size,
    }
  })
  const pendingDeleteBus = pendingDeleteBusId
    ? (mixerState.auxBusChannels.find((bus) => bus.id === pendingDeleteBusId) ?? null)
    : null
  const pendingDeleteBusSends = pendingDeleteBus
    ? mixerState.trackChannels.flatMap((channel) =>
        channel.sends
          .filter((send) => send.destinationChannelId === pendingDeleteBus.id)
          .map((send) => ({ channel, send }))
      )
    : []
  const pendingDeleteBusTrackNames = Array.from(
    new Set(pendingDeleteBusSends.map(({ channel }) => channel.name))
  )
  const deleteBusReassignTargets = pendingDeleteBus
    ? mixerState.auxBusChannels.filter((bus) => bus.id !== pendingDeleteBus.id)
    : []

  useEffect(() => {
    const closeModalFromBackdrop = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target?.classList.contains('app-confirm-modal__backdrop')) return

      if (isAssetManagerOpen) {
        handleCloseAssetManager()
        return
      }
      if (pendingDeleteBus) {
        handleCancelDeleteBus()
        return
      }
      if (isBusManagerOpen) {
        handleCloseBusManager()
        return
      }
      if (isMarkerManagerOpen) {
        handleCloseMarkerManager()
        return
      }
      if (isAboutDialogOpen) {
        handleCloseAboutDialog()
        return
      }
      if (isShortcutCheatSheetOpen) {
        handleCloseShortcuts()
        return
      }
      if (isQuickStartGuideOpen) {
        handleCloseQuickStartGuide()
        return
      }
      if (pendingSaveAsDuplicate) {
        cancelSaveAsDuplicate()
        return
      }
      if (isSaveAsOpen) {
        cancelSaveAs()
        return
      }
      if (pendingDeleteSavedProjectId) {
        cancelDeleteSavedProject()
        return
      }
      if (isSavedProjectPickerOpen) {
        closeSavedProjectPicker()
        return
      }
      if (isOpenProjectChooserOpen) {
        closeOpenProjectChooser()
        return
      }
      if (pendingRenameClip) {
        cancelRenameClip()
        return
      }
      if (pendingDeleteTrack) {
        cancelDeleteTrack()
        return
      }
      if (pendingInstrumentChange) {
        cancelPendingInstrumentChange()
        return
      }
      if (pendingTimeSignatureChange) {
        cancelTimeSignatureChange()
        return
      }
      if (isProjectSettingsOpen) {
        handleCancelProjectSettings()
        return
      }
      if (pendingAudioImport) {
        cancelAudioImportPreview()
        return
      }
      if (pendingProjectExport) {
        cancelProjectExportPreview()
        return
      }
      if (isOpenProjectConfirmOpen) {
        cancelOpenProject()
        return
      }
      if (isNewProjectConfirmOpen) {
        cancelNewProject()
        return
      }
      if (isNewProjectNameModalOpen) {
        setIsNewProjectNameModalOpen(false)
        return
      }
      if (pendingRecoveryPrompt) {
        handleDiscardRecovery()
      }
    }

    document.addEventListener('click', closeModalFromBackdrop)
    return () => {
      document.removeEventListener('click', closeModalFromBackdrop)
    }
  }, [
    cancelAudioImportPreview,
    cancelDeleteSavedProject,
    cancelDeleteTrack,
    cancelNewProject,
    cancelOpenProject,
    cancelPendingInstrumentChange,
    cancelProjectExportPreview,
    cancelRenameClip,
    cancelSaveAs,
    cancelSaveAsDuplicate,
    cancelTimeSignatureChange,
    closeSavedProjectPicker,
    closeOpenProjectChooser,
    handleCancelDeleteBus,
    handleCancelProjectSettings,
    handleCloseAboutDialog,
    handleCloseAssetManager,
    handleCloseBusManager,
    handleCloseMarkerManager,
    handleCloseQuickStartGuide,
    handleCloseShortcuts,
    handleDiscardRecovery,
    isAboutDialogOpen,
    isAssetManagerOpen,
    isBusManagerOpen,
    isMarkerManagerOpen,
    isNewProjectConfirmOpen,
    isNewProjectNameModalOpen,
    isOpenProjectConfirmOpen,
    isProjectSettingsOpen,
    isQuickStartGuideOpen,
    isSaveAsOpen,
    isSavedProjectPickerOpen,
    isOpenProjectChooserOpen,
    isShortcutCheatSheetOpen,
    pendingAudioImport,
    pendingDeleteBus,
    pendingDeleteSavedProjectId,
    pendingDeleteTrack,
    pendingInstrumentChange,
    pendingProjectExport,
    pendingRecoveryPrompt,
    pendingRenameClip,
    pendingSaveAsDuplicate,
    pendingTimeSignatureChange,
  ])

  const quickSendControlsByTrackId = Object.fromEntries(
    mixerState.trackChannels.map((channel) => [
      channel.trackId,
      {
        sends: channel.sends.map((send) => {
          const destination = mixerState.auxBusChannels.find(
            (bus) => bus.id === send.destinationChannelId
          )

          return {
            id: send.id,
            destinationChannelId: send.destinationChannelId,
            destinationName: destination?.name ?? send.destinationChannelId,
            destinationColor: destination?.color,
            level: send.level,
            mode: send.mode ?? 'post',
          }
        }),
        destinations: mixerState.auxBusChannels.map((bus) => ({
          id: bus.id,
          name: bus.name,
          color: bus.color,
        })),
      },
    ])
  )
  useEffect(() => {
    if (!transientStatus) return
    if (transientStatus.durationMs === null) return

    const timeoutId = window.setTimeout(() => {
      setTransientStatus((current) => (current?.id === transientStatus.id ? null : current))
    }, transientStatus.durationMs)

    return () => window.clearTimeout(timeoutId)
  }, [transientStatus])

  useEffect(() => {
    if (!isDirty || isCreatingNewProject || hasSaveFailedStatus || storageStatus === 'saving') {
      clearDirtyNoticeTimer()
      dirtyNoticeProjectKeyRef.current = null
      if (!isDirty || hasSaveFailedStatus || storageStatus === 'saving') {
        setTransientStatus((current) => (current?.kind === 'unsaved' ? null : current))
      }
      return
    }

    const currentProjectKey = projectId ?? recoveryProjectIdRef.current
    const isNewDirtyNoticeSession =
      dirtyNoticeSessionRef.current !== dirtySessionId ||
      dirtyNoticeProjectKeyRef.current !== currentProjectKey

    if (!isNewDirtyNoticeSession && dirtyNoticeTimerRef.current !== null) return

    if (isNewDirtyNoticeSession) {
      clearDirtyNoticeTimer()
      dirtyNoticeSessionRef.current = dirtySessionId
      dirtyNoticeProjectKeyRef.current = currentProjectKey
    }

    const showUnsavedChanges = () => {
      if (
        !isDirtyRef.current ||
        dirtyNoticeSessionRef.current !== dirtySessionId ||
        dirtyNoticeProjectKeyRef.current !== currentProjectKey
      ) {
        return
      }

      dirtyNoticeTimerRef.current = null
      showTransientStatus('Unsaved changes', 'info', {
        id: 'transient-save-unsaved',
        kind: 'unsaved',
        durationMs: null,
      })
    }

    if (autoSaveIntervalSeconds === 0) {
      showUnsavedChanges()
      return
    }

    dirtyNoticeTimerRef.current = window.setTimeout(showUnsavedChanges, UNSAVED_STATUS_DELAY_MS)
  }, [
    autoSaveIntervalSeconds,
    clearDirtyNoticeTimer,
    dirtySessionId,
    hasSaveFailedStatus,
    isCreatingNewProject,
    isDirty,
    projectId,
    showTransientStatus,
    storageStatus,
  ])

  useEffect(() => clearDirtyNoticeTimer, [clearDirtyNoticeTimer])

  useEffect(() => {
    if (storageStatus !== 'saving') return

    setTransientStatus((current) =>
      current?.kind === 'unsaved' || current?.kind === 'saved' ? null : current
    )
  }, [storageStatus])

  useEffect(() => {
    if (!playbackMessage || isPersistentStatusText(playbackMessage.text)) return

    showTransientStatus(playbackMessage.text, getTransientStatusTone(playbackMessage.text))
  }, [playbackMessage, showTransientStatus])

  useEffect(() => {
    if (
      !trackRenderMessage ||
      isPersistentStatusText(trackRenderMessage.text) ||
      isContextualTrackRenderStatus(trackRenderMessage.text)
    ) {
      return
    }

    showTransientStatus(trackRenderMessage.text, getTransientStatusTone(trackRenderMessage.text))
  }, [showTransientStatus, trackRenderMessage])

  useEffect(() => {
    if (storageStatus !== 'idle' || lastSavedAt === null || isDirty) return

    const statusKey = `${lastSaveSource ?? 'unknown'}:${lastSavedAt}`
    if (lastSavedStatusKeyRef.current === statusKey) return

    lastSavedStatusKeyRef.current = statusKey
    showTransientStatus(
      lastSaveSource === 'creation'
        ? 'Project created'
        : 'Saved',
      'success',
      {
        kind: 'saved',
        durationMs:
          lastSaveSource === 'creation' ? TRANSIENT_STATUS_DURATION_MS : SAVED_STATUS_DURATION_MS,
      }
    )
  }, [isDirty, lastSavedAt, lastSaveSource, showTransientStatus, storageStatus])

  useEffect(() => {
    renderJobs.forEach((job) => {
      const previousStatus = renderJobStatusRef.current[job.id]

      if (previousStatus !== job.status && job.status === 'complete') {
        const message =
          job.kind === 'freeze'
            ? 'Track Frozen'
            : job.kind === 'bounce'
              ? 'Bounce Complete'
              : 'Export Complete'
        showTransientStatus(message, 'success')
      }
    })

    renderJobStatusRef.current = Object.fromEntries(renderJobs.map((job) => [job.id, job.status]))
  }, [renderJobs, showTransientStatus])

  const activeRenderJob = renderJobs.find(
    (job) =>
      (job.status === 'queued' || job.status === 'rendering') &&
      (exportStatus !== 'exporting' || (job.kind !== 'wav-export' && job.kind !== 'stem-export'))
  )
  const failedRenderJob = renderJobs.find((job) => job.status === 'error')
  const statusMessages = useMemo<StatusMessage[]>(() => {
    const messages: StatusMessage[] = []

    if (recordingState === 'requesting-permission') {
      messages.push({
        id: 'recording-permission',
        category: 'contextual',
        tone: 'info',
        content: 'Requesting microphone access...',
      })
    }

    if (recordingState === 'stopping') {
      messages.push({
        id: 'recording-stopping',
        category: 'contextual',
        tone: 'info',
        content: 'Stopping recording...',
      })
    }

    if (effectiveRecordingState === 'countdown' && effectiveCountdownValue !== null) {
      messages.push({
        id: 'recording-count-in',
        category: 'contextual',
        tone: 'info',
        content: `Count-in: ${effectiveCountdownValue}`,
      })
    }

    if (effectiveRecordingState === 'recording' && recordingTargetLabel) {
      messages.push({
        id: 'recording-target',
        category: 'contextual',
        tone: 'info',
        content: `Recording to ${recordingTargetLabel}`,
      })
    }

    if (audioImportProgress) {
      messages.push({
        id: 'audio-import',
        category: 'contextual',
        tone: 'info',
        content: audioImportProgress,
      })
    }

    if (isCreatingNewProject) {
      messages.push({
        id: 'project-creating',
        category: 'contextual',
        tone: 'info',
        content: 'Creating project...',
      })
    } else if (storageStatus === 'saving' && !hasSaveFailedStatus) {
      messages.push({
        id: 'storage-saving',
        category: 'contextual',
        tone: 'info',
        content: 'Saving...',
      })
    }

    if (trackRenderMessage && isContextualTrackRenderStatus(trackRenderMessage.text)) {
      messages.push({
        id: `track-render-contextual-${trackRenderMessage.id}`,
        category: 'contextual',
        tone: 'info',
        content: trackRenderMessage.text,
      })
    }

    if (activeRenderJob) {
      messages.push({
        id: `render-${activeRenderJob.id}`,
        category: 'contextual',
        tone: 'info',
        content: (
          <>
            <span>
              {activeRenderJob.phase === 'loading' && 'Loading audio...'}
              {activeRenderJob.phase === 'rendering' && 'Rendering...'}
              {activeRenderJob.phase === 'encoding' && 'Encoding WAV...'}
              {activeRenderJob.phase === 'complete' && 'Done'}
              {!activeRenderJob.phase && activeRenderJob.label}
            </span>
            <span className="status-bar__progress">
              {Math.round(activeRenderJob.progress * 100)}%
            </span>
          </>
        ),
        onDismiss: activeRenderJob.cancellable
          ? () => cancelRenderJob(activeRenderJob.id)
          : undefined,
        dismissLabel: 'Cancel render',
      })
    }

    if (exportStatus === 'exporting') {
      messages.push({
        id: 'exporting',
        category: 'contextual',
        tone: 'info',
        content: (
          <>
            <span>
              {exportPhase === 'loading' && 'Loading audio...'}
              {exportPhase === 'rendering' && 'Rendering...'}
              {exportPhase === 'encoding' && 'Encoding WAV...'}
              {exportPhase === 'complete' && 'Done'}
            </span>
            <span className="status-bar__progress">{Math.round(exportProgress * 100)}%</span>
          </>
        ),
        onDismiss: cancelExport,
        dismissLabel: 'Cancel export',
      })
    }

    if (recordingError) {
      messages.push({
        id: 'recording-error',
        category: 'persistent',
        tone: 'error',
        content: recordingError,
        onDismiss: () => setRecordingError(null),
      })
    }

    if (playbackMessage && isPersistentStatusText(playbackMessage.text)) {
      messages.push({
        id: `playback-persistent-${playbackMessage.id}`,
        category: 'persistent',
        tone: 'error',
        content: playbackMessage.text,
        onDismiss: () => setPlaybackMessage(null),
      })
    }

    if (trackRenderMessage && isPersistentStatusText(trackRenderMessage.text)) {
      messages.push({
        id: `track-render-persistent-${trackRenderMessage.id}`,
        category: 'persistent',
        tone: 'error',
        content: trackRenderMessage.text,
        onDismiss: () => setTrackRenderMessage(null),
      })
    }

    if (hasSaveFailedStatus) {
      messages.push({
        id: 'storage-save-error',
        category: 'persistent',
        tone: 'error',
        content: 'Save failed',
        onDismiss: () => {
          setHasSaveFailedStatus(false)
          clearStorageError()
        },
      })
    } else if (storageError) {
      messages.push({
        id: 'storage-error',
        category: 'persistent',
        tone: 'error',
        content: storageError,
        onDismiss: clearStorageError,
      })
    }

    if (exportError) {
      messages.push({
        id: 'export-error',
        category: 'persistent',
        tone: 'error',
        content: exportError,
        onDismiss: clearExportError,
      })
    }

    if (failedRenderJob) {
      messages.push({
        id: `failed-render-${failedRenderJob.id}`,
        category: 'persistent',
        tone: 'error',
        content: failedRenderJob.error ?? `${failedRenderJob.label} failed`,
        onDismiss: clearCompletedRenderJobs,
      })
    }

    if (transientStatus) {
      messages.push({
        id: transientStatus.id,
        category: 'transient',
        tone: transientStatus.tone,
        content: transientStatus.text,
        durationMs: transientStatus.durationMs,
      })
    }

    return messages
  }, [
    activeRenderJob,
    audioImportProgress,
    cancelExport,
    cancelRenderJob,
    clearCompletedRenderJobs,
    clearExportError,
    clearStorageError,
    effectiveCountdownValue,
    effectiveRecordingState,
    exportError,
    exportPhase,
    exportProgress,
    exportStatus,
    hasSaveFailedStatus,
    isCreatingNewProject,
    failedRenderJob,
    playbackMessage,
    recordingError,
    recordingState,
    recordingTargetLabel,
    setPlaybackMessage,
    setTrackRenderMessage,
    storageError,
    storageStatus,
    trackRenderMessage,
    transientStatus,
  ])
  const timelineWorkspace = (
    <TimelineContainer
      timeline={timeline}
      onTimelineChange={handleTimelineChange}
      playheadSeconds={currentTime}
      selectedClipId={selectedClipId}
      selectedClipIds={activeSelectedClipIds}
      onSelectedClipChange={selectClip}
      onSelectedClipIdsChange={selectClips}
      onClipContextMenu={handleClipContextMenu}
      onMarkerContextMenu={handleMarkerContextMenu}
      onAutomationPointContextMenu={handleAutomationPointContextMenu}
      onClipChange={handleTimelineClipChange}
      onTimeSelectionChange={handleTimeSelectionChange}
      onCreateMidiClip={handleCreateMidiClip}
      onSeek={handleSeek}
      onLoopRegionChange={handleLoopRegionChange}
      onVolumeChange={handleVolumeChange}
      selectedTrackId={selectedTrackId ?? selectedClipTrack?.id ?? null}
      quickSendControlsByTrackId={quickSendControlsByTrackId}
      onSelectTrack={handleTrackSelect}
      onTrackContextMenu={handleTrackContextMenu}
      onToggleArm={handleToggleArm}
      onToggleMute={handleToggleMute}
      onToggleSolo={handleToggleSolo}
      onToggleFolderCollapse={handleToggleFolderCollapse}
      onQuickSendCreate={handleCreateSend}
      onQuickSendLevelChange={handleSendLevelChange}
      onQuickSendModeChange={handleSendModeChange}
      recordingState={effectiveRecordingState}
      mediaRecorder={mediaRecorder}
      viewCommand={timelineViewCommand}
      markerCommand={timelineMarkerCommand}
      isPlayheadFollowActive={isPlaying || effectiveRecordingState === 'recording'}
      playheadFollowResetKey={playheadFollowResetKey}
      automationVisible={isAutomationVisible}
      automationLaneTargetsByTrack={automationLaneTargetsByTrack}
      automationParameterTargetsByTrack={automationParameterTargetsByTrack}
      onAutomationToggle={toggleAutomationVisibility}
      onAutomationChange={handleAutomationChange}
      onAutomationEditStart={handleAutomationEditStart}
      onAutomationEditEnd={handleAutomationEditEnd}
      onAutomationLaneCollapseToggle={handleAutomationLaneCollapseToggle}
      onAutomationTargetAdd={handleAutomationTargetAdd}
      onSampleDrop={assignSampleFileToTrack}
      onAudioFilesDrop={handleTimelineAudioFilesDrop}
      snapEnabled={isTimelineSnapEnabled}
    />
  )

  const recoveryProjectName =
    pendingRecoveryPrompt?.savedProject?.name ??
    pendingRecoveryPrompt?.snapshot.project.name ??
    'Untitled Project'
  const recoverySavedAt = pendingRecoveryPrompt?.savedProject?.updatedAt ?? null
  const recoverySavedLabel =
    recoverySavedAt === null ? 'No saved version' : formatProjectModifiedDate(recoverySavedAt)
  const recoveryUpdatedAt = pendingRecoveryPrompt?.snapshot.updatedAt ?? null
  const recoveryUpdatedLabel =
    recoveryUpdatedAt === null ? '-' : formatProjectModifiedDate(recoveryUpdatedAt)
  const recoveryDelayLabel =
    recoveryUpdatedAt === null ? null : formatRecoveryDelay(recoverySavedAt, recoveryUpdatedAt)
  const filteredKeyboardShortcutSections = useMemo(() => {
    const normalizedQuery = shortcutSearchQuery.trim().toLowerCase()
    if (!normalizedQuery) return keyboardShortcutReference

    return keyboardShortcutReference
      .map((section) => {
        const sectionMatches = section.title.toLowerCase().includes(normalizedQuery)
        const items = sectionMatches
          ? section.items
          : section.items.filter((item) =>
              `${item.shortcut} ${item.description}`.toLowerCase().includes(normalizedQuery)
            )

        return { ...section, items }
      })
      .filter((section) => section.items.length > 0)
  }, [shortcutSearchQuery])
  const shortcutResultCount = filteredKeyboardShortcutSections.reduce(
    (total, section) => total + section.items.length,
    0
  )

  return (
    <div className="app">
      <AppHeader
        isExporting={exportStatus === 'exporting'}
        projectName={projectName}
        isDirty={isDirty}
        onProjectNameChange={handleProjectNameChange}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onCut={handleCutClips}
        onCopy={handleCopyClips}
        onPaste={handlePasteClips}
        onSplitClip={handleSplitSelectedClip}
        onLoopFromSelection={handleLoopFromTimeSelection}
        onDuplicateSelection={handleDuplicateTimeSelection}
        onDeleteTime={handleDeleteTimeSelection}
        onBounceSelection={() => {
          void handleBounceTimeSelection()
        }}
        onSelectAll={handleSelectAllClips}
        canCut={activeSelectedClipIds.length > 0}
        canCopy={activeSelectedClipIds.length > 0}
        canPaste={clipboardClips.length > 0}
        canSplitClip={canSplitSelectedClip}
        canUseTimeSelection={hasTimeSelection}
        canSelectAll={timeline.tracks.some((track) => track.clips.length > 0)}
        onNewProject={handleNewProject}
        onSaveProject={handleSave}
        onSaveAsProject={handleSaveAs}
        onLoadProject={handleOpenProjectChooser}
        onImportAudio={handleImportAudio}
        onOpenSavedProjects={() => {
          void handleOpenSavedProjects()
        }}
        recentProjects={fileMenuRecentProjects}
        onOpenRecentProject={handleOpenRecentProject}
        onRefreshRecentProjects={() => {
          void refreshRecentProjects()
        }}
        onExportProjectFile={handleExportProjectFile}
        onExportWAV={() => {
          void handleExport()
        }}
        onExportStems={() => {
          void handleExportStems()
        }}
        onShowProjectSettings={handleShowProjectSettings}
        onShowTimeline={showTimelineTab}
        onShowPianoRoll={showPianoRollTab}
        onShowDrumEditor={showDrumEditorTab}
        onShowMixer={showMixerTab}
        onShowMarkerManager={handleShowMarkerManager}
        onShowBusManager={handleShowBusManager}
        onShowAssetManager={handleShowAssetManager}
        onTimelineZoomIn={handleTimelineZoomIn}
        onTimelineZoomOut={handleTimelineZoomOut}
        onTimelineFitToWindow={handleTimelineFitToWindow}
        onShowQuickStartGuide={handleShowQuickStartGuide}
        onShowShortcuts={handleShowShortcuts}
        onShowAbout={handleShowAboutDialog}
        onAddTrack={() => handleAddTrack('audio')}
        onAddMidiTrack={() => handleAddTrack('midi')}
        onAddDrumTrack={() => handleAddTrack('midi', 'drum')}
        onAddFolderTrack={handleAddFolderTrack}
        onAddBusTrack={handleAddBusTrack}
        busPresets={busPresets}
        onAddBusPreset={handleAddBusFromPreset}
        selectedTrackType={selectedTrack?.type ?? null}
        selectedTrackFrozen={Boolean(selectedTrack?.frozen)}
        onConvertSelectedTrackType={
          selectedTrackId && selectedTrack?.type !== 'folder'
            ? handleConvertSelectedTrackType
            : undefined
        }
        onDuplicateTrack={selectedTrackId ? handleDuplicateSelectedTrack : undefined}
        onFreezeTrack={
          selectedTrackId && selectedTrack?.type !== 'folder'
            ? () => void handleFreezeSelectedTrack()
            : undefined
        }
        onUnfreezeTrack={
          selectedTrackId && selectedTrack?.type !== 'folder'
            ? handleUnfreezeSelectedTrack
            : undefined
        }
        onBounceInPlace={
          selectedTrackId && selectedTrack?.type !== 'folder'
            ? () => void handleBounceSelectedTrackInPlace()
            : undefined
        }
        onDeleteTrack={
          selectedTrackId && timeline.tracks.length > 1 ? handleDeleteSelectedTrack : undefined
        }
      />
      <main className="app-main">
        {pendingRecoveryPrompt && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-recovery-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="project-recovery-title"
            >
              <h2 id="project-recovery-title" className="app-confirm-modal__title">
                Recover Unsaved Changes?
              </h2>
              <p className="app-confirm-modal__copy">
                WaveForge found unsaved work from your previous session.
              </p>
              <dl className="app-recovery-modal__meta">
                <div>
                  <dt>Project</dt>
                  <dd>{recoveryProjectName}</dd>
                </div>
                <div>
                  <dt>Last Saved</dt>
                  <dd>{recoverySavedLabel}</dd>
                </div>
                <div>
                  <dt>Recovered Version</dt>
                  <dd>{recoveryUpdatedLabel}</dd>
                </div>
              </dl>
              <p className="app-confirm-modal__copy">
                The recovered version contains changes made after your last save.
              </p>
              {recoveryDelayLabel ? (
                <p className="app-confirm-modal__copy">{recoveryDelayLabel}</p>
              ) : null}
              <div className="app-confirm-modal__actions app-recovery-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleRecoverProject}
                >
                  Recover Unsaved Work
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={handleOpenSavedRecoveryVersion}
                  disabled={!pendingRecoveryPrompt.savedProject}
                >
                  Open Last Saved Version
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--danger"
                  onClick={handleDiscardRecovery}
                >
                  Discard Recovery
                </button>
              </div>
            </div>
          </div>
        )}
        {shouldShowStartupProjectModal && (
          <StartupProjectModal
            onCreateProject={handleStartupCreateProject}
            onOpenSavedProjects={handleStartupOpenSavedProjects}
            onOpenProjectFile={handleStartupOpenProjectFile}
            title="Welcome to WaveForge"
            createButtonLabel="Create New Project"
            isCreatingProject={isCreatingNewProject}
            createError={newProjectCreateError}
            onClearCreateError={() => setNewProjectCreateError(null)}
          />
        )}
        {isNewProjectNameModalOpen && (
          <StartupProjectModal
            onCreateProject={handleNewProjectCreate}
            isCreatingProject={isCreatingNewProject}
            createError={newProjectCreateError}
            onClearCreateError={() => setNewProjectCreateError(null)}
          />
        )}
        {isNewProjectConfirmOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-project-confirm-title"
            >
              <h2 id="new-project-confirm-title" className="app-confirm-modal__title">
                Create new project?
              </h2>
              <p className="app-confirm-modal__copy">
                You have unsaved changes. Creating a new project will discard them unless you export
                your current project first.
              </p>
              <div className="app-confirm-modal__actions">
                <button type="button" className="app-confirm-modal__btn" onClick={cancelNewProject}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--danger"
                  onClick={confirmNewProject}
                >
                  New Project
                </button>
              </div>
            </div>
          </div>
        )}
        {isOpenProjectChooserOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="open-project-chooser-title"
            >
              <h2 id="open-project-chooser-title" className="app-confirm-modal__title">
                Open Project
              </h2>
              <div className="app-confirm-modal__actions app-confirm-modal__actions--stacked">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleChooseSavedProjectSource}
                >
                  Open Saved Project
                  <span className="app-confirm-modal__btn-detail">
                    Open a project saved in this browser.
                  </span>
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={handleChooseComputerProjectSource}
                >
                  Open From Computer
                  <span className="app-confirm-modal__btn-detail">
                    Open a WaveForge project file from your device.
                  </span>
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={closeOpenProjectChooser}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
        {isOpenProjectConfirmOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="open-project-confirm-title"
            >
              <h2 id="open-project-confirm-title" className="app-confirm-modal__title">
                Open project?
              </h2>
              <p className="app-confirm-modal__copy">
                You have unsaved changes. Opening another project will discard them.
              </p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelOpenProject}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={confirmOpenProject}
                >
                  Open Project
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingProjectExport && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-export-preview-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="project-export-preview-title"
            >
              <div className="app-export-preview-modal__header">
                <span className="app-export-preview-modal__icon" aria-hidden="true">
                  <FileJson size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="project-export-preview-title" className="app-confirm-modal__title">
                    Export Project JSON
                  </h2>
                  <p className="app-confirm-modal__copy">
                    A compact project file for structure-only backup and review.
                  </p>
                </div>
              </div>

              <ul className="app-export-preview-modal__list" aria-label="Export includes">
                <li>Small</li>
                <li>Structure only</li>
                <li>Does not include recordings/samples</li>
              </ul>

              <dl className="app-export-preview-modal__metadata" aria-label="Project metadata">
                <div>
                  <dt>Author</dt>
                  <dd>{projectMetadata.author || '-'}</dd>
                </div>
                <div>
                  <dt>Genre</dt>
                  <dd>{projectMetadata.genre || '-'}</dd>
                </div>
                <div>
                  <dt>Notes</dt>
                  <dd>{projectMetadata.notes || '-'}</dd>
                </div>
                <div>
                  <dt>BPM</dt>
                  <dd>{timeline.bpm}</dd>
                </div>
                <div>
                  <dt>Time Signature</dt>
                  <dd>
                    {timeline.timeSignature[0]}/{timeline.timeSignature[1]}
                  </dd>
                </div>
                <div>
                  <dt>Created</dt>
                  <dd>{formatProjectMetadataDate(projectMetadata.createdDate)}</dd>
                </div>
                <div>
                  <dt>Last Modified</dt>
                  <dd>{formatProjectMetadataDate(projectMetadata.lastModified)}</dd>
                </div>
              </dl>

              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelProjectExportPreview}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={confirmProjectExportPreview}
                >
                  Export JSON
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingAudioImport && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-audio-import-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="audio-import-preview-title"
            >
              <h2 id="audio-import-preview-title" className="app-confirm-modal__title">
                Preview Audio Import
              </h2>
              <p className="app-confirm-modal__copy">
                Review {pendingAudioImport.items.length}{' '}
                {pendingAudioImport.items.length === 1 ? 'file' : 'files'} before creating timeline
                clips.
              </p>
              <div className="app-audio-import-modal__list">
                {pendingAudioImport.items.map((item) => (
                  <div key={item.id} className="app-audio-import-modal__item">
                    <div className="app-audio-import-modal__meta">
                      <strong>{item.filename}</strong>
                      <span>{formatProjectDuration(item.duration)}</span>
                    </div>
                    <div
                      className="app-audio-import-modal__waveform"
                      aria-label="Waveform thumbnail"
                    >
                      {item.waveformData.slice(0, 48).map((sample, index) => (
                        <span
                          // Waveform samples do not have stable identity beyond this thumbnail.
                          key={`${item.id}:${index}`}
                          style={{
                            height: `${Math.max(10, Math.min(100, Math.abs(sample) * 100))}%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelAudioImportPreview}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={confirmAudioImportPreview}
                >
                  Create Clips
                </button>
              </div>
            </div>
          </div>
        )}
        {isProjectSettingsOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <form
              className="app-confirm-modal app-project-settings-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="project-settings-title"
              onSubmit={(event) => {
                event.preventDefault()
                confirmProjectSettings()
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  handleCancelProjectSettings()
                }
              }}
            >
              <h2 id="project-settings-title" className="app-confirm-modal__title">
                Project Settings
              </h2>
              <p className="app-confirm-modal__copy">
                Set the project identity, tempo, meter, and recording defaults used by the
                transport.
              </p>
              <div className="app-project-settings-modal__grid">
                <label
                  className="app-project-settings-modal__field app-project-settings-modal__field--wide"
                  htmlFor="project-settings-name"
                >
                  <span className="app-project-settings-modal__label">Project name</span>
                  <input
                    id="project-settings-name"
                    className="app-project-settings-modal__input"
                    aria-label="Project name"
                    value={projectSettingsDraft.projectName}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('projectName', event.target.value)
                    }
                    autoFocus
                  />
                  <span className="app-project-settings-modal__hint">
                    Used for saves, exports, and the project header.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field"
                  htmlFor="project-settings-author"
                >
                  <span className="app-project-settings-modal__label">Project Author</span>
                  <input
                    id="project-settings-author"
                    className="app-project-settings-modal__input"
                    autoComplete="name"
                    value={projectSettingsDraft.author}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('author', event.target.value)
                    }
                  />
                  <span className="app-project-settings-modal__hint">
                    Credit shown in browser and exports.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field"
                  htmlFor="project-settings-genre"
                >
                  <span className="app-project-settings-modal__label">Genre</span>
                  <input
                    id="project-settings-genre"
                    className="app-project-settings-modal__input"
                    autoComplete="off"
                    value={projectSettingsDraft.genre}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('genre', event.target.value)
                    }
                  />
                  <span className="app-project-settings-modal__hint">
                    Optional style or catalog tag.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field app-project-settings-modal__field--wide"
                  htmlFor="project-settings-notes"
                >
                  <span className="app-project-settings-modal__label">Notes</span>
                  <textarea
                    id="project-settings-notes"
                    className="app-project-settings-modal__input app-project-settings-modal__textarea"
                    value={projectSettingsDraft.notes}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('notes', event.target.value)
                    }
                  />
                  <span className="app-project-settings-modal__hint">
                    Session notes, collaborators, mix reminders, or release context.
                  </span>
                </label>
                <div className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">Created Date</span>
                  <span className="app-project-settings-modal__readonly">
                    {formatProjectMetadataDate(projectSettingsDraft.createdDate)}
                  </span>
                </div>
                <div className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">Last Modified</span>
                  <span className="app-project-settings-modal__readonly">
                    {formatProjectMetadataDate(projectSettingsDraft.lastModified)}
                  </span>
                </div>
                <label className="app-project-settings-modal__field" htmlFor="project-settings-bpm">
                  <span className="app-project-settings-modal__label">BPM</span>
                  <input
                    id="project-settings-bpm"
                    className="app-project-settings-modal__input"
                    aria-label="BPM"
                    inputMode="decimal"
                    aria-invalid={projectSettingsError?.startsWith('BPM') ? 'true' : undefined}
                    aria-describedby={
                      projectSettingsError?.startsWith('BPM')
                        ? 'project-settings-bpm-hint project-settings-error'
                        : 'project-settings-bpm-hint'
                    }
                    value={projectSettingsDraft.bpm}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('bpm', event.target.value)
                    }
                  />
                  <span id="project-settings-bpm-hint" className="app-project-settings-modal__hint">
                    Quarter-note beats per minute, {MIN_PROJECT_BPM}-{MAX_PROJECT_BPM}.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field"
                  htmlFor="project-settings-numerator"
                >
                  <span className="app-project-settings-modal__label">
                    Time signature numerator
                  </span>
                  <input
                    id="project-settings-numerator"
                    className="app-project-settings-modal__input"
                    aria-label="Time signature numerator"
                    inputMode="numeric"
                    aria-invalid={
                      projectSettingsError?.startsWith('Time signature numerator')
                        ? 'true'
                        : undefined
                    }
                    aria-describedby={
                      projectSettingsError?.startsWith('Time signature numerator')
                        ? 'project-settings-numerator-hint project-settings-error'
                        : 'project-settings-numerator-hint'
                    }
                    value={projectSettingsDraft.numerator}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('numerator', event.target.value)
                    }
                  />
                  <span
                    id="project-settings-numerator-hint"
                    className="app-project-settings-modal__hint"
                  >
                    Beats per bar, 1-32.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field"
                  htmlFor="project-settings-denominator"
                >
                  <span className="app-project-settings-modal__label">
                    Time signature denominator
                  </span>
                  <select
                    id="project-settings-denominator"
                    className="app-project-settings-modal__input"
                    aria-label="Time signature denominator"
                    aria-invalid={
                      projectSettingsError?.startsWith('Time signature denominator')
                        ? 'true'
                        : undefined
                    }
                    aria-describedby={
                      projectSettingsError?.startsWith('Time signature denominator')
                        ? 'project-settings-denominator-hint project-settings-error'
                        : 'project-settings-denominator-hint'
                    }
                    value={projectSettingsDraft.denominator}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('denominator', event.target.value)
                    }
                  >
                    {TIME_SIGNATURE_DENOMINATORS.map((denominator) => (
                      <option key={denominator} value={denominator}>
                        {denominator}
                      </option>
                    ))}
                  </select>
                  <span
                    id="project-settings-denominator-hint"
                    className="app-project-settings-modal__hint"
                  >
                    Beat unit for the bar.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field"
                  htmlFor="project-settings-count-in"
                >
                  <span className="app-project-settings-modal__label">Count-in default</span>
                  <select
                    id="project-settings-count-in"
                    className="app-project-settings-modal__input"
                    value={projectSettingsDraft.countInMode}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange(
                        'countInMode',
                        event.target.value as CountInMode
                      )
                    }
                  >
                    <option value="off">Off</option>
                    <option value="1-bar">1 Bar</option>
                    <option value="2-bars">2 Bars</option>
                  </select>
                  <span className="app-project-settings-modal__hint">
                    Default pre-roll before recording.
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__checkbox app-project-settings-modal__field--wide"
                  htmlFor="project-settings-metronome"
                >
                  <input
                    id="project-settings-metronome"
                    type="checkbox"
                    checked={projectSettingsDraft.metronomeEnabled}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('metronomeEnabled', event.target.checked)
                    }
                  />
                  <span>
                    <strong>Metronome default</strong>
                    <small>Enable the click from the transport by default for this session.</small>
                  </span>
                </label>
                <label
                  className="app-project-settings-modal__field app-project-settings-modal__field--wide"
                  htmlFor="project-settings-auto-save"
                >
                  <span className="app-project-settings-modal__label">Auto-save interval</span>
                  <select
                    id="project-settings-auto-save"
                    className="app-project-settings-modal__input"
                    value={projectSettingsDraft.autoSaveIntervalSeconds}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange(
                        'autoSaveIntervalSeconds',
                        Number(event.target.value) as AutoSaveIntervalSeconds
                      )
                    }
                  >
                    {AUTO_SAVE_INTERVAL_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <span className="app-project-settings-modal__hint">
                    Saves dirty projects to this browser when playback is not exporting or
                    recording.
                  </span>
                </label>
              </div>
              {projectSettingsError && (
                <p
                  id="project-settings-error"
                  className="app-project-settings-modal__error"
                  role="alert"
                >
                  {projectSettingsError}
                </p>
              )}
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={handleCancelProjectSettings}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        )}
        {pendingTimeSignatureChange && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="time-signature-change-title"
            >
              <h2 id="time-signature-change-title" className="app-confirm-modal__title">
                Change time signature?
              </h2>
              <p className="app-confirm-modal__copy">
                Changing the time signature changes bar and beat layout for the whole project.
              </p>
              <p className="app-confirm-modal__copy">
                Preserve musical positions keeps clip beat positions as-is while the bar layout
                changes around them.
              </p>
              <p className="app-confirm-modal__copy">
                Preserve absolute time adjusts bar and beat positions so clips remain at the same
                seconds.
              </p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelTimeSignatureChange}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={() => confirmTimeSignatureChange('preserve-absolute')}
                >
                  Preserve Absolute Time
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={() => confirmTimeSignatureChange('preserve-musical')}
                  autoFocus
                >
                  Preserve Musical Positions
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingInstrumentChange && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="instrument-change-confirm-title"
            >
              <h2 id="instrument-change-confirm-title" className="app-confirm-modal__title">
                Change instrument?
              </h2>
              <p className="app-confirm-modal__copy">This track contains drum notes. Continue?</p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelPendingInstrumentChange}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={confirmPendingInstrumentChange}
                  autoFocus
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingDeleteTrack && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-track-confirm-title"
            >
              <h2 id="delete-track-confirm-title" className="app-confirm-modal__title">
                Delete track?
              </h2>
              <p className="app-confirm-modal__copy">
                {pendingDeleteTrack.name} contains {pendingDeleteTrack.clips.length}{' '}
                {pendingDeleteTrack.clips.length === 1 ? 'clip' : 'clips'}. Deleting it will remove
                those clips.
              </p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelDeleteTrack}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--danger"
                  onClick={confirmDeleteTrack}
                >
                  Delete Track
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingRenameClip && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <form
              className="app-confirm-modal app-save-as-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="rename-clip-title"
              onSubmit={(event) => {
                event.preventDefault()
                confirmRenameClip()
              }}
              onKeyDown={handleRenameClipKeyDown}
            >
              <h2 id="rename-clip-title" className="app-confirm-modal__title">
                Rename clip
              </h2>
              <label className="app-save-as-modal__field" htmlFor="rename-clip-name">
                <span className="app-save-as-modal__label">Clip name</span>
                <input
                  id="rename-clip-name"
                  className="app-save-as-modal__input"
                  value={renameClipName}
                  onChange={handleRenameClipNameChange}
                  aria-invalid={renameClipError ? 'true' : undefined}
                  aria-describedby={
                    renameClipError
                      ? 'rename-clip-name-description rename-clip-name-error'
                      : 'rename-clip-name-description'
                  }
                  autoFocus
                />
              </label>
              <p id="rename-clip-name-description" className="app-save-as-modal__hint">
                Clip name is required.
              </p>
              {renameClipError && (
                <p id="rename-clip-name-error" className="app-save-as-modal__error" role="alert">
                  {renameClipError}
                </p>
              )}
              <div className="app-confirm-modal__actions">
                <button type="button" className="app-confirm-modal__btn" onClick={cancelRenameClip}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                >
                  Rename Clip
                </button>
              </div>
            </form>
          </div>
        )}
        {isSavedProjectPickerOpen && !pendingDeleteSavedProjectId && (
          <div
            className="app-confirm-modal__backdrop"
            role="presentation"
            onClick={closeSavedProjectPicker}
          >
            <div
              className="app-confirm-modal app-project-browser"
              role="dialog"
              aria-modal="true"
              aria-labelledby="saved-project-picker-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="app-project-browser__header">
                <h2 id="saved-project-picker-title" className="app-confirm-modal__title">
                  Projects
                </h2>
                <button
                  type="button"
                  className="app-project-browser__close-btn"
                  aria-label="Close Projects"
                  onClick={closeSavedProjectPicker}
                >
                  <X size={16} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
              <div className="app-project-browser__toolbar">
                <label className="app-project-browser__field" htmlFor="project-browser-search">
                  <span>Search</span>
                  <input
                    id="project-browser-search"
                    className="app-project-browser__input"
                    type="search"
                    value={projectBrowserSearch}
                    onChange={(event) => setProjectBrowserSearch(event.target.value)}
                    placeholder="Search projects"
                    autoComplete="off"
                  />
                </label>
              </div>
              {isSavedProjectListLoading ? (
                <p className="app-confirm-modal__copy" role="status" aria-live="polite">
                  Loading saved projects…
                </p>
              ) : savedProjectItems.length === 0 ? (
                <p className="app-confirm-modal__copy" role="status">
                  No saved projects yet
                </p>
              ) : (
                <div className="app-project-browser__content">
                  <section className="app-project-browser__section" aria-label="Project list">
                    <h3 className="app-project-browser__section-title">Projects</h3>
                    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                      {visibleProjectItems.length === 1
                        ? '1 project shown.'
                        : `${visibleProjectItems.length} projects shown.`}
                    </p>
                    {visibleProjectItems.length === 0 ? (
                      <p className="app-confirm-modal__copy" role="status">
                        No projects match your search.
                      </p>
                    ) : (
                      <div className="app-project-picker__list">
                        {visibleProjectItems.map((item) => {
                          const isRenaming = renamingSavedProjectId === item.id
                          const isDuplicateName =
                            (duplicateProjectNameCounts.get(item.name.trim()) ?? 0) > 1
                          const isSelected = selectedProjectDetailsId === item.id

                          return (
                            <div
                              key={item.id}
                              className={`app-project-picker__item${
                                isDuplicateName ? ' app-project-picker__item--duplicate' : ''
                              }${isSelected ? ' app-project-picker__item--selected' : ''}`}
                            >
                              {isRenaming ? (
                                <form
                                  className="app-project-browser__rename-form"
                                  onSubmit={(event) => {
                                    event.preventDefault()
                                    void confirmRenameSavedProject()
                                  }}
                                >
                                  <input
                                    id={`rename-saved-project-${item.id}`}
                                    className="app-project-browser__input"
                                    value={renamingSavedProjectName}
                                    onChange={(event) => {
                                      setRenamingSavedProjectName(event.target.value)
                                      setRenamingSavedProjectError(null)
                                    }}
                                    aria-label={`Rename project: ${item.name}`}
                                    aria-invalid={renamingSavedProjectError ? 'true' : undefined}
                                    aria-describedby={
                                      renamingSavedProjectError
                                        ? `rename-saved-project-${item.id}-description rename-saved-project-${item.id}-error`
                                        : `rename-saved-project-${item.id}-description`
                                    }
                                    autoFocus
                                  />
                                  <span
                                    id={`rename-saved-project-${item.id}-description`}
                                    className="app-save-as-modal__hint"
                                  >
                                    Project name is required.
                                  </span>
                                  {renamingSavedProjectError ? (
                                    <span
                                      id={`rename-saved-project-${item.id}-error`}
                                      className="app-project-browser__error"
                                      role="alert"
                                    >
                                      {renamingSavedProjectError}
                                    </span>
                                  ) : null}
                                  <div className="app-project-browser__inline-actions">
                                    <button type="submit" className="app-project-picker__action">
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className="app-project-picker__action"
                                      onClick={cancelRenameSavedProject}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="app-project-picker__select-btn"
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedProjectDetailsId(item.id)}
                                    onDoubleClick={() => handleSavedProjectSelect(item.id)}
                                  >
                                    <span className="app-project-picker__name-wrap">
                                      <span className="app-project-picker__name">{item.name}</span>
                                      {isDuplicateName ? (
                                        <span className="app-project-browser__duplicate-badge">
                                          Duplicate
                                        </span>
                                      ) : null}
                                    </span>
                                    <span className="app-project-picker__date">
                                      {formatProjectRelativeDate(item.updatedAt)}
                                    </span>
                                  </button>
                                  <div
                                    className="app-project-picker__row-actions"
                                    aria-label={`${item.name} actions`}
                                  >
                                    <button
                                      type="button"
                                      className="app-project-picker__row-action"
                                      onClick={() => handleSavedProjectRenameRequest(item)}
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      className="app-project-picker__row-action"
                                      onClick={() => {
                                        void handleSavedProjectDuplicate(item.id)
                                      }}
                                    >
                                      Duplicate
                                    </button>
                                    <button
                                      type="button"
                                      className="app-project-picker__row-action app-project-picker__row-action--danger"
                                      onClick={() => handleSavedProjectDeleteRequest(item.id)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                  <section
                    className="app-project-browser__details-panel"
                    aria-label="Selected project details"
                  >
                    <h3 className="app-project-browser__section-title">Details</h3>
                    {selectedProjectDetails ? (
                      <>
                        <p className="app-project-browser__details-name">
                          {selectedProjectDetails.name}
                        </p>
                        <dl className="app-project-browser__details-list">
                          <div>
                            <dt>Track Count</dt>
                            <dd>{selectedProjectDetails.trackCount}</dd>
                          </div>
                          <div>
                            <dt>Duration</dt>
                            <dd>{formatProjectDuration(selectedProjectDetails.durationSeconds)}</dd>
                          </div>
                          <div>
                            <dt>BPM</dt>
                            <dd>{selectedProjectDetails.bpm ?? '-'}</dd>
                          </div>
                          <div>
                            <dt>Time Signature</dt>
                            <dd>
                              {selectedProjectDetails.timeSignature
                                ? `${selectedProjectDetails.timeSignature[0]}/${selectedProjectDetails.timeSignature[1]}`
                                : '-'}
                            </dd>
                          </div>
                          {selectedProjectDetailsHasDuplicateName ? (
                            <>
                              <div>
                                <dt>Duplicate Details</dt>
                                <dd>
                                  Updated{' '}
                                  {formatProjectModifiedDate(selectedProjectDetails.updatedAt)}
                                </dd>
                              </div>
                              <div>
                                <dt>Project ID</dt>
                                <dd>{selectedProjectDetails.id}</dd>
                              </div>
                            </>
                          ) : null}
                        </dl>
                      </>
                    ) : (
                      <p className="app-confirm-modal__copy">Select a project to see details.</p>
                    )}
                  </section>
                  <div className="app-project-browser__footer">
                    <button
                      type="button"
                      className="app-project-browser__open-btn"
                      disabled={!selectedProjectDetails}
                      onClick={() => {
                        if (selectedProjectDetails) {
                          handleSavedProjectSelect(selectedProjectDetails.id)
                        }
                      }}
                    >
                      Open
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {pendingDeleteSavedProjectId && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-saved-project-confirm-title"
            >
              <h2 id="delete-saved-project-confirm-title" className="app-confirm-modal__title">
                Delete this saved project?
              </h2>
              <p className="app-confirm-modal__copy">
                This removes the saved project from this browser.
              </p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelDeleteSavedProject}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--danger"
                  onClick={() => {
                    void confirmDeleteSavedProject()
                  }}
                >
                  Delete Project
                </button>
              </div>
            </div>
          </div>
        )}
        {isSaveAsOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <form
              className="app-confirm-modal app-save-as-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="save-as-title"
              onSubmit={(event) => {
                event.preventDefault()
                void confirmSaveAs()
              }}
            >
              <h2 id="save-as-title" className="app-confirm-modal__title">
                Save project copy
              </h2>
              <label className="app-save-as-modal__field" htmlFor="save-as-project-name">
                <span className="app-save-as-modal__label">Project name</span>
                <input
                  id="save-as-project-name"
                  className="app-save-as-modal__input"
                  value={saveAsName}
                  onChange={(event) => {
                    setSaveAsName(event.target.value)
                    setSaveAsError(null)
                  }}
                  aria-invalid={saveAsError ? 'true' : undefined}
                  aria-describedby={
                    saveAsError
                      ? 'save-as-project-name-description save-as-project-name-error'
                      : 'save-as-project-name-description'
                  }
                  autoFocus
                />
              </label>
              <p id="save-as-project-name-description" className="app-save-as-modal__hint">
                Project name is required.
              </p>
              {saveAsError && (
                <p
                  id="save-as-project-name-error"
                  className="app-save-as-modal__error"
                  role="alert"
                >
                  {saveAsError}
                </p>
              )}
              <label className="app-save-as-modal__checkbox" htmlFor="save-as-download-json">
                <input
                  id="save-as-download-json"
                  type="checkbox"
                  checked={shouldDownloadSaveAsJson}
                  onChange={(event) => setShouldDownloadSaveAsJson(event.target.checked)}
                />
                <span>Download JSON copy</span>
              </label>
              <div className="app-confirm-modal__actions">
                <button type="button" className="app-confirm-modal__btn" onClick={cancelSaveAs}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                >
                  Save Copy
                </button>
              </div>
            </form>
          </div>
        )}
        {pendingSaveAsDuplicate && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-save-as-duplicate-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="save-as-duplicate-title"
            >
              <h2 id="save-as-duplicate-title" className="app-confirm-modal__title">
                Project name already exists:
              </h2>
              <p className="app-save-as-duplicate-modal__name">
                &quot;{pendingSaveAsDuplicate.requestedName}&quot;
              </p>
              <dl className="app-project-browser__metadata">
                <div>
                  <dt>Existing Project</dt>
                  <dd>{pendingSaveAsDuplicate.existingProject.id.slice(0, 8)}</dd>
                </div>
                <div>
                  <dt>Last Modified</dt>
                  <dd>
                    {formatProjectModifiedDate(pendingSaveAsDuplicate.existingProject.updatedAt)}
                  </dd>
                </div>
                <div>
                  <dt>Tracks</dt>
                  <dd>{pendingSaveAsDuplicate.existingProject.trackCount}</dd>
                </div>
                <div>
                  <dt>Clips</dt>
                  <dd>{pendingSaveAsDuplicate.existingProject.clipCount}</dd>
                </div>
              </dl>
              <div className="app-confirm-modal__actions app-save-as-duplicate-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={() => {
                    void confirmSaveAsNewProject()
                  }}
                >
                  Save As New Project
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={() => {
                    void confirmReplaceExistingSaveAsProject()
                  }}
                >
                  Replace Existing Project
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={cancelSaveAsDuplicate}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
        {isQuickStartGuideOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-quick-start-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="quick-start-guide-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  handleCloseQuickStartGuide()
                }
              }}
            >
              <h2 id="quick-start-guide-title" className="app-confirm-modal__title">
                Quick Start Guide
              </h2>
              <p className="app-confirm-modal__copy">
                A fast path through the core WaveForge workflow.
              </p>
              <div className="app-quick-start-modal__grid">
                {quickStartGuideSections.map(({ title, Icon, steps }) => (
                  <section className="app-quick-start-modal__section" key={title}>
                    <div className="app-quick-start-modal__section-header">
                      <span className="app-quick-start-modal__icon" aria-hidden="true">
                        <Icon size={18} strokeWidth={2} />
                      </span>
                      <h3>{title}</h3>
                    </div>
                    <ol>
                      {steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleCloseQuickStartGuide}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {isShortcutCheatSheetOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-shortcuts-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="keyboard-shortcuts-title"
            >
              <h2 id="keyboard-shortcuts-title" className="app-confirm-modal__title">
                Keyboard Shortcuts
              </h2>
              <label className="app-shortcuts-modal__search" htmlFor="keyboard-shortcuts-search">
                <span>Search shortcuts</span>
                <input
                  id="keyboard-shortcuts-search"
                  type="search"
                  value={shortcutSearchQuery}
                  onChange={(event) => setShortcutSearchQuery(event.target.value)}
                  placeholder="Search by shortcut or action"
                  autoComplete="off"
                  autoFocus
                />
              </label>
              <p className="app-shortcuts-modal__count" aria-live="polite" aria-atomic="true">
                {shortcutResultCount === 1 ? '1 shortcut' : `${shortcutResultCount} shortcuts`}
              </p>
              {filteredKeyboardShortcutSections.length > 0 ? (
                <div className="app-shortcuts-modal__grid">
                  {filteredKeyboardShortcutSections.map((section) => (
                    <section className="app-shortcuts-modal__section" key={section.title}>
                      <h3>{section.title}</h3>
                      <dl>
                        {section.items.map((item) => (
                          <div key={`${section.title}-${item.shortcut}-${item.description}`}>
                            <dt>{item.shortcut}</dt>
                            <dd>{item.description}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </div>
              ) : (
                <p className="app-shortcuts-modal__empty" role="status">
                  No shortcuts match your search.
                </p>
              )}
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleCloseShortcuts}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {isAboutDialogOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-about-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="about-waveforge-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  handleCloseAboutDialog()
                }
              }}
            >
              <div className="app-about-modal__brand">
                <span className="app-about-modal__logo" aria-hidden="true">
                  &gt;
                </span>
                <div>
                  <h2 id="about-waveforge-title" className="app-confirm-modal__title">
                    About WaveForge
                  </h2>
                  <p className="app-about-modal__tagline">Browser-based music production studio.</p>
                </div>
              </div>
              <dl className="app-about-modal__details">
                <div>
                  <dt>Version</dt>
                  <dd>{appVersion}</dd>
                </div>
                <div>
                  <dt>Build date</dt>
                  <dd>{appBuildDateLabel}</dd>
                </div>
              </dl>
              <section className="app-about-modal__section" aria-labelledby="about-tech-stack">
                <h3 id="about-tech-stack">Tech stack</h3>
                <ul className="app-about-modal__stack">
                  {appTechStack.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
              <p className="app-about-modal__copyright">
                Copyright © {appCopyrightYear} freeCodeCamp.
              </p>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleCloseAboutDialog}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {isMarkerManagerOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-marker-manager-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="marker-manager-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  handleCloseMarkerManager()
                }
              }}
            >
              <h2 id="marker-manager-title" className="app-confirm-modal__title">
                Marker Manager
              </h2>
              {(timeline.markers ?? []).length === 0 ? (
                <p className="app-confirm-modal__copy">No markers yet.</p>
              ) : (
                <div className="app-marker-manager__table-wrap">
                  <table className="app-marker-manager__table" aria-label="Markers">
                    <thead>
                      <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Time</th>
                        <th scope="col">Color</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(timeline.markers ?? []).map((marker, markerIndex, markers) => {
                        const markerColor = getMarkerDisplayColor(marker)

                        return (
                          <tr key={marker.id}>
                            <td>{marker.name}</td>
                            <td>{formatMarkerManagerTime(marker, timeline.timeSignature)}</td>
                            <td>
                              <span className="app-marker-manager__color">
                                <span
                                  className="app-marker-manager__swatch"
                                  style={{ backgroundColor: markerColor }}
                                  aria-hidden="true"
                                />
                                <span>{markerColor}</span>
                              </span>
                            </td>
                            <td>
                              <div className="app-marker-manager__actions">
                                <button
                                  type="button"
                                  className="app-marker-manager__btn"
                                  onClick={() => renameMarkerById(marker.id)}
                                  aria-label={`Rename marker: ${marker.name}`}
                                >
                                  Rename
                                </button>
                                <button
                                  type="button"
                                  className="app-marker-manager__btn"
                                  onClick={() => moveMarkerInManager(marker.id, -1)}
                                  disabled={markerIndex === 0}
                                  aria-label={`Move marker up: ${marker.name}`}
                                >
                                  Up
                                </button>
                                <button
                                  type="button"
                                  className="app-marker-manager__btn"
                                  onClick={() => moveMarkerInManager(marker.id, 1)}
                                  disabled={markerIndex === markers.length - 1}
                                  aria-label={`Move marker down: ${marker.name}`}
                                >
                                  Down
                                </button>
                                <button
                                  type="button"
                                  className="app-marker-manager__btn"
                                  onClick={() => jumpToMarkerFromManager(marker.id)}
                                  aria-label={`Jump to marker: ${marker.name}`}
                                >
                                  Jump
                                </button>
                                <button
                                  type="button"
                                  className="app-marker-manager__btn app-marker-manager__btn--danger"
                                  onClick={() => deleteMarkerById(marker.id)}
                                  aria-label={`Delete marker: ${marker.name}`}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleCloseMarkerManager}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {isBusManagerOpen && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-bus-manager-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="bus-manager-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  handleCloseBusManager()
                }
              }}
            >
              <h2 id="bus-manager-title" className="app-confirm-modal__title">
                Bus Manager
              </h2>
              {busManagerRows.length === 0 ? (
                <p className="app-confirm-modal__copy">No buses yet.</p>
              ) : (
                <div className="app-marker-manager__table-wrap">
                  <table className="app-marker-manager__table" aria-label="Buses">
                    <thead>
                      <tr>
                        <th scope="col">Bus Name</th>
                        <th scope="col">Inserts</th>
                        <th scope="col">Routing</th>
                        <th scope="col">Active Sends</th>
                        <th scope="col">Tracks Feeding</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {busManagerRows.map((row) => (
                        <tr key={row.bus.id}>
                          <td>
                            <span className="app-bus-manager__name">
                              <span
                                className="app-marker-manager__swatch"
                                style={{ backgroundColor: row.bus.color }}
                                aria-hidden="true"
                              />
                              <span>{row.bus.name}</span>
                            </span>
                          </td>
                          <td>{row.inserts}</td>
                          <td>{row.outputName}</td>
                          <td>{row.activeSendCount}</td>
                          <td>{row.feedingTrackCount}</td>
                          <td>
                            <div className="app-marker-manager__actions">
                              <button
                                type="button"
                                className="app-marker-manager__btn"
                                onClick={() => handleRenameBus(row.bus.id)}
                                aria-label={`Rename bus: ${row.bus.name}`}
                              >
                                Rename
                              </button>
                              <button
                                type="button"
                                className="app-marker-manager__btn"
                                onClick={() => handleDuplicateBus(row.bus.id)}
                                aria-label={`Duplicate bus: ${row.bus.name}`}
                              >
                                Duplicate
                              </button>
                              <button
                                type="button"
                                className="app-marker-manager__btn"
                                onClick={() => handleSaveBusPreset(row.bus.id)}
                                aria-label={`Save Preset for bus: ${row.bus.name}`}
                              >
                                Save Preset
                              </button>
                              <select
                                className="app-marker-manager__select"
                                defaultValue=""
                                aria-label={`Load Preset for bus: ${row.bus.name}`}
                                onChange={(event) => {
                                  if (!event.target.value) return
                                  handleLoadBusPreset(row.bus.id, event.target.value)
                                  event.target.value = ''
                                }}
                              >
                                <option value="">Load Preset</option>
                                {busPresets.map((preset) => (
                                  <option key={preset.id} value={preset.id}>
                                    {preset.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="app-marker-manager__btn"
                                onClick={() => handleJumpToBus(row.bus.id)}
                                aria-label={`Jump to bus strip: ${row.bus.name}`}
                              >
                                Jump
                              </button>
                              <button
                                type="button"
                                className="app-marker-manager__btn app-marker-manager__btn--danger"
                                onClick={() => handleDeleteBus(row.bus.id)}
                                aria-label={`Delete bus: ${row.bus.name}`}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--primary"
                  onClick={handleCloseBusManager}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        {pendingDeleteBus && (
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-bus-delete-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-bus-title"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  handleCancelDeleteBus()
                }
              }}
            >
              <h2 id="delete-bus-title" className="app-confirm-modal__title">
                Delete Bus
              </h2>
              <dl className="app-bus-delete__summary">
                <div>
                  <dt>Bus Name</dt>
                  <dd>{pendingDeleteBus.name}</dd>
                </div>
                <div>
                  <dt>Tracks Using Bus</dt>
                  <dd>
                    {pendingDeleteBusTrackNames.length > 0
                      ? pendingDeleteBusTrackNames.join(', ')
                      : 'None'}
                  </dd>
                </div>
                <div>
                  <dt>Send Count</dt>
                  <dd>{pendingDeleteBusSends.length}</dd>
                </div>
              </dl>
              <label className="app-save-as-modal__field" htmlFor="delete-bus-reassign-target">
                <span className="app-save-as-modal__label">Reassign sends target</span>
                <select
                  id="delete-bus-reassign-target"
                  className="app-save-as-modal__input"
                  value={deleteBusReassignTargetId}
                  aria-label="Reassign sends target"
                  onChange={(event) => setDeleteBusReassignTargetId(event.target.value)}
                  disabled={deleteBusReassignTargets.length === 0}
                >
                  {deleteBusReassignTargets.length === 0 ? (
                    <option value="">No other buses available</option>
                  ) : (
                    deleteBusReassignTargets.map((bus) => (
                      <option key={bus.id} value={bus.id}>
                        {bus.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={handleCancelDeleteBus}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={handleConfirmReassignDeleteBus}
                  disabled={!deleteBusReassignTargetId}
                >
                  Reassign Sends
                </button>
                <button
                  type="button"
                  className="app-confirm-modal__btn app-confirm-modal__btn--danger"
                  onClick={handleConfirmDeleteBusAndSends}
                >
                  Delete Bus And Sends
                </button>
              </div>
            </div>
          </div>
        )}
        {isAssetManagerOpen && (
          <ProjectAssetManager
            assets={assetManagerItems}
            isLoading={isAssetManagerLoading}
            onClose={handleCloseAssetManager}
            onRemoveUnusedAssets={() => {
              void handleRemoveUnusedAssets()
            }}
            onRelinkMissingAsset={handleRelinkMissingAsset}
          />
        )}
        <div className="daw-container">
          {isShortcutOverlayVisible ? (
            <KeyboardShortcutOverlay activeWorkspace={activeTab} />
          ) : null}
          {effectiveRecordingState === 'countdown' && effectiveCountdownValue !== null && (
            <div className="recording-countdown" role="presentation">
              <div
                className="recording-countdown__modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="recording-countdown-title"
              >
                <div className="recording-countdown__pulse" aria-hidden="true" />
                <p id="recording-countdown-title" className="recording-countdown__label">
                  Recording starts in
                </p>
                <div className="recording-countdown__value" aria-live="polite" aria-atomic="true">
                  {effectiveCountdownValue}
                </div>
                {recordingTargetLabel && (
                  <p className="recording-countdown__target">Target: {recordingTargetLabel}</p>
                )}
                <button
                  className="btn recording-countdown__cancel"
                  onClick={() => {
                    cancelRecording()
                    clearCountInMetronome()
                    clearMidiCountdown()
                    setRecordingTargetTrackIds([])
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <StatusMessageStack messages={statusMessages} />
          <RenderManager
            jobs={renderJobs}
            onCancelJob={cancelRenderJob}
            onClearCompleted={clearCompletedRenderJobs}
          />
          <ProjectComplexityStatus report={projectComplexityReport} />
          <div
            className={`daw-workspace${activeTab === 'mixer' ? ' daw-workspace--mixer daw-workspace--full-width' : ''}`}
          >
            {activeTab === 'arrangement' ? (
              timelineWorkspace
            ) : activeTab === 'piano' ? (
              isSelectedEditorTrackDrumKit ? (
                <div className="piano-roll">
                  <div className="piano-roll__empty" role="status">
                    This track uses Drum Kit.
                  </div>
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div className="workspace-loading" role="status" aria-live="polite">
                      Loading Piano Roll…
                    </div>
                  }
                >
                  <PianoRoll
                    selectedClip={selectedClip}
                    instrument={
                      selectedEditorInstrumentMetadata
                        ? {
                            id: selectedEditorInstrumentMetadata.id,
                            displayName:
                              selectedEditorInstrumentMetadata.displayName ??
                              selectedEditorInstrumentMetadata.name,
                            playableRange: selectedEditorInstrumentMetadata.playableRange,
                          }
                        : null
                    }
                    timeSignature={timeline.timeSignature}
                    activeMidiNotes={activeMidiNotes}
                    ghostNotes={pianoRollGhostNotes}
                    playheadSeconds={currentTime}
                    bpm={bpm}
                    isPlaying={isPlaying}
                    editorMode="piano"
                    onUpdateMidiNotes={handleUpdateMidiNotes}
                    onBeginMidiEdit={handleBeginMidiEdit}
                    onAuditionNote={handleAuditionMidiNote}
                  />
                </Suspense>
              )
            ) : activeTab === 'drum' ? (
              !isSelectedEditorTrackDrumKit ? (
                <div className="piano-roll">
                  <div className="piano-roll__empty">
                    Select a Drum Kit track to use Drum Editor.
                  </div>
                </div>
              ) : (
                <Suspense fallback={<div className="workspace-loading">Loading Drum Editor…</div>}>
                  <DrumEditor
                    selectedClip={selectedClip}
                    timeSignature={timeline.timeSignature}
                    activeMidiNotes={activeMidiNotes}
                    ghostNotes={pianoRollGhostNotes}
                    playheadSeconds={currentTime}
                    bpm={bpm}
                    isPlaying={isPlaying}
                    onUpdateMidiNotes={handleUpdateMidiNotes}
                    onBeginMidiEdit={handleBeginMidiEdit}
                    onAuditionNote={handleAuditionMidiNote}
                  />
                </Suspense>
              )
            ) : (
              <Suspense fallback={<div className="workspace-loading">Loading Mixer…</div>}>
                <MixerWorkspace
                  tracks={timeline.tracks}
                  mixerState={mixerState}
                  engine={engine}
                  isPlaying={isPlaying}
                  isActive={activeTab === 'mixer'}
                  selectedTrackId={selectedTrackId}
                  masterVolume={masterVolume}
                  onSelectTrack={handleTrackSelect}
                  onToggleMute={handleToggleMute}
                  onToggleSolo={handleToggleSolo}
                  onToggleArm={handleToggleArm}
                  onToggleFolderCollapse={handleToggleFolderCollapse}
                  onVolumeChange={handleVolumeChange}
                  onPanChange={handlePanChange}
                  onEqLowChange={handleEqLowChange}
                  onEqMidChange={handleEqMidChange}
                  onEqHighChange={handleEqHighChange}
                  onContinuousChangeStart={beginUndoGroup}
                  onContinuousChangeEnd={endUndoGroup}
                  onToggleInsertEnabled={handleToggleInsertEnabled}
                  onAddInsertEffect={handleAddInsertEffect}
                  onInsertParamsChange={handleTrackInsertParamsChange}
                  onRemoveInsertEffect={handleRemoveInsertEffect}
                  onSendLevelChange={handleSendLevelChange}
                  onSendModeChange={handleSendModeChange}
                  onChannelOutputChange={handleChannelOutputChange}
                  getOutputDestinations={(channelId) =>
                    getMixerOutputDestinations(mixerState, channelId)
                  }
                  onAuxVolumeChange={handleAuxVolumeChange}
                  onToggleAuxMute={handleToggleAuxMute}
                  onToggleAuxSolo={handleToggleAuxSolo}
                  onToggleAuxInsertEnabled={handleToggleAuxInsertEnabled}
                  onAddAuxInsertEffect={handleAddAuxInsertEffect}
                  onAuxInsertParamsChange={handleAuxInsertParamsChange}
                  onRemoveAuxInsertEffect={handleRemoveAuxInsertEffect}
                  onMasterVolumeChange={handleMasterVolumeChange}
                  onToggleMasterInsertEnabled={handleToggleMasterInsertEnabled}
                  onAddMasterInsertEffect={handleAddMasterInsertEffect}
                  onMasterInsertParamsChange={handleMasterInsertParamsChange}
                  onRemoveMasterInsertEffect={handleRemoveMasterInsertEffect}
                />
              </Suspense>
            )}
            {shouldShowWorkspaceInspector ? workspaceInspector : null}
          </div>
          <nav className="workspace-tabs" aria-label="Workspace views">
            <ul className="workspace-tab-group">
              <li>
                <button
                  className={`workspace-tab${activeTab === 'arrangement' ? ' workspace-tab--active' : ''}`}
                  aria-current={activeTab === 'arrangement' ? 'page' : undefined}
                  onClick={showTimelineTab}
                  type="button"
                >
                  Timeline
                </button>
              </li>
              <li>
                <button
                  className={`workspace-tab${activeTab === 'piano' ? ' workspace-tab--active' : ''}`}
                  aria-current={activeTab === 'piano' ? 'page' : undefined}
                  onClick={showPianoRollTab}
                  type="button"
                >
                  Piano Roll
                </button>
              </li>
              <li>
                <button
                  className={`workspace-tab${activeTab === 'drum' ? ' workspace-tab--active' : ''}`}
                  aria-current={activeTab === 'drum' ? 'page' : undefined}
                  onClick={showDrumEditorTab}
                  type="button"
                >
                  Drum Editor
                </button>
              </li>
              <li>
                <button
                  className={`workspace-tab${activeTab === 'mixer' ? ' workspace-tab--active' : ''}`}
                  aria-current={activeTab === 'mixer' ? 'page' : undefined}
                  onClick={showMixerTab}
                  type="button"
                >
                  Mixer
                </button>
              </li>
            </ul>
          </nav>
          <TopBar
            key={timeSignatureControlResetKey}
            isPlaying={isPlaying}
            isRecording={effectiveIsRecording}
            recordingState={effectiveRecordingState}
            countdownValue={effectiveCountdownValue}
            recordingDestinationLabel={recordingDestinationLabel}
            currentTime={currentTime}
            bpm={bpm}
            timeSignature={timeline.timeSignature}
            metronomeEnabled={isMetronomeEnabled}
            loopEnabled={timeline.loopEnabled}
            countInMode={countInMode}
            availableMidiInputs={availableMidiInputs}
            selectedMidiInputId={selectedMidiInputId}
            midiConnectionStatus={midiConnectionStatus}
            midiMessage={midiMessage}
            midiCaptureBufferMinutes={midiCaptureBufferMinutes}
            onPlay={() => {
              void handlePlay()
            }}
            onPause={pause}
            onStop={handleStop}
            onRewind={handleRewind}
            onRecord={() => {
              void handleRecord()
            }}
            onBpmChange={handleBpmChange}
            onTimeSignatureChange={handleTimeSignatureChange}
            onMetronomeToggle={() => setIsMetronomeEnabled((enabled) => !enabled)}
            onLoopToggle={handleLoopToggle}
            onCountInModeChange={setCountInMode}
            onMidiInputSelect={selectMidiInput}
            onMidiCapture={handleCaptureLastMidiPerformance}
            onMidiCaptureBufferMinutesChange={handleMidiCaptureBufferMinutesChange}
          />
        </div>
      </main>
      {contextMenu ? (
        <ContextMenu
          items={contextMenuItems}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={closeContextMenu}
          ariaLabel={`${contextMenu.kind === 'clip' ? 'Clip' : contextMenu.kind === 'track' ? 'Track' : contextMenu.kind === 'automation-point' ? 'Automation point' : 'Marker'} context menu`}
        />
      ) : null}
    </div>
  )
}

export default App
