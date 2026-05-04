import { memo, type ChangeEvent, type CSSProperties, type Dispatch } from 'react'
import {
  setChannelPan,
  setChannelVolume,
  setMasterVolume,
  setSendLevel,
  toggleChannelArm,
  toggleChannelMute,
  toggleChannelSolo,
  toggleInsertEnabled,
} from '../operations'
import type { MixerInsertSlot, MixerMasterChannel, MixerState, MixerTrackChannel } from '../types'

export interface MixerProps {
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}

const volumePercent = (volumeDb: number) => `${((volumeDb + 60) / 66) * 100}%`

const panPercent = (pan: number) => `${((pan + 1) / 2) * 100}%`

const formatPan = (pan: number) => {
  if (pan === 0) return 'Center'

  const side = pan < 0 ? 'L' : 'R'
  return `${Math.abs(Math.round(pan * 100))}% ${side}`
}

const formatVolume = (volumeDb: number) => `${volumeDb.toFixed(1)} dB`

const LevelMeter = ({ level }: { level: number }) => {
  const meterLevel = Math.min(Math.max(level, 0), 1)

  return (
    <div className="mixer-meter" title={`Level: ${Math.round(meterLevel * 100)}%`}>
      <div
        className="mixer-meter__fill"
        style={{ '--meter-level': `${meterLevel * 100}%` } as CSSProperties}
      />
    </div>
  )
}

const InsertSlots = ({
  channelId,
  inserts,
  mixerState,
  onChangeMixerState,
}: {
  channelId: string
  inserts: MixerInsertSlot[]
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}) => (
  <div className="mixer-channel__slots">
    <div className="mixer-channel__slot-label">Inserts</div>
    {inserts.length > 0 ? (
      inserts.map((insert) => (
        <button
          className={`mixer-slot${insert.enabled ? ' mixer-slot--active' : ''}`}
          key={insert.id}
          onClick={() => onChangeMixerState(toggleInsertEnabled(mixerState, channelId, insert.id))}
          title={insert.effectType ?? 'Empty insert'}
          type="button"
        >
          {insert.effectType ?? 'Empty'}
        </button>
      ))
    ) : (
      <div className="mixer-slot mixer-slot--placeholder">Empty</div>
    )}
  </div>
)

const SendSlots = ({
  channel,
  mixerState,
  onChangeMixerState,
}: {
  channel: MixerTrackChannel
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}) => (
  <div className="mixer-channel__slots">
    <div className="mixer-channel__slot-label">Sends</div>
    {channel.sends.length > 0 ? (
      channel.sends.map((send) => (
        <label className="mixer-send" key={send.id}>
          <span>{send.destinationChannelId}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={send.level}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChangeMixerState(
                setSendLevel(mixerState, channel.id, send.id, parseFloat(event.target.value))
              )
            }
            title={`Send level: ${Math.round(send.level * 100)}%`}
          />
        </label>
      ))
    ) : (
      <div className="mixer-slot mixer-slot--placeholder">None</div>
    )}
  </div>
)

const TrackMixerChannel = ({
  channel,
  mixerState,
  onChangeMixerState,
}: {
  channel: MixerTrackChannel
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}) => (
  <section className={`mixer-channel${channel.armed ? ' mixer-channel--armed' : ''}`}>
    <div className="mixer-channel__name">
      <div className="track-strip__color-bar" style={{ backgroundColor: channel.color }} />
      <span>{channel.name}</span>
    </div>

    <div className="mixer-channel__body">
      <InsertSlots
        channelId={channel.id}
        inserts={channel.inserts}
        mixerState={mixerState}
        onChangeMixerState={onChangeMixerState}
      />

      <SendSlots
        channel={channel}
        mixerState={mixerState}
        onChangeMixerState={onChangeMixerState}
      />

      <div className="mixer-channel__fader-section">
        <LevelMeter level={channel.outputLevel} />

        <label className="mixer-channel__fader">
          <span className="track-strip__label">Vol</span>
          <input
            className="mixer-volume-slider"
            type="range"
            min="-60"
            max="6"
            step="0.1"
            value={channel.volumeDb}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChangeMixerState(
                setChannelVolume(mixerState, channel.id, parseFloat(event.target.value))
              )
            }
            style={
              {
                '--volume-percent': volumePercent(channel.volumeDb),
              } as CSSProperties
            }
            title={`Volume: ${formatVolume(channel.volumeDb)}`}
          />
          <span className="track-strip__value">{formatVolume(channel.volumeDb)}</span>
        </label>
      </div>

      <label className="mixer-channel__control">
        <span className="track-strip__label">Pan</span>
        <input
          className="track-pan-slider"
          type="range"
          min="-1"
          max="1"
          step="0.01"
          value={channel.pan}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            onChangeMixerState(
              setChannelPan(mixerState, channel.id, parseFloat(event.target.value))
            )
          }
          style={{ '--pan-percent': panPercent(channel.pan) } as CSSProperties}
          title={`Pan: ${formatPan(channel.pan)}`}
        />
      </label>

      <div className="track-strip__buttons mixer-channel__buttons">
        <button
          className={`track-btn track-btn--arm${channel.armed ? ' track-btn--active' : ''}`}
          onClick={() => onChangeMixerState(toggleChannelArm(mixerState, channel.id))}
          title="Arm for Recording"
          type="button"
        >
          R
        </button>
        <button
          className={`track-btn track-btn--mute${channel.muted ? ' track-btn--active' : ''}`}
          onClick={() => onChangeMixerState(toggleChannelMute(mixerState, channel.id))}
          title="Mute"
          type="button"
        >
          M
        </button>
        <button
          className={`track-btn track-btn--solo${channel.soloed ? ' track-btn--active' : ''}`}
          onClick={() => onChangeMixerState(toggleChannelSolo(mixerState, channel.id))}
          title="Solo"
          type="button"
        >
          S
        </button>
      </div>
    </div>
  </section>
)

const MasterMixerChannel = ({
  channel,
  mixerState,
  onChangeMixerState,
}: {
  channel: MixerMasterChannel
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}) => (
  <section className="mixer-channel mixer-channel--master">
    <div className="mixer-channel__name mixer-channel__name--master">{channel.name}</div>

    <div className="mixer-channel__body">
      <InsertSlots
        channelId={channel.id}
        inserts={channel.inserts}
        mixerState={mixerState}
        onChangeMixerState={onChangeMixerState}
      />

      <div className="mixer-channel__slots">
        <div className="mixer-channel__slot-label">Sends</div>
        <div className="mixer-slot mixer-slot--placeholder">Bus</div>
      </div>

      <div className="mixer-channel__fader-section">
        <LevelMeter level={channel.outputLevel} />

        <label className="mixer-channel__fader">
          <span className="track-strip__label">Vol</span>
          <input
            className="mixer-volume-slider mixer-volume-slider--master"
            type="range"
            min="-60"
            max="6"
            step="0.1"
            value={channel.volumeDb}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChangeMixerState(setMasterVolume(mixerState, parseFloat(event.target.value)))
            }
            style={
              {
                '--volume-percent': volumePercent(channel.volumeDb),
              } as CSSProperties
            }
            title={`Master volume: ${formatVolume(channel.volumeDb)}`}
          />
          <span className="track-strip__value">{formatVolume(channel.volumeDb)}</span>
        </label>
      </div>

      <div className="mixer-channel__control mixer-channel__control--disabled">
        <span className="track-strip__label">Pan</span>
        <div className="mixer-slot mixer-slot--placeholder">Stereo</div>
      </div>

      <div className="track-strip__buttons mixer-channel__buttons">
        <button
          className="track-btn track-btn--arm"
          disabled
          title="Master channel cannot be armed"
          type="button"
        >
          R
        </button>
        <button
          className={`track-btn track-btn--mute${channel.muted ? ' track-btn--active' : ''}`}
          onClick={() => onChangeMixerState(toggleChannelMute(mixerState, channel.id))}
          title="Mute"
          type="button"
        >
          M
        </button>
        <button
          className="track-btn track-btn--solo"
          disabled
          title="Master channel cannot be soloed"
          type="button"
        >
          S
        </button>
      </div>
    </div>
  </section>
)

export const Mixer = memo(({ mixerState, onChangeMixerState }: MixerProps) => (
  <div className="mixer" aria-label="Mixer">
    <div className="mixer__channels">
      {mixerState.trackChannels.map((channel) => (
        <TrackMixerChannel
          channel={channel}
          key={channel.id}
          mixerState={mixerState}
          onChangeMixerState={onChangeMixerState}
        />
      ))}
      <MasterMixerChannel
        channel={mixerState.masterChannel}
        mixerState={mixerState}
        onChangeMixerState={onChangeMixerState}
      />
    </div>
  </div>
))
