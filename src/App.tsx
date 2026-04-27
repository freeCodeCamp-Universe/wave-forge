import './App.css'
import { useMemo, useState } from 'react'
import type { TimelineState } from './features/timeline/types'
import {
  TopBar,
  TimelineContainer,
  TrackList,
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

  const timeline: TimelineState = useMemo(
    () => ({
      tracks: tracks.map((track) => ({
        id: track.id,
        name: track.name,
        volume: 0,
        pan: 0,
        muted: track.muted,
        solo: track.solo,
        clips: [],
      })),
      bpm: 120,
      timeSignature: [4, 4],
      currentTime: { bars: 1, beats: 0, sixteenths: 0 },
      loopEnabled: false,
      loopStart: { bars: 1, beats: 0, sixteenths: 0 },
      loopEnd: { bars: 5, beats: 0, sixteenths: 0 },
    }),
    [tracks]
  )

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
          <TopBar timeline={timeline} />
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
