import { TransportBar } from './TransportBar'

export interface TopBarProps {
  isPlaying: boolean
  isRecording: boolean
  isExporting: boolean
  currentTime: number
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onRecord: () => void
  onBpmChange: (bpm: number) => void
  onAddTrack?: () => void
  onSaveProject?: () => void
  onLoadProject?: () => void
  onExportWAV?: () => void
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
    isExporting,
    currentTime,
    onPlay,
    onPause,
    onStop,
    onRecord,
    onBpmChange,
    onAddTrack,
    onSaveProject,
    onLoadProject,
    onExportWAV,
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
      <div style={{ flex: 1 }} />
      <button className="btn" onClick={onAddTrack}>
        + Add Track
      </button>
      <button className="btn" onClick={onLoadProject}>
        Load Project
      </button>
      <button className="btn" onClick={onSaveProject}>
        Save Project
      </button>
      <button className="btn" onClick={onExportWAV} disabled={isExporting} aria-busy={isExporting}>
        {isExporting ? 'Exporting…' : 'Export WAV'}
      </button>
    </div>
  )
}
