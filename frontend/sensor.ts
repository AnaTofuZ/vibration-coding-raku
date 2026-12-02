import { callCore } from './core'

export type Sample = { t: number; x: number; y: number; z: number }
export type Recording = { version: 'v1'; source: 'linear' | 'includingGravity'; samples: Sample[] }
export type Calibration = { version: 'v1'; source: Recording['source']; baseline: { x: number; y: number; z: number }; noise: number; on: number; off: number }
export type VibrationEvent = { start_t: number; end_t: number; peak: number }
type DetectorState = { version: 'v1'; last_t?: number; start_t?: number; peak?: number; below_since?: number }

const MAX_SAMPLES = 6000
const CALIBRATION_KEY = 'vibration-coding-calibration-v1'

export function downloadText(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function finiteAxis(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validRecording(value: unknown): value is Recording {
  if (!value || typeof value !== 'object') return false
  const file = value as Partial<Recording>
  if (file.version !== 'v1' || !['linear', 'includingGravity'].includes(file.source ?? '') ||
      !Array.isArray(file.samples) || file.samples.length > MAX_SAMPLES) return false
  let last = -Infinity
  for (const sample of file.samples) {
    if (!sample || ![sample.t, sample.x, sample.y, sample.z].every(v => typeof v === 'number' && Number.isFinite(v)) || sample.t <= last) return false
    last = sample.t
  }
  return true
}

export class SensorSession {
  private context: CanvasRenderingContext2D
  private visible: Sample[] = []
  private recording: Recording | null = null
  private calibration: Calibration | null = null
  private running = false
  private playback = false
  private frame = 0
  private pending: ((event: DeviceMotionEvent) => void) | null = null
  private feedbackThreshold: number | null = null
  private feedbackSamples: Sample[] = []
  private feedbackBusy = false
  private feedbackLastAt = -Infinity
  private feedbackEpoch = 0

  constructor(private canvas: HTMLCanvasElement, private report: {
    status: (value: string) => void
    count: (value: string) => void
    feedback: (level: 'off' | 'quiet' | 'weak' | 'strong', peak: number) => void
  }) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    this.context = context
    this.frame = requestAnimationFrame(this.draw)
  }

  private addSample(sample: Sample) {
    this.visible.push(sample)
    if (this.visible.length > 300) this.visible.shift()
    if (this.recording) {
      this.recording.samples.push(sample)
      if (this.recording.samples.length > MAX_SAMPLES) this.recording.samples.shift()
      this.report.count(`${this.recording.samples.length} samples (latest ${MAX_SAMPLES} retained)`)
    }
  }

  private onMotion = (event: DeviceMotionEvent) => {
    if (!this.recording) return
    const axes = this.recording.source === 'linear' ? event.acceleration : event.accelerationIncludingGravity
    if (!axes || !finiteAxis(axes.x) || !finiteAxis(axes.y) || !finiteAxis(axes.z)) return
    const t = Date.now()
    if (this.recording.samples.length && t <= this.recording.samples[this.recording.samples.length - 1].t) return
    const sample = { t, x: axes.x, y: axes.y, z: axes.z }
    this.addSample(sample)
    if (!this.calibration || this.calibration.source !== this.recording.source || this.feedbackThreshold === null) return
    this.feedbackSamples.push(sample)
    if (this.feedbackSamples.length > 32) this.feedbackSamples.shift()
    const now = performance.now()
    if (this.feedbackBusy || now - this.feedbackLastAt < 100) return
    this.feedbackBusy = true
    this.feedbackLastAt = now
    const epoch = this.feedbackEpoch
    const batch = { version: 'v1', source: this.recording.source, samples: this.feedbackSamples.splice(0) }
    void callCore('signal-level', {
      batch, calibration: this.calibration, strong_at: this.feedbackThreshold,
    }).then(value => {
      if (epoch !== this.feedbackEpoch) return
      const result = value as { level: 'quiet' | 'weak' | 'strong'; peak: number }
      this.report.feedback(result.level, result.peak)
    }).catch(() => {
      if (epoch === this.feedbackEpoch) this.report.feedback('off', 0)
    }).finally(() => {
      if (epoch === this.feedbackEpoch) this.feedbackBusy = false
    })
  }

  stop() {
    window.removeEventListener('devicemotion', this.onMotion)
    if (this.pending) window.removeEventListener('devicemotion', this.pending)
    this.pending = null
    this.feedbackEpoch++
    this.feedbackThreshold = null
    this.feedbackSamples.length = 0
    this.feedbackBusy = false
    this.feedbackLastAt = -Infinity
    this.report.feedback('off', 0)
    this.running = false
    this.playback = false
    this.report.status('Stopped')
  }

  async start(feedbackThreshold?: number) {
    this.stop()
    if (feedbackThreshold !== undefined && Number.isFinite(feedbackThreshold) && feedbackThreshold > 0) {
      this.feedbackThreshold = feedbackThreshold
    }
    if (!window.isSecureContext) throw new Error('HTTPS or localhost is required')
    if (!('DeviceMotionEvent' in window)) throw new Error('DeviceMotion unavailable; load a recording')
    const motionEvent = DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }
    if (motionEvent.requestPermission && await motionEvent.requestPermission() !== 'granted') throw new Error('Sensor permission denied')
    this.recording = null
    this.visible.length = 0
    this.report.count('0 samples')
    const chooseSource = (event: DeviceMotionEvent) => {
      const linear = event.acceleration
      const gravity = event.accelerationIncludingGravity
      const source = linear && finiteAxis(linear.x) && finiteAxis(linear.y) && finiteAxis(linear.z)
        ? 'linear' : gravity && finiteAxis(gravity.x) && finiteAxis(gravity.y) && finiteAxis(gravity.z)
          ? 'includingGravity' : null
      if (!source) return
      window.removeEventListener('devicemotion', chooseSource)
      this.pending = null
      this.recording = { version: 'v1', source, samples: [] }
      this.report.status(`Recording ${source} acceleration (m/s²)`)
      window.addEventListener('devicemotion', this.onMotion)
    }
    window.addEventListener('devicemotion', chooseSource)
    this.pending = chooseSource
    this.running = true
    this.report.status('Waiting for sensor samples…')
    window.setTimeout(() => {
      if (this.running && !this.recording && this.pending === chooseSource) {
        this.stop()
        this.report.status('No usable sensor samples')
      }
    }, 3000)
  }

  async load(file: File) {
    if (file.size > 1024 * 1024) throw new Error('File exceeds 1 MB')
    const parsed: unknown = JSON.parse(await file.text())
    if (!validRecording(parsed)) throw new Error('Invalid recording format')
    this.stop()
    this.recording = parsed
    this.visible.length = 0
    this.report.count(`${this.recording.samples.length} samples loaded`)
    this.report.status('Recording loaded; press Replay')
  }

  replay() {
    if (!this.recording?.samples.length) throw new Error('Load a recording first')
    this.stop()
    this.visible.length = 0
    this.playback = true
    const samples = [...this.recording.samples]
    const origin = performance.now()
    const first = samples[0].t
    let index = 0
    this.report.status('Replaying recording')
    const tick = () => {
      if (!this.playback) return
      const elapsed = performance.now() - origin
      while (index < samples.length && samples[index].t - first <= elapsed) {
        this.visible.push(samples[index++])
        if (this.visible.length > 300) this.visible.shift()
      }
      if (index < samples.length) requestAnimationFrame(tick)
      else { this.playback = false; this.report.status('Replay finished') }
    }
    requestAnimationFrame(tick)
  }

  json() {
    if (!this.recording?.samples.length) throw new Error('No recording available')
    return JSON.stringify(this.recording)
  }

  recordingData(): Recording {
    if (this.running) throw new Error('Stop recording before generation')
    if (!this.recording?.samples.length) throw new Error('Record or load vibration data first')
    return this.recording
  }

  async calibrateStrength(weak: Recording) {
    if (this.running) throw new Error('Stop recording before calibration')
    if (!this.calibration || !this.recording) throw new Error('Record quiet and strong motion first')
    const result = await callCore('calibrate-strength', {
      calibration: this.calibration, weak, strong: this.recording,
    }) as { calibration: Calibration; weak_peak: number; strong_peak: number; strong_at: number }
    this.calibration = result.calibration
    return result
  }

  restoreCalibration(): number | null {
    try {
      const stored = localStorage.getItem(CALIBRATION_KEY)
      if (!stored) return null
      const value = JSON.parse(stored) as { calibration?: Calibration; strong_at?: number }
      const calibration = value?.calibration
      if (!calibration || calibration.version !== 'v1' ||
          !['linear', 'includingGravity'].includes(calibration.source) ||
          !calibration.baseline ||
          ![calibration.baseline.x, calibration.baseline.y, calibration.baseline.z].every(v => finiteAxis(v) && Math.abs(v) <= 1000) ||
          !finiteAxis(calibration.noise) || calibration.noise < 0 || calibration.noise > 1000 ||
          !finiteAxis(calibration.on) || calibration.on <= 0 || calibration.on > 1000 ||
          !finiteAxis(calibration.off) || calibration.off <= 0 || calibration.off >= calibration.on ||
          !finiteAxis(value.strong_at) || value.strong_at <= calibration.on || value.strong_at > 1000) return null
      this.calibration = calibration
      return value.strong_at
    } catch { return null }
  }

  saveCalibration(strongAt: number): boolean {
    if (!this.calibration) return false
    try {
      localStorage.setItem(CALIBRATION_KEY, JSON.stringify({ calibration: this.calibration, strong_at: strongAt }))
      return true
    } catch { return false }
  }

  resetCalibration(): boolean {
    this.calibration = null
    try { localStorage.removeItem(CALIBRATION_KEY); return true }
    catch { return false }
  }

  async sendBatch() {
    if (!this.recording?.samples.length) throw new Error('No samples to send')
    return callCore('batch', {
      version: 'v1', source: this.recording.source, samples: this.recording.samples.slice(-500),
    }) as Promise<{ accepted: number }>
  }

  async calibrate() {
    if (this.running) throw new Error('Stop the quiet recording before calibration')
    if (!this.recording || this.recording.samples.length < 30) throw new Error('Record at least 30 quiet samples first')
    this.calibration = await callCore('calibrate', {
      version: 'v1', source: this.recording.source, samples: this.recording.samples.slice(-500),
    }) as Calibration
    return this.calibration
  }

  async detect(): Promise<VibrationEvent[]> {
    if (this.running) throw new Error('Stop recording before detection')
    if (!this.recording?.samples.length) throw new Error('Record or load vibration data first')
    if (!this.calibration || this.calibration.source !== this.recording.source) throw new Error('Run the calibration guide with the same acceleration source first')
    let state: DetectorState = { version: 'v1' }
    const events: VibrationEvent[] = []
    for (let offset = 0; offset < this.recording.samples.length; offset += 500) {
      const samples = this.recording.samples.slice(offset, offset + 500)
      const result = await callCore('detect', {
        batch: { version: 'v1', source: this.recording.source, samples }, calibration: this.calibration, state,
        final: offset + samples.length === this.recording.samples.length,
      }) as { events: VibrationEvent[]; state: DetectorState }
      events.push(...result.events)
      state = result.state
    }
    return events
  }

  private draw = () => {
    const { width, height } = this.canvas
    this.context.clearRect(0, 0, width, height)
    this.context.strokeStyle = '#50747a'
    this.context.beginPath()
    this.context.moveTo(0, height / 2)
    this.context.lineTo(width, height / 2)
    this.context.stroke()
    const colors = ['#7fe0cb', '#f0b65d', '#d38fea']
    for (let axis = 0; axis < 3; axis++) {
      this.context.strokeStyle = colors[axis]
      this.context.beginPath()
      this.visible.forEach((sample, i) => {
        const value = [sample.x, sample.y, sample.z][axis]
        const x = i * width / 299
        const y = height / 2 - Math.max(-20, Math.min(20, value)) * height / 50
        if (i === 0) this.context.moveTo(x, y); else this.context.lineTo(x, y)
      })
      this.context.stroke()
    }
    this.frame = requestAnimationFrame(this.draw)
  }

  destroy() {
    this.stop()
    cancelAnimationFrame(this.frame)
  }
}
