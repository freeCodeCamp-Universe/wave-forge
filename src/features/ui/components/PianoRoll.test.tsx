import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PianoRoll from './PianoRoll'
import type { Clip } from '../../timeline/types'

const midiClip: Clip = {
  id: 'clip-midi',
  name: 'MIDI Clip',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 1, beats: 0, sixteenths: 0 },
  color: '#dbb8ff',
  type: 'midi',
  notes: [
    {
      id: 'note-1',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
      velocity: 0.8,
    },
  ],
}

const audioClip: Clip = {
  id: 'clip-audio',
  name: 'Audio Clip',
  startTime: { bars: 1, beats: 0, sixteenths: 0 },
  duration: { bars: 1, beats: 0, sixteenths: 0 },
  color: '#99c9ff',
  audioBufferId: 'audio-buffer',
}

describe('PianoRoll', () => {
  it('asks the user to select a MIDI clip when no clip is selected', () => {
    render(<PianoRoll selectedClip={null} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Select a MIDI clip to edit notes')).toBeInTheDocument()
  })

  it('treats selected clips without a MIDI type as audio clips', () => {
    render(<PianoRoll selectedClip={audioClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('Selected clip is an audio clip')).toBeInTheDocument()
  })

  it('renders the selected MIDI clip notes', () => {
    render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={vi.fn()} />)

    expect(screen.getByText('1 notes')).toBeInTheDocument()
    expect(screen.getByTitle('Double-click to delete')).toBeInTheDocument()
  })

  it('reports note changes through onUpdateMidiNotes', () => {
    const onUpdateMidiNotes = vi.fn()
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = vi.fn(
      () =>
        ({
          left: 0,
          top: 0,
          right: 1200,
          bottom: 480,
          width: 1200,
          height: 480,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    try {
      render(<PianoRoll selectedClip={midiClip} onUpdateMidiNotes={onUpdateMidiNotes} />)

      fireEvent.mouseDown(document.querySelector('.piano-roll__grid')!, {
        clientX: 70,
        clientY: 10,
      })

      expect(onUpdateMidiNotes).toHaveBeenCalledWith([
        ...midiClip.notes!,
        expect.objectContaining({
          pitch: 83,
          startBeat: 1,
          durationBeats: 1,
          velocity: 0.8,
        }),
      ])
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect
    }
  })
})
