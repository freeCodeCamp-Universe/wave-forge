export interface TransportBarProps {
  currentTimeLabel: string
  onRewind?: () => void
  onPlay?: () => void
  onStop?: () => void
  onRecord?: () => void
}

export const TransportBar = ({
  currentTimeLabel,
  onRewind,
  onPlay,
  onStop,
  onRecord,
}: TransportBarProps) => {
  return (
    <div className="transport">
      <button className="btn btn-icon transport-btn" title="Rewind" onClick={onRewind}>
        ⏮
      </button>
      <button className="btn btn-icon transport-btn primary" title="Play" onClick={onPlay}>
        ▶
      </button>
      <button className="btn btn-icon transport-btn" title="Stop" onClick={onStop}>
        ⏹
      </button>
      <button className="btn btn-icon transport-btn" title="Record" onClick={onRecord}>
        ⏺
      </button>
      <span className="transport-time">{currentTimeLabel}</span>
    </div>
  )
}
