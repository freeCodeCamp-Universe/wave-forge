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

export interface DecodedAudioPreviewData {
  duration: number
  waveformData: number[]
}

let waveformAudioContext: AudioContext | null = null

const getWaveformAudioContext = (): AudioContext => {
  if (!waveformAudioContext || !(waveformAudioContext instanceof AudioContext)) {
    waveformAudioContext = new AudioContext()
  }

  return waveformAudioContext
}

const createWaveformData = (channelData: Float32Array, pointCount: number): number[] => {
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

export const decodeAudioPreviewData = async (
  audioBlob: Blob,
  pointCount = 320
): Promise<DecodedAudioPreviewData> => {
  const context = getWaveformAudioContext()
  const arrayBuffer = await audioBlob.arrayBuffer()
  const audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0))
  const channelData = audioBuffer.getChannelData(0)

  return {
    duration: audioBuffer.duration,
    waveformData: createWaveformData(channelData, pointCount),
  }
}

export const extractWaveformData = async (audioBlob: Blob, pointCount = 320): Promise<number[]> =>
  (await decodeAudioPreviewData(audioBlob, pointCount)).waveformData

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
  private analysisAudioContext: AudioContext | null = null
  private analysisSourceNode: MediaStreamAudioSourceNode | null = null
  public analyserNode: AnalyserNode | null = null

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

  private setupWaveformAnalysis(): void {
    if (!this.stream) return

    this.cleanupWaveformAnalysis()

    const context = new AudioContext()
    const sourceNode = context.createMediaStreamSource(this.stream)
    const analyserNode = context.createAnalyser()

    analyserNode.fftSize = 2048
    analyserNode.smoothingTimeConstant = 0.8
    sourceNode.connect(analyserNode)

    this.analysisAudioContext = context
    this.analysisSourceNode = sourceNode
    this.analyserNode = analyserNode
  }

  private cleanupWaveformAnalysis(): void {
    if (this.analysisSourceNode) {
      this.analysisSourceNode.disconnect()
      this.analysisSourceNode = null
    }

    if (this.analyserNode) {
      this.analyserNode.disconnect()
      this.analyserNode = null
    }

    if (this.analysisAudioContext) {
      if (this.analysisAudioContext.state !== 'closed') {
        void this.analysisAudioContext.close()
      }
      this.analysisAudioContext = null
    }
  }

  getWaveformData(): Float32Array {
    if (!this.analyserNode) {
      return new Float32Array(0)
    }

    const waveformData = new Float32Array(this.analyserNode.fftSize)
    this.analyserNode.getFloatTimeDomainData(waveformData)
    return waveformData
  }

  getMediaRecorder(): MediaRecorder | null {
    return this.mediaRecorder
  }

  async start(): Promise<RecordingSession> {
    if (!this.hasActiveStream()) {
      const hasPermission = await this.ensureStream()
      if (!hasPermission) {
        throw new Error('Microphone permission denied')
      }
    }

    this.setupWaveformAnalysis()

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

        this.cleanupWaveformAnalysis()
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
    this.cleanupWaveformAnalysis()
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
    this.cleanupWaveformAnalysis()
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
