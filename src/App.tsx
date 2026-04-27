import './App.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TimelineState } from './features/timeline/types'
import { createClip, createTrack } from './features/timeline/types'
import { secondsToTimePosition } from './features/timeline/operations'
import { TopBar, TimelineContainer, TrackList, type TrackListItem } from './features/ui/components'
import { useTransport } from './features/ui/hooks/useTransport'
import { useRecording } from './features/ui/hooks/useRecording'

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

  const { isRecording, startRecording, stopRecording } = useRecording()
  const [recordingError, setRecordingError] = useState<string | null>(null)
  const recordStartSecondsRef = useRef(0)
  const currentTimeRef = useRef(currentTime)
  const bpmRef = useRef(bpm)

  useEffect(() => {
    currentTimeRef.current = currentTime
  }, [currentTime])
  useEffect(() => {
    bpmRef.current = bpm
  }, [bpm])

  const handleRecord = useCallback(async () => {
    if (isRecording) {
      const session = await stopRecording()
      if (session?.audioBlob && session.duration > 0) {
        const audioBufferId = URL.createObjectURL(session.audioBlob)
        const startPos = secondsToTimePosition(recordStartSecondsRef.current, bpmRef.current)
        const durationPos = secondsToTimePosition(session.duration, bpmRef.current)
        const newClip = createClip(
          crypto.randomUUID(),
          'Recording',
          startPos,
          durationPos,
          '#ffadad',
          audioBufferId
        )
        setTimeline((prev) => {
          const recTrackIdx = prev.tracks.findIndex((t) => t.id === 'recording-track')
          if (recTrackIdx >= 0) {
            const tracks = prev.tracks.map((t, i) =>
              i === recTrackIdx ? { ...t, clips: [...t.clips, newClip] } : t
            )
            return { ...prev, tracks }
          }
          const newTrack = { ...createTrack('recording-track', 'Recording'), clips: [newClip] }
          return { ...prev, tracks: [...prev.tracks, newTrack] }
        })
      }
    } else {
      setRecordingError(null)
      recordStartSecondsRef.current = currentTimeRef.current
      const success = await startRecording()
      if (!success) {
        setRecordingError('Microphone access denied. Please allow microphone access and try again.')
      }
    }
  }, [isRecording, stopRecording, startRecording])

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
            isRecording={isRecording}
            currentTime={currentTime}
            bpm={bpm}
            onPlay={() => {
              void play()
            }}
            onPause={pause}
            onStop={stop}
            onRecord={() => {
              void handleRecord()
            }}
            onBpmChange={setBpm}
          />
          {recordingError && (
            <div className="recording-error" role="alert">
              {recordingError}
            </div>
          )}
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
