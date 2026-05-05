import { memo, type Dispatch } from 'react'
import type { MixerState } from '../types'
import { ChannelStrip } from './ChannelStrip'
import { MasterChannelStrip } from './MasterChannelStrip'

export interface MixerProps {
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}

export const Mixer = memo(({ mixerState, onChangeMixerState }: MixerProps) => (
  <div className="mixer" aria-label="Mixer">
    <div className="mixer__channels">
      {mixerState.trackChannels.map((channel) => (
        <ChannelStrip
          channel={channel}
          key={channel.id}
          mixerState={mixerState}
          onChangeMixerState={onChangeMixerState}
        />
      ))}
      {mixerState.auxBusChannels.map((channel) => (
        <MasterChannelStrip
          channel={channel}
          key={channel.id}
          mixerState={mixerState}
          onChangeMixerState={onChangeMixerState}
        />
      ))}
      <MasterChannelStrip
        channel={mixerState.masterChannel}
        mixerState={mixerState}
        onChangeMixerState={onChangeMixerState}
      />
    </div>
  </div>
))
