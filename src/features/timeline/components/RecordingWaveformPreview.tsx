import { LiveAudioVisualizer } from 'react-audio-visualize'
import { useEffect, useState } from 'react'
import type { RecordingStateName } from '../../ui/hooks/useRecording'
import type { TimelineState } from '../types'
import { durationTimePositionToBeats, timePositionToBeats } from '../operations'
import { getVisibleTracks, isFolderTrack } from '../trackFolders'
import type { TimelineViewport } from './TimelineCanvas'
import { getTrackTop, TRACK_HEADER_WIDTH, TRACK_HEIGHT } from './TimelineCanvas'

interface RecordingWaveformPreviewProps {
  timeline: TimelineState
  viewport: TimelineViewport
  recordingState: RecordingStateName
  mediaRecorder: MediaRecorder | null
}

const getThemeColor = (name: string, fallback: string) => {
  if (typeof document === 'undefined') return fallback

  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export const RecordingWaveformPreview = ({
  timeline,
  viewport,
  recordingState,
  mediaRecorder,
}: RecordingWaveformPreviewProps) => {
  const [barColor, setBarColor] = useState(() =>
    getThemeColor('--wf-recording-waveform', 'red')
  )

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return

    const updateBarColor = () => {
      setBarColor(getThemeColor('--wf-recording-waveform', 'red'))
    }
    const observer = new MutationObserver(updateBarColor)

    updateBarColor()
    observer.observe(document.documentElement, {
      attributeFilter: ['data-theme'],
      attributes: true,
    })

    return () => {
      observer.disconnect()
    }
  }, [])

  if (recordingState !== 'recording' || !mediaRecorder) {
    return null
  }

  const pixelsPerBeat = viewport.pixelsPerBeat * viewport.zoom
  const startBeat = viewport.scrollX / pixelsPerBeat
  const previewClips = getVisibleTracks(timeline).flatMap(({ track, index: trackIndex }) =>
    isFolderTrack(track)
      ? []
      : track.clips
      .filter((clip) => clip.isRecordingPreview === true)
      .map((clip) => ({ clip, trackIndex }))
  )

  if (previewClips.length === 0) {
    return null
  }

  return (
    <div className="recording-waveform-preview-layer" aria-hidden="true">
      {previewClips.map(({ clip, trackIndex }) => {
        const clipStartBeats = timePositionToBeats(clip.startTime, viewport.timeSignature)
        const clipDurationBeats = durationTimePositionToBeats(clip.duration, viewport.timeSignature)
        const x = (clipStartBeats - startBeat) * pixelsPerBeat + TRACK_HEADER_WIDTH
        const y = getTrackTop(timeline, trackIndex) + 4
        const width = Math.max(1, clipDurationBeats * pixelsPerBeat)
        const height = TRACK_HEIGHT - 8

        if (x + width < TRACK_HEADER_WIDTH) {
          return null
        }

        return (
          <div
            className="recording-waveform-preview"
            data-testid="recording-waveform-preview"
            key={clip.id}
            style={{
              left: x,
              top: y,
              width,
              height,
            }}
          >
            <LiveAudioVisualizer
              mediaRecorder={mediaRecorder}
              width={width}
              height={height}
              barWidth={2}
              gap={1}
              smoothingTimeConstant={0.55}
              backgroundColor="transparent"
              barColor={barColor}
            />
          </div>
        )
      })}
    </div>
  )
}
