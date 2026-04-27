import { TransportBar } from './TransportBar'

export interface TopBarProps {
  isPlaying: boolean
  isRecording: boolean
  isExporting: boolean
  currentTime: number
  bpm: number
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

export const TopBar = ({
  isPlaying,
  isRecording,
  isExporting,
  currentTime,
  bpm,
  onPlay,
  onPause,
  onStop,
  onRecord,
  onBpmChange,
  onAddTrack,
  onSaveProject,
  onLoadProject,
  onExportWAV,
}: TopBarProps) => {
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
