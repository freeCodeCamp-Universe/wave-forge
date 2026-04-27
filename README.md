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

- Audio playback and mixing
- Timeline-based track arrangement
- Local project storage
- Modern, responsive UI