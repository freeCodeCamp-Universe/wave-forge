import type { MixerAuxBusChannel, MixerChannelId, MixerInsertSlot } from './types'
import { MIXER_BUS_COLORS } from './operations'

const BUS_PRESET_STORAGE_KEY = 'waveforge.busPresets.v1'
const BUS_PRESET_STORAGE_VERSION = 1

type BusPresetStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface MixerBusPreset {
  id: string
  name: string
  inserts: Array<Pick<MixerInsertSlot, 'effectType' | 'params' | 'enabled'>>
  outputChannelId: MixerChannelId
  color?: string
  userCreated?: boolean
}

interface StoredBusPresetPayload {
  version: number
  presets: MixerBusPreset[]
}

export const BUILT_IN_BUS_PRESETS: MixerBusPreset[] = [
  {
    id: 'factory-hall-reverb',
    name: 'Hall Reverb',
    color: MIXER_BUS_COLORS.reverb,
    outputChannelId: 'master',
    inserts: [
      {
        effectType: 'reverb',
        params: { decay: 3.8, preDelay: 0.04, wet: 0.65 },
        enabled: true,
      },
    ],
  },
  {
    id: 'factory-slap-delay',
    name: 'Slap Delay',
    color: MIXER_BUS_COLORS.delay,
    outputChannelId: 'master',
    inserts: [
      {
        effectType: 'delay',
        params: { delayTime: 0.12, feedback: 0.18, wet: 0.42 },
        enabled: true,
      },
    ],
  },
  {
    id: 'factory-drum-smash',
    name: 'Drum Smash',
    color: MIXER_BUS_COLORS.parallelCompression,
    outputChannelId: 'master',
    inserts: [
      {
        effectType: 'compressor',
        params: { threshold: -30, ratio: 8, attack: 0.001, release: 0.12 },
        enabled: true,
      },
    ],
  },
  {
    id: 'factory-vocal-space',
    name: 'Vocal Space',
    color: MIXER_BUS_COLORS.vocal,
    outputChannelId: 'master',
    inserts: [
      {
        effectType: 'reverb',
        params: { decay: 2.4, preDelay: 0.03, wet: 0.45 },
        enabled: true,
      },
      {
        effectType: 'delay',
        params: { delayTime: 0.25, feedback: 0.22, wet: 0.28 },
        enabled: true,
      },
    ],
  },
]

const getBrowserPresetStorage = (): BusPresetStorage | null => {
  if (typeof window === 'undefined') return null

  const storage = window.localStorage as Partial<BusPresetStorage>
  if (
    typeof storage.getItem !== 'function' ||
    typeof storage.setItem !== 'function' ||
    typeof storage.removeItem !== 'function'
  ) {
    return null
  }

  return storage as BusPresetStorage
}

const isBusPreset = (value: unknown): value is MixerBusPreset => {
  if (!value || typeof value !== 'object') return false
  const preset = value as MixerBusPreset

  return (
    typeof preset.id === 'string' &&
    typeof preset.name === 'string' &&
    Array.isArray(preset.inserts) &&
    typeof preset.outputChannelId === 'string'
  )
}

const normalizeUserPreset = (preset: MixerBusPreset): MixerBusPreset => ({
  id: preset.id,
  name: preset.name.trim() || 'Bus Preset',
  color: preset.color,
  outputChannelId: preset.outputChannelId || 'master',
  userCreated: true,
  inserts: preset.inserts.map((insert) => ({
    effectType: insert.effectType,
    params: { ...insert.params },
    enabled: insert.enabled,
  })),
})

export const loadUserBusPresets = (
  storage: BusPresetStorage | null = getBrowserPresetStorage()
): MixerBusPreset[] => {
  if (!storage) return []

  const raw = storage.getItem(BUS_PRESET_STORAGE_KEY)
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw) as Partial<StoredBusPresetPayload>
    if (parsed.version !== BUS_PRESET_STORAGE_VERSION || !Array.isArray(parsed.presets)) {
      storage.removeItem(BUS_PRESET_STORAGE_KEY)
      return []
    }

    return parsed.presets.filter(isBusPreset).map(normalizeUserPreset)
  } catch {
    storage.removeItem(BUS_PRESET_STORAGE_KEY)
    return []
  }
}

export const persistUserBusPresets = (
  presets: MixerBusPreset[],
  storage: BusPresetStorage | null = getBrowserPresetStorage()
): void => {
  if (!storage) return

  const payload: StoredBusPresetPayload = {
    version: BUS_PRESET_STORAGE_VERSION,
    presets: presets.map(normalizeUserPreset),
  }

  storage.setItem(BUS_PRESET_STORAGE_KEY, JSON.stringify(payload))
}

export const createUserBusPresetFromChannel = (
  channel: MixerAuxBusChannel,
  name: string,
  id = `user-bus-preset-${Date.now()}`
): MixerBusPreset => ({
  id,
  name: name.trim() || channel.name,
  color: channel.color,
  outputChannelId: channel.outputChannelId,
  userCreated: true,
  inserts: channel.inserts.map((insert) => ({
    effectType: insert.effectType,
    params: { ...insert.params },
    enabled: insert.enabled,
  })),
})

export const getAvailableBusPresets = (userPresets: MixerBusPreset[]): MixerBusPreset[] => [
  ...BUILT_IN_BUS_PRESETS,
  ...userPresets,
]
