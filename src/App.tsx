import './App.css'
import { useCallback, useEffect, useState } from 'react'
import type { TimelineState } from './features/timeline/types'
import { TopBar, TimelineContainer, TrackList, type TrackListItem } from './features/ui/components'
import { useTransport } from './features/ui/hooks/useTransport'

const initialTimeline: TimelineState = {
  tracks: [
    { id: 'track-1', name: 'Track 1', volume: 0, pan: 0, muted: false, solo: false, clips: [] },
    { id: 'track-2', name: 'Track 2', volume: 0, pan: 0, muted: true, solo: false, clips: [] },
    { id: 'track-3', name: 'Track 3', volume: 0, pan: 0, muted: false, solo: true, clips: [] },
  ],
  bpm: 120,
  timeSignature: [4, 4],
  currentTime: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnabled: false,
  loopStart: { bars: 1, beats: 0, sixteenths: 0 },
  loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
}

function App() {
  const [timeline, setTimeline] = useState<TimelineState>(initialTimeline)

  const { initialize, isPlaying, currentTime, bpm, play, pause, stop, setBpm } = useTransport({
    timeline,
    initialBpm: timeline.bpm,
  })

  useEffect(() => {
    void initialize()
  }, [initialize])

  const trackListItems: TrackListItem[] = timeline.tracks.map((track) => ({
    id: track.id,
    name: track.name,
    muted: track.muted,
    solo: track.solo,
  }))

  const handleToggleMute = useCallback((trackId: string) => {
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) =>
        track.id === trackId ? { ...track, muted: !track.muted } : track
      ),
    }))
  }, [])

  const handleToggleSolo = useCallback((trackId: string) => {
    setTimeline((current) => ({
      ...current,
      tracks: current.tracks.map((track) =>
        track.id === trackId ? { ...track, solo: !track.solo } : track
      ),
    }))
  }, [])

  return (
    <div className="app">
      <header className="app-header">
        <h1>WaveForge</h1>
        <nav>
          <a href="#" className="active">
            Project
          </a>
          <a href="#">Tracks</a>
          <a href="#">Mixer</a>
          <a href="#">Settings</a>
        </nav>
      </header>
      <main className="app-main">
        <div className="daw-container">
          <TopBar
            isPlaying={isPlaying}
            currentTime={currentTime}
            bpm={bpm}
            onPlay={() => {
              void play()
            }}
            onPause={pause}
            onStop={stop}
            onBpmChange={setBpm}
          />
          <div className="daw-ruler">
            <span className="ruler-label">1</span>
            <span className="ruler-label">2</span>
            <span className="ruler-label">3</span>
            <span className="ruler-label">4</span>
          </div>
          <div className="daw-workspace">
            <TrackList
              tracks={trackListItems}
              onToggleMute={handleToggleMute}
              onToggleSolo={handleToggleSolo}
            />
            <TimelineContainer
              timeline={timeline}
              onTimelineChange={setTimeline}
              playheadSeconds={currentTime}
            />
          </div>
        </div>
      </main>
    </div>
  )
}

export default App
