import type { TimelineState } from '../../timeline/types'
import { OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE, OfflineRenderer } from './OfflineRenderer'
import type { RenderConfig, RenderProgress } from './types'
import type {
  RenderWorkerRequest,
  RenderWorkerResponse,
  WorkerAudioBufferPayload,
} from './renderWorkerProtocol'

export interface WorkerRenderResult {
  blob: Blob
}

type RenderWorkerFactory = () => Worker

interface PendingRender {
  requestId: string
  resolve: (result: WorkerRenderResult) => void
  reject: (error: Error) => void
  onProgress?: (progress: RenderProgress) => void
}

const createDefaultWorker: RenderWorkerFactory = () =>
  new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })

const createRequestId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `render-${Date.now()}-${Math.random().toString(16).slice(2)}`

export class RenderWorkerClient {
  private worker: Worker | null = null
  private pending: PendingRender | null = null

  constructor(private readonly workerFactory: RenderWorkerFactory = createDefaultWorker) {}

  async render(
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    config: RenderConfig,
    onProgress?: (progress: RenderProgress) => void
  ): Promise<WorkerRenderResult> {
    try {
      return await this.renderInWorker(timeline, audioBlobs, config, onProgress)
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== OFFLINE_AUDIO_RENDERING_UNSUPPORTED_MESSAGE
      ) {
        throw error
      }

      this.dispose()
      const renderer = new OfflineRenderer()
      if (onProgress) {
        renderer.setProgressCallback(onProgress)
      }
      const result = await renderer.render(timeline, audioBlobs, config)
      return { blob: result.blob }
    }
  }

  private async renderInWorker(
    timeline: TimelineState,
    audioBlobs: Map<string, Blob>,
    config: RenderConfig,
    onProgress?: (progress: RenderProgress) => void
  ): Promise<WorkerRenderResult> {
    if (this.pending) {
      throw new Error('A render is already in progress.')
    }

    const worker = this.getWorker()
    const requestId = createRequestId()
    const { payload, transferables } = await this.createAudioBufferPayload(audioBlobs)

    return new Promise<WorkerRenderResult>((resolve, reject) => {
      this.pending = {
        requestId,
        resolve,
        reject,
        onProgress,
      }

      const request: RenderWorkerRequest = {
        type: 'render',
        requestId,
        timeline,
        audioBuffers: payload,
        config,
      }
      worker.postMessage(request, transferables)
    })
  }

  cancel(): void {
    const pending = this.pending
    if (!pending) return

    this.worker?.postMessage({ type: 'cancel', requestId: pending.requestId })
    this.worker?.terminate()
    this.worker = null
    this.pending = null
    pending.reject(new Error('Render cancelled'))
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.pending = null
  }

  private getWorker(): Worker {
    if (this.worker) return this.worker

    const worker = this.workerFactory()
    worker.onmessage = (event: MessageEvent<RenderWorkerResponse>) => {
      this.handleWorkerMessage(event.data)
    }
    worker.onerror = () => {
      this.rejectPending(new Error('Render worker failed'))
    }
    this.worker = worker
    return worker
  }

  private handleWorkerMessage(message: RenderWorkerResponse): void {
    const pending = this.pending
    if (!pending || pending.requestId !== message.requestId) return

    if (message.type === 'progress') {
      pending.onProgress?.(message.progress)
      return
    }

    this.pending = null

    if (message.type === 'complete') {
      pending.resolve({
        blob: new Blob([message.wavBuffer], { type: message.mimeType || 'audio/wav' }),
      })
      return
    }

    pending.reject(new Error(message.message))
  }

  private rejectPending(error: Error): void {
    const pending = this.pending
    if (!pending) return

    this.pending = null
    pending.reject(error)
  }

  private async createAudioBufferPayload(audioBlobs: Map<string, Blob>): Promise<{
    payload: WorkerAudioBufferPayload[]
    transferables: Transferable[]
  }> {
    const payload: WorkerAudioBufferPayload[] = []
    const transferables: Transferable[] = []

    for (const [id, blob] of audioBlobs) {
      const buffer =
        typeof blob.arrayBuffer === 'function'
          ? await blob.arrayBuffer()
          : await new Response(blob).arrayBuffer()
      payload.push({
        id,
        type: blob.type,
        buffer,
      })
      transferables.push(buffer)
    }

    return { payload, transferables }
  }
}
