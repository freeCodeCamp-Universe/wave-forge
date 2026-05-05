import { TransportBar } from './TransportBar'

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
  currentTime: number
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onRecord: () => void
  onBpmChange: (bpm: number) => void
}

const formatTransportTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  const centis = Math.floor((seconds % 1) * 100)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${centis
    .toString()
    .padStart(2, '0')}`
}

export const TopBar = (props: TopBarProps & { bpm: number }) => {
  const {
    isPlaying,
    isRecording,
    recordingState,
    countdownValue,
    currentTime,
    onPlay,
    onPause,
    onStop,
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
        onRecord={onRecord}
        onBpmChange={onBpmChange}
      />
    </div>
  )
}
