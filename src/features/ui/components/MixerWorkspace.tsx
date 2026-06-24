import { memo, useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useMasterLevel } from '../../audio/hooks/useMasterLevel'
import { useTrackLevels, type TrackLevelSource } from '../../audio/hooks/useTrackLevels'
import type { MasterLevelSource } from '../../audio/hooks/useMasterLevel'
import type { EffectType } from '../../audio/effects/types'
import type { MixerInsertParams, MixerSendMode, MixerState } from '../../mixer/types'
import type { Track } from '../../timeline/types'
import { getFolderChildTrackIds, getVisibleTrackEntries } from '../../timeline/trackFolders'
import { TrackList, type MixerDisplayMode } from './TrackList'
import { MasterStrip } from './MasterStrip'

type MixerEngine = (TrackLevelSource & MasterLevelSource) | null

export interface MixerWorkspaceProps {
  tracks: Track[]
  mixerState: MixerState
  engine: MixerEngine
  isPlaying: boolean
  isActive: boolean
  selectedTrackId: string | null
  masterVolume: number
  onSelectTrack: (trackId: string) => void
  onToggleMute: (trackId: string) => void
  onToggleSolo: (trackId: string) => void
  onToggleArm: (trackId: string) => void
  onToggleFolderCollapse?: (trackId: string) => void
  onVolumeChange: (trackId: string, volume: number) => void
  onPanChange: (trackId: string, pan: number) => void
  onEqLowChange: (trackId: string, value: number) => void
  onEqMidChange: (trackId: string, value: number) => void
  onEqHighChange: (trackId: string, value: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onToggleInsertEnabled: (trackId: string, insertId: string) => void
  onAddInsertEffect: (trackId: string, insertId: string, effectType: EffectType) => void
  onInsertParamsChange: (trackId: string, insertId: string, params: MixerInsertParams) => void
  onRemoveInsertEffect: (trackId: string, insertId: string) => void
  onSendLevelChange: (trackId: string, sendId: string, level: number) => void
  onSendModeChange: (trackId: string, sendId: string, mode: MixerSendMode) => void
  onCreateSend: (trackId: string, destinationChannelId: string) => void
  onChannelOutputChange: (channelId: string, destinationChannelId: string) => void
  getOutputDestinations: (
    channelId: string
  ) => Array<{ id: string; name: string; disabled: boolean; color?: string }>
  onAuxVolumeChange: (auxBusId: string, volume: number) => void
  onToggleAuxMute: (auxBusId: string) => void
  onToggleAuxSolo: (auxBusId: string) => void
  onToggleAuxInsertEnabled: (auxBusId: string, insertId: string) => void
  onAddAuxInsertEffect: (auxBusId: string, insertId: string, effectType: EffectType) => void
  onAuxInsertParamsChange: (auxBusId: string, insertId: string, params: MixerInsertParams) => void
  onRemoveAuxInsertEffect: (auxBusId: string, insertId: string) => void
  onMasterVolumeChange: (volume: number) => void
  onToggleMasterInsertEnabled: (insertId: string) => void
  onAddMasterInsertEffect: (insertId: string, effectType: EffectType) => void
  onMasterInsertParamsChange: (insertId: string, params: MixerInsertParams) => void
  onRemoveMasterInsertEffect: (insertId: string) => void
}

const dbToLinearGain = (volumeDb: number): number => {
  if (volumeDb <= -60) {
    return 0
  }

  return 10 ** (volumeDb / 20)
}

const MixerWorkspace = memo(
  ({
    tracks,
    mixerState,
    engine,
    isPlaying,
    isActive,
    selectedTrackId,
    masterVolume,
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
    onCreateSend,
    onChannelOutputChange,
    getOutputDestinations,
    onAuxVolumeChange,
    onToggleAuxMute,
    onToggleAuxSolo,
    onToggleAuxInsertEnabled,
    onAddAuxInsertEffect,
    onAuxInsertParamsChange,
    onRemoveAuxInsertEffect,
    onMasterVolumeChange,
    onToggleMasterInsertEnabled,
    onAddMasterInsertEffect,
    onMasterInsertParamsChange,
    onRemoveMasterInsertEffect,
  }: MixerWorkspaceProps) => {
    const [displayMode, setDisplayMode] = useState<MixerDisplayMode>('expanded')
    const [searchQuery, setSearchQuery] = useState('')
    const [hoveredBusId, setHoveredBusId] = useState<string | null>(null)
    const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null)
    const visibleTracks = useMemo(() => getVisibleTrackEntries(tracks), [tracks])
    const trackIds = useMemo(() => tracks.map((track) => track.id), [tracks])
    const auxBusIds = useMemo(
      () => mixerState.auxBusChannels.map((channel) => channel.id),
      [mixerState.auxBusChannels]
    )
    const shouldPollMeters = isPlaying && isActive
    const trackLevels = useTrackLevels(engine, trackIds, shouldPollMeters)
    const auxBusLevels = useTrackLevels(engine, auxBusIds, shouldPollMeters)
    const masterLevel = useMasterLevel(engine, shouldPollMeters)

    const auxBusNames = useMemo(
      () => new Map(mixerState.auxBusChannels.map((channel) => [channel.id, channel.name])),
      [mixerState.auxBusChannels]
    )
    const auxBusColors = useMemo(
      () => new Map(mixerState.auxBusChannels.map((channel) => [channel.id, channel.color])),
      [mixerState.auxBusChannels]
    )
    const sendVisualizationByTrackId = useMemo(() => {
      if (!hoveredBusId) return {}
      const hoveredBus = mixerState.auxBusChannels.find((bus) => bus.id === hoveredBusId)
      if (!hoveredBus) return {}

      return Object.fromEntries(
        mixerState.trackChannels.flatMap((channel) => {
          const send = channel.sends.find(
            (candidate) =>
              candidate.destinationChannelId === hoveredBusId &&
              candidate.level > 0 &&
              !candidate.muted
          )
          if (!send) return []

          return [
            [
              channel.trackId,
              {
                amount: send.level,
                color: hoveredBus.color,
                label: hoveredBus.name,
                role: 'source' as const,
              },
            ],
          ]
        })
      )
    }, [hoveredBusId, mixerState.auxBusChannels, mixerState.trackChannels])
    const sendVisualizationByBusId = useMemo(() => {
      if (!hoveredTrackId) return {}
      const channel = mixerState.trackChannels.find((item) => item.trackId === hoveredTrackId)
      if (!channel) return {}

      return Object.fromEntries(
        channel.sends.flatMap((send) => {
          if (send.level <= 0 || send.muted) return []
          const bus = mixerState.auxBusChannels.find(
            (candidate) => candidate.id === send.destinationChannelId
          )
          if (!bus) return []

          return [
            [
              bus.id,
              {
                amount: send.level,
                color: bus.color,
                label: channel.name,
                role: 'destination' as const,
              },
            ],
          ]
        })
      )
    }, [hoveredTrackId, mixerState.auxBusChannels, mixerState.trackChannels])
    const trackListItems = useMemo(
      () =>
        visibleTracks.map(({ track, depth }) => {
          const mixerChannel = mixerState.trackChannels.find(
            (channel) => channel.trackId === track.id
          )

          return {
            id: track.id,
            name: track.name,
            type: track.type,
            color: track.color ?? mixerChannel?.color,
            volume: track.volume,
            volumeDb: mixerChannel?.volumeDb ?? 0,
            pan: track.pan,
            muted: track.muted,
            solo: track.solo,
            isArmed: track.isArmed,
            frozen: Boolean(track.frozen),
            parentFolderId: track.parentFolderId,
            folderCollapsed: track.folderCollapsed,
            folderDepth: depth,
            folderChildCount: getFolderChildTrackIds(tracks, track.id).length,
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
            outputDestinations: mixerChannel ? getOutputDestinations(mixerChannel.id) : [],
            availableSendDestinations: mixerState.auxBusChannels
              .filter(
                (bus) =>
                  !(mixerChannel?.sends ?? []).some((send) => send.destinationChannelId === bus.id)
              )
              .map((bus) => ({ id: bus.id, name: bus.name, color: bus.color })),
          }
        }),
      [auxBusColors, auxBusNames, getOutputDestinations, mixerState, tracks, visibleTracks]
    )
    const trimmedSearchQuery = searchQuery.trim()
    const filteredTrackListItems = useMemo(() => {
      if (!trimmedSearchQuery) return trackListItems

      const normalizedSearchQuery = trimmedSearchQuery.toLowerCase()
      return trackListItems.filter((track) =>
        track.name.toLowerCase().includes(normalizedSearchQuery)
      )
    }, [trackListItems, trimmedSearchQuery])
    return (
      <div className="mixer-workspace">
        <div className="mixer-display-toolbar" aria-label="Mixer display mode">
          <button
            type="button"
            className={`mixer-display-toolbar__button${
              displayMode === 'compact' ? ' mixer-display-toolbar__button--active' : ''
            }`}
            aria-pressed={displayMode === 'compact'}
            onClick={() => setDisplayMode('compact')}
          >
            Compact
          </button>
          <button
            type="button"
            className={`mixer-display-toolbar__button${
              displayMode === 'expanded' ? ' mixer-display-toolbar__button--active' : ''
            }`}
            aria-pressed={displayMode === 'expanded'}
            onClick={() => setDisplayMode('expanded')}
          >
            Expanded
          </button>
          <label className="mixer-search">
            <Search size={14} strokeWidth={2.2} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              placeholder="Search tracks"
              aria-label="Search mixer tracks"
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery ? (
              <button
                className="mixer-search__clear"
                type="button"
                aria-label="Clear mixer search"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} strokeWidth={2.3} aria-hidden="true" />
              </button>
            ) : null}
          </label>
        </div>
        <div
          className={`mixer-tab-scroll mixer-tab-scroll--${displayMode}`}
          aria-label="Mixer channels"
          onMouseLeave={() => {
            setHoveredBusId(null)
            setHoveredTrackId(null)
          }}
        >
          <TrackList
            tracks={filteredTrackListItems}
            displayMode={displayMode}
            searchQuery={trimmedSearchQuery}
            levels={trackLevels}
            sendVisualizationByTrackId={sendVisualizationByTrackId}
            selectedTrackId={selectedTrackId}
            onTrackHover={setHoveredTrackId}
            onSelectTrack={onSelectTrack}
            onToggleMute={onToggleMute}
            onToggleSolo={onToggleSolo}
            onToggleArm={onToggleArm}
            onToggleFolderCollapse={onToggleFolderCollapse}
            onVolumeChange={onVolumeChange}
            onPanChange={onPanChange}
            onEqLowChange={onEqLowChange}
            onEqMidChange={onEqMidChange}
            onEqHighChange={onEqHighChange}
            onContinuousChangeStart={onContinuousChangeStart}
            onContinuousChangeEnd={onContinuousChangeEnd}
            onToggleInsertEnabled={onToggleInsertEnabled}
            onAddInsertEffect={onAddInsertEffect}
            onInsertParamsChange={onInsertParamsChange}
            onRemoveInsertEffect={onRemoveInsertEffect}
            onSendLevelChange={onSendLevelChange}
            onSendModeChange={onSendModeChange}
            onCreateSend={onCreateSend}
            onChannelOutputChange={onChannelOutputChange}
          />
          {mixerState.auxBusChannels.map((auxBus) => (
            <MasterStrip
              key={auxBus.id}
              busId={auxBus.id}
              displayMode={displayMode}
              name={auxBus.name}
              color={auxBus.color}
              level={auxBusLevels[auxBus.id] ?? 0}
              volume={dbToLinearGain(auxBus.volumeDb)}
              volumeDb={auxBus.volumeDb}
              muted={auxBus.muted}
              soloed={auxBus.soloed}
              inserts={auxBus.inserts}
              sendVisualization={sendVisualizationByBusId[auxBus.id]}
              onHoverChange={(isHovered) => setHoveredBusId(isHovered ? auxBus.id : null)}
              onVolumeChange={(volume) => onAuxVolumeChange(auxBus.id, volume)}
              onContinuousChangeStart={onContinuousChangeStart}
              onContinuousChangeEnd={onContinuousChangeEnd}
              onToggleMute={() => onToggleAuxMute(auxBus.id)}
              onToggleSolo={() => onToggleAuxSolo(auxBus.id)}
              onToggleInsertEnabled={(insertId) => onToggleAuxInsertEnabled(auxBus.id, insertId)}
              onAddInsertEffect={(insertId, effectType) =>
                onAddAuxInsertEffect(auxBus.id, insertId, effectType)
              }
              onInsertParamsChange={(insertId, params) =>
                onAuxInsertParamsChange(auxBus.id, insertId, params)
              }
              onRemoveInsertEffect={(insertId) => onRemoveAuxInsertEffect(auxBus.id, insertId)}
              outputChannelId={auxBus.outputChannelId}
              outputDestinations={getOutputDestinations(auxBus.id)}
              onOutputChange={(destinationChannelId) =>
                onChannelOutputChange(auxBus.id, destinationChannelId)
              }
            />
          ))}
          <MasterStrip
            name={mixerState.masterChannel.name}
            displayMode={displayMode}
            level={masterLevel}
            volume={masterVolume}
            volumeDb={mixerState.masterChannel.volumeDb}
            inserts={mixerState.masterChannel.inserts}
            variant="master"
            onVolumeChange={onMasterVolumeChange}
            onContinuousChangeStart={onContinuousChangeStart}
            onContinuousChangeEnd={onContinuousChangeEnd}
            onToggleInsertEnabled={onToggleMasterInsertEnabled}
            onAddInsertEffect={onAddMasterInsertEffect}
            onInsertParamsChange={onMasterInsertParamsChange}
            onRemoveInsertEffect={onRemoveMasterInsertEffect}
          />
        </div>
      </div>
    )
  }
)

export default MixerWorkspace
