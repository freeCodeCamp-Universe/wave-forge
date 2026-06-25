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
  onPlayFromSelection?: () => void
  onPause: () => void
  onStopRecording?: () => void
  onGoToStart?: () => void
  onGoToEnd?: () => void
  onStopAndReturnToPlayStart?: () => void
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
  onPlayFromSelection = () => undefined,
  onPause,
  onStopRecording = () => undefined,
  onGoToStart = () => undefined,
  onGoToEnd = () => undefined,
  onStopAndReturnToPlayStart = () => undefined,
}: UseTransportShortcutsOptions): void => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isTransportShortcut =
        event.code === 'Space' ||
        event.key === 'Enter' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === '.'
      if (!isTransportShortcut) return
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (isEditableTransportShortcutTarget(event.target)) return

      event.preventDefault()

      if (event.code === 'Space' && recordingState === 'recording') {
        onStopRecording()
        return
      }

      if (transportBlockingRecordingStates.has(recordingState)) return

      if (event.key === 'Enter' || event.key === 'Home') {
        onGoToStart()
        return
      }

      if (event.key === 'End') {
        onGoToEnd()
        return
      }

      if (event.key === '.') {
        onStopAndReturnToPlayStart()
        return
      }

      if (event.shiftKey) {
        onPlayFromSelection()
        return
      }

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
  }, [
    isPlaying,
    onGoToEnd,
    onGoToStart,
    onPause,
    onPlay,
    onPlayFromSelection,
    onStopRecording,
    onStopAndReturnToPlayStart,
    recordingState,
  ])
}
