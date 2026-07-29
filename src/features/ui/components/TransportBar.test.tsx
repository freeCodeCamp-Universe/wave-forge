import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

afterEach(() => {
  vi.restoreAllMocks()
})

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
    expect(screen.queryByText('Waiting for device')).not.toBeInTheDocument()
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

  it('runs MIDI capture from the transport MIDI row', () => {
    const onMidiCapture = vi.fn()
    renderTransportBar({ onMidiCapture })

    fireEvent.click(screen.getByRole('button', { name: 'Capture Last Performance' }))

    expect(onMidiCapture).toHaveBeenCalledTimes(1)
  })

  it('changes MIDI capture buffer length between 1 and 5 minutes', () => {
    const onMidiCaptureBufferMinutesChange = vi.fn()
    renderTransportBar({
      midiCaptureBufferMinutes: 3,
      onMidiCaptureBufferMinutesChange,
    })

    const bufferSelect = screen.getByLabelText('MIDI capture buffer length')
    expect(bufferSelect).toHaveDisplayValue('3 min')
    expect(screen.getByRole('option', { name: '1 min' })).toBeVisible()
    expect(screen.getByRole('option', { name: '5 min' })).toBeVisible()

    fireEvent.change(bufferSelect, { target: { value: '5' } })

    expect(onMidiCaptureBufferMinutesChange).toHaveBeenCalledWith(5)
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
  })
})

describe('TransportBar timing controls', () => {
  it('commits valid BPM edits on blur', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '128' },
    })
    fireEvent.blur(screen.getByLabelText('BPM'))

    expect(onBpmChange).toHaveBeenCalledWith(128)
  })

  it('commits fractional BPM edits with up to two decimal places', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '92.25' },
    })
    fireEvent.blur(screen.getByLabelText('BPM'))

    expect(onBpmChange).toHaveBeenCalledWith(92.25)
    expect(screen.getByLabelText('BPM')).toHaveValue('92.25')
  })

  it('trims BPM input beyond two decimal places', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '128.567' },
    })
    fireEvent.blur(screen.getByLabelText('BPM'))

    expect(onBpmChange).toHaveBeenCalledWith(128.56)
    expect(screen.getByLabelText('BPM')).toHaveValue('128.56')
  })

  it('shows inline validation for invalid BPM edits', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '12' },
    })
    fireEvent.blur(screen.getByLabelText('BPM'))

    expect(onBpmChange).not.toHaveBeenCalled()
    expect(screen.getByText('BPM must be between 20 and 300')).toBeVisible()
    expect(screen.getByLabelText('BPM')).toHaveValue('120')
  })

  it('cancels BPM edits with Escape', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '140' },
    })
    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 'Escape' })

    expect(onBpmChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText('BPM')).toHaveValue('120')
  })

  it('commits BPM edits with Enter', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '132' },
    })
    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 'Enter' })

    expect(onBpmChange).toHaveBeenCalledWith(132)
  })

  it('adjusts BPM with arrow keys and modifiers', () => {
    const onBpmChange = vi.fn()
    renderTransportBar({ onBpmChange })

    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 'ArrowUp' })
    expect(onBpmChange).toHaveBeenLastCalledWith(121)

    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 'ArrowDown', shiftKey: true })
    expect(onBpmChange).toHaveBeenLastCalledWith(111)

    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 'ArrowUp', altKey: true })
    expect(onBpmChange).toHaveBeenLastCalledWith(111.1)
  })

  it('calculates BPM from repeated tap tempo clicks', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 500
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 1000
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))

    expect(onBpmChange).toHaveBeenCalledWith(120)
    expect(screen.getByLabelText('BPM')).toHaveValue('120')
  })

  it('resets tap tempo history after a long gap', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 500
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 4001
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))

    expect(onBpmChange).not.toHaveBeenCalled()

    now = 4501
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 5001
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))

    expect(onBpmChange).toHaveBeenCalledWith(120)
  })

  it('clamps tap tempo BPM safely', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 50
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 100
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))

    expect(onBpmChange).toHaveBeenCalledWith(300)
    expect(screen.getByLabelText('BPM')).toHaveValue('300')
  })

  it('resets tap tempo history after manual BPM changes', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 500
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    fireEvent.change(screen.getByLabelText('BPM'), {
      target: { value: '128' },
    })
    fireEvent.blur(screen.getByLabelText('BPM'))
    now = 1000
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))

    expect(onBpmChange).toHaveBeenCalledTimes(1)
    expect(onBpmChange).toHaveBeenCalledWith(128)
  })

  it('uses T as a tap tempo shortcut outside editable fields', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))
    now = 500
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'T' }))
    now = 1000
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))

    expect(onBpmChange).toHaveBeenCalledWith(120)
  })

  it('ignores the T tap tempo shortcut while typing', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 500
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 1000
    fireEvent.keyDown(screen.getByLabelText('BPM'), { key: 't' })

    expect(onBpmChange).not.toHaveBeenCalled()
  })

  it('ignores the T tap tempo shortcut inside contenteditable elements', () => {
    const onBpmChange = vi.fn()
    let now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    renderTransportBar({ onBpmChange })

    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 500
    fireEvent.click(screen.getByRole('button', { name: 'Tap tempo' }))
    now = 1000

    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    document.body.append(editor)
    fireEvent.keyDown(editor, { key: 't' })
    editor.remove()

    expect(onBpmChange).not.toHaveBeenCalled()
  })

  it('commits valid time signature edits', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '6' },
    })
    fireEvent.blur(screen.getByLabelText('Time signature numerator'))

    expect(onTimeSignatureChange).toHaveBeenCalledWith([6, 4])
  })

  it('shows inline validation for invalid time signature numerator edits', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '33' },
    })
    fireEvent.blur(screen.getByLabelText('Time signature numerator'))

    expect(onTimeSignatureChange).not.toHaveBeenCalled()
    expect(screen.getByText('Time signature numerator must be between 1 and 32')).toBeVisible()
    expect(screen.getByLabelText('Time signature numerator')).toHaveValue(4)
  })

  it('cancels time signature numerator edits with Escape', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '7' },
    })
    fireEvent.keyDown(screen.getByLabelText('Time signature numerator'), { key: 'Escape' })

    expect(onTimeSignatureChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Time signature numerator')).toHaveValue(4)
  })

  it('commits time signature numerator edits with Enter', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '3' },
    })
    fireEvent.keyDown(screen.getByLabelText('Time signature numerator'), { key: 'Enter' })

    expect(onTimeSignatureChange).toHaveBeenCalledWith([3, 4])
  })

  it('commits denominator dropdown changes with the edited numerator', () => {
    const onTimeSignatureChange = vi.fn()
    renderTransportBar({ onTimeSignatureChange })

    fireEvent.change(screen.getByLabelText('Time signature numerator'), {
      target: { value: '6' },
    })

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
