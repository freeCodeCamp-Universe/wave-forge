import { Pause, Play, Repeat, Square } from 'lucide-react'
import { useState, useCallback, useEffect, useRef } from 'react'
import { formatTransportControlTime } from './timeFormat'

interface TransportControlsProps {
  isPlaying: boolean
  currentTime: number
  bpm: number
  loopEnabled: boolean
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onBpmChange: (bpm: number) => void
  onLoopToggle: () => void
}

export const TransportControls = ({
  isPlaying,
  currentTime,
  bpm,
  loopEnabled,
  onPlay,
  onPause,
  onStop,
  onBpmChange,
  onLoopToggle,
}: TransportControlsProps) => {
  const [localBpm, setLocalBpm] = useState(String(bpm))
  const [isBpmFocused, setIsBpmFocused] = useState(false)
  const bpmInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isBpmFocused) {
      setLocalBpm(String(bpm))
    }
  }, [bpm, isBpmFocused])

  const handleBpmChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/[^0-9]/g, '')
    setLocalBpm(value)
  }, [])

  const handleBpmBlur = useCallback(() => {
    setIsBpmFocused(false)
    const numBpm = parseInt(localBpm, 10)
    if (!isNaN(numBpm) && numBpm >= 20 && numBpm <= 300) {
      onBpmChange(numBpm)
    } else {
      setLocalBpm(String(bpm))
    }
  }, [localBpm, bpm, onBpmChange])

  const handleBpmKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      bpmInputRef.current?.blur()
    }
  }, [])

  return (
    <div style={styles.container}>
      <div style={styles.transportGroup}>
        <button onClick={onStop} style={{ ...styles.button, ...styles.stopButton }} title="Stop">
          <Square size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          onClick={isPlaying ? onPause : onPlay}
          style={{ ...styles.button, ...styles.playButton }}
          title={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause size={16} strokeWidth={2.25} aria-hidden="true" />
          ) : (
            <Play size={16} strokeWidth={2.25} aria-hidden="true" />
          )}
        </button>
      </div>

      <div style={styles.timeDisplay}>{formatTransportControlTime(currentTime)}</div>

      <div style={styles.bpmGroup}>
        <label style={styles.label}>BPM</label>
        <input
          ref={bpmInputRef}
          type="text"
          value={localBpm}
          onChange={handleBpmChange}
          onFocus={() => setIsBpmFocused(true)}
          onBlur={handleBpmBlur}
          onKeyDown={handleBpmKeyDown}
          style={styles.bpmInput}
          maxLength={3}
        />
      </div>

      <div style={styles.loopGroup}>
        <button
          onClick={onLoopToggle}
          style={{
            ...styles.button,
            ...styles.loopButton,
            ...(loopEnabled ? styles.loopButtonActive : {}),
          }}
          title="Loop"
        >
          <Repeat size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    padding: '8px 16px',
    background: '#1b1b32',
    borderBottom: '1px solid #3b3b4f',
    fontFamily: '"Fira Mono", monospace',
  },
  transportGroup: {
    display: 'flex',
    gap: '4px',
  },
  button: {
    width: '36px',
    height: '36px',
    border: '1px solid #3b3b4f',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '14px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.15s ease',
  },
  stopButton: {
    background: '#2a2a40',
    color: '#dfdfe2',
  },
  playButton: {
    background: '#f1be32',
    color: '#0a0a23',
    borderColor: '#f1be32',
    fontWeight: 600,
  },
  timeDisplay: {
    fontSize: '18px',
    color: '#acd157',
    minWidth: '100px',
    textAlign: 'center',
    fontFamily: '"Fira Mono", monospace',
  },
  bpmGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  label: {
    fontSize: '12px',
    color: '#858591',
  },
  bpmInput: {
    width: '48px',
    padding: '4px 8px',
    background: '#2a2a40',
    border: '1px solid #3b3b4f',
    borderRadius: '3px',
    color: '#dfdfe2',
    fontSize: '14px',
    fontFamily: '"Fira Mono", monospace',
    textAlign: 'center',
  },
  loopGroup: {
    marginLeft: 'auto',
  },
  loopButton: {
    background: '#2a2a40',
    color: '#858591',
  },
  loopButtonActive: {
    background: '#99c9ff',
    color: '#0a0a23',
    borderColor: '#99c9ff',
  },
}

export default TransportControls
