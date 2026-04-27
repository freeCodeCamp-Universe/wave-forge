import { useEffect } from 'react'
import type { TimelineState } from '../../timeline/types'
import { useTransport } from '../hooks/useTransport'
import { TransportBar } from './TransportBar'

export interface TopBarProps {
  timeline: TimelineState
  onAddTrack?: () => void
  onSaveProject?: () => void
}

const formatTransportTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  const centis = Math.floor((seconds % 1) * 100)
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${centis
    .toString()
    .padStart(2, '0')}`
}

export const TopBar = ({ timeline, onAddTrack, onSaveProject }: TopBarProps) => {
  const { initialize, isPlaying, currentTime, bpm, play, pause, stop, setBpm } = useTransport({
    timeline,
    initialBpm: timeline.bpm,
  })

  useEffect(() => {
    void initialize()
  }, [initialize])

  return (
    <div className="daw-toolbar">
      <TransportBar
        isPlaying={isPlaying}
        bpm={bpm}
        currentTimeLabel={formatTransportTime(currentTime)}
        onPlay={() => {
          void play()
        }}
        onPause={pause}
        onStop={stop}
        onBpmChange={setBpm}
      />
      <div style={{ flex: 1 }} />
      <button className="btn" onClick={onAddTrack}>
        + Add Track
      </button>
      <button className="btn" onClick={onSaveProject}>
        Save Project
      </button>
    </div>
  )
}
