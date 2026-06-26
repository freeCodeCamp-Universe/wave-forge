import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Clip } from '../../timeline/types'
import { ClipInspector, getClipEditorDestination } from './ClipInspector'

const midiClip: Clip = {
  id: 'clip-midi',
  name: 'MIDI Clip',
  type: 'midi',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 2, beats: 0, sixteenths: 0 },
  color: '#dbb8ff',
  notes: [
    { id: 'note-1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 0.8 },
    { id: 'note-2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 0.7 },
  ],
}

const audioClip: Clip = {
  id: 'clip-audio',
  name: 'Audio Clip',
  type: 'audio',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 1, beats: 2, sixteenths: 0 },
  color: '#ffadad',
  audioAssetId: 'asset-1',
  waveformData: [0, 0.5, -0.4],
  clipGain: 1,
  fadeInBeats: 0.5,
  fadeOutBeats: 0.25,
  fadeInCurve: 'linear',
  fadeOutCurve: 'equal-power',
}

describe('ClipInspector', () => {
  it('shows MIDI clip details and opens melodic MIDI clips in the piano roll', () => {
    const onOpenEditor = vi.fn()

    render(
      <ClipInspector
        clip={midiClip}
        track={{
          id: 'track-1',
          name: 'MIDI Track 1',
          instrument: { kind: 'simple-synth' },
        }}
        onOpenEditor={onOpenEditor}
      />
    )

    expect(screen.getByLabelText('Clip details')).toBeInTheDocument()
    expect(screen.getByDisplayValue('MIDI Clip')).toBeInTheDocument()
    expect(screen.getByText('MIDI')).toBeInTheDocument()
    expect(screen.getByText('MIDI Track 1')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open in Piano Roll' }))

    expect(onOpenEditor).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'piano', label: 'Open in Piano Roll' })
    )
  })

  it('opens Drum Kit track clips in the drum editor', () => {
    const onOpenEditor = vi.fn()

    render(
      <ClipInspector
        clip={midiClip}
        track={{
          id: 'track-drums',
          name: 'Drum Track 1',
          instrument: { kind: 'drumKit' },
        }}
        onOpenEditor={onOpenEditor}
      />
    )

    expect(screen.getByText('Drum Track 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open in Piano Roll' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open in Drum Editor' }))

    expect(onOpenEditor).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'drum', label: 'Open in Drum Editor' })
    )
  })

  it('keeps editor launch labels paired with their destinations', () => {
    expect(
      getClipEditorDestination({
        id: 'track-1',
        name: 'MIDI Track 1',
        instrument: { kind: 'simple-synth' },
      })
    ).toEqual({ id: 'piano', label: 'Open in Piano Roll' })

    expect(
      getClipEditorDestination({
        id: 'track-drums',
        name: 'Drum Track 1',
        instrument: { kind: 'drumKit' },
      })
    ).toEqual({ id: 'drum', label: 'Open in Drum Editor' })
  })

  it('shows audio waveform and asset status', () => {
    render(<ClipInspector clip={audioClip} track={{ id: 'track-1', name: 'Track 1' }} />)

    expect(screen.getByText('Audio')).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })

  it('reports missing audio assets clearly', () => {
    render(
      <ClipInspector
        clip={{ ...audioClip, audioAssetId: 'asset-1', audioMissing: true, waveformData: [] }}
        track={{ id: 'track-1', name: 'Track 1' }}
      />
    )

    expect(screen.getAllByText('Missing')).toHaveLength(2)
  })

  it('emits metadata edits', () => {
    const onClipChange = vi.fn()

    render(
      <ClipInspector
        clip={audioClip}
        track={{ id: 'track-1', name: 'Track 1' }}
        onClipChange={onClipChange}
      />
    )

    fireEvent.change(screen.getByDisplayValue('Audio Clip'), { target: { value: 'Lead Vocal' } })
    fireEvent.change(screen.getAllByLabelText('Bar')[0], { target: { value: '3' } })

    expect(onClipChange).toHaveBeenCalledWith({ name: 'Lead Vocal' })
    expect(onClipChange).toHaveBeenCalledWith({
      startTime: { bars: 3, beats: 0, sixteenths: 0 },
    })
    expect(screen.queryByLabelText('Color')).not.toBeInTheDocument()
  })

  it('shows and edits clip loop settings', () => {
    const onClipChange = vi.fn()

    render(
      <ClipInspector
        clip={{
          ...midiClip,
          isLooped: true,
          loopSourceDuration: { bars: 0, beats: 2, sixteenths: 0 },
        }}
        track={{ id: 'track-1', name: 'MIDI Track 1' }}
        onClipChange={onClipChange}
      />
    )

    expect(screen.getByLabelText('Clip loop settings')).toBeInTheDocument()
    expect(screen.getAllByText('Source Length').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Loop Length').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Loop')).toBeChecked()

    fireEvent.click(screen.getByLabelText('Loop'))

    expect(onClipChange).toHaveBeenCalledWith({
      isLooped: false,
      loopSourceDuration: undefined,
      loopEndTime: undefined,
    })
  })

  it('emits audio fade, curve, and gain edits from the inspector', () => {
    const onClipChange = vi.fn()

    render(
      <ClipInspector
        clip={audioClip}
        track={{ id: 'track-1', name: 'Track 1' }}
        onClipChange={onClipChange}
      />
    )

    fireEvent.change(screen.getByLabelText('Clip Gain'), { target: { value: '1.5' } })
    fireEvent.change(screen.getByLabelText('Fade In duration'), { target: { value: '1.25' } })
    fireEvent.change(screen.getByLabelText('Fade Out duration'), { target: { value: '0.75' } })
    fireEvent.change(screen.getByLabelText('Fade In curve type'), { target: { value: 'slow' } })
    fireEvent.change(screen.getByLabelText('Fade Out curve type'), { target: { value: 'fast' } })

    expect(onClipChange).toHaveBeenCalledWith({ clipGain: 1.5 })
    expect(onClipChange).toHaveBeenCalledWith({ fadeInBeats: 1.25 })
    expect(onClipChange).toHaveBeenCalledWith({ fadeOutBeats: 0.75 })
    expect(onClipChange).toHaveBeenCalledWith({ fadeInCurve: 'slow' })
    expect(onClipChange).toHaveBeenCalledWith({ fadeOutCurve: 'fast' })
  })

  it('wraps clip gain pointer drags in a continuous change lifecycle', () => {
    const onContinuousChangeStart = vi.fn()
    const onContinuousChangeEnd = vi.fn()

    render(
      <ClipInspector
        clip={audioClip}
        track={{ id: 'track-1', name: 'Track 1' }}
        onContinuousChangeStart={onContinuousChangeStart}
        onContinuousChangeEnd={onContinuousChangeEnd}
      />
    )

    const gain = screen.getByLabelText('Clip Gain')
    fireEvent.pointerDown(gain)
    fireEvent.pointerUp(gain)

    expect(onContinuousChangeStart).toHaveBeenCalledTimes(1)
    expect(onContinuousChangeEnd).toHaveBeenCalledTimes(1)
  })
})
