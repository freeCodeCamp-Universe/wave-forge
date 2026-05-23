import { Circle, Metronome, Pause, Play, Repeat, Rewind, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CountInMode } from '../../audio/metronome'
import type { MidiAccessStatus, MidiDevice } from '../../audio/midi'

export interface TransportBarProps {
  isPlaying: boolean
  isRecording?: boolean
  recordingState?:
    | 'idle'
    | 'requesting-permission'
    | 'countdown'
    | 'recording'
    | 'stopping'
    | 'error'
  countdownValue?: number | null
  bpm: number
  currentTimeLabel: string
  recordingDestinationLabel?: string
  availableMidiInputs?: MidiDevice[]
  selectedMidiInputId?: string | null
  midiConnectionStatus?: MidiAccessStatus
  midiMessage?: string | null
  timeSignature: [number, number]
  metronomeEnabled: boolean
  loopEnabled: boolean
  countInMode: CountInMode
  onPause: () => void
  onRewind?: () => void
  onPlay: () => void
  onStop: () => void
  onRecord?: () => void
  onBpmChange: (bpm: number) => void
  onTimeSignatureChange: (timeSignature: [number, number]) => void
  onMetronomeToggle: () => void
  onLoopToggle: () => void
  onCountInModeChange: (mode: CountInMode) => void
  onMidiInputSelect?: (inputId: string | null) => void
}

export const TransportBar = ({
  isPlaying,
  isRecording = false,
  recordingState = 'idle',
  countdownValue = null,
  bpm,
  currentTimeLabel,
  recordingDestinationLabel,
  availableMidiInputs = [],
  selectedMidiInputId = null,
  midiConnectionStatus = 'idle',
  midiMessage = null,
  timeSignature,
  metronomeEnabled,
  loopEnabled,
  countInMode,
  onPause,
  onRewind,
  onPlay,
  onStop,
  onRecord,
  onBpmChange,
  onTimeSignatureChange,
  onMetronomeToggle,
  onLoopToggle,
  onCountInModeChange,
  onMidiInputSelect,
}: TransportBarProps) => {
  const [bpmInput, setBpmInput] = useState(String(bpm))
  const [numeratorInput, setNumeratorInput] = useState(String(timeSignature[0]))
  const [denominatorInput, setDenominatorInput] = useState(String(timeSignature[1]))

  useEffect(() => {
    setBpmInput(String(bpm))
  }, [bpm])

  useEffect(() => {
    setNumeratorInput(String(timeSignature[0]))
    setDenominatorInput(String(timeSignature[1]))
  }, [timeSignature])

  const handlePlayPause = () => {
    if (isPlaying) {
      onPause()
      return
    }

    onPlay()
  }

  const handleBpmBlur = () => {
    const nextBpm = Number.parseInt(bpmInput, 10)
    if (Number.isNaN(nextBpm) || nextBpm < 20 || nextBpm > 300) {
      setBpmInput(String(bpm))
      return
    }

    onBpmChange(nextBpm)
  }

  const handleTimeSignatureBlur = () => {
    const numerator = Number.parseInt(numeratorInput, 10)
    const denominator = Number.parseInt(denominatorInput, 10)
    const isValidDenominator = [2, 4, 8, 16].includes(denominator)

    if (
      Number.isNaN(numerator) ||
      numerator < 1 ||
      numerator > 32 ||
      Number.isNaN(denominator) ||
      !isValidDenominator
    ) {
      setNumeratorInput(String(timeSignature[0]))
      setDenominatorInput(String(timeSignature[1]))
      return
    }

    onTimeSignatureChange([numerator, denominator])
  }

  const isRecordActive =
    isRecording || recordingState === 'countdown' || recordingState === 'stopping'
  const isRecordDisabled =
    recordingState === 'requesting-permission' ||
    recordingState === 'recording' ||
    recordingState === 'stopping'
  const recordTitle =
    recordingState === 'requesting-permission'
      ? 'Requesting Microphone'
      : recordingState === 'countdown'
        ? `Cancel Recording Countdown${countdownValue !== null ? ` (${countdownValue})` : ''}`
        : recordingState === 'recording'
          ? 'Recording'
          : recordingState === 'stopping'
            ? 'Stopping Recording'
            : 'Record'
  const selectedMidiInput =
    availableMidiInputs.find((input) => input.id === selectedMidiInputId) ?? null
  const hasMidiInputs = availableMidiInputs.length > 0
  const isMissingSelectedDevice = Boolean(selectedMidiInputId) && selectedMidiInput === null
  const isWaitingForDevice =
    isMissingSelectedDevice ||
    midiConnectionStatus === 'requesting' ||
    (midiConnectionStatus === 'ready' && !hasMidiInputs)
  const midiStatusLabel =
    selectedMidiInput?.connectionState === 'connected'
      ? 'Connected'
      : selectedMidiInput?.connectionState === 'disconnected'
        ? 'Disconnected'
        : isWaitingForDevice
          ? 'Waiting for device'
          : 'Disconnected'
  const midiStatusClass =
    midiStatusLabel === 'Connected'
      ? 'transport-midi__status--connected'
      : midiStatusLabel === 'Waiting for device'
        ? 'transport-midi__status--waiting'
        : 'transport-midi__status--disconnected'
  const midiSelectValue = selectedMidiInputId ?? ''
  const hasRecordingDestinationLabel = Boolean(recordingDestinationLabel)

  return (
    <div className="transport">
      <div className="transport__row transport__row--primary" aria-label="Playback controls">
        <button className="btn btn-icon transport-btn" title="Rewind" onClick={onRewind}>
          <Rewind size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          className="btn btn-icon transport-btn primary"
          title={isPlaying ? 'Pause' : 'Play'}
          onClick={handlePlayPause}
        >
          {isPlaying ? (
            <Pause size={14} strokeWidth={2.25} aria-hidden="true" />
          ) : (
            <Play size={14} strokeWidth={2.25} aria-hidden="true" />
          )}
        </button>
        <button className="btn btn-icon transport-btn" title="Stop" onClick={onStop}>
          <Square size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          className={`btn btn-icon transport-btn${isRecordActive ? ' recording' : ''}`}
          title={recordTitle}
          disabled={isRecordDisabled}
          onClick={onRecord}
        >
          <Circle
            size={14}
            strokeWidth={2.25}
            fill={isRecordActive ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
        <button
          className={`btn btn-icon transport-btn${metronomeEnabled ? ' active' : ''}`}
          title={metronomeEnabled ? 'Metronome On' : 'Metronome Off'}
          aria-label="Metronome"
          aria-pressed={metronomeEnabled}
          onClick={onMetronomeToggle}
        >
          <Metronome size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          className={`btn btn-icon transport-btn${loopEnabled ? ' active' : ''}`}
          title={loopEnabled ? 'Loop On' : 'Loop Off'}
          aria-label="Loop"
          aria-pressed={loopEnabled}
          onClick={onLoopToggle}
        >
          <Repeat size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <span className="transport-time">{currentTimeLabel}</span>
        <label className="transport-bpm-label" htmlFor="transport-bpm">
          BPM
        </label>
        <input
          id="transport-bpm"
          className="transport-bpm-input"
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={bpmInput}
          onChange={(event) => setBpmInput(event.target.value.replace(/[^0-9]/g, ''))}
          onBlur={handleBpmBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
          }}
        />
        <label className="transport-bpm-label" htmlFor="transport-time-signature-numerator">
          Time Signature
        </label>
        <div className="transport-signature" aria-label="Time signature">
          <input
            id="transport-time-signature-numerator"
            className="transport-signature__input"
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="Time signature numerator"
            value={numeratorInput}
            onChange={(event) => setNumeratorInput(event.target.value.replace(/[^0-9]/g, ''))}
            onBlur={handleTimeSignatureBlur}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur()
              }
            }}
          />
          <span className="transport-signature__slash" aria-hidden="true">
            /
          </span>
          <select
            className="transport-signature__input transport-signature__select"
            aria-label="Time signature denominator"
            value={denominatorInput}
            onChange={(event) => {
              setDenominatorInput(event.target.value)
              onTimeSignatureChange([
                Number.parseInt(numeratorInput, 10) || timeSignature[0],
                Number.parseInt(event.target.value, 10),
              ])
            }}
            onBlur={handleTimeSignatureBlur}
          >
            <option value="2">2</option>
            <option value="4">4</option>
            <option value="8">8</option>
            <option value="16">16</option>
          </select>
        </div>
        <label className="transport-bpm-label" htmlFor="transport-count-in">
          Count
        </label>
        <select
          id="transport-count-in"
          className="transport-count-in-select"
          aria-label="Count-in"
          value={countInMode}
          onChange={(event) => onCountInModeChange(event.target.value as CountInMode)}
        >
          <option value="off">Off</option>
          <option value="1-bar">1 Bar</option>
          <option value="2-bars">2 Bars</option>
        </select>
      </div>
      <div className="transport__row transport__row--secondary" aria-label="MIDI input and track message">
        <div className="transport-midi" aria-label="MIDI input device">
          <label className="transport-midi__label" htmlFor="transport-midi-input">
            MIDI
          </label>
          <select
            id="transport-midi-input"
            className="transport-midi__select"
            value={midiSelectValue}
            title={midiMessage ?? 'MIDI input'}
            onChange={(event) => onMidiInputSelect?.(event.target.value || null)}
          >
            <option value="">
              {hasMidiInputs
                ? 'No MIDI input selected'
                : midiConnectionStatus === 'unsupported'
                  ? 'Web MIDI unavailable'
                  : 'No MIDI inputs'}
            </option>
            {isMissingSelectedDevice && (
              <option value={selectedMidiInputId ?? ''}>Waiting for selected device</option>
            )}
            {availableMidiInputs.map((input) => (
              <option key={input.id} value={input.id}>
                {input.name}
                {input.connectionState === 'disconnected' ? ' (Disconnected)' : ''}
              </option>
            ))}
          </select>
          <span
            className={`transport-midi__status ${midiStatusClass}`}
            role="status"
            aria-live="polite"
          >
            {midiStatusLabel}
          </span>
        </div>
        {hasRecordingDestinationLabel && (
          <div
            className={`recording-destination${recordingDestinationLabel?.startsWith('No track armed') ? ' recording-destination--empty' : ''}`}
            role="status"
            aria-live="polite"
          >
            {recordingDestinationLabel}
          </div>
        )}
      </div>
    </div>
  )
}
