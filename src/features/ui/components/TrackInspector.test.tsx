import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TrackInspector from './TrackInspector'

describe('TrackInspector', () => {
  it('shows and updates MIDI instrument settings', () => {
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector
        track={{
          id: 'track-1',
          name: 'Track 1',
          devices: [],
          instrument: { waveform: 'square', volume: 0.5 },
        }}
        onInstrumentChange={onInstrumentChange}
      />
    )

    expect(screen.getByLabelText('MIDI instrument settings')).toBeInTheDocument()
    expect(screen.getByDisplayValue('square')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()

    fireEvent.change(screen.getByDisplayValue('square'), { target: { value: 'sawtooth' } })
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.25' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ waveform: 'sawtooth' })
    expect(onInstrumentChange).toHaveBeenCalledWith({ volume: 0.25 })
  })
})
