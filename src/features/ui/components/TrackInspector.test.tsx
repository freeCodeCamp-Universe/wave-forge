import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TrackInspector from './TrackInspector'
import { createMixerInsertSlot, createMixerSend } from '../../mixer/types'

const createInspectorTrack = () => ({
  id: 'track-1',
  name: 'Track 1',
  type: 'midi' as const,
  color: '#99c9ff',
  volume: 0.8,
  pan: 0,
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  inserts: [createMixerInsertSlot('track-1-insert-1')],
  instrument: { waveform: 'square' as const, volume: 0.5 },
})

describe('TrackInspector', () => {
  it('shows an editable overview of core track settings', () => {
    const onTrackNameChange = vi.fn()
    const onInstrumentChange = vi.fn()
    const onVolumeChange = vi.fn()
    const onPanChange = vi.fn()
    const onOutputChange = vi.fn()

    render(
      <TrackInspector
        track={{
          ...createInspectorTrack(),
          outputChannelId: 'master',
          outputDestinations: [
            { id: 'master', name: 'Master', disabled: false },
            { id: 'aux-reverb', name: 'Reverb', disabled: false },
          ],
        }}
        onTrackNameChange={onTrackNameChange}
        onInstrumentChange={onInstrumentChange}
        onVolumeChange={onVolumeChange}
        onPanChange={onPanChange}
        onOutputChange={onOutputChange}
      />
    )

    expect(screen.getByRole('region', { name: 'Track overview' })).toBeInTheDocument()
    expect(document.querySelector('.track-inspector__type')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Track name')).toHaveValue('Track 1')
    expect(
      screen.getByText('Track Type').closest('.track-inspector-overview__field')
    ).toHaveTextContent('MIDI')
    expect(screen.getByLabelText('Overview instrument')).toHaveDisplayValue('Simple Synth')
    expect(screen.queryByLabelText('Track color')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Track volume')).toHaveValue('0.8')
    expect(screen.getByLabelText('Track pan')).toHaveValue('0')
    expect(screen.getByLabelText('Overview output destination')).toHaveDisplayValue('Master')

    fireEvent.change(screen.getByLabelText('Track name'), {
      target: { value: 'Lead Synth' },
    })
    fireEvent.blur(screen.getByLabelText('Track name'))
    fireEvent.change(screen.getByLabelText('Overview instrument'), { target: { value: 'drumKit' } })
    fireEvent.change(screen.getByLabelText('Track volume'), { target: { value: '0.5' } })
    fireEvent.change(screen.getByLabelText('Track pan'), { target: { value: '-0.25' } })
    fireEvent.change(screen.getByLabelText('Overview output destination'), {
      target: { value: 'aux-reverb' },
    })

    expect(onTrackNameChange).toHaveBeenCalledWith('Lead Synth')
    expect(onInstrumentChange).toHaveBeenCalledWith({ kind: 'drumKit' })
    expect(onVolumeChange).toHaveBeenCalledWith(0.5)
    expect(onPanChange).toHaveBeenCalledWith(-0.25)
    expect(onOutputChange).toHaveBeenCalledWith('aux-reverb')
  })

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
    fireEvent.change(screen.getByLabelText('Instrument volume'), { target: { value: '0.25' } })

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

    expect(screen.getByLabelText('Sample waveform preview')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Sample' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Sampler attack')).not.toBeVisible()

    fireEvent.change(screen.getByLabelText('Sampler root note'), { target: { value: '64' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import Sample' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(screen.getByText('Snare.wav')).toBeInTheDocument()
    expect(screen.getByLabelText('Sample waveform preview')).toBeInTheDocument()
    expect(onInstrumentChange).toHaveBeenCalledWith({ rootPitch: 64 })
    expect(onImportSample).toHaveBeenCalledTimes(1)
    expect(onPreviewSample).toHaveBeenCalledTimes(1)
  })

  it('edits sampler envelope and trim settings from tabs', () => {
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

    fireEvent.click(screen.getByRole('tab', { name: 'Envelope' }))
    expect(screen.getByRole('tab', { name: 'Envelope' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByLabelText('Sampler attack'), { target: { value: '0.12' } })
    fireEvent.change(screen.getByLabelText('Sampler decay'), { target: { value: '0.2' } })
    fireEvent.change(screen.getByLabelText('Sampler sustain'), { target: { value: '0.55' } })
    fireEvent.change(screen.getByLabelText('Sampler release'), { target: { value: '0.6' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Trim' }))
    expect(screen.getByRole('tab', { name: 'Trim' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByLabelText('Sample start offset'), { target: { value: '0.25' } })
    fireEvent.change(screen.getByLabelText('Sample end offset'), { target: { value: '2.5' } })

    expect(onInstrumentChange).toHaveBeenCalledWith({ attackSeconds: 0.12 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ decaySeconds: 0.2 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ sustainLevel: 0.55 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ releaseSeconds: 0.6 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ trimStartSeconds: 0.25 })
    expect(onInstrumentChange).toHaveBeenCalledWith({ trimEndSeconds: 2.5 })
  })

  it('opens EQ controls directly and edits insert devices from the device chain', () => {
    const onEqLowChange = vi.fn()
    const onEqMidChange = vi.fn()
    const onEqHighChange = vi.fn()
    const onContinuousChangeStart = vi.fn()
    const onContinuousChangeEnd = vi.fn()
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
        onEqMidChange={onEqMidChange}
        onEqHighChange={onEqHighChange}
        onContinuousChangeStart={onContinuousChangeStart}
        onContinuousChangeEnd={onContinuousChangeEnd}
        onAddDevice={onAddDevice}
        onToggleDevice={onToggleDevice}
        onRemoveDevice={onRemoveDevice}
        onDeviceParamChange={onDeviceParamChange}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'EQ' }))
    expect(screen.queryByRole('button', { name: 'Expand EQ device' })).not.toBeInTheDocument()
    expect(screen.getByText('Three-band EQ')).toBeInTheDocument()
    expect(screen.queryByLabelText('EQ values')).not.toBeInTheDocument()
    expect(screen.getByLabelText('EQ low gain')).toBeInTheDocument()
    expect(screen.getByLabelText('EQ mid gain')).toBeInTheDocument()
    expect(screen.getByLabelText('EQ high gain')).toBeInTheDocument()
    expect(screen.getAllByText('0 dB')).toHaveLength(3)

    const lowEq = screen.getByLabelText('EQ low gain')
    fireEvent.pointerDown(lowEq)
    fireEvent.change(lowEq, { target: { value: '-3' } })
    fireEvent.pointerUp(lowEq)
    fireEvent.change(screen.getByLabelText('EQ mid gain'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('EQ high gain'), { target: { value: '5' } })

    expect(onEqLowChange).toHaveBeenCalledWith(-3)
    expect(onEqMidChange).toHaveBeenCalledWith(2)
    expect(onEqHighChange).toHaveBeenCalledWith(5)
    expect(onContinuousChangeStart).toHaveBeenCalledTimes(1)
    expect(onContinuousChangeEnd).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Expand Delay device' }))
    fireEvent.change(screen.getByLabelText('Delay time'), { target: { value: '0.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Bypass Delay' }))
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

    const addDeviceSelect = screen.getByLabelText('Add device')
    const options = Array.from(addDeviceSelect.querySelectorAll('option')).map(
      (option) => option.textContent
    )

    expect(addDeviceSelect).toHaveClass('device-chain__add-select')
    expect(screen.queryByText('Add Device')).not.toBeInTheDocument()
    expect(options).toContain('Add device…')
    expect(options).toEqual(expect.arrayContaining(['Compressor', 'Filter']))
  })

  it('keeps device chain directly below overview with add device visible', () => {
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

    expect(screen.queryByLabelText('Sample waveform preview')).not.toBeInTheDocument()
    expect(screen.queryByText('No waveform')).not.toBeInTheDocument()
    expect(screen.queryByText('No sample')).not.toBeInTheDocument()
    expect(document.querySelector('.instrument-control__sample-status')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Sample' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Sample' }).parentElement).toHaveClass(
      'instrument-control__button-group'
    )
    expect(screen.getByLabelText('Sampler root note')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Device Chain' })).not.toBeInTheDocument()
    expect(screen.getByText('Device Chain')).toBeInTheDocument()
    expect(screen.getByLabelText('Add device')).toBeInTheDocument()

    const sectionOrder = Array.from(
      screen.getByTestId('track-inspector-body').querySelectorAll('.inspector-section')
    ).map((section) => section.textContent)
    expect(sectionOrder[0]).toContain('Overview')
    expect(sectionOrder[1]).toContain('Device Chain')
  })

  it('keeps common sections visible while technical sections stay collapsed', () => {
    render(<TrackInspector track={createInspectorTrack()} />)

    expect(screen.getByRole('region', { name: 'Track overview' })).toBeInTheDocument()
    expect(screen.getByText('Instrument / Sampler')).toBeInTheDocument()
    expect(screen.getByLabelText('Instrument Type')).toHaveDisplayValue('Simple Synth')
    expect(screen.queryByRole('button', { name: 'Device Chain' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Add device')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'EQ' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Sends / Routing' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it('keeps instrument controls always visible and leaves technical controls collapsible', () => {
    render(<TrackInspector track={createInspectorTrack()} />)

    expect(screen.queryByRole('button', { name: 'Instrument / Sampler' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Instrument Type')).toHaveDisplayValue('Simple Synth')

    const eqSection = screen.getByRole('button', { name: 'EQ' })
    expect(eqSection).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(eqSection)

    expect(eqSection).toHaveAttribute('aria-expanded', 'true')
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

    expect(screen.getByLabelText('Add device')).toBeDisabled()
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

  it('filters inspector devices, parameters, routing destinations, and sends', () => {
    const track = {
      ...createInspectorTrack(),
      inserts: [
        {
          ...createMixerInsertSlot('track-1-insert-1', 'delay'),
          params: { delayTime: 0.25, feedback: 0.3, wet: 0.5 },
        },
        {
          ...createMixerInsertSlot('track-1-insert-2', 'compressor'),
          params: { threshold: -24, ratio: 4 },
        },
      ],
      sends: [
        {
          ...createMixerSend('send-1', 'aux-reverb'),
          destinationName: 'Reverb',
          destinationColor: '#dbb8ff',
          level: 0.35,
        },
      ],
      outputChannelId: 'aux-drum',
      outputDestinations: [
        { id: 'master', name: 'Master', disabled: false },
        { id: 'aux-drum', name: 'Drum Bus', disabled: false, color: '#f1be32' },
        { id: 'aux-reverb', name: 'Reverb', disabled: false, color: '#dbb8ff' },
      ],
      outputRoutingChain: [
        { id: 'track-1', name: 'Track 1' },
        { id: 'aux-drum', name: 'Drum Bus', color: '#f1be32' },
        { id: 'master', name: 'Master' },
      ],
    }

    render(<TrackInspector track={track} />)

    const searchInput = screen.getByLabelText('Search inspector')

    fireEvent.change(searchInput, { target: { value: 'delay' } })
    expect(screen.getByText('Delay')).toBeInTheDocument()
    expect(screen.queryByText('Compressor')).not.toBeInTheDocument()

    fireEvent.change(searchInput, { target: { value: 'feedback' } })
    expect(screen.getByLabelText('Delay feedback')).toBeInTheDocument()
    expect(screen.queryByLabelText('Delay time')).not.toBeInTheDocument()

    fireEvent.change(searchInput, { target: { value: 'drum bus' } })
    expect(screen.queryByRole('button', { name: 'Sends / Routing' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByLabelText('Routing graph')).toHaveTextContent('Drum Bus')
    expect(screen.getByLabelText('Routing graph')).not.toHaveTextContent('Master')

    fireEvent.change(searchInput, { target: { value: 'reverb' } })
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByLabelText('Track sends')).toHaveTextContent('Reverb')

    fireEvent.click(screen.getByRole('button', { name: 'Clear inspector search' }))
    expect(searchInput).toHaveValue('')
    expect(screen.getByText('Compressor')).toBeInTheDocument()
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

    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))

    const routingGraph = screen.getByLabelText('Routing graph')
    expect(routingGraph).toHaveTextContent('Track 1→Master')
    const trackSends = screen.getByLabelText('Track sends')
    const sendDestinationLabel = trackSends.querySelector('.routing-send__graph strong')
    expect(trackSends).toHaveTextContent('Track 1→Reverb')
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

    expect(screen.queryByRole('button', { name: 'Sends / Routing' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))

    const routingGraph = screen.getByLabelText('Routing graph')
    const drumBusChip = within(routingGraph).getByText('Drum Bus')

    expect(routingGraph).toHaveTextContent('Track 1→Drum Bus→Master')
    expect(drumBusChip).toHaveClass('routing-panel__chip')
    expect(drumBusChip).toHaveStyle({ '--route-color': '#f1be32' })
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })
})
