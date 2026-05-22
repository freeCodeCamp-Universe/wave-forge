import { TransportBar } from './TransportBar'
import { formatTransportTime } from './timeFormat'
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
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onRewind: () => void
  onRecord: () => void
  onBpmChange: (bpm: number) => void
  onTimeSignatureChange: (timeSignature: [number, number]) => void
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
    onPlay,
    onPause,
    onStop,
    onRewind,
    onRecord,
    onBpmChange,
    onTimeSignatureChange,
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
        onPlay={onPlay}
        onPause={onPause}
        onStop={onStop}
        onRewind={onRewind}
        onRecord={onRecord}
        onBpmChange={onBpmChange}
        onTimeSignatureChange={onTimeSignatureChange}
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
