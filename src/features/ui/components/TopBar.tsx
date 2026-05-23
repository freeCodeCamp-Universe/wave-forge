import { TransportBar } from './TransportBar'
import { formatTransportTime } from './timeFormat'
import type { CountInMode } from '../../audio/metronome'
import type { MidiAccessStatus, MidiDevice } from '../../audio/midi'

export interface TopBarProps {
  isPlaying: boolean
  isRecording: boolean
  recordingState?:
    | 'idle'
    | 'requesting-permission'
    | 'countdown'
    | 'recording'
    | 'stopping'
    | 'error'
  countdownValue?: number | null
  recordingDestinationLabel?: string
  currentTime: number
  availableMidiInputs?: MidiDevice[]
  selectedMidiInputId?: string | null
  midiConnectionStatus?: MidiAccessStatus
  midiMessage?: string | null
  timeSignature: [number, number]
  metronomeEnabled: boolean
  loopEnabled: boolean
  countInMode: CountInMode
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onRewind: () => void
  onRecord: () => void
  onBpmChange: (bpm: number) => void
  onTimeSignatureChange: (timeSignature: [number, number]) => void
  onMetronomeToggle: () => void
  onLoopToggle: () => void
  onCountInModeChange: (mode: CountInMode) => void
  onMidiInputSelect?: (inputId: string | null) => void
}

export const TopBar = (props: TopBarProps & { bpm: number }) => {
  const {
    isPlaying,
    isRecording,
    recordingState,
    countdownValue,
    recordingDestinationLabel,
    currentTime,
    availableMidiInputs,
    selectedMidiInputId,
    midiConnectionStatus,
    midiMessage,
    timeSignature,
    metronomeEnabled,
    loopEnabled,
    countInMode,
    onPlay,
    onPause,
    onStop,
    onRewind,
    onRecord,
    onBpmChange,
    onTimeSignatureChange,
    onMetronomeToggle,
    onLoopToggle,
    onCountInModeChange,
    onMidiInputSelect,
    bpm,
  } = props
  return (
    <div className="daw-toolbar">
      <TransportBar
        isPlaying={isPlaying}
        isRecording={isRecording}
        recordingState={recordingState}
        countdownValue={countdownValue}
        bpm={bpm}
        currentTimeLabel={formatTransportTime(currentTime)}
        availableMidiInputs={availableMidiInputs}
        selectedMidiInputId={selectedMidiInputId}
        midiConnectionStatus={midiConnectionStatus}
        midiMessage={midiMessage}
        timeSignature={timeSignature}
        metronomeEnabled={metronomeEnabled}
        loopEnabled={loopEnabled}
        countInMode={countInMode}
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onRewind={onRewind}
        onRecord={onRecord}
        onBpmChange={onBpmChange}
        onTimeSignatureChange={onTimeSignatureChange}
        onMetronomeToggle={onMetronomeToggle}
        onLoopToggle={onLoopToggle}
        onCountInModeChange={onCountInModeChange}
        onMidiInputSelect={onMidiInputSelect}
      />
      {recordingDestinationLabel && (
        <div
          className={`recording-destination${recordingDestinationLabel.startsWith('No track armed') ? ' recording-destination--empty' : ''}`}
          role="status"
          aria-live="polite"
        >
          {recordingDestinationLabel}
        </div>
      )}
    </div>
  )
}
