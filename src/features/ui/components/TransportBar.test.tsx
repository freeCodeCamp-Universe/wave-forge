import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TransportBar, type TransportBarProps } from './TransportBar'

const renderTransportBar = (props: Partial<TransportBarProps> = {}) => {
  const defaultProps: TransportBarProps = {
    isPlaying: false,
    bpm: 120,
    timeSignature: [4, 4],
    metronomeEnabled: false,
    loopEnabled: false,
    countInMode: 'off',
    currentTimeLabel: '001:01:00',
    onPause: vi.fn(),
    onPlay: vi.fn(),
    onStop: vi.fn(),
    onBpmChange: vi.fn(),
    onTimeSignatureChange: vi.fn(),
    onMetronomeToggle: vi.fn(),
    onLoopToggle: vi.fn(),
    onCountInModeChange: vi.fn(),
  }

  return render(<TransportBar {...defaultProps} {...props} />)
}

describe('TransportBar MIDI selector', () => {
  it('splits playback controls and MIDI messaging into separate rows', () => {
    renderTransportBar({ recordingDestinationLabel: 'Recording to MIDI Track 1' })

    expect(screen.getByLabelText('Playback controls')).toContainElement(
      screen.getByRole('button', { name: 'Metronome' })
    )
    expect(screen.getByLabelText('MIDI input and track message')).toContainElement(
      screen.getByLabelText('MIDI')
    )
    expect(screen.getByLabelText('MIDI input and track message')).toHaveTextContent(
      'Recording to MIDI Track 1'
    )
  })

  it('shows a no-devices message while waiting for MIDI input', () => {
    renderTransportBar({
      availableMidiInputs: [],
      midiConnectionStatus: 'ready',
    })

    expect(screen.getByLabelText('MIDI')).toHaveDisplayValue('No MIDI inputs')
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for device')
  })

  it('shows connected and disconnected device names', () => {
    renderTransportBar({
      selectedMidiInputId: 'launchkey-mini',
      midiConnectionStatus: 'ready',
      availableMidiInputs: [
        {
          id: 'launchkey-mini',
          name: 'Launchkey Mini MK3',
          type: 'input',
          connectionState: 'connected',
        },
        {
          id: 'old-keyboard',
          name: 'Studio Keyboard',
          type: 'input',
          connectionState: 'disconnected',
        },
      ],
    })

    expect(screen.getByLabelText('MIDI')).toHaveDisplayValue('Launchkey Mini MK3')
    expect(screen.getByRole('option', { name: 'Studio Keyboard (Disconnected)' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('Connected')
  })

  it('selects the active MIDI input', () => {
    const onMidiInputSelect = vi.fn()
    renderTransportBar({
      onMidiInputSelect,
      selectedMidiInputId: null,
      midiConnectionStatus: 'ready',
      availableMidiInputs: [
        {
          id: 'launchkey-mini',
          name: 'Launchkey Mini MK3',
          type: 'input',
          connectionState: 'connected',
        },
      ],
    })

    fireEvent.change(screen.getByLabelText('MIDI'), {
      target: { value: 'launchkey-mini' },
    })

    expect(onMidiInputSelect).toHaveBeenCalledWith('launchkey-mini')
  })

  it('shows disconnected status for a selected disconnected input', () => {
    renderTransportBar({
      selectedMidiInputId: 'launchkey-mini',
      midiConnectionStatus: 'ready',
      availableMidiInputs: [
        {
          id: 'launchkey-mini',
          name: 'Launchkey Mini MK3',
          type: 'input',
          connectionState: 'disconnected',
        },
      ],
    })

    expect(screen.getByLabelText('MIDI')).toHaveDisplayValue('Launchkey Mini MK3 (Disconnected)')
    expect(screen.getByRole('status')).toHaveTextContent('Disconnected')
  })
})

describe('TransportBar time signature controls', () => {
  it('edits the time signature numerator and denominator', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '6' },
    })
    fireEvent.blur(screen.getByLabelText('Time signature numerator'))

    expect(onTimeSignatureChange).toHaveBeenCalledWith([6, 4])

    fireEvent.change(screen.getByLabelText('Time signature denominator'), {
      target: { value: '8' },
    })

    expect(onTimeSignatureChange).toHaveBeenLastCalledWith([6, 8])
  })
})

describe('TransportBar metronome controls', () => {
  it('toggles the metronome', () => {
    const onMetronomeToggle = vi.fn()
    renderTransportBar({ onMetronomeToggle })

    fireEvent.click(screen.getByRole('button', { name: 'Metronome' }))

    expect(onMetronomeToggle).toHaveBeenCalledTimes(1)
  })

  it('changes count-in mode', () => {
    const onCountInModeChange = vi.fn()
    renderTransportBar({ onCountInModeChange })

    fireEvent.change(screen.getByLabelText('Count-in'), {
      target: { value: '2-bars' },
    })

    expect(onCountInModeChange).toHaveBeenCalledWith('2-bars')
  })
})

describe('TransportBar loop controls', () => {
  it('toggles looping', () => {
    const onLoopToggle = vi.fn()
    renderTransportBar({ onLoopToggle })

    fireEvent.click(screen.getByRole('button', { name: 'Loop' }))

    expect(onLoopToggle).toHaveBeenCalledTimes(1)
  })
})
