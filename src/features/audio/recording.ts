export interface RecordingSession {
  id: string
  startTime: number
  endTime: number | null
  duration: number
  audioBlob: Blob | null
}

export interface RecordingState {
  isRecording: boolean
  isPaused: boolean
  duration: number
  session: RecordingSession | null
}

export interface AudioRecordingResult {
  audioBufferId: string
  duration: number
}

let waveformAudioContext: AudioContext | null = null

const getWaveformAudioContext = (): AudioContext => {
  if (!waveformAudioContext) {
    waveformAudioContext = new AudioContext()
  }

  return waveformAudioContext
}

export const extractWaveformData = async (audioBlob: Blob, pointCount = 320): Promise<number[]> => {
  const context = getWaveformAudioContext()
  const arrayBuffer = await audioBlob.arrayBuffer()
  const audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0))
  const channelData = audioBuffer.getChannelData(0)

  if (channelData.length === 0) {
    return []
  }

  const samplesPerPoint = Math.max(1, Math.floor(channelData.length / pointCount))
  const waveform: number[] = []

  for (let index = 0; index < pointCount; index++) {
    const start = index * samplesPerPoint
    const end = Math.min(channelData.length, start + samplesPerPoint)

    if (start >= channelData.length) {
      break
    }

    let peak = 0

    for (let sampleIndex = start; sampleIndex < end; sampleIndex++) {
      peak = Math.max(peak, Math.abs(channelData[sampleIndex]))
    }

    waveform.push(peak)
  }

  return waveform
}

export const createRecordingSession = (): RecordingSession => ({
  id: crypto.randomUUID(),
  startTime: 0,
  endTime: null,
  duration: 0,
  audioBlob: null,
})

export class AudioRecorder {
  private mediaRecorder: MediaRecorder | null = null
  private audioChunks: Blob[] = []
  private stream: MediaStream | null = null
  private session: RecordingSession | null = null
  private permissionGranted = false

  private async openStream(): Promise<boolean> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      this.permissionGranted = true
      return true
    } catch {
      return false
    }
  }

  async requestPermission(): Promise<boolean> {
    return this.openStream()
  }

  async ensureStream(): Promise<boolean> {
    return this.hasActiveStream() || this.openStream()
  }

  isSupported(): boolean {
    return (
      typeof MediaRecorder !== 'undefined' &&
      typeof navigator.mediaDevices !== 'undefined' &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    )
  }

  hasPermission(): boolean {
    return this.permissionGranted
  }

  hasActiveStream(): boolean {
    return (
      this.stream !== null && this.stream.getTracks().some((track) => track.readyState === 'live')
    )
  }

  async start(): Promise<RecordingSession> {
    if (!this.hasActiveStream()) {
      const hasPermission = await this.ensureStream()
      if (!hasPermission) {
        throw new Error('Microphone permission denied')
      }
    }

    this.audioChunks = []
    this.session = createRecordingSession()
    this.session.startTime = Date.now()

    this.mediaRecorder = new MediaRecorder(this.stream!, {
      mimeType: 'audio/webm;codecs=opus',
    })

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.audioChunks.push(event.data)
      }
    }

    this.mediaRecorder.start(100)

    return this.session
  }

  pause(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.pause()
    }
  }

  resume(): void {
    if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
      this.mediaRecorder.resume()
    }
  }

  async stop(): Promise<RecordingSession> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || !this.session) {
        reject(new Error('No active recording'))
        return
      }

      const mediaRecorder = this.mediaRecorder
      const session = this.session

      this.mediaRecorder.onstop = () => {
        const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' })

        session.endTime = Date.now()
        session.duration = (session.endTime - session.startTime) / 1000
        session.audioBlob = audioBlob

        this.releaseStream()
        this.mediaRecorder = null
        this.session = null

        resolve(session)
      }

      this.mediaRecorder.onerror = (event) => {
        reject(event)
      }

      if (mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop()
      } else {
        reject(new Error('Recording already stopped'))
      }
    })
  }

  cancel(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop()
    }
    this.audioChunks = []
    this.mediaRecorder = null
    this.session = null
    this.releaseStream()
  }

  releaseStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop())
      this.stream = null
    }
  }

  cleanup(): void {
    this.cancel()
    this.releaseStream()
  }

  getState(): RecordingState {
    if (!this.mediaRecorder) {
      return {
        isRecording: false,
        isPaused: false,
        duration: 0,
        session: null,
      }
    }

    const isRecording = this.mediaRecorder.state === 'recording'
    const isPaused = this.mediaRecorder.state === 'paused'
    const duration = this.session ? (Date.now() - this.session.startTime) / 1000 : 0

    return {
      isRecording,
      isPaused,
      duration,
      session: this.session,
    }
  }
}
