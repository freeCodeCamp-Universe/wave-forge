# WaveForge

A browser-based Digital Audio Workstation (DAW) built with React, TypeScript, and Vite.

## Tech Stack

- **Frontend**: React 18 + TypeScript
- **Build Tool**: Vite
- **Testing**: Vitest + React Testing Library
- **Linting**: ESLint
- **Formatting**: Prettier

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Lint code
npm run lint

# Format code
npm run format
```

## Project Structure

```
src/
├── features/
│   ├── audio/       # Audio engine types and logic
│   ├── timeline/    # Timeline state management
│   ├── ui/          # UI components
│   └── storage/    # Project persistence
├── test/            # Test setup and utilities
└── App.tsx          # Main application
```

## Features

- Timeline-based audio and MIDI track arrangement
- Audio import, waveform previews, recording, clip editing, splitting, copy/paste, undo, and redo
- MIDI clip editing with piano roll note entry, velocity editing, quantize, scale tools, and live MIDI input
- MIDI instruments:
  - **SimpleSynth** oscillator instrument with waveform and volume controls
  - **SamplerInstrument** for imported samples, with MIDI-triggered sample playback and pitch shifting from a configurable root note
- Track inspector controls for instrument selection, sampler sample import, EQ, inserts, and track metadata
- Mixer with per-track volume, pan, mute, solo, meters, sends, insert effects, aux buses, and master strip
- Effects chain support for gain, delay, and reverb inserts
- Freeze and bounce-in-place rendering for tracks
- WAV export for audio, MIDI, mixed timelines, and sampler-backed MIDI tracks
- Local project storage with recorded audio and sampler sample asset persistence
- Startup project flow, save/open/delete project actions, and JSON project export
- Performance-oriented code splitting for the piano roll, mixer workspace, Tone.js, and offline rendering paths
- Throttled playhead and meter updates to reduce unnecessary rerenders during playback
- Modern, responsive freeCodeCamp-inspired DAW UI
