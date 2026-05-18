import { TransportBar } from './TransportBar'
import { formatTransportTime } from './timeFormat'

export interface TopBarProps {
  isPlaying: boolean
  isRecording: boolean
  recordingState?:
    | 'idle'
    | 'requesting-permission'
    | 'countdown'
    | 'recording'
    | 'stopping'
    | 'error'
  countdownValue?: number | null
  recordingDestinationLabel?: string
  currentTime: number
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onRewind: () => void
  onRecord: () => void
  onBpmChange: (bpm: number) => void
}

export const TopBar = (props: TopBarProps & { bpm: number }) => {
  const {
    isPlaying,
    isRecording,
    recordingState,
    countdownValue,
    recordingDestinationLabel,
    currentTime,
    onPlay,
    onPause,
    onStop,
    onRewind,
    onRecord,
    onBpmChange,
    bpm,
  } = props
  return (
    <div className="daw-toolbar">
      <TransportBar
        isPlaying={isPlaying}
        isRecording={isRecording}
        recordingState={recordingState}
        countdownValue={countdownValue}
        bpm={bpm}
        currentTimeLabel={formatTransportTime(currentTime)}
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onRewind={onRewind}
        onRecord={onRecord}
        onBpmChange={onBpmChange}
      />
      {recordingDestinationLabel && (
        <div
          className={`recording-destination${recordingDestinationLabel.startsWith('No track armed') ? ' recording-destination--empty' : ''}`}
          role="status"
          aria-live="polite"
        >
          {recordingDestinationLabel}
        </div>
      )}
    </div>
  )
}
