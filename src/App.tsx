import './App.css'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import type {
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
import { ClipInspector } from './features/ui/components/ClipInspector'
import TrackInspector from './features/ui/components/TrackInspector'
import { ProjectAssetManager } from './features/ui/components/ProjectAssetManager'
import { ContextMenu, type ContextMenuItem } from './features/ui/components/ContextMenu'
import type { PianoRollGhostNote } from './features/ui/components/PianoRoll'
import { createMixerStateFromTracks } from './features/mixer'
import {
  addMixerSendToChannel,
  addMixerBusChannel,
  getMixerOutputDestinations,
  reconcileMixerStateWithTracks,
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
  toggleInsertEnabled,
} from './features/mixer/operations'
import type { EffectType } from './features/audio/effects/types'
import type { MixerInsertParams, MixerSendMode } from './features/mixer/types'
import { useTransport } from './features/ui/hooks/useTransport'
import { useRecording } from './features/ui/hooks/useRecording'
import { decodeAudioPreviewData, extractWaveformData } from './features/audio/recording'
import { useStorage } from './features/ui/hooks/useStorage'
import { useExport } from './features/ui/hooks/useExport'
import { getOfflineRenderTailSeconds } from './features/audio/export/OfflineRenderer'
import { RenderWorkerClient } from './features/audio/export/RenderWorkerClient'
import {
  MissingAudioAssetError,
  collectTimelineAudioBlobs as collectAudioBlobsForTimeline,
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
import type {
  TimelineMarkerCommand,
  TimelineMarkerCommandAction,
  TimelineViewCommand,
  TimelineViewCommandAction,
} from './features/timeline/components'
import { isEditableTransportShortcutTarget } from './features/ui/transportShortcuts'
import {
  findAutomationLane,
  setAutomationLaneCollapsed,
  updateAutomationLane,
} from './features/timeline/automation'
import {
  SONG_SECTION_MARKER_NAMES,
  getMarkerDisplayColor,
  getSongSectionMarkerColor,
} from './features/timeline/markers'
import {
  createProjectAssetManagerItems,
  getTimelineObjectUrls,
  getUnusedProjectAssetIds,
  type ProjectAssetManagerItem,
} from './features/assets/projectAssets'
import { debug, error as logError } from './features/logging/logger'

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

type AppContextMenuState =
  | { kind: 'clip'; x: number; y: number; clipId: string }
  | { kind: 'track'; x: number; y: number; trackId: string }
  | { kind: 'marker'; x: number; y: number; markerId: string }

const AUTOMATABLE_INSERT_PARAMS: Partial<
  Record<EffectType, Array<{ parameterId: string; parameterName: string }>>
> = {
  filter: [{ parameterId: 'cutoff', parameterName: 'Cutoff' }],
  reverb: [{ parameterId: 'wet', parameterName: 'Mix' }],
  delay: [
    { parameterId: 'delayTime', parameterName: 'Time' },
    { parameterId: 'feedback', parameterName: 'Feedback' },
  ],
  compressor: [{ parameterId: 'threshold', parameterName: 'Threshold' }],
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

const initialTimeline: TimelineState = {
  tracks: [
    {
      id: 'track-1',
      name: 'Track 1',
      type: 'audio',
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      isArmed: false,
      clips: [],
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      instrument: createDefaultInstrumentSettings(),
    },
    {
      id: 'track-2',
      name: 'Track 2',
      type: 'audio',
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      isArmed: false,
      clips: [],
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      instrument: createDefaultInstrumentSettings(),
    },
    {
      id: 'track-4',
      name: 'MIDI Track 1',
      type: 'midi',
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      isArmed: false,
      clips: [],
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      instrument: createDefaultInstrumentSettings(),
    },
  ],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
}

const EMPTY_PROJECT_SAVE_MESSAGE = 'Nothing to save. Add clips or recordings to the project first.'
const JSON_AUDIO_ASSET_MESSAGE =
  'Project JSON files do not include recorded audio assets. Save the project in this browser to preserve recordings.'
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

const timelineHasRecordedAudioAssets = (timeline: TimelineState): boolean =>
  timeline.tracks.some((track) =>
    track.clips.some((clip) => clip.audioAssetId || clip.audioBufferId?.startsWith('blob:'))
  )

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
  bpm: string
  numerator: string
  denominator: string
  countInMode: CountInMode
  metronomeEnabled: boolean
}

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
  patch: Partial<TrackInstrumentSettings>
}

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
  timeline,
  countInMode,
  metronomeEnabled,
}: {
  projectName: string
  timeline: TimelineState
  countInMode: CountInMode
  metronomeEnabled: boolean
}): ProjectSettingsDraft => ({
  projectName,
  bpm: String(timeline.bpm),
  numerator: String(timeline.timeSignature[0]),
  denominator: String(timeline.timeSignature[1]),
  countInMode,
  metronomeEnabled,
})

function App() {
  const [timeline, setTimeline] = useState<TimelineState>(initialTimeline)
  const [mixerState, setMixerState] = useState(() =>
    createMixerStateFromTracks(initialTimeline.tracks)
  )
  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('Untitled Project')
  const [hasActiveProject, setHasActiveProject] = useState(false)
  const [isStartupProjectModalComplete, setIsStartupProjectModalComplete] = useState(
    getHasCompletedStartupProjectModal
  )
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [isDirty, setIsDirty] = useState(false)
  const [isNewProjectConfirmOpen, setIsNewProjectConfirmOpen] = useState(false)
  const [isNewProjectNameModalOpen, setIsNewProjectNameModalOpen] = useState(false)
  const [isOpenProjectConfirmOpen, setIsOpenProjectConfirmOpen] = useState(false)
  const [pendingTimeSignatureChange, setPendingTimeSignatureChange] =
    useState<PendingTimeSignatureChange | null>(null)
  const [pendingInstrumentChange, setPendingInstrumentChange] =
    useState<PendingInstrumentChange | null>(null)
  const [timeSignatureControlResetKey, setTimeSignatureControlResetKey] = useState(0)
  const [isShortcutCheatSheetOpen, setIsShortcutCheatSheetOpen] = useState(false)
  const [isMarkerManagerOpen, setIsMarkerManagerOpen] = useState(false)
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState(false)
  const [assetManagerItems, setAssetManagerItems] = useState<ProjectAssetManagerItem[]>([])
  const [isAssetManagerLoading, setIsAssetManagerLoading] = useState(false)
  const [pendingDeleteTrackId, setPendingDeleteTrackId] = useState<string | null>(null)
  const [isSavedProjectPickerOpen, setIsSavedProjectPickerOpen] = useState(false)
  const [savedProjectItems, setSavedProjectItems] = useState<ProjectListItem[]>([])
  const [isSavedProjectListLoading, setIsSavedProjectListLoading] = useState(false)
  const [pendingSavedProjectId, setPendingSavedProjectId] = useState<string | null>(null)
  const [isPortableProjectImportPending, setIsPortableProjectImportPending] = useState(false)
  const [pendingDeleteSavedProjectId, setPendingDeleteSavedProjectId] = useState<string | null>(
    null
  )
  const [isSaveAsOpen, setIsSaveAsOpen] = useState(false)
  const [saveAsName, setSaveAsName] = useState('Untitled Project')
  const [saveAsError, setSaveAsError] = useState<string | null>(null)
  const [shouldDownloadSaveAsJson, setShouldDownloadSaveAsJson] = useState(false)
  const [playbackMessage, setPlaybackMessage] = useState<string | null>(null)
  const [trackRenderMessage, setTrackRenderMessage] = useState<string | null>(null)
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null)
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null)
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([])
  const [contextMenu, setContextMenu] = useState<AppContextMenuState | null>(null)
  const [pendingRenameClipId, setPendingRenameClipId] = useState<string | null>(null)
  const [renameClipName, setRenameClipName] = useState('')
  const [renameClipError, setRenameClipError] = useState<string | null>(null)
  const [clipboardClips, setClipboardClips] = useState<ClipboardClipEntry[]>([])
  const [isMetronomeEnabled, setIsMetronomeEnabled] = useState(false)
  const [countInMode, setCountInMode] = useState<CountInMode>('off')
  const [isProjectSettingsOpen, setIsProjectSettingsOpen] = useState(false)
  const [projectSettingsDraft, setProjectSettingsDraft] = useState<ProjectSettingsDraft>(() =>
    createProjectSettingsDraft({
      projectName: 'Untitled Project',
      timeline: initialTimeline,
      countInMode: 'off',
      metronomeEnabled: false,
    })
  )
  const [projectSettingsError, setProjectSettingsError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'arrangement' | 'piano' | 'drum' | 'mixer'>(
    'arrangement'
  )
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
  const handleShowShortcuts = useCallback(() => setIsShortcutCheatSheetOpen(true), [])
  const handleCloseShortcuts = useCallback(() => setIsShortcutCheatSheetOpen(false), [])
  const handleShowProjectSettings = useCallback(() => {
    setProjectSettingsDraft(
      createProjectSettingsDraft({
        projectName,
        timeline,
        countInMode,
        metronomeEnabled: isMetronomeEnabled,
      })
    )
    setProjectSettingsError(null)
    setIsProjectSettingsOpen(true)
  }, [countInMode, isMetronomeEnabled, projectName, timeline])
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
  const handleCloseAssetManager = useCallback(() => setIsAssetManagerOpen(false), [])
  const objectUrlRegistryRef = useRef<Set<string>>(new Set())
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
    engine,
    seekToSeconds,
  } = useTransport({
    timeline,
    mixerState: mixerAudioState,
    initialBpm: timeline.bpm,
    metronomeEnabled: isMetronomeEnabled,
  })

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

  const applyUndoSnapshot = useCallback((snapshot: UndoableProjectSnapshot) => {
    const nextSnapshot = cloneUndoableSnapshot(snapshot)

    setTimeline((current) => ({
      ...nextSnapshot.timeline,
      currentTime: current.currentTime,
    }))
    setMixerState(nextSnapshot.mixerState)
    setProjectName(nextSnapshot.projectName)
    setMasterVolume(nextSnapshot.masterVolume)
    setIsDirty(true)
  }, [])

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
    setIsDirty(true)
  }, [])

  const handleProjectNameChange = useCallback(
    (nextName: string) => {
      const safeName = nextName.trim() || 'Untitled Project'
      if (projectName === safeName) return

      recordUndoSnapshot()
      setProjectName(safeName)
      setIsDirty(true)
    },
    [projectName, recordUndoSnapshot]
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
  const recordingPreviewClipIdsRef = useRef<string[]>([])
  const countInMetronomeRef = useRef<LightweightMetronome | null>(null)
  const currentTimeRef = useRef(currentTime)
  const bpmRef = useRef(bpm)
  const recordingDurationRef = useRef(recordingDuration)
  const previousRecordingStateRef = useRef(recordingState)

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
  const selectedTrack = useMemo(
    () => timeline.tracks.find((track) => track.id === selectedTrackId) ?? null,
    [selectedTrackId, timeline.tracks]
  )
  const selectedEditorTrack = selectedClipTrack ?? selectedTrack
  const isSelectedEditorTrackDrumKit = selectedEditorTrack?.instrument?.kind === 'drumKit'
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

      const elapsedSeconds = Math.max(
        0,
        (timestampMs - midiRecordStartTimestampRef.current) / 1000
      )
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
          track.id === targetTrackId ? resolveMidiClipOverlap(track, clip, current.timeSignature) : track
        ),
      }
    })
    selectClip(clipId)
    setPlaybackMessage(`Captured ${captured.notes.length} MIDI note${captured.notes.length === 1 ? '' : 's'}.`)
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
    downloadPortableProject,
    loadProjectFromFile,
    loadPortableProjectFromFile,
    listProjects,
    loadSavedProject,
    deleteSavedProject,
    loadAudioAssetBlob,
    listProjectAudioAssets,
    deleteAudioAssets,
  } = useStorage()

  const applyLoadedProject = useCallback(
    (loaded: Project, nextProjectId: string | null) => {
      const missingAudioCount = loaded.timeline.tracks.reduce(
        (count, track) => count + track.clips.filter((clip) => clip.audioMissing).length,
        0
      )

      stop()
      revokeAllManagedObjectUrls()
      registerTimelineObjectUrls(loaded.timeline)
      historyRef.current = { past: [], future: [] }
      refreshHistoryState()
      setProjectId(nextProjectId)
      setHasActiveProject(true)
      setProjectName(loaded.name?.trim() || 'Untitled Project')
      setLastSavedAt(loaded.updatedAt ?? null)
      setIsDirty(false)
      setPlaybackMessage(
        missingAudioCount > 0
          ? `${missingAudioCount} recorded audio ${missingAudioCount === 1 ? 'asset is' : 'assets are'} missing. Affected clips will stay visible but cannot play.`
          : null
      )
      setSelectedTrackId(null)
      selectClip(null)
      setTimeline(loaded.timeline)
      setMixerState(reconcileMixerStateWithTracks(loaded.timeline.tracks, loaded.mixerState))
    },
    [refreshHistoryState, registerTimelineObjectUrls, revokeAllManagedObjectUrls, selectClip, stop]
  )

  const handleSave = useCallback(async () => {
    if (!timelineHasPlayableContent(timeline)) {
      setPlaybackMessage(EMPTY_PROJECT_SAVE_MESSAGE)
      return
    }

    setPlaybackMessage(null)
    const nextProjectId = projectId ?? crypto.randomUUID()
    const nextProjectName = projectName.trim() || 'Untitled Project'
    const saved = await saveProject(nextProjectId, nextProjectName, timeline, mixerState)

    if (!saved) return

    setProjectId(nextProjectId)
    setHasActiveProject(true)
    setProjectName(nextProjectName)
    setLastSavedAt(saved.updatedAt)
    setIsDirty(false)
  }, [mixerState, projectId, projectName, saveProject, timeline])

  const handleSaveAs = useCallback(() => {
    if (!timelineHasPlayableContent(timeline)) {
      setPlaybackMessage(EMPTY_PROJECT_SAVE_MESSAGE)
      return
    }

    setPlaybackMessage(null)
    setSaveAsName(projectName.trim() || 'Untitled Project')
    setSaveAsError(null)
    setShouldDownloadSaveAsJson(false)
    setIsSaveAsOpen(true)
  }, [projectName, timeline])

  const cancelSaveAs = useCallback(() => {
    setIsSaveAsOpen(false)
    setSaveAsError(null)
  }, [])

  const confirmSaveAs = useCallback(async () => {
    const nextProjectName = saveAsName.trim()

    if (!nextProjectName) {
      setSaveAsError('Enter a project name.')
      return
    }

    const nextProjectId = crypto.randomUUID()
    const saved = await saveProject(nextProjectId, nextProjectName, timeline, mixerState)

    if (!saved) return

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
    setLastSavedAt(saved.updatedAt)
    setIsDirty(false)
    setIsSaveAsOpen(false)
    setSaveAsError(null)
    if (!shouldShowJsonAudioWarning) {
      setPlaybackMessage(null)
    }
  }, [downloadProjectJson, mixerState, saveAsName, saveProject, shouldDownloadSaveAsJson, timeline])

  const handleExportProjectFile = useCallback(() => {
    if (timelineHasRecordedAudioAssets(timeline)) {
      setPlaybackMessage(JSON_AUDIO_ASSET_MESSAGE)
    }

    const now = Date.now()
    const timestamp = lastSavedAt ?? now
    const exportProject = normalizeProject({
      id: projectId ?? crypto.randomUUID(),
      name: projectName.trim() || 'Untitled Project',
      timeline,
      mixerState,
      createdAt: timestamp,
      updatedAt: timestamp,
    })

    downloadProjectJson(exportProject)
  }, [downloadProjectJson, lastSavedAt, mixerState, projectId, projectName, timeline])

  const createProjectForExport = useCallback((): Project => {
    const now = Date.now()
    const timestamp = lastSavedAt ?? now

    return normalizeProject({
      id: projectId ?? crypto.randomUUID(),
      name: projectName.trim() || 'Untitled Project',
      timeline,
      mixerState,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  }, [lastSavedAt, mixerState, projectId, projectName, timeline])

  const handleExportPortableProject = useCallback(() => {
    setPlaybackMessage(null)
    void downloadPortableProject(createProjectForExport())
  }, [createProjectForExport, downloadPortableProject])

  const openProjectFromFile = useCallback(async () => {
    const loaded = await loadProjectFromFile()
    if (!loaded) return

    applyLoadedProject(loaded, null)
  }, [applyLoadedProject, loadProjectFromFile])

  const openPortableProjectFromFile = useCallback(async () => {
    const loaded = await loadPortableProjectFromFile()
    if (!loaded) return

    applyLoadedProject(loaded, loaded.id)
  }, [applyLoadedProject, loadPortableProjectFromFile])

  const handleLoad = useCallback(() => {
    if (isDirty) {
      setIsOpenProjectConfirmOpen(true)
      return
    }

    void openProjectFromFile()
  }, [isDirty, openProjectFromFile])

  const handleImportPortableProject = useCallback(() => {
    if (isDirty) {
      setIsPortableProjectImportPending(true)
      setIsOpenProjectConfirmOpen(true)
      return
    }

    void openPortableProjectFromFile()
  }, [isDirty, openPortableProjectFromFile])

  const cancelOpenProject = useCallback(() => {
    setIsOpenProjectConfirmOpen(false)
    setPendingSavedProjectId(null)
    setIsPortableProjectImportPending(false)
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
      })()
      return
    }

    if (isPortableProjectImportPending) {
      setIsPortableProjectImportPending(false)
      void openPortableProjectFromFile()
      return
    }

    void openProjectFromFile()
  }, [
    applyLoadedProject,
    isPortableProjectImportPending,
    loadSavedProject,
    openPortableProjectFromFile,
    openProjectFromFile,
    pendingSavedProjectId,
  ])

  const handleOpenSavedProjects = useCallback(async () => {
    setPlaybackMessage(null)
    setIsSavedProjectPickerOpen(true)
    setIsSavedProjectListLoading(true)
    const projects = await listProjects()
    setSavedProjectItems(projects ?? [])
    setIsSavedProjectListLoading(false)
  }, [listProjects])

  const refreshSavedProjectItems = useCallback(async () => {
    setIsSavedProjectListLoading(true)
    const projects = await listProjects()
    setSavedProjectItems(projects ?? [])
    setIsSavedProjectListLoading(false)
  }, [listProjects])

  const closeSavedProjectPicker = useCallback(() => {
    setIsSavedProjectPickerOpen(false)
    setPendingSavedProjectId(null)
    setPendingDeleteSavedProjectId(null)
  }, [])

  const loadSavedProjectById = useCallback(
    async (savedProjectId: string) => {
      const loaded = await loadSavedProject(savedProjectId)
      if (!loaded) return

      setIsSavedProjectPickerOpen(false)
      applyLoadedProject(loaded, savedProjectId)
    },
    [applyLoadedProject, loadSavedProject]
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
      setLastSavedAt(null)
      setIsDirty(true)
    }

    setPendingDeleteSavedProjectId(null)
    await refreshSavedProjectItems()
  }, [deleteSavedProject, pendingDeleteSavedProjectId, projectId, refreshSavedProjectItems])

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

  const resetProjectState = useCallback(
    (nextProjectName = 'Untitled Project') => {
      stop()
      cancelRecording()
      removeRecordingPreviewClips()
      resetExport()
      revokeAllManagedObjectUrls()
      setTimeline(initialTimeline)
      setMixerState(createMixerStateFromTracks(initialTimeline.tracks))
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
      setProjectId(null)
      setHasActiveProject(true)
      setProjectName(nextProjectName.trim() || 'Untitled Project')
      setLastSavedAt(null)
      setIsDirty(false)
      setIsNewProjectConfirmOpen(false)
      setIsNewProjectNameModalOpen(false)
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
      refreshHistoryState,
      selectClip,
      removeRecordingPreviewClips,
      resetExport,
      revokeAllManagedObjectUrls,
      stop,
    ]
  )

  const handleNewProject = useCallback(() => {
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

  const handleStartupCreateProject = useCallback(
    (nextProjectName: string) => {
      completeStartupProjectModal()
      resetProjectState(nextProjectName)
    },
    [completeStartupProjectModal, resetProjectState]
  )

  const handleStartupOpenProjectFile = useCallback(() => {
    completeStartupProjectModal()
    void openProjectFromFile()
  }, [completeStartupProjectModal, openProjectFromFile])

  const handleNewProjectCreate = useCallback(
    (nextProjectName: string) => {
      resetProjectState(nextProjectName)
    },
    [resetProjectState]
  )

  const shouldShowStartupProjectModal = !hasActiveProject && !isStartupProjectModalComplete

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
        handleLoad()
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
  }, [handleLoad, handleNewProject, handleRedo, handleSave, handleSaveAs, handleUndo])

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
    const handleAutomationShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if (isEditableTransportShortcutTarget(event.target)) return
      if (event.key.toLowerCase() !== 'a') return

      event.preventDefault()
      setActiveTab('arrangement')
      setIsAutomationVisible((current) => !current)
    }

    window.addEventListener('keydown', handleAutomationShortcut)

    return () => {
      window.removeEventListener('keydown', handleAutomationShortcut)
    }
  }, [])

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
  }, [])

  const confirmNewProject = useCallback(() => {
    setIsNewProjectConfirmOpen(false)
    setIsNewProjectNameModalOpen(true)
  }, [])

  const handleExport = useCallback(async () => {
    setPlaybackMessage(null)

    const blobMap = await collectAudioBlobsForTimeline(timeline, { loadAudioAssetBlob })
    await exportWAV(timeline, blobMap, getProjectWavFilename(projectName), mixerState)
  }, [exportWAV, loadAudioAssetBlob, mixerState, projectName, timeline])

  const handleBounceTimeSelection = useCallback(async () => {
    if (!activeTimeSelection) return

    setPlaybackMessage(null)
    const blobMap = await collectAudioBlobsForTimeline(timeline, { loadAudioAssetBlob })
    const beatsPerSecond = timeline.bpm / 60
    const startTime = activeTimeSelection.startBeat / beatsPerSecond
    const duration = (activeTimeSelection.endBeat - activeTimeSelection.startBeat) / beatsPerSecond
    const filename = getProjectWavFilename(`${projectName}-selection`)

    await exportWAV(timeline, blobMap, filename, mixerState, { startTime, duration })
  }, [activeTimeSelection, exportWAV, loadAudioAssetBlob, mixerState, projectName, timeline])

  const collectTimelineAudioBlobs = useCallback(
    async (sourceTimeline: TimelineState, requirePlayableAudio = false) =>
      collectAudioBlobsForTimeline(sourceTimeline, {
        loadAudioAssetBlob,
        requirePlayableAudio,
      }),
    [loadAudioAssetBlob]
  )

  const handleExportStems = useCallback(async () => {
    setPlaybackMessage(null)
    const audioBlobs = await collectTimelineAudioBlobs(timeline)
    await exportStems(timeline, audioBlobs, projectName, mixerState)
  }, [collectTimelineAudioBlobs, exportStems, mixerState, projectName, timeline])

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

  useEffect(() => {
    if (!isAssetManagerOpen) return
    void refreshAssetManagerItems()
  }, [isAssetManagerOpen, refreshAssetManagerItems])

  const renderTrackToAudio = useCallback(
    async (
      trackId: string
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
      const duration = getTrackRenderDurationSeconds(timeline, track)
      const durationWithTail = duration + getOfflineRenderTailSeconds(mixerState)
      try {
        const result = await renderer.render(renderTimeline, audioBlobs, {
          sampleRate: 44100,
          startTime: 0,
          duration,
          mixerState,
        })
        const audioBufferId = createManagedObjectUrl(result.blob)
        const waveformData = await extractWaveformData(result.blob).catch(() => [])

        return { audioBufferId, waveformData, durationSeconds: durationWithTail }
      } finally {
        renderer.dispose()
      }
    },
    [collectTimelineAudioBlobs, createManagedObjectUrl, mixerState, timeline]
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

  const handlePlay = useCallback(async () => {
    if (!timelineHasPlayableContent(timeline)) {
      setPlaybackMessage(EMPTY_PLAYBACK_MESSAGE)
      return
    }

    setPlaybackMessage(null)

    debug('[App] playback start requested', {
      trackCount: timeline.tracks.length,
      totalClips: timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0),
    })
    await play()
  }, [play, timeline])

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

    const nextTimeSignature: TimelineState['timeSignature'] = [nextNumerator, nextDenominator]
    if (
      nextTimeSignature[0] !== timeline.timeSignature[0] ||
      nextTimeSignature[1] !== timeline.timeSignature[1]
    ) {
      handleTimeSignatureChange(nextTimeSignature)
    }

    setIsProjectSettingsOpen(false)
    setProjectSettingsError(null)
  }, [
    countInMode,
    handleBpmChange,
    handleProjectNameChange,
    handleTimeSignatureChange,
    isMetronomeEnabled,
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
    onPlay: () => {
      void handlePlay()
    },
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
      setTimeline((current) =>
        setAutomationLaneCollapsed(current, target, !findAutomationLane(current, target)?.collapsed)
      )
    },
    [markProjectDirty, recordUndoSnapshot]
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

  const applyInstrumentChange = useCallback(
    (trackId: string, patch: Partial<TrackInstrumentSettings>) => {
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
                  ...patch,
                },
              }
            : track
        ),
      }))
    },
    [markProjectDirty, recordUndoSnapshot]
  )

  const handleInstrumentChange = useCallback(
    (trackId: string, patch: Partial<TrackInstrumentSettings>) => {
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

  const handleOpenSelectedClipInPianoRoll = useCallback(() => {
    if (!selectedClip || selectedClip.type !== 'midi') return
    setActiveTab(selectedClipTrack?.instrument?.kind === 'drumKit' ? 'drum' : 'piano')
  }, [selectedClip, selectedClipTrack])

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

  const importAudioFile = useCallback(
    async (file: File) => {
      setPlaybackMessage(null)

      try {
        const { duration, waveformData } = await decodeAudioPreviewData(file)

        if (!Number.isFinite(duration) || duration <= 0) {
          throw new Error('Imported audio has no playable duration.')
        }

        const selectedAudioTrack =
          selectedTrack && (selectedTrack.type ?? 'audio') === 'audio' ? selectedTrack : null
        const armedAudioTrack = timeline.tracks.find(
          (track) => track.isArmed && (track.type ?? 'audio') === 'audio'
        )
        const firstAudioTrack = timeline.tracks.find((track) => (track.type ?? 'audio') === 'audio')
        const existingTargetTrack = selectedAudioTrack ?? armedAudioTrack ?? firstAudioTrack
        const newTrack = existingTargetTrack
          ? null
          : createTrack(crypto.randomUUID(), 'Track 1', 'audio')
        const targetTrack = existingTargetTrack ?? newTrack

        if (!targetTrack) {
          throw new Error('No audio track is available for import.')
        }

        const audioAssetId = crypto.randomUUID()
        const audioBufferId = createManagedObjectUrl(file)
        const clipId = crypto.randomUUID()
        const importedClip = {
          ...createClip(
            clipId,
            file.name.trim() || 'Imported Audio',
            secondsToTimePosition(currentTime, bpm, timeline.timeSignature),
            secondsToTimePosition(duration, bpm, timeline.timeSignature),
            '#99c9ff',
            audioBufferId,
            waveformData
          ),
          audioAssetId,
        }

        recordUndoSnapshot()
        markProjectDirty()
        setHasActiveProject(true)
        setTimeline((current) => {
          const tracks = newTrack ? [...current.tracks, newTrack] : current.tracks

          return {
            ...current,
            tracks: tracks.map((track) =>
              track.id === targetTrack.id
                ? { ...track, clips: [...track.clips, importedClip] }
                : track
            ),
          }
        })
        setSelectedTrackId(targetTrack.id)
        selectClip(clipId)
        setPlaybackMessage(null)
      } catch (error) {
        logError('[App] audio import failed', error)
        setPlaybackMessage(AUDIO_IMPORT_ERROR_MESSAGE)
      }
    },
    [
      bpm,
      createManagedObjectUrl,
      currentTime,
      markProjectDirty,
      recordUndoSnapshot,
      selectClip,
      selectedTrack,
      timeline.timeSignature,
      timeline.tracks,
    ]
  )

  const handleImportAudio = useCallback(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = AUDIO_IMPORT_ACCEPT
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return

      void importAudioFile(file)
    }
    input.click()
  }, [importAudioFile])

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
      const instrument = timeline.tracks.find((track) => track.id === trackId)?.instrument
      if (
        instrument?.kind !== 'sampler' ||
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

  useEffect(() => {
    const handleClipboardShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      const key = event.key.toLowerCase()
      const hasCommandModifier = event.metaKey || event.ctrlKey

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
    handleDuplicateSelectedClips,
    handleLoopToggle,
    handleNudgeSelectedClips,
    handlePasteClips,
    handleSelectAllClips,
    handleSplitSelectedClip,
    handleTimelineSnapToggle,
  ])

  const handleAddTrack = useCallback(
    (kind: 'audio' | 'midi', workflow: 'standard' | 'drum' = 'standard') => {
      const trackNumber =
        workflow === 'drum'
          ? timeline.tracks.filter((track) => track.instrument?.kind === 'drumKit').length + 1
          : timeline.tracks.filter((track) => (track.type ?? 'audio') === kind).length + 1
      const trackName =
        workflow === 'drum'
          ? `Drum Track ${trackNumber}`
          : kind === 'midi'
            ? `MIDI Track ${trackNumber}`
            : `Track ${trackNumber}`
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

  const handleAddBusTrack = useCallback(() => {
    recordUndoSnapshot()
    markProjectDirty()
    setMixerState((current) => addMixerBusChannel(current))
    setActiveTab('mixer')
    setPlaybackMessage(null)
  }, [markProjectDirty, recordUndoSnapshot])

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

      try {
        const renderedAudio = await renderTrackToAudio(targetTrackId)
        if (!renderedAudio) {
          setTrackRenderMessage(`Could not freeze ${trackName}. Select a track and try again.`)
          return
        }

        recordUndoSnapshot()
        markProjectDirty()
        setTimeline((current) =>
          freezeTrackWithRenderedAudio(current, targetTrackId, renderedAudio)
        )
        selectClip(null)
        setTrackRenderMessage(`${trackName} frozen.`)
      } catch (error) {
        logError('Failed to freeze track:', error)
        setTrackRenderMessage(
          error instanceof MissingAudioAssetError
            ? `Could not freeze ${trackName}. ${error.message}`
            : `Could not freeze ${trackName}. Try again after audio is ready.`
        )
      }
    },
    [
      markProjectDirty,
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

      try {
        const renderedAudio = await renderTrackToAudio(targetTrackId)
        if (!renderedAudio) {
          setTrackRenderMessage(`Could not bounce ${trackName}. Select a track and try again.`)
          return
        }

        recordUndoSnapshot()
        markProjectDirty()
        setTimeline((current) =>
          bounceTrackInPlaceWithRenderedAudio(current, targetTrackId, renderedAudio)
        )
        selectClip(null)
        setTrackRenderMessage(`${trackName} bounced in place.`)
      } catch (error) {
        logError('Failed to bounce track:', error)
        setTrackRenderMessage(
          error instanceof MissingAudioAssetError
            ? `Could not bounce ${trackName}. ${error.message}`
            : `Could not bounce ${trackName}. Try again after audio is ready.`
        )
      }
    },
    [
      markProjectDirty,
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
    handleCopyClips,
    handleCutClips,
    handleDeleteSelectedClips,
    handleDeleteSelectedTrack,
    handleDuplicateSelectedClips,
    handleDuplicateSelectedTrack,
    handleFreezeSelectedTrack,
    handleSeek,
    handlePasteClips,
    handleSplitSelectedClip,
    handleUnfreezeSelectedTrack,
    nameMarkerSectionById,
    renameClipById,
    renameMarkerById,
    renameTrackById,
    timeline.markers,
    timeline.timeSignature,
    timeline.tracks,
  ])

  const workspaceInspector = (
    <div className="daw-workspace__inspector">
      {selectedClip && selectedClipTrack ? (
        <ClipInspector
          clip={selectedClip}
          track={{ id: selectedClipTrack.id, name: selectedClipTrack.name }}
          onClipChange={handleClipMetadataChange}
          onContinuousChangeStart={beginUndoGroup}
          onContinuousChangeEnd={endUndoGroup}
          onOpenPianoRoll={handleOpenSelectedClipInPianoRoll}
        />
      ) : selectedTrackId ? (
        (() => {
          const track = timeline.tracks.find((t) => t.id === selectedTrackId)
          if (!track) return null
          const mixerChannel = mixerState.trackChannels.find(
            (channel) => channel.trackId === track.id
          )
          const auxBusNames = new Map(
            mixerState.auxBusChannels.map((channel) => [channel.id, channel.name])
          )
          return (
            <TrackInspector
              track={{
                id: track.id,
                name: track.name,
                eqLow: track.eqLow,
                eqMid: track.eqMid,
                eqHigh: track.eqHigh,
                inserts: mixerChannel?.inserts ?? [],
                sends:
                  mixerChannel?.sends.map((send) => ({
                    ...send,
                    destinationName: auxBusNames.get(send.destinationChannelId),
                  })) ?? [],
                outputChannelId: mixerChannel?.outputChannelId ?? mixerState.masterChannel.id,
                outputDestinations: mixerChannel
                  ? getMixerOutputDestinations(mixerState, mixerChannel.id)
                  : [],
                availableSendDestinations: mixerState.auxBusChannels
                  .filter(
                    (bus) =>
                      !(mixerChannel?.sends ?? []).some(
                        (send) => send.destinationChannelId === bus.id
                      )
                  )
                  .map((bus) => ({ id: bus.id, name: bus.name })),
                instrument: track.instrument ?? createDefaultInstrumentSettings(),
              }}
              onTrackNameChange={(name) => handleTrackNameChange(track.id, name)}
              onInstrumentChange={(patch) => handleInstrumentChange(track.id, patch)}
              onImportSample={() => handleImportSampleForTrack(track.id)}
              onPreviewSample={() => handlePreviewSampleForTrack(track.id)}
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
        })()
      ) : (
        <div className="track-inspector__placeholder">No clip or track selected</div>
      )}
    </div>
  )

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
      onClipChange={handleTimelineClipChange}
      onTimeSelectionChange={handleTimeSelectionChange}
      onCreateMidiClip={handleCreateMidiClip}
      onSeek={handleSeek}
      onLoopRegionChange={handleLoopRegionChange}
      onVolumeChange={handleVolumeChange}
      selectedTrackId={selectedTrackId}
      onSelectTrack={handleTrackSelect}
      onTrackContextMenu={handleTrackContextMenu}
      onRenameTrack={handleTrackNameChange}
      onToggleArm={handleToggleArm}
      onToggleMute={handleToggleMute}
      onToggleSolo={handleToggleSolo}
      onToggleFolderCollapse={handleToggleFolderCollapse}
      recordingState={effectiveRecordingState}
      mediaRecorder={mediaRecorder}
      viewCommand={timelineViewCommand}
      markerCommand={timelineMarkerCommand}
      isPlayheadFollowActive={isPlaying || effectiveRecordingState === 'recording'}
      playheadFollowResetKey={playheadFollowResetKey}
      automationVisible={isAutomationVisible}
      automationLaneTargetsByTrack={automationLaneTargetsByTrack}
      automationParameterTargetsByTrack={automationParameterTargetsByTrack}
      onAutomationToggle={() => setIsAutomationVisible((current) => !current)}
      onAutomationChange={handleAutomationChange}
      onAutomationEditStart={handleAutomationEditStart}
      onAutomationEditEnd={handleAutomationEditEnd}
      onAutomationLaneCollapseToggle={handleAutomationLaneCollapseToggle}
      onAutomationTargetAdd={handleAutomationTargetAdd}
      onSampleDrop={assignSampleFileToTrack}
      snapEnabled={isTimelineSnapEnabled}
    />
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
        onLoadProject={() => {
          handleLoad()
        }}
        onImportAudio={handleImportAudio}
        onOpenSavedProjects={() => {
          void handleOpenSavedProjects()
        }}
        onExportProjectFile={handleExportProjectFile}
        onImportPortableProject={handleImportPortableProject}
        onExportPortableProject={handleExportPortableProject}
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
        onShowAssetManager={handleShowAssetManager}
        onTimelineZoomIn={handleTimelineZoomIn}
        onTimelineZoomOut={handleTimelineZoomOut}
        onTimelineFitToWindow={handleTimelineFitToWindow}
        onShowShortcuts={handleShowShortcuts}
        onAddTrack={() => handleAddTrack('audio')}
        onAddMidiTrack={() => handleAddTrack('midi')}
        onAddDrumTrack={() => handleAddTrack('midi', 'drum')}
        onAddFolderTrack={handleAddFolderTrack}
        onAddBusTrack={handleAddBusTrack}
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
        {shouldShowStartupProjectModal && (
          <StartupProjectModal
            onCreateProject={handleStartupCreateProject}
            onOpenProjectFile={handleStartupOpenProjectFile}
          />
        )}
        {isNewProjectNameModalOpen && (
          <StartupProjectModal onCreateProject={handleNewProjectCreate} />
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
                <label className="app-project-settings-modal__field app-project-settings-modal__field--wide">
                  <span className="app-project-settings-modal__label">Project name</span>
                  <input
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
                <label className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">BPM</span>
                  <input
                    className="app-project-settings-modal__input"
                    aria-label="BPM"
                    inputMode="decimal"
                    value={projectSettingsDraft.bpm}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('bpm', event.target.value)
                    }
                  />
                  <span className="app-project-settings-modal__hint">
                    Quarter-note beats per minute, {MIN_PROJECT_BPM}-{MAX_PROJECT_BPM}.
                  </span>
                </label>
                <label className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">
                    Time signature numerator
                  </span>
                  <input
                    className="app-project-settings-modal__input"
                    aria-label="Time signature numerator"
                    inputMode="numeric"
                    value={projectSettingsDraft.numerator}
                    onChange={(event) =>
                      handleProjectSettingsDraftChange('numerator', event.target.value)
                    }
                  />
                  <span className="app-project-settings-modal__hint">Beats per bar, 1-32.</span>
                </label>
                <label className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">
                    Time signature denominator
                  </span>
                  <select
                    className="app-project-settings-modal__input"
                    aria-label="Time signature denominator"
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
                  <span className="app-project-settings-modal__hint">Beat unit for the bar.</span>
                </label>
                <label className="app-project-settings-modal__field">
                  <span className="app-project-settings-modal__label">Count-in default</span>
                  <select
                    className="app-project-settings-modal__input"
                    aria-label="Count-in default"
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
                <label className="app-project-settings-modal__checkbox app-project-settings-modal__field--wide">
                  <input
                    type="checkbox"
                    aria-label="Metronome default"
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
              </div>
              {projectSettingsError && (
                <p className="app-project-settings-modal__error" role="alert">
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
              <p className="app-confirm-modal__copy">
                This track contains drum notes. Continue?
              </p>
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
              <label className="app-save-as-modal__field">
                <span className="app-save-as-modal__label">Clip name</span>
                <input
                  className="app-save-as-modal__input"
                  value={renameClipName}
                  onChange={handleRenameClipNameChange}
                  autoFocus
                />
              </label>
              {renameClipError && (
                <p className="app-save-as-modal__error" role="alert">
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
          <div className="app-confirm-modal__backdrop" role="presentation">
            <div
              className="app-confirm-modal app-project-picker"
              role="dialog"
              aria-modal="true"
              aria-labelledby="saved-project-picker-title"
            >
              <h2 id="saved-project-picker-title" className="app-confirm-modal__title">
                Open saved project
              </h2>
              {isSavedProjectListLoading ? (
                <p className="app-confirm-modal__copy">Loading saved projects…</p>
              ) : savedProjectItems.length === 0 ? (
                <p className="app-confirm-modal__copy">No saved projects yet</p>
              ) : (
                <div className="app-project-picker__list">
                  {savedProjectItems.map((item) => (
                    <div key={item.id} className="app-project-picker__item">
                      <button
                        type="button"
                        className="app-project-picker__open-btn"
                        onClick={() => handleSavedProjectSelect(item.id)}
                      >
                        <span className="app-project-picker__name">{item.name}</span>
                        <span className="app-project-picker__meta">
                          Saved {formatProjectModifiedDate(item.updatedAt)}
                        </span>
                        <span className="app-project-picker__meta">
                          {item.trackCount} {item.trackCount === 1 ? 'track' : 'tracks'} ·{' '}
                          {item.clipCount} {item.clipCount === 1 ? 'clip' : 'clips'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="app-project-picker__delete-btn"
                        onClick={() => handleSavedProjectDeleteRequest(item.id)}
                        title={`Delete saved project: ${item.name}`}
                        aria-label={`Delete saved project: ${item.name}`}
                      >
                        <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="app-confirm-modal__actions">
                <button
                  type="button"
                  className="app-confirm-modal__btn"
                  onClick={closeSavedProjectPicker}
                >
                  Cancel
                </button>
              </div>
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
              <label className="app-save-as-modal__field">
                <span className="app-save-as-modal__label">Project name</span>
                <input
                  className="app-save-as-modal__input"
                  value={saveAsName}
                  onChange={(event) => {
                    setSaveAsName(event.target.value)
                    setSaveAsError(null)
                  }}
                  autoFocus
                />
              </label>
              {saveAsError && (
                <p className="app-save-as-modal__error" role="alert">
                  {saveAsError}
                </p>
              )}
              <label className="app-save-as-modal__checkbox">
                <input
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
              <div className="app-shortcuts-modal__grid">
                <section>
                  <h3>Timeline</h3>
                  <dl>
                    <div>
                      <dt>Delete / Backspace</dt>
                      <dd>Delete selected clips</dd>
                    </div>
                    <div>
                      <dt>Cmd/Ctrl+D</dt>
                      <dd>Duplicate selected clips</dd>
                    </div>
                    <div>
                      <dt>Left / Right</dt>
                      <dd>Nudge selected clips</dd>
                    </div>
                    <div>
                      <dt>Cmd/Ctrl+E</dt>
                      <dd>Split selected clip at playhead</dd>
                    </div>
                    <div>
                      <dt>L</dt>
                      <dd>Toggle loop</dd>
                    </div>
                    <div>
                      <dt>Cmd/Ctrl+= / Cmd/Ctrl+-</dt>
                      <dd>Zoom timeline</dd>
                    </div>
                    <div>
                      <dt>S</dt>
                      <dd>Toggle snap</dd>
                    </div>
                  </dl>
                </section>
                <section>
                  <h3>Piano Roll</h3>
                  <dl>
                    <div>
                      <dt>Cmd/Ctrl+D</dt>
                      <dd>Duplicate selected notes</dd>
                    </div>
                    <div>
                      <dt>Left / Right</dt>
                      <dd>Nudge selected notes</dd>
                    </div>
                    <div>
                      <dt>Up / Down</dt>
                      <dd>Transpose semitone</dd>
                    </div>
                    <div>
                      <dt>Shift+Up / Shift+Down</dt>
                      <dd>Transpose octave</dd>
                    </div>
                    <div>
                      <dt>] / [</dt>
                      <dd>Adjust velocity</dd>
                    </div>
                    <div>
                      <dt>Q</dt>
                      <dd>Quantize selected notes</dd>
                    </div>
                  </dl>
                </section>
              </div>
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
        {isAssetManagerOpen && (
          <ProjectAssetManager
            assets={assetManagerItems}
            isLoading={isAssetManagerLoading}
            onClose={handleCloseAssetManager}
            onRemoveUnusedAssets={() => {
              void handleRemoveUnusedAssets()
            }}
          />
        )}
        <div className="daw-container">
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
                <div className="recording-countdown__value" aria-live="polite">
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
          {recordingError && (
            <div className="status-bar status-bar--error" role="alert">
              <span>{recordingError}</span>
              <button
                type="button"
                className="status-bar__dismiss"
                onClick={() => setRecordingError(null)}
                title="Dismiss"
                aria-label="Dismiss"
              >
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          {recordingState === 'requesting-permission' && (
            <div className="status-bar status-bar--info" role="status">
              Requesting microphone access…
            </div>
          )}
          {recordingState === 'stopping' && (
            <div className="status-bar status-bar--info" role="status">
              Stopping recording…
            </div>
          )}
          {effectiveRecordingState === 'recording' && recordingTargetLabel && (
            <div className="status-bar status-bar--info" role="status">
              Recording to {recordingTargetLabel}
            </div>
          )}
          {playbackMessage && (
            <div className="status-bar status-bar--info" role="status">
              {playbackMessage}
            </div>
          )}
          {trackRenderMessage && (
            <div className="status-bar status-bar--info" role="status">
              {trackRenderMessage}
              <button
                type="button"
                className="status-bar__dismiss"
                onClick={() => setTrackRenderMessage(null)}
                title="Dismiss"
                aria-label="Dismiss"
              >
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          {storageError && (
            <div className="status-bar status-bar--error" role="alert">
              {storageError}
              <button
                type="button"
                className="status-bar__dismiss"
                onClick={clearStorageError}
                title="Dismiss"
                aria-label="Dismiss"
              >
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          {storageStatus === 'saving' && (
            <div className="status-bar status-bar--info" role="status">
              Saving project…
            </div>
          )}
          {storageStatus === 'idle' && lastSavedAt !== null && (
            <div className="status-bar status-bar--success" role="status">
              Saved at {new Date(lastSavedAt).toLocaleTimeString()}
            </div>
          )}
          {exportError && (
            <div className="status-bar status-bar--error" role="alert">
              {exportError}
              <button
                type="button"
                className="status-bar__dismiss"
                onClick={clearExportError}
                title="Dismiss"
                aria-label="Dismiss"
              >
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          {exportStatus === 'exporting' && (
            <div className="status-bar status-bar--info" role="status">
              <span>
                {exportPhase === 'loading' && 'Loading audio…'}
                {exportPhase === 'rendering' && 'Rendering…'}
                {exportPhase === 'encoding' && 'Encoding WAV…'}
                {exportPhase === 'complete' && 'Done'}
              </span>
              <span className="status-bar__progress">{Math.round(exportProgress * 100)}%</span>
              <button
                type="button"
                className="status-bar__dismiss"
                onClick={cancelExport}
                title="Cancel export"
                aria-label="Cancel export"
              >
                <X size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="workspace-tabs">
            <div className="workspace-tab-group" role="tablist" aria-label="Workspace tabs">
              <button
                className={`workspace-tab${activeTab === 'arrangement' ? ' workspace-tab--active' : ''}`}
                onClick={showTimelineTab}
                type="button"
              >
                Timeline
              </button>
              <button
                className={`workspace-tab${activeTab === 'piano' ? ' workspace-tab--active' : ''}`}
                onClick={showPianoRollTab}
                type="button"
              >
                Piano Roll
              </button>
              <button
                className={`workspace-tab${activeTab === 'drum' ? ' workspace-tab--active' : ''}`}
                onClick={showDrumEditorTab}
                type="button"
              >
                Drum Editor
              </button>
              <button
                className={`workspace-tab${activeTab === 'mixer' ? ' workspace-tab--active' : ''}`}
                onClick={showMixerTab}
                type="button"
              >
                Mixer
              </button>
            </div>
          </div>
          <div className={`daw-workspace${activeTab === 'mixer' ? ' daw-workspace--mixer' : ''}`}>
            {activeTab === 'arrangement' ? (
              timelineWorkspace
            ) : activeTab === 'piano' ? (
              isSelectedEditorTrackDrumKit ? (
                <div className="piano-roll">
                  <div className="piano-roll__empty">
                    <p>This track uses Drum Kit. Open Drum Editor?</p>
                    <button
                      type="button"
                      className="piano-roll__tool-btn"
                      onClick={showDrumEditorTab}
                    >
                      Open Drum Editor
                    </button>
                  </div>
                </div>
              ) : (
                <Suspense fallback={<div className="workspace-loading">Loading Piano Roll…</div>}>
                  <PianoRoll
                    selectedClip={selectedClip}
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
                  <div className="piano-roll__empty">Select a Drum Kit track to use Drum Editor.</div>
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
                  onRemoveInsertEffect={handleRemoveInsertEffect}
                  onSendLevelChange={handleSendLevelChange}
                  onSendModeChange={handleSendModeChange}
                  onCreateSend={handleCreateSend}
                  onChannelOutputChange={handleChannelOutputChange}
                  getOutputDestinations={(channelId) =>
                    getMixerOutputDestinations(mixerState, channelId)
                  }
                  onAuxVolumeChange={handleAuxVolumeChange}
                  onToggleAuxMute={handleToggleAuxMute}
                  onToggleAuxInsertEnabled={handleToggleAuxInsertEnabled}
                  onAddAuxInsertEffect={handleAddAuxInsertEffect}
                  onRemoveAuxInsertEffect={handleRemoveAuxInsertEffect}
                  onMasterVolumeChange={handleMasterVolumeChange}
                  onToggleMasterInsertEnabled={handleToggleMasterInsertEnabled}
                  onAddMasterInsertEffect={handleAddMasterInsertEffect}
                  onRemoveMasterInsertEffect={handleRemoveMasterInsertEffect}
                />
              </Suspense>
            )}
            {workspaceInspector}
          </div>
        </div>
      </main>
      {contextMenu ? (
        <ContextMenu
          items={contextMenuItems}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={closeContextMenu}
          ariaLabel={`${contextMenu.kind === 'clip' ? 'Clip' : contextMenu.kind === 'track' ? 'Track' : 'Marker'} context menu`}
        />
      ) : null}
    </div>
  )
}

export default App
