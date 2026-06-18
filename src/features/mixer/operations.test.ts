import { describe, expect, it } from 'vitest'
import {
  createMixerInsertSlot,
  createMixerSend,
  createMixerState,
  createMixerAuxBusChannel,
  createMixerTrackChannel,
  type MixerState,
} from './types'
import {
  addMixerBusChannel,
  addMixerSendToChannel,
  createMixerStateFromTracks,
  getMixerOutputDestinations,
  reconcileMixerStateWithTracks,
  removeInsertEffect,
  setChannelPan,
  setChannelOutput,
  setChannelVolume,
  setInsertEffect,
  setInsertParams,
  setMasterVolume,
  setSendDestination,
  setSendLevel,
  setSendMode,
  removeMixerSendFromChannel,
  toggleChannelArm,
  toggleChannelMute,
  toggleChannelSolo,
  toggleInsertEnabled,
} from './operations'

const createState = (): MixerState => ({
  ...createMixerState('master'),
  trackChannels: [
    {
      ...createMixerTrackChannel('track-1', 'track-1', 'Lead', '#99c9ff'),
      sends: [createMixerSend('send-1', 'master')],
      inserts: [createMixerInsertSlot('insert-1', 'gain')],
    },
    createMixerTrackChannel('track-2', 'track-2', 'Bass', '#acd157'),
  ],
  auxBusChannels: [
    {
      ...createMixerAuxBusChannel('aux-reverb', 'Reverb'),
      inserts: [createMixerInsertSlot('aux-reverb-insert-1', 'reverb')],
    },
  ],
  masterChannel: {
    ...createMixerState('master').masterChannel,
    inserts: [createMixerInsertSlot('master-insert-1', 'delay')],
  },
})

describe('mixer operations', () => {
  it('creates mixer state from tracks', () => {
    const state = createMixerStateFromTracks([
      {
        id: 'track-1',
        name: 'Lead',
        volume: 1,
        pan: 2,
        muted: true,
        solo: true,
        isArmed: true,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ])

    expect(state.masterChannel.id).toBe('master')
    expect(state.masterChannel.inserts).toHaveLength(3)
    expect(state.auxBusChannels.map((channel) => channel.name)).toEqual(['Reverb', 'Delay'])
    expect(state.trackChannels).toHaveLength(1)
    expect(state.trackChannels[0]).toMatchObject({
      id: 'track-1',
      trackId: 'track-1',
      name: 'Lead',
      color: '#99c9ff',
      volumeDb: 0,
      pan: 1,
      muted: true,
      soloed: true,
      armed: true,
      inputLevel: 0,
      outputLevel: 0,
    })
    expect(state.trackChannels[0].inserts).toHaveLength(3)
    expect(state.trackChannels[0].sends.map((send) => send.destinationChannelId)).toEqual([
      'aux-reverb',
      'aux-delay',
    ])
  })

  it('adds named bus channels and send slots for each track channel', () => {
    const state = createMixerStateFromTracks([
      {
        id: 'track-1',
        name: 'Lead',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ])

    const withBusOne = addMixerBusChannel(state)
    const withBusTwo = addMixerBusChannel(withBusOne)

    expect(withBusOne.auxBusChannels.map((channel) => channel.name)).toEqual([
      'Reverb',
      'Delay',
      'Bus 1',
    ])
    expect(withBusOne.auxBusChannels[withBusOne.auxBusChannels.length - 1]?.inserts).toHaveLength(3)
    expect(withBusOne.trackChannels[0].sends.map((send) => send.destinationChannelId)).toEqual([
      'aux-reverb',
      'aux-delay',
      'aux-bus-1',
    ])
    expect(withBusTwo.auxBusChannels[withBusTwo.auxBusChannels.length - 1]?.name).toBe('Bus 2')
    expect(
      withBusTwo.trackChannels[0].sends[withBusTwo.trackChannels[0].sends.length - 1]
        ?.destinationChannelId
    ).toBe('aux-bus-2')
  })

  it('preserves custom bus channels and send routing when reconciling tracks', () => {
    const state = addMixerBusChannel(
      createMixerStateFromTracks([
        {
          id: 'track-1',
          name: 'Lead',
          volume: 1,
          pan: 0,
          muted: false,
          solo: false,
          isArmed: false,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
      ])
    )
    const withSendLevel = setSendLevel(state, 'track-1', 'track-1-send-aux-bus-1', 0.5)

    const next = reconcileMixerStateWithTracks(
      [
        {
          id: 'track-1',
          name: 'Lead',
          volume: 1,
          pan: 0,
          muted: false,
          solo: false,
          isArmed: false,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
        {
          id: 'track-2',
          name: 'Bass',
          volume: 1,
          pan: 0,
          muted: false,
          solo: false,
          isArmed: false,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
      ],
      withSendLevel
    )

    expect(next.auxBusChannels.map((channel) => channel.name)).toEqual(['Reverb', 'Delay', 'Bus 1'])
    expect(
      next.trackChannels[0].sends.find((send) => send.destinationChannelId === 'aux-bus-1')?.level
    ).toBe(0.5)
    expect(
      next.trackChannels[1].sends.find((send) => send.destinationChannelId === 'aux-bus-1')
    ).toBeTruthy()
  })

  it('orders mixer track channels to match reordered timeline tracks while preserving channel state', () => {
    const state = createMixerStateFromTracks([
      {
        id: 'track-1',
        name: 'Lead',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
      {
        id: 'track-2',
        name: 'Bass',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ])
    const withMixerEdits = setChannelVolume(
      setSendLevel(state, 'track-1', 'track-1-send-aux-reverb', 0.6),
      'track-2',
      -9
    )

    const next = reconcileMixerStateWithTracks(
      [
        {
          id: 'track-2',
          name: 'Bass',
          volume: 1,
          pan: 0,
          muted: false,
          solo: false,
          isArmed: true,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
        {
          id: 'track-1',
          name: 'Lead',
          volume: 1,
          pan: 0,
          muted: false,
          solo: false,
          isArmed: false,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
      ],
      withMixerEdits
    )

    expect(next.trackChannels.map((channel) => channel.trackId)).toEqual(['track-2', 'track-1'])
    expect(next.trackChannels[0].volumeDb).toBe(-9)
    expect(next.trackChannels[0].armed).toBe(true)
    expect(
      next.trackChannels[1].sends.find((send) => send.destinationChannelId === 'aux-reverb')?.level
    ).toBe(0.6)
  })

  it('mirrors timeline arm, mute, and solo flags when reconciling tracks', () => {
    const staleMixerState = createState()
    staleMixerState.trackChannels[0] = {
      ...staleMixerState.trackChannels[0],
      armed: true,
      muted: false,
      soloed: false,
      volumeDb: -6,
    }

    const next = reconcileMixerStateWithTracks(
      [
        {
          id: 'track-1',
          name: 'Lead',
          volume: 1,
          pan: 0,
          muted: true,
          solo: true,
          isArmed: false,
          clips: [],
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        },
      ],
      staleMixerState
    )

    expect(next.trackChannels[0].armed).toBe(false)
    expect(next.trackChannels[0].muted).toBe(true)
    expect(next.trackChannels[0].soloed).toBe(true)
    expect(next.trackChannels[0].volumeDb).toBe(-6)
  })

  it('sets channel volume immutably and clamps the value', () => {
    const state = createState()
    const next = setChannelVolume(state, 'track-1', 12)

    expect(next).not.toBe(state)
    expect(next.trackChannels[0]).not.toBe(state.trackChannels[0])
    expect(next.trackChannels[0].volumeDb).toBe(6)
    expect(state.trackChannels[0].volumeDb).toBe(0)

    expect(setChannelVolume(state, 'track-1', -120).trackChannels[0].volumeDb).toBe(-60)
  })

  it('sets master volume immutably and clamps the value', () => {
    const state = createState()
    const next = setMasterVolume(state, -90)

    expect(next.masterChannel).not.toBe(state.masterChannel)
    expect(next.masterChannel.volumeDb).toBe(-60)
    expect(state.masterChannel.volumeDb).toBe(0)
  })

  it('sets aux bus volume and mute immutably', () => {
    const state = createState()
    const volumeNext = setChannelVolume(state, 'aux-reverb', 4)
    const muteNext = toggleChannelMute(state, 'aux-reverb')

    expect(volumeNext.auxBusChannels[0].volumeDb).toBe(4)
    expect(muteNext.auxBusChannels[0].muted).toBe(true)
    expect(state.auxBusChannels[0].volumeDb).toBe(0)
    expect(state.auxBusChannels[0].muted).toBe(false)
  })

  it('sets track pan immutably and clamps the value', () => {
    const state = createState()
    const next = setChannelPan(state, 'track-1', -2)

    expect(next.trackChannels[0].pan).toBe(-1)
    expect(state.trackChannels[0].pan).toBe(0)
  })

  it('toggles channel mute, solo, and arm immutably', () => {
    const state = createState()
    const muted = toggleChannelMute(state, 'track-1')
    const soloed = toggleChannelSolo(state, 'track-1')
    const armed = toggleChannelArm(state, 'track-1')

    expect(muted.trackChannels[0].muted).toBe(true)
    expect(soloed.trackChannels[0].soloed).toBe(true)
    expect(armed.trackChannels[0].armed).toBe(true)
    expect(state.trackChannels[0].muted).toBe(false)
    expect(state.trackChannels[0].soloed).toBe(false)
    expect(state.trackChannels[0].armed).toBe(false)
  })

  it('toggles master mute through channel mute', () => {
    const state = createState()
    const next = toggleChannelMute(state, 'master')

    expect(next.masterChannel.muted).toBe(true)
    expect(state.masterChannel.muted).toBe(false)
  })

  it('sets send level immutably and clamps the value', () => {
    const state = createState()
    const next = setSendLevel(state, 'track-1', 'send-1', 2)

    expect(next.trackChannels[0].sends[0].level).toBe(1)
    expect(state.trackChannels[0].sends[0].level).toBe(0)

    expect(setSendLevel(state, 'track-1', 'send-1', -1).trackChannels[0].sends[0].level).toBe(0)
  })

  it('sets send mode and creates missing sends from the mixer', () => {
    const state = {
      ...createState(),
      trackChannels: [
        {
          ...createState().trackChannels[0],
          sends: [],
        },
      ],
    }

    const withSend = addMixerSendToChannel(state, 'track-1', 'aux-reverb')
    const withPreMode = setSendMode(withSend, 'track-1', 'track-1-send-aux-reverb', 'pre')

    expect(withSend.trackChannels[0].sends).toHaveLength(1)
    expect(withSend.trackChannels[0].sends[0]).toMatchObject({
      destinationChannelId: 'aux-reverb',
      mode: 'post',
    })
    expect(withPreMode.trackChannels[0].sends[0].mode).toBe('pre')
    expect(withSend.trackChannels[0].sends[0].mode).toBe('post')
  })

  it('updates and removes track sends immutably', () => {
    const state = {
      ...createState(),
      trackChannels: [
        {
          ...createState().trackChannels[0],
          sends: [createMixerSend('send-1', 'aux-reverb'), createMixerSend('send-2', 'aux-delay')],
        },
      ],
      auxBusChannels: [
        createMixerAuxBusChannel('aux-reverb', 'Reverb'),
        createMixerAuxBusChannel('aux-delay', 'Delay'),
        createMixerAuxBusChannel('aux-room', 'Room'),
      ],
    }

    const retargeted = setSendDestination(state, 'track-1', 'send-1', 'aux-room')
    const rejectedDuplicate = setSendDestination(retargeted, 'track-1', 'send-1', 'aux-delay')
    const removed = removeMixerSendFromChannel(retargeted, 'track-1', 'send-2')

    expect(retargeted.trackChannels[0].sends[0].destinationChannelId).toBe('aux-room')
    expect(state.trackChannels[0].sends[0].destinationChannelId).toBe('aux-reverb')
    expect(rejectedDuplicate.trackChannels[0].sends[0].destinationChannelId).toBe('aux-room')
    expect(removed.trackChannels[0].sends.map((send) => send.id)).toEqual(['send-1'])
  })

  it('updates output routing and disables feedback loop destinations', () => {
    const state = addMixerBusChannel(createState())
    const routedTrack = setChannelOutput(state, 'track-1', 'aux-reverb')
    const routedBus = setChannelOutput(routedTrack, 'aux-reverb', 'aux-bus-1')
    const rejectedLoop = setChannelOutput(routedBus, 'aux-bus-1', 'aux-reverb')

    expect(routedTrack.trackChannels[0].outputChannelId).toBe('aux-reverb')
    expect(routedBus.auxBusChannels.find((bus) => bus.id === 'aux-reverb')?.outputChannelId).toBe(
      'aux-bus-1'
    )
    expect(rejectedLoop).toBe(routedBus)
    expect(getMixerOutputDestinations(routedBus, 'aux-bus-1')).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'aux-reverb', disabled: true })])
    )
  })

  it('toggles insert enabled for track and master channels', () => {
    const state = createState()
    const trackNext = toggleInsertEnabled(state, 'track-1', 'insert-1')
    const auxNext = toggleInsertEnabled(state, 'aux-reverb', 'aux-reverb-insert-1')
    const masterNext = toggleInsertEnabled(state, 'master', 'master-insert-1')

    expect(trackNext.trackChannels[0].inserts[0].enabled).toBe(false)
    expect(auxNext.auxBusChannels[0].inserts[0].enabled).toBe(false)
    expect(masterNext.masterChannel.inserts[0].enabled).toBe(false)
    expect(state.trackChannels[0].inserts[0].enabled).toBe(true)
    expect(state.masterChannel.inserts[0].enabled).toBe(true)
  })

  it('sets and removes insert effects for track and master channels', () => {
    const state = createMixerStateFromTracks([
      {
        id: 'track-1',
        name: 'Lead',
        volume: 1,
        pan: 0,
        muted: false,
        solo: false,
        isArmed: false,
        clips: [],
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      },
    ])

    const withTrackInsert = setInsertEffect(state, 'track-1', 'track-1-insert-1', 'reverb')
    const withMasterInsert = setInsertEffect(withTrackInsert, 'master', 'master-insert-1', 'delay')
    const withCompressor = setInsertEffect(
      withMasterInsert,
      'track-1',
      'track-1-insert-2',
      'compressor'
    )
    const withFilter = setInsertEffect(withCompressor, 'master', 'master-insert-2', 'filter')
    const removed = removeInsertEffect(withMasterInsert, 'track-1', 'track-1-insert-1')

    expect(withTrackInsert.trackChannels[0].inserts[0]).toMatchObject({
      effectType: 'reverb',
      params: { decay: 1.5, wet: 0.5 },
      enabled: true,
    })
    expect(withMasterInsert.masterChannel.inserts[0].effectType).toBe('delay')
    expect(withCompressor.trackChannels[0].inserts[1]).toMatchObject({
      effectType: 'compressor',
      params: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 },
      enabled: true,
    })
    expect(withFilter.masterChannel.inserts[1]).toMatchObject({
      effectType: 'filter',
      params: { filterType: 'lowpass', cutoff: 1200, resonance: 1 },
      enabled: true,
    })
    expect(removed.trackChannels[0].inserts[0]).toMatchObject({
      effectType: null,
      params: {},
      enabled: true,
    })
    expect(state.trackChannels[0].inserts[0].effectType).toBeNull()
  })

  it('sets insert parameters immutably', () => {
    const state = createState()
    const withInsert = setInsertEffect(state, 'track-1', 'insert-1', 'delay')
    const next = setInsertParams(withInsert, 'track-1', 'insert-1', {
      delayTime: 0.5,
      feedback: 0.4,
      wet: 0.25,
    })

    expect(next.trackChannels[0].inserts[0].params).toMatchObject({
      delayTime: 0.5,
      feedback: 0.4,
      wet: 0.25,
    })
    expect(withInsert.trackChannels[0].inserts[0].params).toMatchObject({
      delayTime: 0.25,
      feedback: 0.3,
      wet: 0.5,
    })
  })

  it('persists compressor and filter insert params in mixer state updates', () => {
    const state = createState()
    const withCompressor = setInsertEffect(state, 'track-1', 'insert-1', 'compressor')
    const withCompressorParams = setInsertParams(withCompressor, 'track-1', 'insert-1', {
      threshold: -18,
      ratio: 8,
      attack: 0.02,
      release: 0.6,
    })
    const withFilter = setInsertEffect(
      withCompressorParams,
      'aux-reverb',
      'aux-reverb-insert-1',
      'filter'
    )
    const next = setInsertParams(withFilter, 'aux-reverb', 'aux-reverb-insert-1', {
      filterType: 'bandpass',
      cutoff: 2400,
      resonance: 5,
    })

    expect(next.trackChannels[0].inserts[0].params).toEqual({
      threshold: -18,
      ratio: 8,
      attack: 0.02,
      release: 0.6,
    })
    expect(next.auxBusChannels[0].inserts[0].params).toEqual({
      filterType: 'bandpass',
      cutoff: 2400,
      resonance: 5,
    })
    expect(withFilter.auxBusChannels[0].inserts[0].params).toEqual({
      filterType: 'lowpass',
      cutoff: 1200,
      resonance: 1,
    })
  })
})
