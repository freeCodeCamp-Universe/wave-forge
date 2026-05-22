import * as Tone from 'tone'
import {
  getMeasureBeatLength,
  getTimeSignatureBeatUnit,
  type TimeSignature,
} from '../timeline/operations'

export type CountInMode = 'off' | '1-bar' | '2-bars'

export interface MetronomeClick {
  beat: number
  transportTimeSeconds: number
  isAccent: boolean
}

export const getCountInBars = (mode: CountInMode): number => {
  if (mode === '1-bar') return 1
  if (mode === '2-bars') return 2
  return 0
}

export const isAccentBeat = (beat: number, timeSignature: TimeSignature): boolean => {
  const measureBeatLength = getMeasureBeatLength(timeSignature)
  const beatIntoMeasure = beat % measureBeatLength
  return (
    Math.abs(beatIntoMeasure) < 0.0001 || Math.abs(beatIntoMeasure - measureBeatLength) < 0.0001
  )
}

export const createMetronomeSchedule = ({
  bpm,
  timeSignature,
  startBeat = 0,
  durationBeats,
}: {
  bpm: number
  timeSignature: TimeSignature
  startBeat?: number
  durationBeats: number
}): MetronomeClick[] => {
  const beatUnit = getTimeSignatureBeatUnit(timeSignature)
  const firstBeat = Math.ceil(startBeat / beatUnit) * beatUnit
  const endBeat = startBeat + Math.max(0, durationBeats)
  const clicks: MetronomeClick[] = []

  for (let beat = firstBeat; beat < endBeat - 0.0001; beat += beatUnit) {
    const roundedBeat = Math.round(beat * 1_000_000) / 1_000_000
    clicks.push({
      beat: roundedBeat,
      transportTimeSeconds: (roundedBeat / bpm) * 60,
      isAccent: isAccentBeat(roundedBeat, timeSignature),
    })
  }

  return clicks
}

export const createCountInSchedule = ({
  bpm,
  timeSignature,
  mode,
}: {
  bpm: number
  timeSignature: TimeSignature
  mode: CountInMode
}): MetronomeClick[] => {
  const bars = getCountInBars(mode)
  if (bars === 0) return []

  return createMetronomeSchedule({
    bpm,
    timeSignature,
    durationBeats: bars * getMeasureBeatLength(timeSignature),
  })
}

export class LightweightMetronome {
  private transportEventIds: number[] = []
  private timeoutIds: number[] = []

  constructor(
    private readonly getAudioContext = (): AudioContext =>
      Tone.getContext().rawContext as unknown as AudioContext
  ) {}

  triggerClick(time: number, isAccent: boolean): void {
    const context = this.getAudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startTime = Math.max(context.currentTime, time)
    const endTime = startTime + (isAccent ? 0.065 : 0.045)

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(isAccent ? 1760 : 1100, startTime)
    gain.gain.cancelScheduledValues(startTime)
    gain.gain.setValueAtTime(isAccent ? 0.22 : 0.12, startTime)
    gain.gain.linearRampToValueAtTime(0.0001, endTime)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startTime)
    oscillator.stop(endTime)
    oscillator.onended = () => {
      oscillator.disconnect()
      gain.disconnect()
    }
  }

  scheduleTransportClicks(clicks: MetronomeClick[]): void {
    this.clearTransportClicks()
    const transport = Tone.getTransport()

    this.transportEventIds = clicks.map((click) =>
      Number(
        transport.scheduleOnce((audioTime: number) => {
          this.triggerClick(audioTime, click.isAccent)
        }, click.transportTimeSeconds)
      )
    )
  }

  scheduleClockClicks(
    clicks: MetronomeClick[],
    onClick?: (click: MetronomeClick, index: number) => void
  ): void {
    this.clearClockClicks()
    const context = this.getAudioContext()
    const startTime = context.currentTime

    this.timeoutIds = clicks.map((click, index) =>
      window.setTimeout(() => {
        this.triggerClick(startTime + click.transportTimeSeconds, click.isAccent)
        onClick?.(click, index)
      }, click.transportTimeSeconds * 1000)
    )
  }

  clearTransportClicks(): void {
    const transport = Tone.getTransport()
    this.transportEventIds.forEach((eventId) => {
      transport.clear(eventId)
    })
    this.transportEventIds = []
  }

  clearClockClicks(): void {
    this.timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId))
    this.timeoutIds = []
  }

  clear(): void {
    this.clearTransportClicks()
    this.clearClockClicks()
  }
}
