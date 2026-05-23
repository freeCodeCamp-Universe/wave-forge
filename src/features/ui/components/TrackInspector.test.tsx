import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TrackInspector from './TrackInspector'
import { createMixerInsertSlot } from '../../mixer/types'

const createInspectorTrack = () => ({
  id: 'track-1',
  name: 'Track 1',
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  inserts: [createMixerInsertSlot('track-1-insert-1')],
  instrument: { waveform: 'square' as const, volume: 0.5 },
})

describe('TrackInspector', () => {
  it('shows and updates MIDI instrument settings', () => {
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector track={createInspectorTrack()} onInstrumentChange={onInstrumentChange} />
    )

    expect(screen.getByDisplayValue('SimpleSynth')).toBeInTheDocument()
    expect(screen.getByLabelText('MIDI instrument settings')).toBeInTheDocument()
    expect(screen.getByDisplayValue('square')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()

    fireEvent.change(screen.getByDisplayValue('SimpleSynth'), { target: { value: 'sampler' } })
    fireEvent.change(screen.getByDisplayValue('square'), { target: { value: 'sawtooth' } })
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.25' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ kind: 'sampler' })
    expect(onInstrumentChange).toHaveBeenCalledWith({ waveform: 'sawtooth' })
    expect(onInstrumentChange).toHaveBeenCalledWith({ volume: 0.25 })
  })

  it('imports samples for sampler instruments', () => {
    const onImportSample = vi.fn()
    const onPreviewSample = vi.fn()
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          instrument: {
            kind: 'sampler',
            waveform: 'triangle',
            volume: 0.7,
            rootPitch: 60,
            sampleName: 'Snare.wav',
            sampleBufferId: 'blob:sample-1',
            sampleWaveformData: [0, 0.7, -0.4, 0.2],
          },
        }}
        onImportSample={onImportSample}
        onPreviewSample={onPreviewSample}
        onInstrumentChange={onInstrumentChange}
      />
    )

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '64' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import Sample' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(screen.getByText('Snare.wav')).toBeInTheDocument()
    expect(screen.getByLabelText('Sample waveform preview')).toBeInTheDocument()
    expect(onInstrumentChange).toHaveBeenCalledWith({ rootPitch: 64 })
    expect(onImportSample).toHaveBeenCalledTimes(1)
    expect(onPreviewSample).toHaveBeenCalledTimes(1)
  })

  it('edits sampler envelope and trim settings', () => {
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          instrument: {
            kind: 'sampler',
            waveform: 'triangle',
            volume: 0.7,
            rootPitch: 60,
            sampleDuration: 4,
            trimEndSeconds: 4,
          },
        }}
        onInstrumentChange={onInstrumentChange}
      />
    )

    fireEvent.change(screen.getByLabelText('Sampler attack'), { target: { value: '0.12' } })
    fireEvent.change(screen.getByLabelText('Sampler decay'), { target: { value: '0.2' } })
    fireEvent.change(screen.getByLabelText('Sampler sustain'), { target: { value: '0.55' } })
    fireEvent.change(screen.getByLabelText('Sampler release'), { target: { value: '0.6' } })
    fireEvent.change(screen.getByLabelText('Sample start offset'), { target: { value: '0.25' } })
    fireEvent.change(screen.getByLabelText('Sample end offset'), { target: { value: '2.5' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ attackSeconds: 0.12 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ decaySeconds: 0.2 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ sustainLevel: 0.55 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ releaseSeconds: 0.6 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ trimStartSeconds: 0.25 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ trimEndSeconds: 2.5 })
  })

  it('edits EQ and insert devices from the device chain', () => {
    const onEqLowChange = vi.fn()
    const onAddDevice = vi.fn()
    const onToggleDevice = vi.fn()
    const onRemoveDevice = vi.fn()
    const onDeviceParamChange = vi.fn()
    const track = {
      ...createInspectorTrack(),
      inserts: [
        {
          ...createMixerInsertSlot('track-1-insert-1', 'delay'),
          params: { delayTime: 0.25, feedback: 0.3, wet: 0.5 },
        },
        createMixerInsertSlot('track-1-insert-2'),
      ],
    }

    render(
      <TrackInspector
        track={track}
        onEqLowChange={onEqLowChange}
        onAddDevice={onAddDevice}
        onToggleDevice={onToggleDevice}
        onRemoveDevice={onRemoveDevice}
        onDeviceParamChange={onDeviceParamChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand EQ device' }))
    fireEvent.change(screen.getByLabelText('EQ low gain'), { target: { value: '-3' } })
    expect(onEqLowChange).toHaveBeenCalledWith(-3)

    fireEvent.click(screen.getByRole('button', { name: 'Expand Delay device' }))
    fireEvent.change(screen.getByLabelText('Delay time'), { target: { value: '0.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Disable Delay' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Delay' }))
    fireEvent.change(screen.getByLabelText('Add device'), { target: { value: 'reverb' } })

    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-1', { delayTime: 0.5 })
    expect(onToggleDevice).toHaveBeenCalledWith('track-1-insert-1')
    expect(onRemoveDevice).toHaveBeenCalledWith('track-1-insert-1')
    expect(onAddDevice).toHaveBeenCalledWith('track-1-insert-2', 'reverb')
  })

  it('hides add device when no insert slots are available', () => {
    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          inserts: [
            createMixerInsertSlot('track-1-insert-1', 'gain'),
            createMixerInsertSlot('track-1-insert-2', 'delay'),
            createMixerInsertSlot('track-1-insert-3', 'reverb'),
          ],
        }}
      />
    )

    expect(screen.queryByLabelText('Add device')).not.toBeInTheDocument()
    expect(screen.queryByText('Device chain full')).not.toBeInTheDocument()
  })

  it('only offers devices that are not already in the chain', () => {
    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          inserts: [
            createMixerInsertSlot('track-1-insert-1', 'gain'),
            createMixerInsertSlot('track-1-insert-2', 'delay'),
            createMixerInsertSlot('track-1-insert-3'),
          ],
        }}
      />
    )

    const options = screen
      .getAllByRole('option')
      .map((option) => option.textContent)
      .filter(Boolean)

    expect(options).toContain('Reverb')
    expect(options).not.toContain('Gain')
    expect(options).not.toContain('Delay')
  })
})
