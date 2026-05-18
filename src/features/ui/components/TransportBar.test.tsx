import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TransportBar, type TransportBarProps } from './TransportBar'

const renderTransportBar = (props: Partial<TransportBarProps> = {}) => {
  const defaultProps: TransportBarProps = {
    isPlaying: false,
    bpm: 120,
    currentTimeLabel: '001:01:00',
    onPause: vi.fn(),
    onPlay: vi.fn(),
    onStop: vi.fn(),
    onBpmChange: vi.fn(),
  }

  return render(<TransportBar {...defaultProps} {...props} />)
}

describe('TransportBar MIDI selector', () => {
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
