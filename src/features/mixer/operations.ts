import type { Track } from '../timeline/types'
import type { EffectType } from '../audio/effects/types'
import type { MixerBusPreset } from './busPresets'
import {
  createMixerAuxBusChannel,
  createMixerSend,
  createMixerInsertSlots,
  createMixerMasterChannel,
  createMixerTrackChannel,
  type MixerInsertSlot,
  type MixerInsertParams,
  type MixerChannelId,
  type MixerSendMode,
  type MixerState,
} from './types'

const MIN_VOLUME_DB = -60
const MAX_VOLUME_DB = 6
const MIN_PAN = -1
const MAX_PAN = 1
const MIN_SEND_LEVEL = 0
const MAX_SEND_LEVEL = 1
const MASTER_CHANNEL_ID = 'master'
export const MIXER_MASTER_CHANNEL_ID = MASTER_CHANNEL_ID
export const MIXER_BUS_COLORS = {
  neutral: '#858591',
  reverb: '#dbb8ff',
  delay: '#99c9ff',
  drum: '#f1be32',
  parallelCompression: '#ffadad',
  vocal: '#acd157',
} as const
const DEFAULT_AUX_BUSES = [
  { id: 'aux-reverb', name: 'Reverb', color: MIXER_BUS_COLORS.reverb },
  { id: 'aux-delay', name: 'Delay', color: MIXER_BUS_COLORS.delay },
]
const DEFAULT_TRACK_COLOR = '#99c9ff'
const BUS_NAME_PATTERN = /^Bus (\d+)$/

export type MixerBusTemplateId =
  | 'empty'
  | 'reverb'
  | 'delay'
  | 'drum'
  | 'parallel-compression'
  | 'vocal'

const BUS_TEMPLATES: Record<
  Exclude<MixerBusTemplateId, 'empty'>,
  { name: string; color: string; insertEffect?: EffectType }
> = {
  reverb: { name: 'Reverb', color: MIXER_BUS_COLORS.reverb, insertEffect: 'reverb' },
  delay: { name: 'Delay', color: MIXER_BUS_COLORS.delay, insertEffect: 'delay' },
  drum: { name: 'Drum Bus', color: MIXER_BUS_COLORS.drum },
  'parallel-compression': {
    name: 'Parallel Comp',
    color: MIXER_BUS_COLORS.parallelCompression,
    insertEffect: 'compressor',
  },
  vocal: { name: 'Vocal Bus', color: MIXER_BUS_COLORS.neutral },
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

const updateInsertSlots = (inserts: MixerInsertSlot[], insertId: string): MixerInsertSlot[] =>
  inserts.map((insert) =>
    insert.id === insertId ? { ...insert, enabled: !insert.enabled } : insert
  )

const getDefaultInsertParams = (effectType: EffectType): MixerInsertParams => {
  switch (effectType) {
    case 'gain':
      return { gain: 1 }
    case 'delay':
      return { delayTime: 0.25, feedback: 0.3, wet: 0.5 }
    case 'reverb':
      return { decay: 1.5, wet: 0.5 }
    case 'compressor':
      return { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 }
    case 'filter':
      return { filterType: 'lowpass', cutoff: 1200, resonance: 1 }
  }
}

const getAuxBus = (state: MixerState, channelId: string) =>
  state.auxBusChannels.find((channel) => channel.id === channelId)

export const getMixerOutputDestinations = (
  state: MixerState,
  sourceChannelId?: string
): Array<{ id: string; name: string; disabled: boolean; color?: string }> => [
  { id: state.masterChannel.id, name: state.masterChannel.name, disabled: false },
  ...state.auxBusChannels.map((bus) => ({
    id: bus.id,
    name: bus.name,
    color: bus.color,
    disabled: sourceChannelId
      ? wouldCreateRoutingFeedbackLoop(state, sourceChannelId, bus.id)
      : false,
  })),
]

export const wouldCreateRoutingFeedbackLoop = (
  state: MixerState,
  sourceChannelId: string,
  destinationChannelId: string
): boolean => {
  if (destinationChannelId === state.masterChannel.id) return false
  if (sourceChannelId === destinationChannelId) return true

  const sourceIsAux = state.auxBusChannels.some((channel) => channel.id === sourceChannelId)
  if (!sourceIsAux) return false

  let nextDestination = getAuxBus(state, destinationChannelId)?.outputChannelId
  const visited = new Set<string>([destinationChannelId])

  while (nextDestination && nextDestination !== state.masterChannel.id) {
    if (nextDestination === sourceChannelId) return true
    if (visited.has(nextDestination)) return true
    visited.add(nextDestination)
    nextDestination = getAuxBus(state, nextDestination)?.outputChannelId
  }

  return false
}

const setInsertSlotEffect = (
  inserts: MixerInsertSlot[],
  insertId: string,
  effectType: EffectType
): MixerInsertSlot[] =>
  inserts.map((insert) =>
    insert.id === insertId
      ? { ...insert, effectType, params: getDefaultInsertParams(effectType), enabled: true }
      : insert
  )

const setInsertSlotParams = (
  inserts: MixerInsertSlot[],
  insertId: string,
  params: MixerInsertParams
): MixerInsertSlot[] =>
  inserts.map((insert) =>
    insert.id === insertId ? { ...insert, params: { ...insert.params, ...params } } : insert
  )

const removeInsertSlotEffect = (inserts: MixerInsertSlot[], insertId: string): MixerInsertSlot[] =>
  inserts.map((insert) =>
    insert.id === insertId ? { ...insert, effectType: null, params: {}, enabled: true } : insert
  )

const createInsertSlotsFromBusPreset = (
  busId: string,
  preset: MixerBusPreset
): MixerInsertSlot[] => {
  const slotCount = Math.max(preset.inserts.length, 3)
  const slots = createMixerInsertSlots(busId, slotCount)

  return slots.map((slot, index) => {
    const presetInsert = preset.inserts[index]
    if (!presetInsert) return slot

    return {
      ...slot,
      effectType: presetInsert.effectType,
      params: { ...presetInsert.params },
      enabled: presetInsert.enabled,
    }
  })
}

const resolvePresetOutputChannel = (
  state: MixerState,
  sourceChannelId: string,
  outputChannelId: string
): MixerChannelId => {
  const destinationExists =
    outputChannelId === state.masterChannel.id ||
    state.auxBusChannels.some((channel) => channel.id === outputChannelId)

  if (!destinationExists) return MIXER_MASTER_CHANNEL_ID

  return wouldCreateRoutingFeedbackLoop(state, sourceChannelId, outputChannelId)
    ? MIXER_MASTER_CHANNEL_ID
    : outputChannelId
}

export const createMixerStateFromTracks = (tracks: Track[]): MixerState => ({
  trackChannels: tracks.map((track) => ({
    ...createMixerTrackChannel(track.id, track.id, track.name, track.color ?? DEFAULT_TRACK_COLOR),
    pan: clamp(track.pan, MIN_PAN, MAX_PAN),
    muted: track.muted,
    soloed: track.solo,
    armed: track.isArmed,
    sends: DEFAULT_AUX_BUSES.map((auxBus) =>
      createMixerSend(`${track.id}-send-${auxBus.id}`, auxBus.id)
    ),
    inserts: createMixerInsertSlots(track.id),
  })),
  auxBusChannels: DEFAULT_AUX_BUSES.map((auxBus) => ({
    ...createMixerAuxBusChannel(auxBus.id, auxBus.name, auxBus.color),
    inserts: createMixerInsertSlots(auxBus.id),
  })),
  masterChannel: {
    ...createMixerMasterChannel(MASTER_CHANNEL_ID),
    inserts: createMixerInsertSlots(MASTER_CHANNEL_ID),
  },
})

export const reconcileMixerStateWithTracks = (
  tracks: Track[],
  mixerState?: MixerState | null
): MixerState => {
  const defaults = createMixerStateFromTracks(tracks)

  if (!mixerState) {
    return defaults
  }

  const defaultAuxBusIds = new Set(defaults.auxBusChannels.map((channel) => channel.id))
  const auxBusChannels = [
    ...defaults.auxBusChannels.map((defaultChannel) => {
      const existing = mixerState.auxBusChannels?.find(
        (channel) => channel.id === defaultChannel.id
      )
      return existing
        ? {
            ...defaultChannel,
            ...existing,
            id: defaultChannel.id,
            name: defaultChannel.name,
          }
        : defaultChannel
    }),
    ...(mixerState.auxBusChannels ?? []).filter((channel) => !defaultAuxBusIds.has(channel.id)),
  ].reduce<MixerState['auxBusChannels']>((channels, channel) => {
    const candidateState = {
      ...mixerState,
      auxBusChannels: [...channels, channel],
      masterChannel: mixerState.masterChannel,
    }
    const outputChannelId = wouldCreateRoutingFeedbackLoop(
      candidateState,
      channel.id,
      channel.outputChannelId
    )
      ? MASTER_CHANNEL_ID
      : channel.outputChannelId

    return [
      ...channels,
      {
        ...channel,
        color: channel.color ?? MIXER_BUS_COLORS.neutral,
        soloed: channel.soloed ?? false,
        outputChannelId,
      },
    ]
  }, [])

  const trackChannels = defaults.trackChannels.map((defaultChannel) => {
    const existing = mixerState.trackChannels.find(
      (channel) => channel.trackId === defaultChannel.trackId
    )
    const sends = auxBusChannels.map((auxBus) => {
      const defaultSend = createMixerSend(`${defaultChannel.id}-send-${auxBus.id}`, auxBus.id)
      const existingSend = existing?.sends.find(
        (send) => send.destinationChannelId === defaultSend.destinationChannelId
      )
      return existingSend
        ? { ...defaultSend, ...existingSend, id: defaultSend.id, mode: existingSend.mode ?? 'post' }
        : defaultSend
    })

    if (!existing) {
      return {
        ...defaultChannel,
        sends,
      }
    }

    return {
      ...defaultChannel,
      ...existing,
      id: defaultChannel.id,
      trackId: defaultChannel.trackId,
      name: defaultChannel.name,
      color: defaultChannel.color,
      muted: defaultChannel.muted,
      soloed: defaultChannel.soloed,
      armed: defaultChannel.armed,
      outputChannelId:
        existing.outputChannelId &&
        !wouldCreateRoutingFeedbackLoop(
          { ...mixerState, auxBusChannels, masterChannel: mixerState.masterChannel },
          defaultChannel.id,
          existing.outputChannelId
        )
          ? existing.outputChannelId
          : defaultChannel.outputChannelId,
      sends,
    }
  })

  return {
    trackChannels,
    auxBusChannels,
    masterChannel: {
      ...defaults.masterChannel,
      ...mixerState.masterChannel,
      id: defaults.masterChannel.id,
      name: defaults.masterChannel.name,
    },
  }
}

const getNextBusNumber = (state: MixerState): number => {
  const existingNumbers = state.auxBusChannels
    .map((channel) => BUS_NAME_PATTERN.exec(channel.name)?.[1])
    .filter((number): number is string => typeof number === 'string')
    .map(Number)

  return Math.max(0, ...existingNumbers) + 1
}

const getUniqueBusId = (state: MixerState, busNumber: number): string => {
  const existingIds = new Set([
    ...state.trackChannels.map((channel) => channel.id),
    ...state.auxBusChannels.map((channel) => channel.id),
    state.masterChannel.id,
  ])
  const baseId = `aux-bus-${busNumber}`
  if (!existingIds.has(baseId)) return baseId

  let suffix = 2
  while (existingIds.has(`${baseId}-${suffix}`)) {
    suffix += 1
  }
  return `${baseId}-${suffix}`
}

export const addMixerBusChannel = (
  state: MixerState,
  templateId: MixerBusTemplateId = 'empty'
): MixerState => {
  const busNumber = getNextBusNumber(state)
  const busId = getUniqueBusId(state, busNumber)
  const template = templateId === 'empty' ? null : BUS_TEMPLATES[templateId]
  const inserts = createMixerInsertSlots(busId)
  const insertEffect = template?.insertEffect
  const bus = {
    ...createMixerAuxBusChannel(
      busId,
      template?.name ?? `Bus ${busNumber}`,
      template?.color ?? MIXER_BUS_COLORS.neutral
    ),
    inserts: insertEffect
      ? inserts.map((insert, index) =>
          index === 0
            ? {
                ...insert,
                effectType: insertEffect,
                params: getDefaultInsertParams(insertEffect),
              }
            : insert
        )
      : inserts,
  }

  return {
    ...state,
    auxBusChannels: [...state.auxBusChannels, bus],
    trackChannels: state.trackChannels.map((channel) => ({
      ...channel,
      sends: [...channel.sends, createMixerSend(`${channel.id}-send-${busId}`, busId)],
    })),
  }
}

export const addMixerBusChannelFromPreset = (
  state: MixerState,
  preset: MixerBusPreset
): MixerState => {
  const busNumber = getNextBusNumber(state)
  const busId = getUniqueBusId(state, busNumber)
  const candidateBus = {
    ...createMixerAuxBusChannel(
      busId,
      preset.name || `Bus ${busNumber}`,
      preset.color ?? MIXER_BUS_COLORS.neutral
    ),
    inserts: createInsertSlotsFromBusPreset(busId, preset),
  }
  const nextState = {
    ...state,
    auxBusChannels: [...state.auxBusChannels, candidateBus],
  }
  const outputChannelId = resolvePresetOutputChannel(nextState, busId, preset.outputChannelId)
  const bus = {
    ...candidateBus,
    outputChannelId,
  }

  return {
    ...state,
    auxBusChannels: [...state.auxBusChannels, bus],
    trackChannels: state.trackChannels.map((channel) => ({
      ...channel,
      sends: [...channel.sends, createMixerSend(`${channel.id}-send-${busId}`, busId)],
    })),
  }
}

export const applyMixerBusPreset = (
  state: MixerState,
  busId: string,
  preset: MixerBusPreset
): MixerState => {
  const bus = state.auxBusChannels.find((channel) => channel.id === busId)
  if (!bus) return state

  const outputChannelId = resolvePresetOutputChannel(state, busId, preset.outputChannelId)

  return {
    ...state,
    auxBusChannels: state.auxBusChannels.map((channel) =>
      channel.id === busId
        ? {
            ...channel,
            outputChannelId,
            inserts: createInsertSlotsFromBusPreset(busId, preset),
          }
        : channel
    ),
  }
}

const getUniqueDuplicateBusName = (state: MixerState, name: string): string => {
  const existingNames = new Set(state.auxBusChannels.map((channel) => channel.name))
  const baseName = `${name} Copy`
  if (!existingNames.has(baseName)) return baseName

  let suffix = 2
  while (existingNames.has(`${baseName} ${suffix}`)) {
    suffix += 1
  }
  return `${baseName} ${suffix}`
}

export const renameMixerBusChannel = (
  state: MixerState,
  busId: string,
  name: string
): MixerState => {
  const nextName = name.trim()
  if (!nextName) return state

  return {
    ...state,
    auxBusChannels: state.auxBusChannels.map((channel) =>
      channel.id === busId ? { ...channel, name: nextName } : channel
    ),
  }
}

export const duplicateMixerBusChannel = (state: MixerState, busId: string): MixerState => {
  const source = state.auxBusChannels.find((channel) => channel.id === busId)
  if (!source) return state

  const busNumber = getNextBusNumber(state)
  const nextBusId = getUniqueBusId(state, busNumber)
  const nextBus = {
    ...source,
    id: nextBusId,
    name: getUniqueDuplicateBusName(state, source.name),
    inserts: source.inserts.map((insert, index) => ({
      ...insert,
      id: `${nextBusId}-insert-${index + 1}`,
      params: { ...insert.params },
    })),
  }

  return {
    ...state,
    auxBusChannels: [...state.auxBusChannels, nextBus],
    trackChannels: state.trackChannels.map((channel) => ({
      ...channel,
      sends: [...channel.sends, createMixerSend(`${channel.id}-send-${nextBusId}`, nextBusId)],
    })),
  }
}

export const deleteMixerBusChannel = (
  state: MixerState,
  busId: string,
  reassignSendDestinationId?: string
): MixerState => {
  const reassignDestination =
    reassignSendDestinationId && reassignSendDestinationId !== busId
      ? state.auxBusChannels.find((channel) => channel.id === reassignSendDestinationId)
      : null

  return {
    ...state,
    auxBusChannels: state.auxBusChannels
      .filter((channel) => channel.id !== busId)
      .map((channel) => ({
        ...channel,
        outputChannelId:
          channel.outputChannelId === busId ? MIXER_MASTER_CHANNEL_ID : channel.outputChannelId,
      })),
    trackChannels: state.trackChannels.map((channel) => {
      const sourceSend = channel.sends.find((send) => send.destinationChannelId === busId)

      return {
        ...channel,
        outputChannelId:
          channel.outputChannelId === busId ? MIXER_MASTER_CHANNEL_ID : channel.outputChannelId,
        sends: channel.sends
          .flatMap((send) => {
            if (send.destinationChannelId !== busId) return [send]
            if (!reassignDestination) return []
            if (
              channel.sends.some(
                (candidate) => candidate.destinationChannelId === reassignDestination.id
              )
            ) {
              return []
            }

            return [
              {
                ...send,
                id: `${channel.id}-send-${reassignDestination.id}`,
                destinationChannelId: reassignDestination.id,
              },
            ]
          })
          .map((send) =>
            reassignDestination &&
            sourceSend &&
            send.destinationChannelId === reassignDestination.id
              ? {
                  ...send,
                  level: sourceSend.level,
                  muted: sourceSend.muted,
                  mode: sourceSend.mode,
                }
              : send
          ),
      }
    }),
  }
}

export const setChannelOutput = (
  state: MixerState,
  channelId: string,
  destinationChannelId: string
): MixerState => {
  if (wouldCreateRoutingFeedbackLoop(state, channelId, destinationChannelId)) {
    return state
  }

  const isValidDestination =
    destinationChannelId === state.masterChannel.id ||
    state.auxBusChannels.some((channel) => channel.id === destinationChannelId)
  if (!isValidDestination) return state

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId ? { ...channel, outputChannelId: destinationChannelId } : channel
    ),
    auxBusChannels: state.auxBusChannels.map((channel) =>
      channel.id === channelId ? { ...channel, outputChannelId: destinationChannelId } : channel
    ),
  }
}

export const setChannelVolume = (
  state: MixerState,
  channelId: string,
  volumeDb: number
): MixerState => {
  const nextVolumeDb = clamp(volumeDb, MIN_VOLUME_DB, MAX_VOLUME_DB)

  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        volumeDb: nextVolumeDb,
      },
    }
  }

  const auxBus = state.auxBusChannels.find((channel) => channel.id === channelId)
  if (auxBus) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              volumeDb: nextVolumeDb,
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            volumeDb: nextVolumeDb,
          }
        : channel
    ),
  }
}

export const setChannelPan = (state: MixerState, channelId: string, pan: number): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          pan: clamp(pan, MIN_PAN, MAX_PAN),
        }
      : channel
  ),
})

export const toggleChannelMute = (state: MixerState, channelId: string): MixerState => {
  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        muted: !state.masterChannel.muted,
      },
    }
  }

  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              muted: !channel.muted,
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            muted: !channel.muted,
          }
        : channel
    ),
  }
}

export const toggleChannelSolo = (state: MixerState, channelId: string): MixerState => {
  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              soloed: !channel.soloed,
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            soloed: !channel.soloed,
          }
        : channel
    ),
  }
}

export const toggleChannelArm = (state: MixerState, channelId: string): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          armed: !channel.armed,
        }
      : channel
  ),
})

export const setMasterVolume = (state: MixerState, volumeDb: number): MixerState => ({
  ...state,
  masterChannel: {
    ...state.masterChannel,
    volumeDb: clamp(volumeDb, MIN_VOLUME_DB, MAX_VOLUME_DB),
  },
})

export const setAuxBusVolume = (
  state: MixerState,
  channelId: string,
  volumeDb: number
): MixerState => setChannelVolume(state, channelId, volumeDb)

export const setSendLevel = (
  state: MixerState,
  channelId: string,
  sendId: string,
  level: number
): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          sends: channel.sends.map((send) =>
            send.id === sendId
              ? {
                  ...send,
                  level: clamp(level, MIN_SEND_LEVEL, MAX_SEND_LEVEL),
                }
              : send
          ),
        }
      : channel
  ),
})

export const setSendMode = (
  state: MixerState,
  channelId: string,
  sendId: string,
  mode: MixerSendMode
): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          sends: channel.sends.map((send) =>
            send.id === sendId
              ? {
                  ...send,
                  mode,
                }
              : send
          ),
        }
      : channel
  ),
})

export const setSendDestination = (
  state: MixerState,
  channelId: string,
  sendId: string,
  destinationChannelId: string
): MixerState => {
  const destination = state.auxBusChannels.find((channel) => channel.id === destinationChannelId)
  if (!destination) return state

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) => {
      if (channel.id !== channelId) return channel
      if (
        channel.sends.some(
          (send) => send.id !== sendId && send.destinationChannelId === destination.id
        )
      ) {
        return channel
      }

      return {
        ...channel,
        sends: channel.sends.map((send) =>
          send.id === sendId ? { ...send, destinationChannelId: destination.id } : send
        ),
      }
    }),
  }
}

export const removeMixerSendFromChannel = (
  state: MixerState,
  channelId: string,
  sendId: string
): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          sends: channel.sends.filter((send) => send.id !== sendId),
        }
      : channel
  ),
})

export const addMixerSendToChannel = (
  state: MixerState,
  channelId: string,
  destinationChannelId: string
): MixerState => {
  const destination = state.auxBusChannels.find((channel) => channel.id === destinationChannelId)
  if (!destination) return state

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) => {
      if (channel.id !== channelId) return channel
      if (channel.sends.some((send) => send.destinationChannelId === destination.id)) return channel

      return {
        ...channel,
        sends: [
          ...channel.sends,
          createMixerSend(`${channel.id}-send-${destination.id}`, destination.id),
        ],
      }
    }),
  }
}

export const toggleInsertEnabled = (
  state: MixerState,
  channelId: string,
  insertId: string
): MixerState => {
  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        inserts: updateInsertSlots(state.masterChannel.inserts, insertId),
      },
    }
  }

  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              inserts: updateInsertSlots(channel.inserts, insertId),
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            inserts: updateInsertSlots(channel.inserts, insertId),
          }
        : channel
    ),
  }
}

export const setInsertEffect = (
  state: MixerState,
  channelId: string,
  insertId: string,
  effectType: EffectType
): MixerState => {
  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        inserts: setInsertSlotEffect(state.masterChannel.inserts, insertId, effectType),
      },
    }
  }

  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              inserts: setInsertSlotEffect(channel.inserts, insertId, effectType),
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            inserts: setInsertSlotEffect(channel.inserts, insertId, effectType),
          }
        : channel
    ),
  }
}

export const setInsertParams = (
  state: MixerState,
  channelId: string,
  insertId: string,
  params: MixerInsertParams
): MixerState => {
  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        inserts: setInsertSlotParams(state.masterChannel.inserts, insertId, params),
      },
    }
  }

  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              inserts: setInsertSlotParams(channel.inserts, insertId, params),
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            inserts: setInsertSlotParams(channel.inserts, insertId, params),
          }
        : channel
    ),
  }
}

export const removeInsertEffect = (
  state: MixerState,
  channelId: string,
  insertId: string
): MixerState => {
  if (state.masterChannel.id === channelId) {
    return {
      ...state,
      masterChannel: {
        ...state.masterChannel,
        inserts: removeInsertSlotEffect(state.masterChannel.inserts, insertId),
      },
    }
  }

  if (state.auxBusChannels.some((channel) => channel.id === channelId)) {
    return {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === channelId
          ? {
              ...channel,
              inserts: removeInsertSlotEffect(channel.inserts, insertId),
            }
          : channel
      ),
    }
  }

  return {
    ...state,
    trackChannels: state.trackChannels.map((channel) =>
      channel.id === channelId
        ? {
            ...channel,
            inserts: removeInsertSlotEffect(channel.inserts, insertId),
          }
        : channel
    ),
  }
}
