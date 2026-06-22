import type { EffectType } from '../audio/effects/types'

export type MixerChannelId = string
export type MixerSendId = string
export type MixerInsertSlotId = string
export type MixerSendMode = 'pre' | 'post'
export const MIXER_INSERT_SLOT_COUNT = 3

export interface MixerSend {
  id: MixerSendId
  destinationChannelId: MixerChannelId
  level: number
  muted: boolean
  mode: MixerSendMode
}

export interface MixerInsertSlot {
  id: MixerInsertSlotId
  effectType: EffectType | null
  params: MixerInsertParams
  enabled: boolean
}

export interface MixerInsertParams {
  gain?: number
  delayTime?: number
  feedback?: number
  wet?: number
  decay?: number
  preDelay?: number
  threshold?: number
  ratio?: number
  attack?: number
  release?: number
  filterType?: 'lowpass' | 'highpass' | 'bandpass' | 'notch'
  cutoff?: number
  resonance?: number
}

export interface MixerTrackChannel {
  id: MixerChannelId
  trackId: string
  name: string
  color: string
  volumeDb: number
  pan: number
  muted: boolean
  soloed: boolean
  armed: boolean
  outputChannelId: MixerChannelId
  inputLevel: number
  outputLevel: number
  sends: MixerSend[]
  inserts: MixerInsertSlot[]
}

export interface MixerAuxBusChannel {
  id: MixerChannelId
  name: string
  color: string
  outputChannelId: MixerChannelId
  volumeDb: number
  muted: boolean
  soloed: boolean
  outputLevel: number
  inserts: MixerInsertSlot[]
}

export interface MixerMasterChannel {
  id: MixerChannelId
  name: string
  volumeDb: number
  muted: boolean
  outputLevel: number
  inserts: MixerInsertSlot[]
}

export type MixerChannel = MixerTrackChannel | MixerAuxBusChannel | MixerMasterChannel

export interface MixerState {
  trackChannels: MixerTrackChannel[]
  auxBusChannels: MixerAuxBusChannel[]
  masterChannel: MixerMasterChannel
}

export const createMixerSend = (
  id: MixerSendId,
  destinationChannelId: MixerChannelId,
  mode: MixerSendMode = 'post'
): MixerSend => ({
  id,
  destinationChannelId,
  level: 0,
  muted: false,
  mode,
})

export const createMixerInsertSlot = (
  id: MixerInsertSlotId,
  effectType: EffectType | null = null
): MixerInsertSlot => ({
  id,
  effectType,
  params: {},
  enabled: true,
})

export const createMixerInsertSlots = (
  channelId: MixerChannelId,
  count = MIXER_INSERT_SLOT_COUNT
): MixerInsertSlot[] =>
  Array.from({ length: count }, (_, index) =>
    createMixerInsertSlot(`${channelId}-insert-${index + 1}`)
  )

export const createMixerTrackChannel = (
  id: MixerChannelId,
  trackId: string,
  name: string,
  color: string
): MixerTrackChannel => ({
  id,
  trackId,
  name,
  color,
  volumeDb: 0,
  pan: 0,
  muted: false,
  soloed: false,
  armed: false,
  outputChannelId: 'master',
  inputLevel: 0,
  outputLevel: 0,
  sends: [],
  inserts: [],
})

export const createMixerMasterChannel = (
  id: MixerChannelId,
  name = 'Master'
): MixerMasterChannel => ({
  id,
  name,
  volumeDb: 0,
  muted: false,
  outputLevel: 0,
  inserts: [],
})

export const createMixerAuxBusChannel = (
  id: MixerChannelId,
  name: string,
  color = '#858591'
): MixerAuxBusChannel => ({
  id,
  name,
  color,
  outputChannelId: 'master',
  volumeDb: 0,
  muted: false,
  soloed: false,
  outputLevel: 0,
  inserts: [],
})

export const createMixerState = (masterChannelId: MixerChannelId): MixerState => ({
  trackChannels: [],
  auxBusChannels: [],
  masterChannel: createMixerMasterChannel(masterChannelId),
})
