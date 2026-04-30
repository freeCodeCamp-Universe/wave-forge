import { TransportBar } from './TransportBar'

export interface TopBarProps {
  isPlaying: boolean
  isRecording: boolean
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
