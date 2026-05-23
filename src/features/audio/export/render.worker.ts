import { OfflineRenderer } from './OfflineRenderer'
import type { RenderWorkerRequest } from './renderWorkerProtocol'

const cancelledRequests = new Set<string>()
type RenderWorkerGlobalScope = {
  onmessage: ((event: MessageEvent<RenderWorkerRequest>) => void | Promise<void>) | null
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}
const workerScope = self as unknown as RenderWorkerGlobalScope

workerScope.onmessage = async (event: MessageEvent<RenderWorkerRequest>) => {
  const message = event.data

  if (message.type === 'cancel') {
    cancelledRequests.add(message.requestId)
    return
  }

  if (message.type !== 'render') return

  const { requestId } = message

  try {
    const renderer = new OfflineRenderer()
    renderer.setProgressCallback((progress) => {
      if (cancelledRequests.has(requestId)) return
      workerScope.postMessage({
        type: 'progress',
        requestId,
        progress,
      })
    })

    const audioBuffers = new Map(
      message.audioBuffers.map((item) => [
        item.id,
        new Blob([item.buffer], { type: item.type || 'application/octet-stream' }),
      ])
    )
    const result = await renderer.render(message.timeline, audioBuffers, message.config)

    if (cancelledRequests.has(requestId)) {
      cancelledRequests.delete(requestId)
      return
    }

    const wavBuffer =
      typeof result.blob.arrayBuffer === 'function'
        ? await result.blob.arrayBuffer()
        : await new Response(result.blob).arrayBuffer()
    workerScope.postMessage(
      {
        type: 'complete',
        requestId,
        wavBuffer,
        mimeType: result.blob.type,
      },
      [wavBuffer]
    )
  } catch (error) {
    if (cancelledRequests.has(requestId)) {
      cancelledRequests.delete(requestId)
      return
    }

    workerScope.postMessage({
      type: 'error',
      requestId,
      message: error instanceof Error ? error.message : 'Render worker failed',
    })
  }
}

export {}
