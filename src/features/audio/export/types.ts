export interface RenderConfig {
  sampleRate: number
  startTime: number
  duration: number
}

export interface RenderProgress {
  phase: 'loading' | 'rendering' | 'encoding' | 'complete'
  progress: number
}

export interface RenderResult {
  audioBuffer: AudioBuffer
  blob: Blob
}

export type RenderPhase = RenderProgress['phase']

export interface RenderError extends Error {
  phase?: RenderPhase
}