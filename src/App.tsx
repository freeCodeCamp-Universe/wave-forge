import './App.css'
import { useState } from 'react'
import {
  TimelineContainer,
  TrackList,
  TransportBar,
  type TimelineTrackItem,
  type TrackListItem,
} from './features/ui/components'

const initialTracks: TrackListItem[] = [
  { id: 'track-1', name: 'Track 1', muted: false, solo: false },
  { id: 'track-2', name: 'Track 2', muted: true, solo: false },
  { id: 'track-3', name: 'Track 3', muted: false, solo: true },
]

function App() {
  const [tracks, setTracks] = useState<TrackListItem[]>(initialTracks)

  const handleToggleMute = (trackId: string) => {
    setTracks((current) =>
      current.map((track) => (track.id === trackId ? { ...track, muted: !track.muted } : track))
    )
  }

  const handleToggleSolo = (trackId: string) => {
    setTracks((current) =>
      current.map((track) => (track.id === trackId ? { ...track, solo: !track.solo } : track))
    )
  }

  const timelineTracks: TimelineTrackItem[] = tracks.map((track) => ({
    id: track.id,
    clips: [],
  }))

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
          <div className="daw-toolbar">
            <TransportBar currentTimeLabel="00:00:00" />
            <div style={{ flex: 1 }} />
            <button className="btn">+ Add Track</button>
            <button className="btn">Save Project</button>
          </div>
          <div className="daw-ruler">
            <span className="ruler-label">1</span>
            <span className="ruler-label">2</span>
            <span className="ruler-label">3</span>
            <span className="ruler-label">4</span>
          </div>
          <div className="daw-workspace">
            <TrackList
              tracks={tracks}
              onToggleMute={handleToggleMute}
              onToggleSolo={handleToggleSolo}
            />
            <TimelineContainer tracks={timelineTracks} />
          </div>
        </div>
      </main>
    </div>
  )
}

export default App
