import type { PianoNoteEvent, TranscriptionEngine } from '../types/piano'
import { PIANO_CONFIG } from '../config/pianoLayout'
import { transcribeWithCQT } from './cqtFallback'
import type { PreprocessedAudio } from './preprocess'

export interface TranscriptionResult {
  notes: PianoNoteEvent[]
  engine: TranscriptionEngine
}

const BASIC_PITCH_MODEL_URL = '/models/basic-pitch/model.json'

/**
 * Transcribes preprocessed 22050 Hz mono audio into polyphonic piano note events.
 * Uses @spotify/basic-pitch (TensorFlow.js) as the primary engine, with automatic
 * fallback to the built-in 88-bin CQT + Spectral Flux DSP engine.
 */
export async function transcribeAudioToPiano(
  audio: PreprocessedAudio,
  onProgress?: (percent: number, message: string) => void
): Promise<TranscriptionResult> {
  try {
    onProgress?.(34, 'Загрузка нейросети Basic Pitch (TensorFlow.js)...')

    const [{ BasicPitch, outputToNotesPoly, noteFramesToTime }] = await Promise.all([
      import('@spotify/basic-pitch'),
    ])

    const basicPitch = new BasicPitch(BASIC_PITCH_MODEL_URL)

    const frames: number[][] = []
    const onsets: number[][] = []
    const contours: number[][] = []

    onProgress?.(40, 'ML-транскрипция полифонии...')

    await basicPitch.evaluateModel(
      audio.buffer22k,
      (f: number[][], o: number[][], c: number[][]) => {
        frames.push(...f)
        onsets.push(...o)
        contours.push(...c)
      },
      (percent: number) => {
        // BasicPitch reports 0..1
        const normalized = percent > 1 ? percent / 100 : percent
        const pct = 40 + Math.round(normalized * 48)
        onProgress?.(pct, `ML-транскрипция (Basic Pitch): ${Math.round(normalized * 100)}%`)
      }
    )

    onProgress?.(90, 'Извлечение полифонических нот...')

    const rawEvents = outputToNotesPoly(
      frames,
      onsets,
      0.48, // onsetThresh
      0.30, // frameThresh
      5, // minNoteLen in frames (~58 ms)
      true, // inferOnsets
      4186.01, // maxFreq (C8)
      27.5, // minFreq (A0)
      true // melodiaTrick
    )

    const timedEvents = noteFramesToTime(rawEvents)

    const notes: PianoNoteEvent[] = timedEvents
      .filter((n) => n.pitchMidi >= PIANO_CONFIG.MIN_MIDI && n.pitchMidi <= PIANO_CONFIG.MAX_MIDI)
      .map((n, idx) => ({
        id: `bp-${idx}-${n.pitchMidi}`,
        pitch: Math.round(n.pitchMidi),
        startTime: Math.max(0, n.startTimeSeconds),
        duration: Math.max(0.045, n.durationSeconds),
        velocity: Math.min(1, Math.max(0.2, n.amplitude)),
      }))
      .sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)

    if (notes.length > 0) {
      return { notes, engine: 'basic-pitch' }
    }

    // If ML returned empty (e.g. very quiet or unusual signal), run DSP fallback
    console.warn('BasicPitch returned 0 notes, switching to CQT DSP fallback.')
  } catch (err) {
    console.warn('BasicPitch failed, falling back to CQT DSP engine:', err)
  }

  const dspNotes = await transcribeWithCQT(audio.mono22k, audio.sampleRate, onProgress)
  return { notes: dspNotes, engine: 'cqt-dsp' }
}
