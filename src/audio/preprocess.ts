export interface PreprocessedAudio {
  originalBuffer: AudioBuffer
  mono22k: Float32Array
  buffer22k: AudioBuffer
  sampleRate: number
  duration: number
}

const TARGET_SAMPLE_RATE = 22050
const LOW_CUTOFF_HZ = 27.5 // A0
const HIGH_CUTOFF_HZ = 4186.0 // C8

/**
 * Decodes an audio file (MP3, WAV, OGG), downmixes to mono,
 * applies a 27.5 Hz - 4186 Hz bandpass filter, resamples to 22050 Hz,
 * and peak-normalizes the signal for polyphonic piano transcription.
 */
export async function decodeAndPreprocessAudio(
  file: File,
  onProgress?: (percent: number, message: string) => void
): Promise<PreprocessedAudio> {
  onProgress?.(5, 'Чтение аудиофайла...')
  const arrayBuffer = await file.arrayBuffer()

  onProgress?.(12, 'Декодирование аудиопотока (Web Audio API)...')
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()

  let originalBuffer: AudioBuffer
  try {
    originalBuffer = await ctx.decodeAudioData(arrayBuffer)
  } finally {
    await ctx.close().catch(() => undefined)
  }

  onProgress?.(22, 'Сведение в моно, фильтрация 27.5–4186 Hz и нормализация...')

  const duration = originalBuffer.duration
  const frameCount = Math.max(1, Math.ceil(duration * TARGET_SAMPLE_RATE))

  // Use OfflineAudioContext to resample to 22050 Hz, downmix to mono, and apply bandpass
  const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE)
  const source = offline.createBufferSource()
  source.buffer = originalBuffer

  // High-pass at 27.5 Hz (A0) to remove sub-bass rumble
  const highpass = offline.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = LOW_CUTOFF_HZ
  highpass.Q.value = 0.707

  // Low-pass at 4186 Hz (C8) to remove ultrasonic hiss
  const lowpass = offline.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = HIGH_CUTOFF_HZ
  lowpass.Q.value = 0.707

  source.connect(highpass)
  highpass.connect(lowpass)
  lowpass.connect(offline.destination)
  source.start(0)

  const buffer22k = await offline.startRendering()
  const rawChannel = buffer22k.getChannelData(0)
  const mono22k = new Float32Array(rawChannel.length)

  // Peak-normalize to [-0.95, 0.95]
  let maxAbs = 0
  for (let i = 0; i < rawChannel.length; i++) {
    const abs = Math.abs(rawChannel[i])
    if (abs > maxAbs) maxAbs = abs
  }

  const gain = maxAbs > 1e-6 ? 0.95 / maxAbs : 1
  for (let i = 0; i < rawChannel.length; i++) {
    mono22k[i] = rawChannel[i] * gain
  }

  // Copy normalized data back into buffer22k so BasicPitch receives normalized audio
  buffer22k.copyToChannel(mono22k, 0)

  onProgress?.(30, 'Препроцессинг завершён')

  return {
    originalBuffer,
    mono22k,
    buffer22k,
    sampleRate: TARGET_SAMPLE_RATE,
    duration,
  }
}
