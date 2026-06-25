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
  midiCaptureBufferMinutes?: number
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
  onMidiCapture?: () => void
  onMidiCaptureBufferMinutesChange?: (minutes: number) => void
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
    midiCaptureBufferMinutes,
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
    onMidiCapture,
    onMidiCaptureBufferMinutesChange,
    bpm,
  } = props
  return (
    <div className="daw-toolbar" role="region" aria-label="Transport">
      <TransportBar
        isPlaying={isPlaying}
        isRecording={isRecording}
        recordingState={recordingState}
        countdownValue={countdownValue}
        recordingDestinationLabel={recordingDestinationLabel}
        bpm={bpm}
        currentTimeLabel={formatTransportTime(currentTime)}
        availableMidiInputs={availableMidiInputs}
        selectedMidiInputId={selectedMidiInputId}
        midiConnectionStatus={midiConnectionStatus}
        midiMessage={midiMessage}
        midiCaptureBufferMinutes={midiCaptureBufferMinutes}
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
        onMidiCapture={onMidiCapture}
        onMidiCaptureBufferMinutesChange={onMidiCaptureBufferMinutesChange}
      />
    </div>
  )
}
