import type { PianoNoteEvent } from '../types/piano'
import { PIANO_CONFIG } from '../config/pianoLayout'

const MIN_MIDI = PIANO_CONFIG.MIN_MIDI // 21 (A0)
const NUM_BINS = PIANO_CONFIG.TOTAL_KEYS // 88

interface CQTBinKernel {
  midi: number
  freq: number
  winLen: number
  cosK: Float32Array
  sinK: Float32Array
}

let cachedKernels: CQTBinKernel[] | null = null
let cachedSampleRate = 0

/**
 * Precomputes Hann-windowed CQT kernels for all 88 piano keys (MIDI 21..108).
 * Q = 28 provides sharp semitone separation while keeping bass windows fast.
 */
function getCQTKernels(sampleRate: number): CQTBinKernel[] {
  if (cachedKernels && cachedSampleRate === sampleRate) {
    return cachedKernels
  }

  const Q = 28
  const maxWinLen = Math.min(4096, Math.floor(sampleRate * 0.185))
  const minWinLen = 128
  const kernels: CQTBinKernel[] = []

  for (let i = 0; i < NUM_BINS; i++) {
    const midi = MIN_MIDI + i
    const freq = 440 * Math.pow(2, (midi - 69) / 12)
    // Constant-Q window length clamped for computational efficiency in bass
    const idealLen = Math.round((Q * sampleRate) / freq)
    const winLen = Math.max(minWinLen, Math.min(maxWinLen, idealLen))

    const cosK = new Float32Array(winLen)
    const sinK = new Float32Array(winLen)
    const omega = (2 * Math.PI * freq) / sampleRate
    const invLen = 1 / winLen

    for (let n = 0; n < winLen; n++) {
      // Hann window
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (winLen - 1)))
      const angle = omega * n
      cosK[n] = w * Math.cos(angle) * invLen * 2
      sinK[n] = w * Math.sin(angle) * invLen * 2
    }

    kernels.push({ midi, freq, winLen, cosK, sinK })
  }

  cachedKernels = kernels
  cachedSampleRate = sampleRate
  return kernels
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/**
 * Built-in DSP Fallback:
 * 88-bin Constant-Q Transform + Spectral Flux Onset Detection + Harmonic Suppression.
 */
export async function transcribeWithCQT(
  mono: Float32Array,
  sampleRate: number,
  onProgress?: (percent: number, message: string) => void
): Promise<PianoNoteEvent[]> {
  const kernels = getCQTKernels(sampleRate)
  const hopSize = 512 // ~23.2 ms per frame at 22050 Hz
  const frameDuration = hopSize / sampleRate
  const totalFrames = Math.max(1, Math.floor(mono.length / hopSize))

  onProgress?.(35, 'DSP-анализ: расчёт 88-бинного CQT спектра...')

  // 1. Compute 88-bin CQT magnitude spectrogram: frames x 88
  const magFrames: Float32Array[] = new Array(totalFrames)

  for (let f = 0; f < totalFrames; f++) {
    const center = f * hopSize
    const mags = new Float32Array(NUM_BINS)

    for (let b = 0; b < NUM_BINS; b++) {
      const k = kernels[b]
      const half = k.winLen >> 1
      const start = center - half
      let re = 0
      let im = 0

      // Fast bounded inner product
      const nStart = start < 0 ? -start : 0
      const nEnd = start + k.winLen > mono.length ? mono.length - start : k.winLen

      for (let n = nStart; n < nEnd; n++) {
        const s = mono[start + n]
        re += s * k.cosK[n]
        im -= s * k.sinK[n]
      }

      mags[b] = Math.sqrt(re * re + im * im)
    }

    magFrames[f] = mags

    if (f % 45 === 0) {
      const pct = 35 + Math.round((f / totalFrames) * 45)
      onProgress?.(pct, `DSP-анализ (CQT): ${Math.round((f / totalFrames) * 100)}%`)
      await yieldToMain()
    }
  }

  onProgress?.(82, 'Детектор атак (Spectral Flux) и подавление гармоник...')
  await yieldToMain()

  // 2. Global normalization & noise floor estimation
  let globalMax = 1e-6
  for (let f = 0; f < totalFrames; f++) {
    const mags = magFrames[f]
    for (let b = 0; b < NUM_BINS; b++) {
      if (mags[b] > globalMax) globalMax = mags[b]
    }
  }

  // Normalize magnitudes to [0, 1]
  for (let f = 0; f < totalFrames; f++) {
    const mags = magFrames[f]
    for (let b = 0; b < NUM_BINS; b++) {
      mags[b] /= globalMax
    }
  }

  // 3. Harmonic suppression (2nd harmonic = +12 semitones, 3rd harmonic = +19 semitones)
  const cleanedFrames: Float32Array[] = new Array(totalFrames)
  for (let f = 0; f < totalFrames; f++) {
    const src = magFrames[f]
    const dst = new Float32Array(src)

    for (let b = 0; b < NUM_BINS; b++) {
      const fund = src[b]
      if (fund < 0.06) continue

      // 2nd harmonic (+12)
      const h2 = b + 12
      if (h2 < NUM_BINS && dst[h2] < fund * 0.85) {
        dst[h2] = Math.max(0, dst[h2] - fund * 0.62)
      }

      // 3rd harmonic (+19)
      const h3 = b + 19
      if (h3 < NUM_BINS && dst[h3] < fund * 0.7) {
        dst[h3] = Math.max(0, dst[h3] - fund * 0.48)
      }
    }

    cleanedFrames[f] = dst
  }

  // 4. Spectral Flux Onset Detection & Note Tracking per bin
  const notes: PianoNoteEvent[] = []
  const onsetThreshold = 0.045
  const sustainRatio = 0.42
  const minNoteFrames = Math.max(2, Math.round(0.045 / frameDuration))

  for (let b = 0; b < NUM_BINS; b++) {
    let activeStart = -1
    let peakAmp = 0

    for (let f = 1; f < totalFrames; f++) {
      const prev = cleanedFrames[f - 1][b]
      const curr = cleanedFrames[f][b]
      const flux = curr - prev

      // Local peak across neighboring semitones to avoid spectral leakage duplicates
      const leftNeighbor = b > 0 ? cleanedFrames[f][b - 1] : 0
      const rightNeighbor = b < NUM_BINS - 1 ? cleanedFrames[f][b + 1] : 0
      const isSpectralPeak = curr >= leftNeighbor * 0.92 && curr >= rightNeighbor * 0.92

      if (activeStart === -1) {
        if (flux > onsetThreshold && curr > 0.08 && isSpectralPeak) {
          activeStart = f
          peakAmp = curr
        }
      } else {
        if (curr > peakAmp) peakAmp = curr

        // Retrigger on strong new onset while holding
        const isRetrigger = flux > onsetThreshold * 1.65 && curr > prev * 1.45 && f - activeStart >= minNoteFrames
        const isDecayEnd = curr < Math.max(0.045, peakAmp * sustainRatio)

        if (isRetrigger || isDecayEnd || f === totalFrames - 1) {
          const durFrames = f - activeStart
          if (durFrames >= minNoteFrames) {
            const startTime = activeStart * frameDuration
            const duration = durFrames * frameDuration
            const velocity = Math.min(1, Math.max(0.22, Math.pow(peakAmp, 0.75)))
            notes.push({
              id: `cqt-${b}-${activeStart}`,
              pitch: MIN_MIDI + b,
              startTime,
              duration,
              velocity,
            })
          }
          activeStart = isRetrigger ? f : -1
          peakAmp = isRetrigger ? curr : 0
        }
      }
    }
  }

  notes.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  onProgress?.(92, `DSP-транскрипция завершена (${notes.length} нот)`)
  return notes
}
