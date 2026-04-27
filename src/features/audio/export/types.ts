import type { TimelineState } from '../../timeline/types'
import type { Clip } from '../../timeline/types'
import type { Track } from '../../timeline/types'
import type { TimelineState as T, Track as Tr, Clip as C } from '../../timeline/types'

export {
  type TimelineState as TimelineState,
  type Track as Track,
  type Clip as Clip
}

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