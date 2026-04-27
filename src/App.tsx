import './App.css'

function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1>WaveForge</h1>
        <nav>
          <a href="#" className="active">Project</a>
          <a href="#">Tracks</a>
          <a href="#">Mixer</a>
          <a href="#">Settings</a>
        </nav>
      </header>
      <main className="app-main">
        <div className="daw-container">
          <div className="daw-toolbar">
            <div className="transport">
              <button className="btn btn-icon transport-btn" title="Rewind">
                ⏮
              </button>
              <button className="btn btn-icon transport-btn primary" title="Play">
                ▶
              </button>
              <button className="btn btn-icon transport-btn" title="Stop">
                ⏹
              </button>
              <button className="btn btn-icon transport-btn" title="Record">
                ⏺
              </button>
              <span className="transport-time">00:00:00</span>
            </div>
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
            <div className="daw-tracks-panel">
              <div className="track-row">
                <div className="track-header">Track 1</div>
                <div className="track-controls">
                  <button className="btn btn-icon" title="Mute">M</button>
                  <button className="btn btn-icon" title="Solo">S</button>
                </div>
              </div>
              <div className="track-row">
                <div className="track-header">Track 2</div>
                <div className="track-controls">
                  <button className="btn btn-icon active" title="Mute">M</button>
                  <button className="btn btn-icon" title="Solo">S</button>
                </div>
              </div>
              <div className="track-row">
                <div className="track-header">Track 3</div>
                <div className="track-controls">
                  <button className="btn btn-icon" title="Mute">M</button>
                  <button className="btn btn-icon active" title="Solo">S</button>
                </div>
              </div>
            </div>
            <div className="daw-timeline-panel">
              <div className="timeline-empty">
                <span className="timeline-hint">Add tracks to begin</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default App