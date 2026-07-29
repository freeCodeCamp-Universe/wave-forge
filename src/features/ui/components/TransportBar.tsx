import { Circle, Metronome, Pause, Play, Repeat, Rewind, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { CountInMode } from '../../audio/metronome'
import {
  MAX_MIDI_CAPTURE_BUFFER_MINUTES,
  MIN_MIDI_CAPTURE_BUFFER_MINUTES,
  type MidiAccessStatus,
  type MidiDevice,
} from '../../audio/midi'
import { isEditableTransportShortcutTarget } from '../transportShortcuts'

const MIN_BPM = 20
const MAX_BPM = 300
const TAP_TEMPO_RESET_GAP_MS = 3000
const MAX_TAP_TEMPO_HISTORY = 8

const formatBpmValue = (value: number) => {
  const roundedValue = Math.round(value * 100) / 100
  return Number.isInteger(roundedValue)
    ? String(roundedValue)
    : roundedValue.toFixed(2).replace(/0$/, '')
}

const sanitizeBpmInput = (value: string): string => {
  const normalizedValue = value.replace(/[^0-9.]/g, '')
  const [whole = '', ...decimalParts] = normalizedValue.split('.')
  if (decimalParts.length === 0) return whole

  return `${whole}.${decimalParts.join('').slice(0, 2)}`
}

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
  midiCaptureBufferMinutes?: number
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
  onMidiCapture?: () => void
  onMidiCaptureBufferMinutesChange?: (minutes: number) => void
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
  midiCaptureBufferMinutes = MIN_MIDI_CAPTURE_BUFFER_MINUTES,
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
  onMidiCapture,
  onMidiCaptureBufferMinutesChange,
}: TransportBarProps) => {
  const [bpmInput, setBpmInput] = useState(String(bpm))
  const [numeratorInput, setNumeratorInput] = useState(String(timeSignature[0]))
  const [denominatorInput, setDenominatorInput] = useState(String(timeSignature[1]))
  const [transportValidationMessage, setTransportValidationMessage] = useState<string | null>(null)
  const validationTimeoutRef = useRef<number | null>(null)
  const skipNextBlurCommitRef = useRef(false)
  const tapTempoTimestampsRef = useRef<number[]>([])

  useEffect(() => {
    setBpmInput(String(bpm))
  }, [bpm])

  useEffect(() => {
    setNumeratorInput(String(timeSignature[0]))
    setDenominatorInput(String(timeSignature[1]))
  }, [timeSignature])

  useEffect(
    () => () => {
      if (validationTimeoutRef.current !== null) {
        window.clearTimeout(validationTimeoutRef.current)
      }
    },
    []
  )

  const clearTransportValidationMessage = useCallback(() => {
    if (validationTimeoutRef.current !== null) {
      window.clearTimeout(validationTimeoutRef.current)
      validationTimeoutRef.current = null
    }
    setTransportValidationMessage(null)
  }, [])

  const showTransportValidationMessage = (message: string) => {
    if (validationTimeoutRef.current !== null) {
      window.clearTimeout(validationTimeoutRef.current)
    }
    setTransportValidationMessage(message)
    validationTimeoutRef.current = window.setTimeout(() => {
      setTransportValidationMessage(null)
      validationTimeoutRef.current = null
    }, 3000)
  }

  const resetBpmInput = () => {
    setBpmInput(String(bpm))
  }

  const resetTapTempoHistory = () => {
    tapTempoTimestampsRef.current = []
  }

  const resetTimeSignatureInput = () => {
    setNumeratorInput(String(timeSignature[0]))
    setDenominatorInput(String(timeSignature[1]))
  }

  const commitBpmInput = () => {
    const nextBpm = Number.parseFloat(bpmInput)
    if (Number.isNaN(nextBpm) || nextBpm < MIN_BPM || nextBpm > MAX_BPM) {
      resetBpmInput()
      showTransportValidationMessage('BPM must be between 20 and 300')
      return false
    }

    clearTransportValidationMessage()
    resetTapTempoHistory()
    const formattedBpm = formatBpmValue(nextBpm)
    setBpmInput(formattedBpm)
    onBpmChange(Number.parseFloat(formattedBpm))
    return true
  }

  const commitTimeSignatureInput = (
    nextNumeratorInput = numeratorInput,
    nextDenominatorInput = denominatorInput
  ) => {
    const numerator = Number.parseInt(nextNumeratorInput, 10)
    const denominator = Number.parseInt(nextDenominatorInput, 10)
    const isValidDenominator = [2, 4, 8, 16].includes(denominator)

    if (Number.isNaN(numerator) || numerator < 1 || numerator > 32) {
      resetTimeSignatureInput()
      showTransportValidationMessage('Time signature numerator must be between 1 and 32')
      return false
    }

    if (Number.isNaN(denominator) || !isValidDenominator) {
      resetTimeSignatureInput()
      showTransportValidationMessage('Time signature denominator must be 2, 4, 8, or 16')
      return false
    }

    clearTransportValidationMessage()
    setNumeratorInput(String(numerator))
    setDenominatorInput(String(denominator))
    onTimeSignatureChange([numerator, denominator])
    return true
  }

  const adjustBpmInput = (direction: 1 | -1, event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.shiftKey ? 10 : event.altKey ? 0.1 : 1
    const currentValue = Number.parseFloat(bpmInput)
    const baseValue = Number.isNaN(currentValue) ? bpm : currentValue
    const nextValue = Math.max(MIN_BPM, Math.min(MAX_BPM, baseValue + direction * step))
    const formattedValue = formatBpmValue(nextValue)

    setBpmInput(formattedValue)
    clearTransportValidationMessage()
    resetTapTempoHistory()
    onBpmChange(Number.parseFloat(formattedValue))
  }

  const setBpmFromTapTempo = useCallback(
    (nextBpm: number) => {
      const clampedBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, nextBpm))
      const formattedBpm = formatBpmValue(clampedBpm)

      setBpmInput(formattedBpm)
      clearTransportValidationMessage()
      onBpmChange(Number.parseFloat(formattedBpm))
    },
    [clearTransportValidationMessage, onBpmChange]
  )

  const handleTapTempo = useCallback(
    (timestamp = Date.now()) => {
      const previousTaps = tapTempoTimestampsRef.current
      const previousTap = previousTaps[previousTaps.length - 1]
      const nextTaps =
        previousTap !== undefined && timestamp - previousTap > TAP_TEMPO_RESET_GAP_MS
          ? [timestamp]
          : [...previousTaps, timestamp].slice(-MAX_TAP_TEMPO_HISTORY)

      tapTempoTimestampsRef.current = nextTaps

      if (nextTaps.length < 3) return

      const averageIntervalMs =
        (nextTaps[nextTaps.length - 1] - nextTaps[0]) / (nextTaps.length - 1)
      if (averageIntervalMs <= 0) return

      setBpmFromTapTempo(60000 / averageIntervalMs)
    },
    [setBpmFromTapTempo]
  )

  useEffect(() => {
    const handleTapTempoShortcut = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 't' || event.metaKey || event.ctrlKey || event.altKey) return

      if (isEditableTransportShortcutTarget(event.target)) return

      event.preventDefault()
      handleTapTempo()
    }

    window.addEventListener('keydown', handleTapTempoShortcut)

    return () => {
      window.removeEventListener('keydown', handleTapTempoShortcut)
    }
  }, [handleTapTempo])

  const adjustNumeratorInput = (direction: 1 | -1) => {
    const currentValue = Number.parseInt(numeratorInput, 10)
    const baseValue = Number.isNaN(currentValue) ? timeSignature[0] : currentValue
    const nextNumerator = Math.max(1, Math.min(32, baseValue + direction))
    const nextNumeratorInput = String(nextNumerator)

    setNumeratorInput(nextNumeratorInput)
    commitTimeSignatureInput(nextNumeratorInput)
  }

  const handlePlayPause = () => {
    if (isPlaying) {
      onPause()
      return
    }

    onPlay()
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
  const midiSelectValue = selectedMidiInputId ?? ''
  const hasRecordingDestinationLabel = Boolean(recordingDestinationLabel)
  const timingValidationDescriptionId = transportValidationMessage
    ? 'transport-timing-validation'
    : undefined

  return (
    <div className="transport">
      <div className="transport__row transport__row--primary" aria-label="Playback controls">
        <button
          className="btn btn-icon transport-btn"
          title="Rewind"
          aria-label="Rewind"
          onClick={onRewind}
        >
          <Rewind size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          className="btn btn-icon transport-btn primary"
          title={isPlaying ? 'Pause' : 'Play'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          onClick={handlePlayPause}
        >
          {isPlaying ? (
            <Pause size={14} strokeWidth={2.25} aria-hidden="true" />
          ) : (
            <Play size={14} strokeWidth={2.25} aria-hidden="true" />
          )}
        </button>
        <button
          className="btn btn-icon transport-btn"
          title="Stop"
          aria-label="Stop"
          onClick={onStop}
        >
          <Square size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          className={`btn btn-icon transport-btn${isRecordActive ? ' recording' : ''}`}
          title={recordTitle}
          aria-label={recordTitle}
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
          className="transport-bpm-input transport-daw-input"
          type="text"
          inputMode="decimal"
          maxLength={6}
          title="Project tempo in quarter-note beats per minute"
          aria-describedby={timingValidationDescriptionId}
          value={bpmInput}
          onChange={(event) => setBpmInput(sanitizeBpmInput(event.target.value))}
          onBlur={() => {
            if (skipNextBlurCommitRef.current) {
              skipNextBlurCommitRef.current = false
              return
            }
            commitBpmInput()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitBpmInput()
            } else if (event.key === 'Escape') {
              skipNextBlurCommitRef.current = true
              resetBpmInput()
              clearTransportValidationMessage()
              event.currentTarget.blur()
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              adjustBpmInput(1, event)
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              adjustBpmInput(-1, event)
            }
          }}
        />
        <button
          className="transport-tap-button"
          type="button"
          title="Tap tempo"
          aria-label="Tap tempo"
          onClick={() => handleTapTempo()}
        >
          Tap
        </button>
        <label className="transport-bpm-label" htmlFor="transport-time-signature-numerator">
          Time Signature
        </label>
        <div
          className="transport-signature"
          aria-label="Time signature"
          title="Beats per bar and beat unit"
        >
          <input
            id="transport-time-signature-numerator"
            className="transport-signature__input transport-daw-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={32}
            step={1}
            maxLength={2}
            aria-label="Time signature numerator"
            aria-describedby={timingValidationDescriptionId}
            value={numeratorInput}
            onChange={(event) => setNumeratorInput(event.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => {
              if (skipNextBlurCommitRef.current) {
                skipNextBlurCommitRef.current = false
                return
              }
              commitTimeSignatureInput()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitTimeSignatureInput()
              } else if (event.key === 'Escape') {
                skipNextBlurCommitRef.current = true
                resetTimeSignatureInput()
                clearTransportValidationMessage()
                event.currentTarget.blur()
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                adjustNumeratorInput(1)
              } else if (event.key === 'ArrowDown') {
                event.preventDefault()
                adjustNumeratorInput(-1)
              }
            }}
          />
          <span className="transport-signature__slash" aria-hidden="true">
            /
          </span>
          <select
            className="transport-signature__input transport-signature__select transport-daw-input"
            aria-label="Time signature denominator"
            title="Beats per bar and beat unit"
            aria-describedby={timingValidationDescriptionId}
            value={denominatorInput}
            onChange={(event) => {
              const nextDenominatorInput = event.target.value
              setDenominatorInput(nextDenominatorInput)
              commitTimeSignatureInput(numeratorInput, nextDenominatorInput)
            }}
            onBlur={() => {
              if (skipNextBlurCommitRef.current) {
                skipNextBlurCommitRef.current = false
                return
              }
              commitTimeSignatureInput()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                skipNextBlurCommitRef.current = true
                resetTimeSignatureInput()
                clearTransportValidationMessage()
                event.currentTarget.blur()
              }
            }}
          >
            <option value="2">2</option>
            <option value="4">4</option>
            <option value="8">8</option>
            <option value="16">16</option>
          </select>
        </div>
        {transportValidationMessage && (
          <span
            id="transport-timing-validation"
            className="transport-validation-message"
            role="status"
            aria-live="polite"
          >
            {transportValidationMessage}
          </span>
        )}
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
      <div
        className="transport__row transport__row--secondary"
        aria-label="MIDI input and track message"
      >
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
              <option value={selectedMidiInputId ?? ''}>Selected device unavailable</option>
            )}
            {availableMidiInputs.map((input) => (
              <option key={input.id} value={input.id}>
                {input.name}
                {input.connectionState === 'disconnected' ? ' (Disconnected)' : ''}
              </option>
            ))}
          </select>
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
        <div className="transport-midi-capture" aria-label="MIDI capture controls">
          <button
            type="button"
            className="btn transport-capture-button"
            onClick={onMidiCapture}
            disabled={!onMidiCapture}
            title="Capture Last Performance"
            aria-label="Capture Last Performance"
          >
            Capture
          </button>
          <label className="transport-midi-capture__label" htmlFor="transport-midi-capture-buffer">
            Buffer
          </label>
          <select
            id="transport-midi-capture-buffer"
            className="transport-midi-capture__select"
            aria-label="MIDI capture buffer length"
            value={midiCaptureBufferMinutes}
            onChange={(event) =>
              onMidiCaptureBufferMinutesChange?.(Number.parseInt(event.target.value, 10))
            }
          >
            {Array.from(
              { length: MAX_MIDI_CAPTURE_BUFFER_MINUTES - MIN_MIDI_CAPTURE_BUFFER_MINUTES + 1 },
              (_, index) => MIN_MIDI_CAPTURE_BUFFER_MINUTES + index
            ).map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}
