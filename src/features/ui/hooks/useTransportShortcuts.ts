import { useEffect } from 'react'
import { isEditableTransportShortcutTarget } from '../transportShortcuts'

type RecordingState =
  | 'idle'
  | 'requesting-permission'
  | 'countdown'
  | 'recording'
  | 'stopping'
  | 'error'

interface UseTransportShortcutsOptions {
  isPlaying: boolean
  recordingState: RecordingState
  onPlay: () => void
  onPause: () => void
}

const transportBlockingRecordingStates = new Set<RecordingState>([
  'requesting-permission',
  'countdown',
  'recording',
  'stopping',
])

export const useTransportShortcuts = ({
  isPlaying,
  recordingState,
  onPlay,
  onPause,
}: UseTransportShortcutsOptions): void => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      event.preventDefault()

      if (transportBlockingRecordingStates.has(recordingState)) return

      if (isPlaying) {
        onPause()
        return
      }

      onPlay()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isPlaying, onPause, onPlay, recordingState])
}
