import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TrackInspector from './TrackInspector'
import { createMixerInsertSlot, createMixerSend } from '../../mixer/types'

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
  it('keeps track name editing prominent and preserves Enter, Escape, and blur behavior', () => {
    const onTrackNameChange = vi.fn()
    const { rerender } = render(
      <TrackInspector track={createInspectorTrack()} onTrackNameChange={onTrackNameChange} />
    )

    const nameInput = screen.getByLabelText('Track name')
    expect(nameInput).toHaveValue('Track 1')

    nameInput.focus()
    fireEvent.change(nameInput, { target: { value: 'Lead Synth' } })
    fireEvent.keyDown(nameInput, { key: 'Enter' })

    expect(onTrackNameChange).toHaveBeenCalledWith('Lead Synth')

    rerender(
      <TrackInspector
        track={{ ...createInspectorTrack(), name: 'Lead Synth' }}
        onTrackNameChange={onTrackNameChange}
      />
    )

    const renamedInput = screen.getByLabelText('Track name')
    renamedInput.focus()
    fireEvent.change(renamedInput, { target: { value: 'Scratch Name' } })
    fireEvent.keyDown(renamedInput, { key: 'Escape' })

    expect(screen.getByLabelText('Track name')).toHaveValue('Lead Synth')
    expect(onTrackNameChange).not.toHaveBeenCalledWith('Scratch Name')

    fireEvent.change(screen.getByLabelText('Track name'), { target: { value: '   ' } })
    fireEvent.blur(screen.getByLabelText('Track name'))

    expect(screen.getByLabelText('Track name')).toHaveValue('Lead Synth')
    expect(onTrackNameChange).toHaveBeenLastCalledWith('Lead Synth')
  })

  it('shows and updates MIDI instrument settings', () => {
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector track={createInspectorTrack()} onInstrumentChange={onInstrumentChange} />
    )

    const instrumentTypeSelect = screen.getByLabelText('Instrument Type')

    expect(instrumentTypeSelect).toHaveDisplayValue('Simple Synth')
    expect(screen.getByLabelText('MIDI instrument settings')).toBeInTheDocument()
    expect(screen.getByDisplayValue('square')).toBeInTheDocument()
    expect(screen.getByText('50%')).toBeInTheDocument()

    fireEvent.change(instrumentTypeSelect, { target: { value: 'sampler' } })
    fireEvent.change(screen.getByDisplayValue('square'), { target: { value: 'sawtooth' } })
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.25' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ kind: 'sampler' })
    expect(onInstrumentChange).toHaveBeenCalledWith({ waveform: 'sawtooth' })
    expect(onInstrumentChange).toHaveBeenCalledWith({ volume: 0.25 })
  })

  it('allows selecting Drum Kit as a MIDI track instrument', () => {
    const onInstrumentChange = vi.fn()

    render(
      <TrackInspector track={createInspectorTrack()} onInstrumentChange={onInstrumentChange} />
    )

    fireEvent.change(screen.getByLabelText('Instrument Type'), { target: { value: 'drumKit' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ kind: 'drumKit' })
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

    fireEvent.click(screen.getByRole('button', { name: 'EQ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand EQ device' }))
    fireEvent.change(screen.getByLabelText('EQ low gain'), { target: { value: '-3' } })
    expect(onEqLowChange).toHaveBeenCalledWith(-3)

    fireEvent.click(screen.getByRole('button', { name: 'Device Chain' }))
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

  it('edits compressor and filter insert device controls', () => {
    const onDeviceParamChange = vi.fn()
    const onAddDevice = vi.fn()
    const track = {
      ...createInspectorTrack(),
      inserts: [
        {
          ...createMixerInsertSlot('track-1-insert-1', 'compressor'),
          params: { threshold: -24, ratio: 4, attack: 0.003, release: 0.25 },
        },
        {
          ...createMixerInsertSlot('track-1-insert-2', 'filter'),
          params: { filterType: 'lowpass' as const, cutoff: 1200, resonance: 1 },
        },
        createMixerInsertSlot('track-1-insert-3'),
      ],
    }

    render(
      <TrackInspector
        track={track}
        onAddDevice={onAddDevice}
        onDeviceParamChange={onDeviceParamChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Device Chain' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand Compressor device' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand Filter device' }))

    fireEvent.change(screen.getByLabelText('Compressor threshold'), {
      target: { value: '-18' },
    })
    fireEvent.change(screen.getByLabelText('Compressor ratio'), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText('Compressor attack'), { target: { value: '0.02' } })
    fireEvent.change(screen.getByLabelText('Compressor release'), { target: { value: '0.6' } })
    fireEvent.change(screen.getByLabelText('Filter type'), { target: { value: 'bandpass' } })
    fireEvent.change(screen.getByLabelText('Filter cutoff'), { target: { value: '2400' } })
    fireEvent.change(screen.getByLabelText('Filter resonance'), { target: { value: '5' } })

    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-1', { threshold: -18 })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-1', { ratio: 8 })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-1', { attack: 0.02 })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-1', { release: 0.6 })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-2', {
      filterType: 'bandpass',
    })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-2', { cutoff: 2400 })
    expect(onDeviceParamChange).toHaveBeenCalledWith('track-1-insert-2', { resonance: 5 })
    expect(onAddDevice).not.toHaveBeenCalled()
  })

  it('offers compressor and filter as addable insert devices', () => {
    render(<TrackInspector track={createInspectorTrack()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Device Chain' }))

    const options = Array.from(screen.getByLabelText('Add device').querySelectorAll('option')).map(
      (option) => option.textContent
    )

    expect(options).toEqual(expect.arrayContaining(['Compressor', 'Filter']))
  })

  it('keeps device chain and add device reachable after opening the collapsed section', () => {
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
      />
    )

    expect(screen.getByLabelText('Sampler attack')).toBeInTheDocument()
    const deviceChainSection = screen.getByRole('button', { name: 'Device Chain' })
    expect(deviceChainSection).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(deviceChainSection)

    expect(deviceChainSection).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Add device')).toBeInTheDocument()
  })

  it('opens track naming and instrument sampler settings by default', () => {
    render(<TrackInspector track={createInspectorTrack()} />)

    expect(screen.getByRole('button', { name: 'Track Settings' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Instrument / Sampler' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByRole('button', { name: 'EQ' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Device Chain' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(screen.getByRole('button', { name: 'Sends / Routing' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it('collapses and expands inspector sections without removing section controls', () => {
    const { container } = render(<TrackInspector track={createInspectorTrack()} />)

    const instrumentSection = screen.getByRole('button', { name: 'Instrument / Sampler' })
    expect(instrumentSection).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByDisplayValue('Simple Synth')).toBeInTheDocument()

    fireEvent.click(instrumentSection)

    expect(instrumentSection).toHaveAttribute('aria-expanded', 'false')
    expect(container.querySelector('select.instrument-control__select')).toBeInTheDocument()

    fireEvent.click(instrumentSection)

    expect(instrumentSection).toHaveAttribute('aria-expanded', 'true')
  })

  it('uses a scrollable inspector body for overflowing controls', () => {
    render(<TrackInspector track={createInspectorTrack()} />)

    expect(screen.getByTestId('track-inspector-body')).toHaveClass('track-inspector__body')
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

    fireEvent.click(screen.getByRole('button', { name: 'Device Chain' }))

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

    fireEvent.click(screen.getByRole('button', { name: 'Device Chain' }))

    const options = screen
      .getAllByRole('option')
      .map((option) => option.textContent)
      .filter(Boolean)

    expect(options).toContain('Reverb')
    expect(options).not.toContain('Gain')
    expect(options).not.toContain('Delay')
  })

  it('displays and edits sends and output routing', () => {
    const onCreateSend = vi.fn()
    const onRemoveSend = vi.fn()
    const onSendDestinationChange = vi.fn()
    const onSendLevelChange = vi.fn()
    const onSendModeChange = vi.fn()
    const onOutputChange = vi.fn()

    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          sends: [
            {
              ...createMixerSend('send-1', 'aux-reverb'),
              destinationName: 'Reverb',
              destinationColor: '#dbb8ff',
              level: 0.35,
            },
          ],
          outputChannelId: 'master',
          outputDestinations: [
            { id: 'master', name: 'Master', disabled: false },
            { id: 'aux-reverb', name: 'Reverb', disabled: false, color: '#dbb8ff' },
            { id: 'aux-delay', name: 'Delay', disabled: false, color: '#99c9ff' },
          ],
          availableSendDestinations: [{ id: 'aux-delay', name: 'Delay', color: '#99c9ff' }],
        }}
        onCreateSend={onCreateSend}
        onRemoveSend={onRemoveSend}
        onSendDestinationChange={onSendDestinationChange}
        onSendLevelChange={onSendLevelChange}
        onSendModeChange={onSendModeChange}
        onOutputChange={onOutputChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sends / Routing' }))

    const routingGraph = screen.getByLabelText('Routing graph')
    const trackSends = screen.getByLabelText('Track sends')
    const sendDestinationLabel = trackSends.querySelector('.routing-send__graph strong')
    expect(routingGraph).toHaveTextContent('Track 1->Master')
    expect(trackSends).toHaveTextContent('Track 1->Reverb')
    expect(sendDestinationLabel?.closest('.routing-send')).toHaveStyle({
      '--bus-color': '#dbb8ff',
    })
    expect(sendDestinationLabel).toHaveStyle({ color: '#dbb8ff' })

    fireEvent.change(screen.getByLabelText('Track 1 output routing'), {
      target: { value: 'aux-reverb' },
    })
    fireEvent.change(screen.getByLabelText('Send 1 target'), { target: { value: 'aux-delay' } })
    fireEvent.change(screen.getByLabelText('Send 1 level'), { target: { value: '0.7' } })
    fireEvent.change(screen.getByLabelText('Send 1 mode'), { target: { value: 'pre' } })
    fireEvent.change(screen.getByLabelText('Create send'), { target: { value: 'aux-delay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete send to Reverb' }))

    expect(onOutputChange).toHaveBeenCalledWith('aux-reverb')
    expect(onSendDestinationChange).toHaveBeenCalledWith('send-1', 'aux-delay')
    expect(onSendLevelChange).toHaveBeenCalledWith('send-1', 0.7)
    expect(onSendModeChange).toHaveBeenCalledWith('send-1', 'pre')
    expect(onCreateSend).toHaveBeenCalledWith('aux-delay')
    expect(onRemoveSend).toHaveBeenCalledWith('send-1')
  })

  it('shows the visual output routing chain through buses', () => {
    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          outputChannelId: 'aux-drum',
          outputDestinations: [
            { id: 'master', name: 'Master', disabled: false },
            { id: 'aux-drum', name: 'Drum Bus', disabled: false, color: '#f1be32' },
          ],
          outputRoutingChain: [
            { id: 'track-1', name: 'Track 1' },
            { id: 'aux-drum', name: 'Drum Bus', color: '#f1be32' },
            { id: 'master', name: 'Master' },
          ],
        }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sends / Routing' }))

    const routingGraph = screen.getByLabelText('Routing graph')

    expect(routingGraph).toHaveTextContent('Track 1->Drum Bus->Master')
    expect(within(routingGraph).getByText('Drum Bus')).toHaveStyle({ color: '#f1be32' })
  })
})
