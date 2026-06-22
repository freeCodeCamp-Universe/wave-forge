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
  addMixerBusChannelFromPreset,
  applyMixerBusPreset,
  addMixerSendToChannel,
  createMixerStateFromTracks,
  deleteMixerBusChannel,
  duplicateMixerBusChannel,
  getMixerOutputDestinations,
  reconcileMixerStateWithTracks,
  renameMixerBusChannel,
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
import type { MixerBusPreset } from './busPresets'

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
    expect(state.auxBusChannels.map((channel) => channel.color)).toEqual(['#dbb8ff', '#99c9ff'])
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

  it('creates bus channels from musical templates without changing send routing', () => {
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

    const withReverb = addMixerBusChannel(state, 'reverb')
    const reverb = withReverb.auxBusChannels[withReverb.auxBusChannels.length - 1]

    expect(reverb).toMatchObject({
      id: 'aux-bus-1',
      name: 'Reverb',
      color: '#dbb8ff',
    })
    expect(reverb?.inserts[0]).toMatchObject({
      effectType: 'reverb',
      params: { decay: 1.5, wet: 0.5 },
    })
    expect(
      withReverb.trackChannels[0].sends[withReverb.trackChannels[0].sends.length - 1]
    ).toMatchObject({
      destinationChannelId: 'aux-bus-1',
    })

    const withDelay = addMixerBusChannel(state, 'delay')
    expect(withDelay.auxBusChannels[withDelay.auxBusChannels.length - 1]).toMatchObject({
      name: 'Delay',
      color: '#99c9ff',
      inserts: expect.arrayContaining([
        expect.objectContaining({
          effectType: 'delay',
          params: { delayTime: 0.25, feedback: 0.3, wet: 0.5 },
        }),
      ]),
    })

    const withDrum = addMixerBusChannel(state, 'drum')
    expect(withDrum.auxBusChannels[withDrum.auxBusChannels.length - 1]).toMatchObject({
      name: 'Drum Bus',
      color: '#f1be32',
    })
    expect(
      withDrum.auxBusChannels[withDrum.auxBusChannels.length - 1]?.inserts[0].effectType
    ).toBeNull()

    const withParallelComp = addMixerBusChannel(state, 'parallel-compression')
    expect(
      withParallelComp.auxBusChannels[withParallelComp.auxBusChannels.length - 1]
    ).toMatchObject({
      name: 'Parallel Comp',
      color: '#ffadad',
      inserts: expect.arrayContaining([
        expect.objectContaining({
          effectType: 'compressor',
          params: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 },
        }),
      ]),
    })

    const withVocal = addMixerBusChannel(state, 'vocal')
    expect(withVocal.auxBusChannels[withVocal.auxBusChannels.length - 1]).toMatchObject({
      name: 'Vocal Bus',
      color: '#858591',
    })
    expect(
      withVocal.auxBusChannels[withVocal.auxBusChannels.length - 1]?.inserts[0].effectType
    ).toBeNull()
  })

  it('creates and loads bus presets with inserts, parameters, and safe routing', () => {
    const state = {
      ...createState(),
      auxBusChannels: [
        {
          ...createMixerAuxBusChannel('aux-reverb', 'Reverb', '#dbb8ff'),
          inserts: [createMixerInsertSlot('aux-reverb-insert-1', 'reverb')],
        },
        {
          ...createMixerAuxBusChannel('aux-delay', 'Delay', '#99c9ff'),
          inserts: [createMixerInsertSlot('aux-delay-insert-1', 'delay')],
        },
      ],
    }
    const preset: MixerBusPreset = {
      id: 'preset-vocal-space',
      name: 'Vocal Space',
      color: '#acd157',
      outputChannelId: 'aux-delay',
      inserts: [
        {
          effectType: 'reverb',
          params: { decay: 2.4, preDelay: 0.03, wet: 0.45 },
          enabled: true,
        },
        {
          effectType: 'delay',
          params: { delayTime: 0.25, feedback: 0.22, wet: 0.28 },
          enabled: false,
        },
      ],
    }

    const withPresetBus = addMixerBusChannelFromPreset(state, preset)
    const createdBus = withPresetBus.auxBusChannels[withPresetBus.auxBusChannels.length - 1]

    expect(createdBus).toMatchObject({
      name: 'Vocal Space',
      color: '#acd157',
      outputChannelId: 'aux-delay',
    })
    expect(createdBus.inserts[0]).toMatchObject({
      id: `${createdBus.id}-insert-1`,
      effectType: 'reverb',
      params: { decay: 2.4, preDelay: 0.03, wet: 0.45 },
      enabled: true,
    })
    expect(createdBus.inserts[1]).toMatchObject({
      id: `${createdBus.id}-insert-2`,
      effectType: 'delay',
      params: { delayTime: 0.25, feedback: 0.22, wet: 0.28 },
      enabled: false,
    })
    expect(withPresetBus.trackChannels[0].sends).toEqual(
      expect.arrayContaining([expect.objectContaining({ destinationChannelId: createdBus.id })])
    )

    const loaded = applyMixerBusPreset(withPresetBus, 'aux-reverb', {
      ...preset,
      outputChannelId: createdBus.id,
    })

    expect(loaded.auxBusChannels.find((bus) => bus.id === 'aux-reverb')).toMatchObject({
      color: '#dbb8ff',
      outputChannelId: createdBus.id,
      inserts: expect.arrayContaining([
        expect.objectContaining({
          id: 'aux-reverb-insert-1',
          effectType: 'reverb',
          params: { decay: 2.4, preDelay: 0.03, wet: 0.45 },
        }),
      ]),
    })

    const feedbackSafe = applyMixerBusPreset(loaded, createdBus.id, {
      ...preset,
      outputChannelId: 'aux-reverb',
    })

    expect(
      feedbackSafe.auxBusChannels.find((bus) => bus.id === createdBus.id)?.outputChannelId
    ).toBe('master')
  })

  it('renames, duplicates, and deletes bus channels while preserving routing rules', () => {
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
      ]),
      'reverb'
    )
    const bus = state.auxBusChannels[state.auxBusChannels.length - 1]
    const renamed = renameMixerBusChannel(state, bus.id, 'Room Verb')
    const duplicated = duplicateMixerBusChannel(renamed, bus.id)
    const duplicate = duplicated.auxBusChannels[duplicated.auxBusChannels.length - 1]
    const routedToBus = setChannelOutput(duplicated, 'track-1', bus.id)
    const deleted = deleteMixerBusChannel(routedToBus, bus.id)
    const reassigned = deleteMixerBusChannel(duplicated, bus.id, duplicate.id)

    expect(renamed.auxBusChannels.find((channel) => channel.id === bus.id)?.name).toBe('Room Verb')
    expect(duplicate).toMatchObject({
      name: 'Room Verb Copy',
      color: '#dbb8ff',
    })
    expect(duplicate?.inserts[0]).toMatchObject({
      effectType: 'reverb',
      params: { decay: 1.5, wet: 0.5 },
    })
    expect(
      duplicated.trackChannels[0].sends.some((send) => send.destinationChannelId === duplicate?.id)
    ).toBe(true)
    expect(deleted.auxBusChannels.some((channel) => channel.id === bus.id)).toBe(false)
    expect(deleted.trackChannels[0].outputChannelId).toBe('master')
    expect(
      deleted.trackChannels[0].sends.some((send) => send.destinationChannelId === bus.id)
    ).toBe(false)
    expect(
      reassigned.trackChannels[0].sends.some((send) => send.destinationChannelId === bus.id)
    ).toBe(false)
    expect(
      reassigned.trackChannels[0].sends.some((send) => send.destinationChannelId === duplicate.id)
    ).toBe(true)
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
    expect(next.auxBusChannels.find((channel) => channel.id === 'aux-bus-1')?.color).toBe('#858591')
    expect(
      next.trackChannels[0].sends.find((send) => send.destinationChannelId === 'aux-bus-1')?.level
    ).toBe(0.5)
    expect(
      next.trackChannels[1].sends.find((send) => send.destinationChannelId === 'aux-bus-1')
    ).toBeTruthy()
  })

  it('preserves custom aux bus colors while reconciling mixer state', () => {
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
      ]),
      'drum'
    )
    const customColorState = {
      ...state,
      auxBusChannels: state.auxBusChannels.map((channel) =>
        channel.id === 'aux-bus-1' ? { ...channel, color: '#123456' } : channel
      ),
    }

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
      ],
      customColorState
    )

    expect(next.auxBusChannels.find((channel) => channel.id === 'aux-bus-1')?.color).toBe('#123456')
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

  it('supports submix routing to buses while preserving sends', () => {
    const state = createState()
    const routed = setChannelOutput(state, 'track-1', 'aux-reverb')

    expect(routed.trackChannels[0].outputChannelId).toBe('aux-reverb')
    expect(routed.trackChannels[0].sends).toEqual(state.trackChannels[0].sends)
  })

  it('toggles bus group mute, solo, and volume independently', () => {
    const state = createState()
    const muted = toggleChannelMute(state, 'aux-reverb')
    const soloed = toggleChannelSolo(muted, 'aux-reverb')
    const volumeNext = setChannelVolume(soloed, 'aux-reverb', -9)

    expect(volumeNext.auxBusChannels[0]).toMatchObject({
      muted: true,
      soloed: true,
      volumeDb: -9,
    })
    expect(state.auxBusChannels[0]).toMatchObject({
      muted: false,
      soloed: false,
      volumeDb: 0,
    })
  })

  it('hydrates legacy aux buses without solo state', () => {
    const state = createState()
    const legacyState = {
      ...state,
      auxBusChannels: state.auxBusChannels.map(({ soloed: _soloed, ...channel }) => channel),
    } as MixerState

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
      ],
      legacyState
    )

    expect(next.auxBusChannels[0].soloed).toBe(false)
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
