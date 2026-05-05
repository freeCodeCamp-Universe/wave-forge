import { Circle, Pause, Play, Rewind, Square } from 'lucide-react'
import { useEffect, useState } from 'react'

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
  onPause: () => void
  onRewind?: () => void
  onPlay: () => void
  onStop: () => void
  onRecord?: () => void
  onBpmChange: (bpm: number) => void
}

export const TransportBar = ({
  isPlaying,
  isRecording = false,
  recordingState = 'idle',
  countdownValue = null,
  bpm,
  currentTimeLabel,
  onPause,
  onRewind,
  onPlay,
  onStop,
  onRecord,
  onBpmChange,
}: TransportBarProps) => {
  const [bpmInput, setBpmInput] = useState(String(bpm))

  useEffect(() => {
    setBpmInput(String(bpm))
  }, [bpm])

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

  return (
    <div className="transport">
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
    </div>
  )
}
