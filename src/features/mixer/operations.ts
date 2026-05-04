import type { Track } from '../timeline/types'
import {
  createMixerMasterChannel,
  createMixerTrackChannel,
  type MixerInsertSlot,
  type MixerState,
} from './types'

const MIN_VOLUME_DB = -60
const MAX_VOLUME_DB = 6
const MIN_PAN = -1
const MAX_PAN = 1
const MIN_SEND_LEVEL = 0
const MAX_SEND_LEVEL = 1
const MASTER_CHANNEL_ID = 'master'
const DEFAULT_TRACK_COLOR = '#99c9ff'

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)

const updateInsertSlots = (inserts: MixerInsertSlot[], insertId: string): MixerInsertSlot[] =>
  inserts.map((insert) =>
    insert.id === insertId ? { ...insert, enabled: !insert.enabled } : insert
  )

export const createMixerStateFromTracks = (tracks: Track[]): MixerState => ({
  trackChannels: tracks.map((track) => ({
    ...createMixerTrackChannel(track.id, track.id, track.name, DEFAULT_TRACK_COLOR),
    pan: clamp(track.pan, MIN_PAN, MAX_PAN),
    muted: track.muted,
    soloed: track.solo,
    armed: track.isArmed,
  })),
  masterChannel: createMixerMasterChannel(MASTER_CHANNEL_ID),
})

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

export const toggleChannelSolo = (state: MixerState, channelId: string): MixerState => ({
  ...state,
  trackChannels: state.trackChannels.map((channel) =>
    channel.id === channelId
      ? {
          ...channel,
          soloed: !channel.soloed,
        }
      : channel
  ),
})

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
