import { ChevronDown, Plus, Power, Search, Trash2, X } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import type {
  TrackInstrumentSettings,
  TrackInstrumentWaveform,
  TrackType,
} from '../../timeline/types'
import { createDefaultInstrumentSettings } from '../../timeline/types'
import type { EffectType } from '../../audio/effects/types'
import {
  getInstrumentIdFromKind,
  getLegacyInstrumentKind,
  instrumentManager,
  isInstrumentId,
  type InstrumentCategory,
  type InstrumentDefinition,
  type InstrumentId,
} from '../../audio/instruments'
import type {
  MixerInsertParams,
  MixerInsertSlot,
  MixerSend,
  MixerSendMode,
} from '../../mixer/types'

const DEVICE_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'Gain' },
  { value: 'delay', label: 'Delay' },
  { value: 'reverb', label: 'Reverb' },
  { value: 'compressor', label: 'Compressor' },
  { value: 'filter', label: 'Filter' },
]

const FILTER_TYPE_OPTIONS: NonNullable<MixerInsertParams['filterType']>[] = [
  'lowpass',
  'highpass',
  'bandpass',
  'notch',
]

const DEVICE_PARAMETER_LABELS: Record<EffectType, string[]> = {
  gain: ['amount', 'gain'],
  delay: ['time', 'feedback', 'mix', 'delay time', 'wet'],
  reverb: ['decay', 'mix', 'wet'],
  compressor: ['threshold', 'ratio', 'attack', 'release'],
  filter: ['type', 'cutoff', 'q', 'resonance', ...FILTER_TYPE_OPTIONS],
}

const SAMPLER_PARAMETER_LABELS = [
  'sample',
  'waveform',
  'import sample',
  'preview',
  'root note',
  'attack',
  'decay',
  'sustain',
  'release',
  'start',
  'end',
  'trim',
  'envelope',
]

const INSTRUMENT_SELECT_GROUPS: Array<{
  category: InstrumentCategory
  label: string
  instrumentOrder: string[]
}> = [
  {
    category: 'keys',
    label: 'Keyboard',
    instrumentOrder: ['grand-piano', 'electric-piano', 'organ'],
  },
  {
    category: 'bass',
    label: 'Bass',
    instrumentOrder: ['bass'],
  },
  {
    category: 'synth',
    label: 'Synth',
    instrumentOrder: ['lead', 'pad', 'simple-synth'],
  },
  {
    category: 'drums',
    label: 'Drums',
    instrumentOrder: ['drum-kit'],
  },
  {
    category: 'sample',
    label: 'Sampler',
    instrumentOrder: ['sampler'],
  },
]

const createInstrumentSelectGroups = (definitions: InstrumentDefinition[]) =>
  INSTRUMENT_SELECT_GROUPS.map((group) => {
    const instrumentOrder = new Map(
      group.instrumentOrder.map((instrumentId, index) => [instrumentId, index])
    )
    const options = definitions
      .filter((definition) => definition.metadata.category === group.category)
      .sort((left, right) => {
        const leftOrder = instrumentOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER
        const rightOrder = instrumentOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER
        if (leftOrder !== rightOrder) return leftOrder - rightOrder
        return left.name.localeCompare(right.name)
      })

    return {
      label: group.label,
      options,
    }
  }).filter((group) => group.options.length > 0)

type InspectorTrack = {
  id: string
  name: string
  type?: TrackType
  color?: string
  volume: number
  pan: number
  eqLow: number
  eqMid: number
  eqHigh: number
  inserts: MixerInsertSlot[]
  sends?: Array<MixerSend & { destinationName?: string; destinationColor?: string }>
  outputChannelId?: string
  outputDestinations?: Array<{ id: string; name: string; disabled: boolean; color?: string }>
  outputRoutingChain?: Array<{ id: string; name: string; color?: string }>
  availableSendDestinations?: Array<{ id: string; name: string; color?: string }>
  instrumentId?: InstrumentId
  instrument?: TrackInstrumentSettings
}

type TrackInspectorProps = {
  track: InspectorTrack
  onTrackNameChange?: (name: string) => void
  onInstrumentChange?: (
    patch: Partial<TrackInstrumentSettings> & { instrumentId?: InstrumentId }
  ) => void
  onImportSample?: () => void
  onPreviewSample?: () => void
  onVolumeChange?: (value: number) => void
  onPanChange?: (value: number) => void
  onEqLowChange?: (value: number) => void
  onEqMidChange?: (value: number) => void
  onEqHighChange?: (value: number) => void
  onContinuousChangeStart?: () => void
  onContinuousChangeEnd?: () => void
  onAddDevice?: (insertId: string, effectType: EffectType) => void
  onToggleDevice?: (insertId: string) => void
  onRemoveDevice?: (insertId: string) => void
  onDeviceParamChange?: (insertId: string, params: MixerInsertParams) => void
  onCreateSend?: (destinationChannelId: string) => void
  onRemoveSend?: (sendId: string) => void
  onSendDestinationChange?: (sendId: string, destinationChannelId: string) => void
  onSendLevelChange?: (sendId: string, level: number) => void
  onSendModeChange?: (sendId: string, mode: MixerSendMode) => void
  onOutputChange?: (destinationChannelId: string) => void
}

type InspectorSectionId = 'eq' | 'advanced'
type SamplerTabId = 'sample' | 'envelope' | 'trim'

type InspectorSectionProps = {
  id: InspectorSectionId
  title: string
  expanded: boolean
  onToggle: (id: InspectorSectionId) => void
  children: ReactNode
  className?: string
}

const WAVEFORM_OPTIONS: TrackInstrumentWaveform[] = ['sine', 'triangle', 'square', 'sawtooth']
const SAMPLER_TABS: Array<{ id: SamplerTabId; label: string }> = [
  { id: 'sample', label: 'Sample' },
  { id: 'envelope', label: 'Envelope' },
  { id: 'trim', label: 'Trim' },
]

const getDeviceLabel = (effectType: EffectType) =>
  DEVICE_OPTIONS.find((option) => option.value === effectType)?.label ?? effectType

type SendDestinationOption = {
  id: string
  name: string
  color?: string
  disabled?: boolean
  group: 'Reverb' | 'Delay' | 'Drum Bus' | 'Custom Buses'
}

const getSendDestinationGroup = (destinationName: string): SendDestinationOption['group'] => {
  const normalizedName = destinationName.toLowerCase()
  if (normalizedName.includes('reverb')) return 'Reverb'
  if (normalizedName.includes('delay')) return 'Delay'
  if (normalizedName.includes('drum')) return 'Drum Bus'
  return 'Custom Buses'
}

const SEND_DESTINATION_GROUPS: SendDestinationOption['group'][] = [
  'Reverb',
  'Delay',
  'Drum Bus',
  'Custom Buses',
]

const getTrackTypeLabel = (type: TrackType | undefined): string => {
  if (type === 'midi') return 'MIDI'
  if (type === 'folder') return 'Folder'
  return 'Audio'
}

const formatPanValue = (pan: number): string => {
  if (pan === 0) return 'Center'
  return pan < 0 ? `${Math.abs(Math.round(pan * 100))}% L` : `${Math.round(pan * 100)}% R`
}

const getNumberParam = (
  params: MixerInsertParams,
  key: keyof MixerInsertParams,
  fallback: number
): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const normalizeSearchValue = (value: unknown): string => String(value ?? '').toLowerCase()

const matchesSearchTerm = (searchTerm: string, values: unknown[]): boolean =>
  searchTerm.length === 0 ||
  values.some((value) => normalizeSearchValue(value).includes(searchTerm))

const InspectorSection = ({
  id,
  title,
  expanded,
  onToggle,
  children,
  className,
}: InspectorSectionProps) => (
  <section
    className={`inspector-section${className ? ` ${className}` : ''}`}
    aria-labelledby={`track-inspector-section-${id}`}
  >
    <button
      id={`track-inspector-section-${id}`}
      className="inspector-section__header"
      type="button"
      aria-expanded={expanded}
      aria-controls={`track-inspector-section-panel-${id}`}
      onClick={() => onToggle(id)}
    >
      <ChevronDown
        className={`inspector-section__chevron${expanded ? ' inspector-section__chevron--expanded' : ''}`}
        size={14}
        aria-hidden="true"
        strokeWidth={2}
      />
      <span>{title}</span>
    </button>
    <div
      id={`track-inspector-section-panel-${id}`}
      className="inspector-section__content"
      hidden={!expanded}
    >
      {children}
    </div>
  </section>
)

const TrackInspector = ({
  track,
  onTrackNameChange,
  onInstrumentChange,
  onImportSample,
  onPreviewSample,
  onVolumeChange,
  onPanChange,
  onEqLowChange,
  onEqMidChange,
  onEqHighChange,
  onContinuousChangeStart,
  onContinuousChangeEnd,
  onAddDevice,
  onToggleDevice,
  onRemoveDevice,
  onDeviceParamChange,
  onCreateSend,
  onRemoveSend,
  onSendDestinationChange,
  onSendLevelChange,
  onSendModeChange,
  onOutputChange,
}: TrackInspectorProps) => {
  const [expandedDevices, setExpandedDevices] = useState<Record<string, boolean>>({})
  const [expandedSendId, setExpandedSendId] = useState<string | null>(null)
  const [sendDestinationPopoverOpen, setSendDestinationPopoverOpen] = useState(false)
  const [activeSamplerTab, setActiveSamplerTab] = useState<SamplerTabId>('sample')
  const [inspectorSearch, setInspectorSearch] = useState('')
  const [expandedSections, setExpandedSections] = useState<Record<InspectorSectionId, boolean>>({
    eq: false,
    advanced: false,
  })
  const [draftName, setDraftName] = useState(track.name)
  const isCancellingNameRef = useRef(false)
  const instrument = {
    ...createDefaultInstrumentSettings(),
    ...(track.instrument ?? {}),
  }
  const activeInstrumentId = track.instrumentId ?? getInstrumentIdFromKind(instrument.kind)
  const instrumentOptions = instrumentManager.getDefinitions()
  const instrumentOptionIds = new Set(instrumentOptions.map((option) => option.id))
  const groupedInstrumentOptions = createInstrumentSelectGroups(instrumentOptions)
  const handleInstrumentSelect = (value: string) => {
    const instrumentId =
      isInstrumentId(value) || instrumentOptionIds.has(value)
        ? value
        : getInstrumentIdFromKind(value as TrackInstrumentSettings['kind'])
    const definition = instrumentManager.get(instrumentId)
    const presetSettings = definition.metadata.presets[0]?.settings ?? {}
    onInstrumentChange?.({
      ...presetSettings,
      instrumentId,
      kind: getLegacyInstrumentKind(instrumentId),
      waveform:
        presetSettings.waveform ?? definition.metadata.defaultWaveform ?? instrument.waveform,
    })
  }
  const sampleWaveformData = instrument.sampleWaveformData ?? []
  const hasSampleWaveform = sampleWaveformData.length > 0
  const sampleStatus = instrument.sampleMissing
    ? 'Missing'
    : instrument.sampleName || instrument.sampleBufferId
      ? (instrument.sampleName ?? 'Loaded')
      : null
  const selectedTrackColor = track.color ?? '#99c9ff'
  const activeDevices = track.inserts.filter((insert) => insert.effectType)
  const activeDeviceTypes = new Set(activeDevices.map((insert) => insert.effectType))
  const availableDeviceOptions = DEVICE_OPTIONS.filter(
    (option) => !activeDeviceTypes.has(option.value)
  )
  const availableInsert = track.inserts.find((insert) => !insert.effectType)
  const sends = track.sends ?? []
  const outputDestinations = track.outputDestinations ?? []
  const outputDestination =
    outputDestinations.find((destination) => destination.id === track.outputChannelId) ?? null
  const outputRoutingChain =
    track.outputRoutingChain && track.outputRoutingChain.length > 0
      ? track.outputRoutingChain
      : [
          { id: track.id, name: track.name },
          {
            id: track.outputChannelId ?? 'none',
            name: outputDestination?.name ?? track.outputChannelId ?? 'No output',
            color: outputDestination?.color,
          },
        ]
  const inspectorSearchTerm = inspectorSearch.trim().toLowerCase()
  const isInspectorSearching = inspectorSearchTerm.length > 0
  const matchesInspectorSearch = (...values: unknown[]) =>
    matchesSearchTerm(inspectorSearchTerm, values)
  const usedSendDestinationIds = new Set(sends.map((send) => send.destinationChannelId))
  const sendCreateDestinations = [
    ...new Map(
      [
        ...outputDestinations.filter(
          (destination) =>
            destination.id !== 'master' &&
            destination.id !== track.outputChannelId &&
            !destination.disabled
        ),
        ...(track.availableSendDestinations ?? []),
      ].map((destination) => [destination.id, destination])
    ).values(),
  ]
  const sendDestinationOptions: SendDestinationOption[] = sendCreateDestinations.map(
    (destination) => ({
      ...destination,
      disabled: usedSendDestinationIds.has(destination.id),
      group: getSendDestinationGroup(destination.name),
    })
  )
  const visibleSendDestinationOptions = isInspectorSearching
    ? sendDestinationOptions.filter((destination) =>
        matchesInspectorSearch(destination.name, destination.id, 'send', 'bus', 'destination')
      )
    : sendDestinationOptions
  const visibleSendCreateDestinations = visibleSendDestinationOptions.filter(
    (destination) => !destination.disabled
  )
  const visibleGroupedSendDestinations = SEND_DESTINATION_GROUPS.map((group) => ({
    group,
    destinations: visibleSendCreateDestinations.filter(
      (destination) => destination.group === group
    ),
  })).filter(({ destinations }) => destinations.length > 0)
  const showAddSendControl = visibleSendCreateDestinations.length > 0
  const deviceMatchesSearch = (device: MixerInsertSlot): boolean => {
    const effectType = device.effectType
    if (!effectType) return false

    const label = getDeviceLabel(effectType)
    return matchesInspectorSearch(
      label,
      effectType,
      ...DEVICE_PARAMETER_LABELS[effectType],
      ...Object.keys(device.params),
      ...Object.values(device.params)
    )
  }
  const visibleActiveDevices = isInspectorSearching
    ? activeDevices.filter(deviceMatchesSearch)
    : activeDevices
  const visibleAvailableDeviceOptions = isInspectorSearching
    ? availableDeviceOptions.filter((option) =>
        matchesInspectorSearch(option.label, option.value, ...DEVICE_PARAMETER_LABELS[option.value])
      )
    : availableDeviceOptions
  const visibleRoutingChain = isInspectorSearching
    ? outputRoutingChain.filter((node) => matchesInspectorSearch(node.name, node.id, 'routing'))
    : outputRoutingChain
  const visibleOutputDestinations = isInspectorSearching
    ? outputDestinations.filter((destination) =>
        matchesInspectorSearch(destination.name, destination.id, 'output', 'routing', 'destination')
      )
    : outputDestinations
  const visibleSends = isInspectorSearching
    ? sends.filter((send) =>
        matchesInspectorSearch(
          send.destinationName,
          send.destinationChannelId,
          send.mode ?? 'post',
          send.level,
          'send',
          'target',
          'level',
          'mode'
        )
      )
    : sends
  const eqMatchesSearch = matchesInspectorSearch('eq', 'low', 'mid', 'high', 'gain', 'parameter')
  const advancedMatchesSearch =
    visibleOutputDestinations.length > 0 ||
    visibleSends.length > 0 ||
    visibleSendCreateDestinations.length > 0 ||
    visibleRoutingChain.length > 0 ||
    matchesInspectorSearch(
      'advanced',
      'routing',
      'signal flow',
      'output',
      'send',
      'destination',
      'target',
      'level',
      'mode'
    )
  const instrumentMatchesSearch = matchesInspectorSearch(
    'instrument',
    instrument.kind,
    instrument.waveform,
    instrument.volume,
    instrument.sampleName,
    instrument.sampleBufferId,
    ...SAMPLER_PARAMETER_LABELS
  )
  const overviewMatchesSearch = matchesInspectorSearch(
    track.name,
    track.type,
    'track name',
    'track type',
    'track color',
    'instrument',
    'volume',
    'pan',
    'output destination',
    outputDestination?.name,
    track.outputChannelId
  )
  const hasInspectorSearchResults =
    overviewMatchesSearch ||
    instrumentMatchesSearch ||
    visibleActiveDevices.length > 0 ||
    visibleAvailableDeviceOptions.length > 0 ||
    eqMatchesSearch ||
    advancedMatchesSearch

  useEffect(() => {
    setDraftName(track.name)
  }, [track.id, track.name])

  useEffect(() => {
    if (!sendDestinationPopoverOpen) return

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setSendDestinationPopoverOpen(false)
    }

    document.addEventListener('keydown', handleDocumentKeyDown)

    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown)
    }
  }, [sendDestinationPopoverOpen])

  useEffect(() => {
    if (!showAddSendControl) setSendDestinationPopoverOpen(false)
  }, [showAddSendControl])

  const commitName = () => {
    const nextName = draftName.trim()
    const safeName = nextName || track.name
    setDraftName(safeName)
    onTrackNameChange?.(safeName)
  }

  const cancelName = () => {
    isCancellingNameRef.current = true
    setDraftName(track.name)
  }

  const handleNameBlur = () => {
    if (isCancellingNameRef.current) {
      isCancellingNameRef.current = false
      setDraftName(track.name)
      return
    }

    commitName()
  }

  const updateNumberSetting = (key: keyof TrackInstrumentSettings, value: string) => {
    const nextValue = parseFloat(value)
    if (Number.isFinite(nextValue)) {
      onInstrumentChange?.({ [key]: nextValue })
    }
  }

  const toggleDevice = (deviceId: string) => {
    setExpandedDevices((prev) => ({
      ...prev,
      [deviceId]: !prev[deviceId],
    }))
  }

  const toggleSend = (sendId: string) => {
    setExpandedSendId((current) => (current === sendId ? null : sendId))
  }

  const stopInteractiveDrag = (
    event: PointerEvent<HTMLElement> | MouseEvent<HTMLElement> | DragEvent<HTMLElement>
  ) => {
    event.stopPropagation()
  }

  const handleSendLevelPointerDown = (event: PointerEvent<HTMLInputElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handleSendLevelPointerUp = (event: PointerEvent<HTMLInputElement>) => {
    event.stopPropagation()
    event.currentTarget.releasePointerCapture?.(event.pointerId)
  }

  const handleCreateSend = (destination: SendDestinationOption) => {
    if (destination.disabled) return
    onCreateSend?.(destination.id)
    setSendDestinationPopoverOpen(false)
  }

  const toggleSection = (sectionId: InspectorSectionId) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }))
  }

  const shouldShowDeviceParameter = (
    device: MixerInsertSlot,
    effectType: EffectType,
    label: string,
    aliases: unknown[] = []
  ): boolean =>
    !isInspectorSearching ||
    matchesInspectorSearch(
      label,
      getDeviceLabel(effectType),
      effectType,
      ...aliases,
      ...Object.values(device.params)
    )

  const shouldShowSamplerParameter = (label: string, aliases: unknown[] = []): boolean =>
    !isInspectorSearching ||
    matchesInspectorSearch(label, instrument.kind, instrument.sampleName, ...aliases)

  const renderDeviceControls = (device: MixerInsertSlot, label: string, effectType: EffectType) => (
    <div className="device__controls">
      {effectType === 'gain' &&
        shouldShowDeviceParameter(device, effectType, 'Amount', ['gain']) && (
          <label className="device__slider-group">
            <span className="device__slider-label">Amount</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={getNumberParam(device.params, 'gain', 1)}
              aria-label={`${label} amount`}
              onChange={(event) =>
                onDeviceParamChange?.(device.id, {
                  gain: parseFloat(event.target.value),
                })
              }
            />
          </label>
        )}

      {effectType === 'delay' && (
        <>
          {shouldShowDeviceParameter(device, effectType, 'Time', ['delay time']) && (
            <label className="device__slider-group">
              <span className="device__slider-label">Time</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={getNumberParam(device.params, 'delayTime', 0.25)}
                aria-label={`${label} time`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    delayTime: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Feedback') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Feedback</span>
              <input
                type="range"
                min="0"
                max="0.95"
                step="0.01"
                value={getNumberParam(device.params, 'feedback', 0.3)}
                aria-label={`${label} feedback`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    feedback: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Mix', ['wet']) && (
            <label className="device__slider-group">
              <span className="device__slider-label">Mix</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={getNumberParam(device.params, 'wet', 0.5)}
                aria-label={`${label} mix`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    wet: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
        </>
      )}

      {effectType === 'reverb' && (
        <>
          {shouldShowDeviceParameter(device, effectType, 'Decay') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Decay</span>
              <input
                type="range"
                min="0.1"
                max="10"
                step="0.1"
                value={getNumberParam(device.params, 'decay', 1.5)}
                aria-label={`${label} decay`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    decay: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Mix', ['wet']) && (
            <label className="device__slider-group">
              <span className="device__slider-label">Mix</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={getNumberParam(device.params, 'wet', 0.5)}
                aria-label={`${label} mix`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    wet: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
        </>
      )}

      {effectType === 'compressor' && (
        <>
          {shouldShowDeviceParameter(device, effectType, 'Threshold') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Threshold</span>
              <input
                type="range"
                min="-60"
                max="0"
                step="1"
                value={getNumberParam(device.params, 'threshold', -24)}
                aria-label={`${label} threshold`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    threshold: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Ratio') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Ratio</span>
              <input
                type="range"
                min="1"
                max="20"
                step="0.1"
                value={getNumberParam(device.params, 'ratio', 4)}
                aria-label={`${label} ratio`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    ratio: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Attack') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Attack</span>
              <input
                type="range"
                min="0.001"
                max="1"
                step="0.001"
                value={getNumberParam(device.params, 'attack', 0.003)}
                aria-label={`${label} attack`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    attack: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Release') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Release</span>
              <input
                type="range"
                min="0.01"
                max="2"
                step="0.01"
                value={getNumberParam(device.params, 'release', 0.25)}
                aria-label={`${label} release`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    release: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
        </>
      )}

      {effectType === 'filter' && (
        <>
          {shouldShowDeviceParameter(device, effectType, 'Type', [
            'filter type',
            device.params.filterType,
          ]) && (
            <label className="device__slider-group">
              <span className="device__slider-label">Type</span>
              <select
                className="instrument-control__select"
                value={device.params.filterType ?? 'lowpass'}
                aria-label={`${label} type`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    filterType: event.target.value as MixerInsertParams['filterType'],
                  })
                }
              >
                {FILTER_TYPE_OPTIONS.map((filterType) => (
                  <option key={filterType} value={filterType}>
                    {filterType}
                  </option>
                ))}
              </select>
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Cutoff') && (
            <label className="device__slider-group">
              <span className="device__slider-label">Cutoff</span>
              <input
                type="range"
                min="20"
                max="20000"
                step="1"
                value={getNumberParam(device.params, 'cutoff', 1200)}
                aria-label={`${label} cutoff`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    cutoff: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
          {shouldShowDeviceParameter(device, effectType, 'Q', ['resonance']) && (
            <label className="device__slider-group">
              <span className="device__slider-label">Q</span>
              <input
                type="range"
                min="0.1"
                max="20"
                step="0.1"
                value={getNumberParam(device.params, 'resonance', 1)}
                aria-label={`${label} resonance`}
                onChange={(event) =>
                  onDeviceParamChange?.(device.id, {
                    resonance: parseFloat(event.target.value),
                  })
                }
              />
            </label>
          )}
        </>
      )}
    </div>
  )

  return (
    <div className="track-inspector">
      <div
        className="track-inspector__header"
        style={{ '--track-color': selectedTrackColor } as CSSProperties}
      >
        <h2 className="track-inspector__title">{track.name}</h2>
      </div>

      <div className="track-inspector__body" data-testid="track-inspector-body">
        <label className="track-inspector-search">
          <Search size={14} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">Search inspector</span>
          <input
            type="search"
            value={inspectorSearch}
            placeholder="Search inspector"
            aria-label="Search inspector"
            onChange={(event) => setInspectorSearch(event.target.value)}
          />
          {inspectorSearch ? (
            <button
              className="track-inspector-search__clear"
              type="button"
              aria-label="Clear inspector search"
              onClick={() => setInspectorSearch('')}
            >
              <X size={13} strokeWidth={2.3} aria-hidden="true" />
            </button>
          ) : null}
        </label>

        {isInspectorSearching && !hasInspectorSearchResults ? (
          <div className="track-inspector-search__empty" role="status">
            No inspector matches
          </div>
        ) : null}

        {overviewMatchesSearch && (
          <section
            className="inspector-section track-inspector-overview"
            aria-label="Track overview"
          >
            <div className="track-inspector-overview__header">Overview</div>
            <div className="track-inspector-overview__grid">
              <label className="track-inspector-overview__field">
                <span>Track Name</span>
                <input
                  type="text"
                  value={draftName}
                  aria-label="Track name"
                  onChange={(event) => setDraftName(event.target.value)}
                  onBlur={handleNameBlur}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                    }

                    if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelName()
                      event.currentTarget.blur()
                    }
                  }}
                />
              </label>
              <div className="track-inspector-overview__field">
                <span>Track Type</span>
                <strong>{getTrackTypeLabel(track.type)}</strong>
              </div>
              <label className="track-inspector-overview__field">
                <span>Instrument</span>
                <select
                  value={activeInstrumentId}
                  aria-label="Overview instrument"
                  onChange={(event) => handleInstrumentSelect(event.target.value)}
                >
                  {groupedInstrumentOptions.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="track-inspector-overview__field">
                <span>Volume</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={track.volume}
                  aria-label="Track volume"
                  onPointerDown={() => onContinuousChangeStart?.()}
                  onPointerUp={() => onContinuousChangeEnd?.()}
                  onPointerCancel={() => onContinuousChangeEnd?.()}
                  onBlur={() => onContinuousChangeEnd?.()}
                  onChange={(event) => onVolumeChange?.(parseFloat(event.target.value))}
                />
                <em>{Math.round(track.volume * 100)}%</em>
              </label>
              <label className="track-inspector-overview__field">
                <span>Pan</span>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.01"
                  value={track.pan}
                  aria-label="Track pan"
                  onPointerDown={() => onContinuousChangeStart?.()}
                  onPointerUp={() => onContinuousChangeEnd?.()}
                  onPointerCancel={() => onContinuousChangeEnd?.()}
                  onBlur={() => onContinuousChangeEnd?.()}
                  onChange={(event) => onPanChange?.(parseFloat(event.target.value))}
                />
                <em>{formatPanValue(track.pan)}</em>
              </label>
              <label className="track-inspector-overview__field">
                <span>Output Destination</span>
                <select
                  value={track.outputChannelId ?? ''}
                  aria-label="Overview output destination"
                  onChange={(event) => onOutputChange?.(event.target.value)}
                >
                  {outputDestinations.map((destination) => (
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
          </section>
        )}

        {(visibleActiveDevices.length > 0 || visibleAvailableDeviceOptions.length > 0) && (
          <section
            className="inspector-section inspector-section--device-chain"
            aria-labelledby="track-inspector-device-chain-heading"
          >
            <div
              id="track-inspector-device-chain-heading"
              className="track-inspector-overview__header"
            >
              Device Chain
            </div>
            <div className="device-chain">
              <div className="device-chain__add">
                <label className="device-chain__add-btn">
                  <select
                    className="device-chain__add-select"
                    value=""
                    title="Add device"
                    aria-label="Add device"
                    disabled={!availableInsert || visibleAvailableDeviceOptions.length === 0}
                    onChange={(event) => {
                      const effectType = event.target.value as EffectType
                      if (effectType && availableInsert) {
                        onAddDevice?.(availableInsert.id, effectType)
                      }
                    }}
                  >
                    <option value="">
                      {availableInsert && visibleAvailableDeviceOptions.length > 0
                        ? 'Add device…'
                        : 'No devices available'}
                    </option>
                    {visibleAvailableDeviceOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="device-chain__items">
                {visibleActiveDevices.map((device) => {
                  const effectType = device.effectType!
                  const label = getDeviceLabel(effectType)

                  return (
                    <div key={device.id} className="device-chain__item">
                      <div className="device__header">
                        <span className="device__name">{label}</span>
                        <div className="device__actions">
                          <button
                            className={`device__power${device.enabled ? ' device__power--active' : ''}`}
                            type="button"
                            aria-label={`${device.enabled ? 'Bypass' : 'Enable'} ${label}`}
                            aria-pressed={!device.enabled}
                            title={device.enabled ? `Bypass ${label}` : `Enable ${label}`}
                            onClick={() => onToggleDevice?.(device.id)}
                          >
                            <Power size={13} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                          <button
                            className="device__toggle"
                            type="button"
                            onClick={() => toggleDevice(device.id)}
                            title={
                              expandedDevices[device.id] ? `Collapse ${label}` : `Expand ${label}`
                            }
                            aria-label={
                              expandedDevices[device.id]
                                ? `Collapse ${label} device`
                                : `Expand ${label} device`
                            }
                          >
                            <ChevronDown
                              className={`device__toggle-icon${expandedDevices[device.id] ? ' device__toggle-icon--expanded' : ''}`}
                              size={14}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            className="mixer-slot-remove"
                            type="button"
                            title={`Remove ${label}`}
                            aria-label={`Remove ${label}`}
                            onClick={() => onRemoveDevice?.(device.id)}
                          >
                            <X size={13} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {(isInspectorSearching || expandedDevices[device.id]) &&
                        renderDeviceControls(device, label, effectType)}
                    </div>
                  )
                })}

                {visibleActiveDevices.length === 0 && (
                  <div className="device-chain__empty" role="status">
                    <span className="device-chain__drop-hint">Add audio effects to this track</span>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {instrumentMatchesSearch && (
          <section
            className="inspector-section track-inspector-instrument"
            aria-labelledby="track-inspector-instrument-heading"
          >
            <div
              id="track-inspector-instrument-heading"
              className="track-inspector-overview__header"
            >
              Instrument / Sampler
            </div>
            <div className="instrument-panel" aria-label="MIDI instrument settings">
              <label className="instrument-control">
                <span className="instrument-control__label">Instrument Type</span>
                <select
                  className="instrument-control__select"
                  value={activeInstrumentId}
                  onChange={(event) => handleInstrumentSelect(event.target.value)}
                >
                  {groupedInstrumentOptions.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {instrument.kind !== 'sampler' && (
                <label className="instrument-control">
                  <span className="instrument-control__label">Waveform</span>
                  <select
                    className="instrument-control__select"
                    value={instrument.waveform}
                    disabled={activeInstrumentId === 'drum-kit'}
                    onChange={(event) =>
                      onInstrumentChange?.({
                        waveform: event.target.value as TrackInstrumentWaveform,
                      })
                    }
                  >
                    {WAVEFORM_OPTIONS.map((waveform) => (
                      <option key={waveform} value={waveform}>
                        {waveform}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="instrument-control">
                <span className="instrument-control__label">Volume</span>
                <input
                  className="instrument-control__range"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={instrument.volume}
                  aria-label="Instrument volume"
                  onChange={(event) =>
                    onInstrumentChange?.({
                      volume: parseFloat(event.target.value),
                    })
                  }
                />
                <span className="instrument-control__value">
                  {Math.round(instrument.volume * 100)}%
                </span>
              </label>
              {instrument.kind === 'sampler' && (
                <div className="sampler-controls">
                  <div className="sampler-controls__tabs" role="tablist" aria-label="Sampler tabs">
                    {SAMPLER_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        id={`sampler-tab-${tab.id}`}
                        className={`sampler-controls__tab${
                          activeSamplerTab === tab.id ? ' sampler-controls__tab--active' : ''
                        }`}
                        type="button"
                        role="tab"
                        aria-selected={activeSamplerTab === tab.id}
                        aria-controls={`sampler-panel-${tab.id}`}
                        onClick={() => setActiveSamplerTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div
                    id="sampler-panel-sample"
                    className="sampler-controls__panel"
                    role="tabpanel"
                    aria-labelledby="sampler-tab-sample"
                    hidden={!isInspectorSearching && activeSamplerTab !== 'sample'}
                  >
                    {hasSampleWaveform &&
                      shouldShowSamplerParameter('Sample waveform', ['sample', 'waveform']) && (
                        <div className="sampler-waveform" aria-label="Sample waveform preview">
                          <svg viewBox="0 0 160 44" preserveAspectRatio="none" aria-hidden="true">
                            <polyline
                              points={sampleWaveformData
                                .map((value, index) => {
                                  const x =
                                    sampleWaveformData.length > 1
                                      ? (index / (sampleWaveformData.length - 1)) * 160
                                      : 0
                                  const y = 22 - Math.max(-1, Math.min(1, value)) * 18
                                  return `${x.toFixed(2)},${y.toFixed(2)}`
                                })
                                .join(' ')}
                            />
                            <line x1="0" y1="22" x2="160" y2="22" />
                          </svg>
                        </div>
                      )}
                    {shouldShowSamplerParameter('Sample', ['import sample', 'preview']) && (
                      <div className="instrument-control instrument-control--sample">
                        <span className="instrument-control__label">Sample</span>
                        <div className="instrument-control__button-group">
                          <button
                            className="track-btn instrument-control__button"
                            type="button"
                            onClick={onImportSample}
                          >
                            Import Sample
                          </button>
                          <button
                            className="track-btn instrument-control__button"
                            type="button"
                            onClick={onPreviewSample}
                            disabled={!instrument.sampleBufferId || instrument.sampleMissing}
                          >
                            Preview
                          </button>
                        </div>
                        {sampleStatus && (
                          <span className="instrument-control__value instrument-control__sample-status">
                            {sampleStatus}
                          </span>
                        )}
                      </div>
                    )}
                    {shouldShowSamplerParameter('Root note', ['root pitch']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Root note</span>
                        <input
                          className="instrument-control__range"
                          type="number"
                          min="0"
                          max="127"
                          value={instrument.rootPitch}
                          aria-label="Sampler root note"
                          onChange={(event) =>
                            onInstrumentChange?.({
                              rootPitch: parseInt(event.target.value, 10),
                            })
                          }
                        />
                      </label>
                    )}
                  </div>

                  <div
                    id="sampler-panel-envelope"
                    className="sampler-controls__panel"
                    role="tabpanel"
                    aria-labelledby="sampler-tab-envelope"
                    hidden={!isInspectorSearching && activeSamplerTab !== 'envelope'}
                  >
                    {shouldShowSamplerParameter('Attack', ['envelope']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Attack</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0.001"
                          max="2"
                          step="0.001"
                          value={instrument.attackSeconds ?? 0.005}
                          aria-label="Sampler attack"
                          onChange={(event) =>
                            updateNumberSetting('attackSeconds', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {(instrument.attackSeconds ?? 0.005).toFixed(3)}s
                        </span>
                      </label>
                    )}
                    {shouldShowSamplerParameter('Decay', ['envelope']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Decay</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0"
                          max="2"
                          step="0.001"
                          value={instrument.decaySeconds ?? 0.03}
                          aria-label="Sampler decay"
                          onChange={(event) =>
                            updateNumberSetting('decaySeconds', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {(instrument.decaySeconds ?? 0.03).toFixed(3)}s
                        </span>
                      </label>
                    )}
                    {shouldShowSamplerParameter('Sustain', ['envelope']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Sustain</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={instrument.sustainLevel ?? 1}
                          aria-label="Sampler sustain"
                          onChange={(event) =>
                            updateNumberSetting('sustainLevel', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {Math.round((instrument.sustainLevel ?? 1) * 100)}%
                        </span>
                      </label>
                    )}
                    {shouldShowSamplerParameter('Release', ['envelope']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Release</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0.001"
                          max="4"
                          step="0.001"
                          value={instrument.releaseSeconds ?? 0.03}
                          aria-label="Sampler release"
                          onChange={(event) =>
                            updateNumberSetting('releaseSeconds', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {(instrument.releaseSeconds ?? 0.03).toFixed(3)}s
                        </span>
                      </label>
                    )}
                  </div>

                  <div
                    id="sampler-panel-trim"
                    className="sampler-controls__panel"
                    role="tabpanel"
                    aria-labelledby="sampler-tab-trim"
                    hidden={!isInspectorSearching && activeSamplerTab !== 'trim'}
                  >
                    {shouldShowSamplerParameter('Start', ['trim', 'sample start offset']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">Start</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0"
                          max={Math.max(0.001, instrument.sampleDuration ?? 10)}
                          step="0.001"
                          value={instrument.trimStartSeconds ?? 0}
                          aria-label="Sample start offset"
                          onChange={(event) =>
                            updateNumberSetting('trimStartSeconds', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {(instrument.trimStartSeconds ?? 0).toFixed(3)}s
                        </span>
                      </label>
                    )}
                    {shouldShowSamplerParameter('End', ['trim', 'sample end offset']) && (
                      <label className="instrument-control">
                        <span className="instrument-control__label">End</span>
                        <input
                          className="instrument-control__range"
                          type="range"
                          min="0"
                          max={Math.max(0.001, instrument.sampleDuration ?? 10)}
                          step="0.001"
                          value={instrument.trimEndSeconds ?? instrument.sampleDuration ?? 0}
                          aria-label="Sample end offset"
                          onChange={(event) =>
                            updateNumberSetting('trimEndSeconds', event.target.value)
                          }
                        />
                        <span className="instrument-control__value">
                          {(instrument.trimEndSeconds ?? instrument.sampleDuration ?? 0).toFixed(3)}
                          s
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {eqMatchesSearch && (
          <InspectorSection
            id="eq"
            title="EQ"
            expanded={isInspectorSearching || expandedSections.eq}
            onToggle={toggleSection}
          >
            <div className="eq-panel">
              <div className="eq-panel__header">
                <span className="eq-panel__title">Three-band EQ</span>
              </div>

              <div className="eq-panel__bands">
                {(!isInspectorSearching || matchesInspectorSearch('low', 'eq', 'gain')) && (
                  <label className="eq-panel__band">
                    <span className="eq-panel__band-name">Low</span>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="1"
                      value={track.eqLow}
                      aria-label="EQ low gain"
                      onPointerDown={() => onContinuousChangeStart?.()}
                      onPointerUp={() => onContinuousChangeEnd?.()}
                      onPointerCancel={() => onContinuousChangeEnd?.()}
                      onBlur={() => onContinuousChangeEnd?.()}
                      onChange={(event) => onEqLowChange?.(parseFloat(event.target.value))}
                    />
                    <span className="eq-panel__value">{track.eqLow} dB</span>
                  </label>
                )}
                {(!isInspectorSearching || matchesInspectorSearch('mid', 'eq', 'gain')) && (
                  <label className="eq-panel__band">
                    <span className="eq-panel__band-name">Mid</span>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="1"
                      value={track.eqMid}
                      aria-label="EQ mid gain"
                      onPointerDown={() => onContinuousChangeStart?.()}
                      onPointerUp={() => onContinuousChangeEnd?.()}
                      onPointerCancel={() => onContinuousChangeEnd?.()}
                      onBlur={() => onContinuousChangeEnd?.()}
                      onChange={(event) => onEqMidChange?.(parseFloat(event.target.value))}
                    />
                    <span className="eq-panel__value">{track.eqMid} dB</span>
                  </label>
                )}
                {(!isInspectorSearching || matchesInspectorSearch('high', 'eq', 'gain')) && (
                  <label className="eq-panel__band">
                    <span className="eq-panel__band-name">High</span>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="1"
                      value={track.eqHigh}
                      aria-label="EQ high gain"
                      onPointerDown={() => onContinuousChangeStart?.()}
                      onPointerUp={() => onContinuousChangeEnd?.()}
                      onPointerCancel={() => onContinuousChangeEnd?.()}
                      onBlur={() => onContinuousChangeEnd?.()}
                      onChange={(event) => onEqHighChange?.(parseFloat(event.target.value))}
                    />
                    <span className="eq-panel__value">{track.eqHigh} dB</span>
                  </label>
                )}
              </div>
            </div>
          </InspectorSection>
        )}

        {advancedMatchesSearch && (
          <InspectorSection
            id="advanced"
            title="Routing"
            expanded={isInspectorSearching || expandedSections.advanced}
            onToggle={toggleSection}
          >
            <div className="advanced-panel">
              <div className="advanced-panel__group">
                <span className="advanced-panel__title">Routing</span>
                <label className="routing-panel__output">
                  <span>Output:</span>
                  <select
                    value={track.outputChannelId ?? ''}
                    aria-label={`${track.name} output routing`}
                    onChange={(event) => onOutputChange?.(event.target.value)}
                  >
                    {visibleOutputDestinations.map((destination) => (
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

                <div className="routing-panel__sends" aria-label="Track sends">
                  {visibleSends.length > 0 ? (
                    visibleSends.map((send, index) => {
                      const destinationName = send.destinationName ?? send.destinationChannelId
                      const isSendExpanded = expandedSendId === send.id
                      const destinationOptions = outputDestinations.filter(
                        (destination) =>
                          destination.id === send.destinationChannelId ||
                          (destination.id !== 'master' &&
                            destination.id !== track.outputChannelId &&
                            !destination.disabled &&
                            !usedSendDestinationIds.has(destination.id))
                      )

                      return (
                        <div
                          className="routing-send"
                          key={send.id}
                          style={
                            send.destinationColor
                              ? ({ '--bus-color': send.destinationColor } as CSSProperties)
                              : undefined
                          }
                        >
                          <button
                            className="routing-send__summary"
                            type="button"
                            aria-expanded={isSendExpanded}
                            aria-controls={`routing-send-details-${send.id}`}
                            onClick={() => toggleSend(send.id)}
                          >
                            <span
                              className="routing-send__destination"
                              style={
                                send.destinationColor ? { color: send.destinationColor } : undefined
                              }
                            >
                              {destinationName}
                            </span>
                            <span className="routing-send__summary-level">
                              {Math.round(send.level * 100)}%
                            </span>
                            <ChevronDown
                              className={`routing-send__summary-icon${
                                isSendExpanded ? ' routing-send__summary-icon--expanded' : ''
                              }`}
                              size={13}
                              strokeWidth={2.2}
                              aria-hidden="true"
                            />
                          </button>
                          {isSendExpanded ? (
                            <div
                              id={`routing-send-details-${send.id}`}
                              className="routing-send__details"
                            >
                              <label className="routing-send__target">
                                <span>Target</span>
                                <select
                                  value={send.destinationChannelId}
                                  aria-label={`Send ${index + 1} target`}
                                  onChange={(event) =>
                                    onSendDestinationChange?.(send.id, event.target.value)
                                  }
                                >
                                  {destinationOptions.map((destination) => (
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
                              <label
                                className="routing-send__level"
                                style={
                                  {
                                    '--send-level': `${Math.round(send.level * 100)}%`,
                                  } as CSSProperties
                                }
                                onPointerDown={stopInteractiveDrag}
                                onPointerMove={stopInteractiveDrag}
                                onPointerUp={stopInteractiveDrag}
                                onMouseDown={stopInteractiveDrag}
                                onClick={stopInteractiveDrag}
                                onDragStart={stopInteractiveDrag}
                              >
                                <span>Send Level</span>
                                <input
                                  className="routing-send__level-slider"
                                  type="range"
                                  min="0"
                                  max="1"
                                  step="0.01"
                                  value={send.level}
                                  aria-label={`Send ${index + 1} level`}
                                  onPointerDown={handleSendLevelPointerDown}
                                  onPointerMove={stopInteractiveDrag}
                                  onPointerUp={handleSendLevelPointerUp}
                                  onMouseDown={stopInteractiveDrag}
                                  onClick={stopInteractiveDrag}
                                  onDragStart={stopInteractiveDrag}
                                  onChange={(event) =>
                                    onSendLevelChange?.(send.id, parseFloat(event.target.value))
                                  }
                                />
                                <em>{Math.round(send.level * 100)}%</em>
                              </label>
                              <label className="routing-send__mode">
                                <span>Mode</span>
                                <select
                                  value={send.mode ?? 'post'}
                                  aria-label={`Send ${index + 1} mode`}
                                  onChange={(event) =>
                                    onSendModeChange?.(send.id, event.target.value as MixerSendMode)
                                  }
                                >
                                  <option value="post">Post</option>
                                  <option value="pre">Pre</option>
                                </select>
                              </label>
                              <button
                                className="routing-send__remove"
                                type="button"
                                title={`Delete send to ${destinationName}`}
                                aria-label={`Delete send to ${destinationName}`}
                                onClick={() => {
                                  setExpandedSendId((current) =>
                                    current === send.id ? null : current
                                  )
                                  onRemoveSend?.(send.id)
                                }}
                              >
                                <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      )
                    })
                  ) : (
                    <span className="routing-panel__empty" role="status">
                      No sends assigned
                    </span>
                  )}
                </div>

                {showAddSendControl && (
                  <div className="routing-panel__add">
                    <button
                      className="routing-panel__add-button"
                      type="button"
                      aria-label="Add send"
                      aria-haspopup="menu"
                      aria-expanded={sendDestinationPopoverOpen}
                      onClick={() => setSendDestinationPopoverOpen((current) => !current)}
                    >
                      <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                      Add Send
                    </button>
                    {sendDestinationPopoverOpen ? (
                      <div
                        className="routing-panel__send-panel"
                        role="menu"
                        aria-label="Send destinations"
                      >
                        {visibleGroupedSendDestinations.map(({ group, destinations }) => (
                          <div className="routing-panel__send-group" key={group}>
                            <span className="routing-panel__send-group-title">{group}</span>
                            {destinations.map((destination) => (
                              <button
                                key={destination.id}
                                className="routing-panel__send-option"
                                type="button"
                                onClick={() => handleCreateSend(destination)}
                              >
                                <span
                                  className="routing-panel__send-option-name"
                                  style={
                                    destination.color ? { color: destination.color } : undefined
                                  }
                                >
                                  {destination.name}
                                </span>
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </InspectorSection>
        )}
      </div>
    </div>
  )
}

export default TrackInspector
