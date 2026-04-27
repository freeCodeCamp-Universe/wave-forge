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

  async requestPermission(): Promise<boolean> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      return true
    } catch {
      return false
    }
  }

  isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined' && 
           typeof navigator.mediaDevices !== 'undefined' &&
           typeof navigator.mediaDevices.getUserMedia === 'function'
  }

  async start(): Promise<RecordingSession> {
    if (!this.stream) {
      const hasPermission = await this.requestPermission()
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

      this.mediaRecorder.onstop = () => {
        const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' })
        
        this.session!.endTime = Date.now()
        this.session!.duration = (this.session!.endTime - this.session!.startTime) / 1000
        this.session!.audioBlob = audioBlob

        resolve(this.session!)
      }

      this.mediaRecorder.onerror = (event) => {
        reject(event)
      }

      if (this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop()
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
  }

  cleanup(): void {
    this.cancel()
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop())
      this.stream = null
    }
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
    const duration = this.session 
      ? (Date.now() - this.session.startTime) / 1000 
      : 0

    return {
      isRecording,
      isPaused,
      duration,
      session: this.session,
    }
  }
}