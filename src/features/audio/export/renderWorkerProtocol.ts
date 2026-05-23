import type { TimelineState } from '../../timeline/types'
import type { RenderConfig, RenderProgress } from './types'

export interface WorkerAudioBufferPayload {
  id: string
  type: string
  buffer: ArrayBuffer
}

export type RenderWorkerRequest =
  | {
      type: 'render'
      requestId: string
      timeline: TimelineState
      audioBuffers: WorkerAudioBufferPayload[]
      config: RenderConfig
    }
  | {
      type: 'cancel'
      requestId: string
    }

export type RenderWorkerResponse =
  | {
      type: 'progress'
      requestId: string
      progress: RenderProgress
    }
  | {
      type: 'complete'
      requestId: string
      wavBuffer: ArrayBuffer
      mimeType: string
    }
  | {
      type: 'error'
      requestId: string
      message: string
    }
