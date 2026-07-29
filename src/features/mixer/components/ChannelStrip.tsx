import { memo, type ChangeEvent, type CSSProperties, type Dispatch } from 'react'
import { Plus, SendHorizontal, X } from 'lucide-react'
import {
  addMixerSendToChannel,
  getMixerOutputDestinations,
  removeInsertEffect,
  setChannelPan,
  setChannelOutput,
  setChannelVolume,
  setInsertEffect,
  setSendLevel,
  setSendMode,
  toggleChannelArm,
  toggleChannelMute,
  toggleChannelSolo,
  toggleInsertEnabled,
} from '../operations'
import type { MixerInsertSlot, MixerState, MixerTrackChannel } from '../types'
import type { EffectType } from '../../audio/effects/types'
import { Fader } from './Fader'
import { LevelMeter } from './LevelMeter'

export interface ChannelStripProps {
  channel: MixerTrackChannel
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
}

const panPercent = (pan: number) => `${((pan + 1) / 2) * 100}%`

const formatPan = (pan: number) => {
  if (pan === 0) return 'Center'

  const side = pan < 0 ? 'L' : 'R'
  return `${Math.abs(Math.round(pan * 100))}% ${side}`
}

const INSERT_EFFECT_OPTIONS: Array<{ value: EffectType; label: string }> = [
  { value: 'gain', label: 'GainEffect' },
  { value: 'delay', label: 'DelayEffect' },
  { value: 'reverb', label: 'ReverbEffect' },
  { value: 'compressor', label: 'CompressorEffect' },
  { value: 'filter', label: 'FilterEffect' },
]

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
        <div className="mixer-slot-row" key={insert.id}>
          {insert.effectType ? (
            <>
              <button
                className={`mixer-slot${insert.enabled ? ' mixer-slot--active' : ''}`}
                onClick={() =>
                  onChangeMixerState(toggleInsertEnabled(mixerState, channelId, insert.id))
                }
                title={insert.effectType}
                aria-label={`${insert.enabled ? 'Disable' : 'Enable'} ${insert.effectType} insert on channel`}
                aria-pressed={insert.enabled}
                type="button"
              >
                {insert.effectType}
              </button>
              <button
                className="mixer-slot-remove"
                onClick={() =>
                  onChangeMixerState(removeInsertEffect(mixerState, channelId, insert.id))
                }
                title="Remove insert"
                aria-label={`Remove ${insert.effectType} insert`}
                type="button"
              >
                <X size={13} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="mixer-slot-add">
              <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
              <select
                className="mixer-slot mixer-slot--placeholder"
                value=""
                title="Add insert"
                aria-label="Add insert"
                onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                  const effectType = event.target.value as EffectType
                  if (effectType) {
                    onChangeMixerState(
                      setInsertEffect(mixerState, channelId, insert.id, effectType)
                    )
                  }
                }}
              >
                <option value="">Empty</option>
                {INSERT_EFFECT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      ))
    ) : (
      <div className="mixer-slot mixer-slot--placeholder">Empty</div>
    )}
  </div>
)

const SendSlots = ({ channel, mixerState, onChangeMixerState }: ChannelStripProps) => (
  <div className="mixer-channel__slots">
    <div className="mixer-channel__slot-label">Sends</div>
    {channel.sends.length > 0 ? (
      channel.sends.map((send) => {
        const destinationLabel =
          mixerState.auxBusChannels.find((bus) => bus.id === send.destinationChannelId)?.name ??
          send.destinationChannelId

        return (
          <label
            className="mixer-send"
            htmlFor={`mixer-send-${channel.id}-${send.id}`}
            key={send.id}
          >
            <span>
              {destinationLabel}
              <em>{send.mode === 'pre' ? 'Pre' : 'Post'}</em>
            </span>
            <input
              id={`mixer-send-${channel.id}-${send.id}`}
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={send.level}
              aria-label={`${channel.name} send to ${destinationLabel}`}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                onChangeMixerState(
                  setSendLevel(mixerState, channel.id, send.id, parseFloat(event.target.value))
                )
              }
              title={`Send level: ${Math.round(send.level * 100)}%`}
            />
            <select
              className="mixer-send__mode"
              value={send.mode ?? 'post'}
              aria-label={`${channel.name} ${destinationLabel} send mode`}
              onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                onChangeMixerState(
                  setSendMode(mixerState, channel.id, send.id, event.target.value as 'pre' | 'post')
                )
              }
            >
              <option value="post">Post</option>
              <option value="pre">Pre</option>
            </select>
          </label>
        )
      })
    ) : (
      <div className="mixer-slot mixer-slot--placeholder">None</div>
    )}
    <div className="mixer-slot-add">
      <SendHorizontal size={13} strokeWidth={2.3} aria-hidden="true" />
      <select
        className="mixer-slot mixer-slot--placeholder"
        value=""
        title="Add send"
        aria-label={`Create send on ${channel.name}`}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          if (!event.target.value) return
          onChangeMixerState(addMixerSendToChannel(mixerState, channel.id, event.target.value))
        }}
      >
        <option value="">Add send...</option>
        {mixerState.auxBusChannels
          .filter((bus) => !channel.sends.some((send) => send.destinationChannelId === bus.id))
          .map((bus) => (
            <option key={bus.id} value={bus.id}>
              {bus.name}
            </option>
          ))}
      </select>
    </div>
  </div>
)

export const ChannelStrip = memo(
  ({ channel, mixerState, onChangeMixerState }: ChannelStripProps) => (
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

        <label className="mixer-channel__control" htmlFor={`mixer-output-${channel.id}`}>
          <span className="track-strip__label">Output</span>
          <select
            id={`mixer-output-${channel.id}`}
            className="mixer-routing-select"
            value={channel.outputChannelId}
            aria-label={`${channel.name} output routing`}
            onChange={(event: ChangeEvent<HTMLSelectElement>) =>
              onChangeMixerState(setChannelOutput(mixerState, channel.id, event.target.value))
            }
          >
            {getMixerOutputDestinations(mixerState, channel.id).map((destination) => (
              <option key={destination.id} value={destination.id} disabled={destination.disabled}>
                {destination.name}
              </option>
            ))}
          </select>
        </label>

        <div className="mixer-channel__fader-section">
          <LevelMeter value={channel.outputLevel} />
          <Fader
            valueDb={channel.volumeDb}
            ariaLabel={`${channel.name} volume`}
            onChange={(volumeDb) =>
              onChangeMixerState(setChannelVolume(mixerState, channel.id, volumeDb))
            }
          />
        </div>

        <label className="mixer-channel__control" htmlFor={`mixer-pan-${channel.id}`}>
          <span className="track-strip__label">Pan</span>
          <input
            id={`mixer-pan-${channel.id}`}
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
            aria-label={`${channel.name} pan`}
          />
          <div className="track-pan-labels" aria-hidden="true">
            <span>L</span>
            <span>C</span>
            <span>R</span>
          </div>
        </label>

        <div className="track-strip__buttons mixer-channel__buttons">
          <button
            className={`track-btn track-btn--arm${channel.armed ? ' track-btn--active' : ''}`}
            onClick={() => onChangeMixerState(toggleChannelArm(mixerState, channel.id))}
            title="Arm for Recording"
            aria-label={`Arm ${channel.name} for recording`}
            aria-pressed={channel.armed}
            type="button"
          >
            R
          </button>
          <button
            className={`track-btn track-btn--mute${channel.muted ? ' track-btn--active' : ''}`}
            onClick={() => onChangeMixerState(toggleChannelMute(mixerState, channel.id))}
            title="Mute"
            aria-label={`Mute ${channel.name}`}
            aria-pressed={channel.muted}
            type="button"
          >
            M
          </button>
          <button
            className={`track-btn track-btn--solo${channel.soloed ? ' track-btn--active' : ''}`}
            onClick={() => onChangeMixerState(toggleChannelSolo(mixerState, channel.id))}
            title="Solo"
            aria-label={`Solo ${channel.name}`}
            aria-pressed={channel.soloed}
            type="button"
          >
            S
          </button>
        </div>
      </div>
    </section>
  )
)
