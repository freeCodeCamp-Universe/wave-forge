import { memo, type Dispatch } from 'react'
import { Plus, X } from 'lucide-react'
import {
  getMixerOutputDestinations,
  removeInsertEffect,
  setChannelOutput,
  setChannelVolume,
  setInsertEffect,
  setMasterVolume,
  toggleChannelMute,
  toggleChannelSolo,
  toggleInsertEnabled,
} from '../operations'
import type { MixerAuxBusChannel, MixerInsertSlot, MixerMasterChannel, MixerState } from '../types'
import type { EffectType } from '../../audio/effects/types'
import { Fader } from './Fader'
import { LevelMeter } from './LevelMeter'

export interface MasterChannelStripProps {
  channel: MixerMasterChannel | MixerAuxBusChannel
  mixerState: MixerState
  onChangeMixerState: Dispatch<MixerState>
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
                onChange={(event) => {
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

export const MasterChannelStrip = memo(
  ({ channel, mixerState, onChangeMixerState }: MasterChannelStripProps) => (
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
          <div className="mixer-channel__slot-label">Routing</div>
          {'outputChannelId' in channel ? (
            <label className="mixer-channel__control">
              <span className="track-strip__label">Output</span>
              <select
                className="mixer-routing-select"
                value={channel.outputChannelId}
                aria-label={`${channel.name} output routing`}
                onChange={(event) =>
                  onChangeMixerState(setChannelOutput(mixerState, channel.id, event.target.value))
                }
              >
                {getMixerOutputDestinations(mixerState, channel.id).map((destination) => (
                  <option
                    key={destination.id}
                    value={destination.id}
                    disabled={destination.disabled}
                  >
                    {destination.name}
                  </option>
                ))}
              </select>
              <span className="mixer-routing-indicator">
                {
                  getMixerOutputDestinations(mixerState, channel.id).find(
                    (destination) => destination.id === channel.outputChannelId
                  )?.name
                }
              </span>
            </label>
          ) : (
            <div className="mixer-slot mixer-slot--placeholder">Main Out</div>
          )}
        </div>

        <div className="mixer-channel__fader-section">
          <LevelMeter value={channel.outputLevel} />
          <Fader
            valueDb={channel.volumeDb}
            ariaLabel={`${channel.name} volume`}
            onChange={(volumeDb) =>
              onChangeMixerState(
                channel.id === mixerState.masterChannel.id
                  ? setMasterVolume(mixerState, volumeDb)
                  : setChannelVolume(mixerState, channel.id, volumeDb)
              )
            }
            className="mixer-volume-slider--master"
            title={`${channel.name} volume: ${channel.volumeDb.toFixed(1)} dB`}
          />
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
            aria-label={`${channel.name} cannot be armed`}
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
          {'soloed' in channel ? (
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
          ) : (
            <button
              className="track-btn track-btn--solo"
              disabled
              title="Master channel cannot be soloed"
              aria-label={`${channel.name} cannot be soloed`}
              type="button"
            >
              S
            </button>
          )}
        </div>
      </div>
    </section>
  )
)
