import { describe, expect, it, vi } from 'vitest'
import { createTimelineState } from '../../timeline/types'
import { RenderWorkerClient } from './RenderWorkerClient'
import type { RenderWorkerResponse } from './renderWorkerProtocol'

class MockWorker {
  onmessage: ((event: MessageEvent<RenderWorkerResponse>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  postMessage = vi.fn()
  terminate = vi.fn()

  emit(message: RenderWorkerResponse): void {
    this.onmessage?.({ data: message } as MessageEvent<RenderWorkerResponse>)
  }
}

const createConfig = () => ({
  sampleRate: 44100,
  startTime: 0,
  duration: 1,
})

const flushPromises = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('RenderWorkerClient', () => {
  it('creates a worker lazily and resolves successful renders', async () => {
    const worker = new MockWorker()
    const onProgress = vi.fn()
    const client = new RenderWorkerClient(() => worker as unknown as Worker)
    const audioBlob = {
      type: 'audio/wav',
      arrayBuffer: vi.fn().mockResolvedValue(new Uint8Array([9]).buffer),
    } as unknown as Blob
    const renderPromise = client.render(
      createTimelineState(),
      new Map([['audio-a', audioBlob]]),
      createConfig(),
      onProgress
    )

    await flushPromises()

    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    const request = worker.postMessage.mock.calls[0][0]
    const transferables = worker.postMessage.mock.calls[0][1]
    expect(request.type).toBe('render')
    expect(request.audioBuffers).toHaveLength(1)
    expect(transferables).toHaveLength(1)

    worker.emit({
      type: 'progress',
      requestId: request.requestId,
      progress: { phase: 'rendering', progress: 0.5 },
    })
    worker.emit({
      type: 'complete',
      requestId: request.requestId,
      wavBuffer: new Uint8Array([1, 2, 3]).buffer,
      mimeType: 'audio/wav',
    })

    const result = await renderPromise
    expect(onProgress).toHaveBeenCalledWith({ phase: 'rendering', progress: 0.5 })
    expect(result.blob.type).toBe('audio/wav')
    expect(result.blob.size).toBe(3)
  })

  it('cancels an active render by terminating the worker', async () => {
    const worker = new MockWorker()
    const client = new RenderWorkerClient(() => worker as unknown as Worker)
    const renderPromise = client
      .render(createTimelineState(), new Map(), createConfig())
      .catch((error: Error) => error)

    await flushPromises()
    const request = worker.postMessage.mock.calls[0][0]

    client.cancel()

    const error = await renderPromise
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'cancel',
      requestId: request.requestId,
    })
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(Error)
    expect(error instanceof Error ? error.message : '').toBe('Render cancelled')
  })

  it('terminates the worker when disposed', async () => {
    const worker = new MockWorker()
    const client = new RenderWorkerClient(() => worker as unknown as Worker)
    const renderPromise = client.render(createTimelineState(), new Map(), createConfig())

    await flushPromises()
    const request = worker.postMessage.mock.calls[0][0]
    worker.emit({
      type: 'complete',
      requestId: request.requestId,
      wavBuffer: new ArrayBuffer(0),
      mimeType: 'audio/wav',
    })
    await renderPromise

    client.dispose()

    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
})
