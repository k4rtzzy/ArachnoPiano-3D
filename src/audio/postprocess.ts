import type { ArrangementStyle, PianoNoteEvent } from '../types/piano'
import { PIANO_CONFIG } from '../config/pianoLayout'

const MIN_DURATION_SEC = 0.045
const DEBOUNCE_SEC = 0.035
const MAX_POLYPHONY = 10

function clampMidi(midi: number): number {
  return Math.max(PIANO_CONFIG.MIN_MIDI, Math.min(PIANO_CONFIG.MAX_MIDI, Math.round(midi)))
}

/**
 * Removes micro-jitter duplicates on the same pitch and enforces >= 45 ms duration.
 */
function cleanAndDebounce(notes: PianoNoteEvent[]): PianoNoteEvent[] {
  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  const lastByPitch = new Map<number, PianoNoteEvent>()
  const result: PianoNoteEvent[] = []

  for (const n of sorted) {
    const pitch = clampMidi(n.pitch)
    const duration = Math.max(MIN_DURATION_SEC, n.duration)
    const prev = lastByPitch.get(pitch)

    if (prev) {
      const gap = n.startTime - prev.startTime
      if (gap < DEBOUNCE_SEC) {
        // Merge micro-jitter: keep higher velocity and extended duration
        prev.velocity = Math.max(prev.velocity, n.velocity)
        prev.duration = Math.max(prev.duration, n.startTime + duration - prev.startTime)
        continue
      }
      // Trim previous note slightly before re-strike so key visibly & audibly re-articulates
      const prevEnd = prev.startTime + prev.duration
      if (prevEnd > n.startTime - 0.015) {
        prev.duration = Math.max(MIN_DURATION_SEC, n.startTime - prev.startTime - 0.015)
      }
    }

    const cleanNote: PianoNoteEvent = {
      id: n.id,
      pitch,
      startTime: n.startTime,
      duration,
      velocity: Math.min(1, Math.max(0.18, n.velocity)),
    }
    lastByPitch.set(pitch, cleanNote)
    result.push(cleanNote)
  }

  return result
}

/**
 * Enforces a strict maximum polyphony of 10 simultaneous voices (1 per spider leg).
 * When more than 10 notes overlap, retains highest-salience voices (bass, melody, strongest).
 */
function capPolyphony(notes: PianoNoteEvent[], maxVoices = MAX_POLYPHONY): PianoNoteEvent[] {
  const sorted = [...notes].sort((a, b) => a.startTime - b.startTime || b.velocity - a.velocity)
  const active: PianoNoteEvent[] = []
  const accepted: PianoNoteEvent[] = []

  for (const note of sorted) {
    // Prune notes that already ended
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].startTime + active[i].duration <= note.startTime + 0.005) {
        active.splice(i, 1)
      }
    }

    if (active.length < maxVoices) {
      active.push(note)
      accepted.push(note)
    } else {
      // Find lowest-priority active note (prefer keeping lowest bass, highest treble, and loudest)
      let weakestIdx = -1
      let weakestScore = Infinity

      for (let i = 0; i < active.length; i++) {
        const a = active[i]
        const isExtreme = a.pitch <= 40 || a.pitch >= 84 ? 0.25 : 0
        const score = a.velocity + isExtreme
        if (score < weakestScore) {
          weakestScore = score
          weakestIdx = i
        }
      }

      if (weakestIdx !== -1 && note.velocity > weakestScore) {
        // Shorten replaced note and accept new note
        const replaced = active[weakestIdx]
        replaced.duration = Math.max(MIN_DURATION_SEC, note.startTime - replaced.startTime)
        active[weakestIdx] = note
        accepted.push(note)
      }
    }
  }

  return accepted.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
}

/**
 * Enriches a clean transcription with virtuoso / Black-MIDI-style piano figurations:
 * - Octave bass doubling on strong low notes
 * - Rapid 32nd-note arpeggio cascades on sustained chords and melodic peaks
 */
function applyVirtuosoEnrichment(notes: PianoNoteEvent[]): PianoNoteEvent[] {
  const enriched: PianoNoteEvent[] = [...notes]
  let seq = 0

  // Group notes into ~60ms chord slices to detect harmonic context
  let i = 0
  while (i < notes.length) {
    const sliceStart = notes[i].startTime
    const chord: PianoNoteEvent[] = []
    while (i < notes.length && notes[i].startTime - sliceStart < 0.06) {
      chord.push(notes[i])
      i++
    }

    // 1. Octave bass doubling for strong bass notes
    const lowest = chord[0]
    if (lowest && lowest.pitch >= 33 && lowest.pitch <= 55 && lowest.velocity >= 0.45) {
      enriched.push({
        id: `virt-bass-${seq++}`,
        pitch: clampMidi(lowest.pitch - 12),
        startTime: lowest.startTime,
        duration: Math.max(MIN_DURATION_SEC, lowest.duration * 0.9),
        velocity: Math.min(1, lowest.velocity * 0.92),
      })
    }

    // 2. Melodic octave sparkle on high peaks
    const highest = chord[chord.length - 1]
    if (highest && highest.pitch >= 60 && highest.pitch <= 92 && highest.velocity >= 0.55) {
      enriched.push({
        id: `virt-top-${seq++}`,
        pitch: clampMidi(highest.pitch + 12),
        startTime: highest.startTime + 0.015,
        duration: Math.max(MIN_DURATION_SEC, Math.min(0.18, highest.duration * 0.7)),
        velocity: Math.min(1, highest.velocity * 0.8),
      })
    }

    // 3. Rapid arpeggio cascade when a chord or long note has >= 0.22s room
    const maxDur = Math.max(...chord.map((c) => c.duration))
    if (maxDur >= 0.22 && chord.length >= 1) {
      const anchor = chord[chord.length - 1]
      const step = 0.048 // ~20 notes/sec cascade
      const pattern = chord.length >= 2
        ? [chord[0].pitch + 12, anchor.pitch + 4, anchor.pitch + 7, anchor.pitch + 12]
        : [anchor.pitch + 4, anchor.pitch + 7, anchor.pitch + 12, anchor.pitch + 7]

      const count = Math.min(pattern.length, Math.floor((maxDur - 0.04) / step))
      for (let k = 0; k < count; k++) {
        const targetPitch = clampMidi(pattern[k])
        enriched.push({
          id: `virt-arp-${seq++}`,
          pitch: targetPitch,
          startTime: anchor.startTime + (k + 1) * step,
          duration: 0.065,
          velocity: Math.max(0.32, anchor.velocity * (0.78 - k * 0.06)),
        })
      }
    }
  }

  return cleanAndDebounce(enriched)
}

/**
 * Full musical post-processing pipeline:
 * debounce -> min duration -> arrangement style -> 10-voice polyphony cap.
 */
export function postProcessNotes(
  rawNotes: PianoNoteEvent[],
  style: ArrangementStyle
): PianoNoteEvent[] {
  const cleaned = cleanAndDebounce(rawNotes)
  const styled = style === 'virtuoso' ? applyVirtuosoEnrichment(cleaned) : cleaned
  return capPolyphony(styled, MAX_POLYPHONY)
}

/**
 * Computes normalized [0..1] note density buckets for the timeline visualization.
 */
export function computeNoteDensity(
  notes: PianoNoteEvent[],
  duration: number,
  bucketCount = 120
): number[] {
  const buckets = new Array<number>(bucketCount).fill(0)
  if (duration <= 0 || notes.length === 0) return buckets

  for (const n of notes) {
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((n.startTime / duration) * bucketCount))
    )
    buckets[idx] += 0.5 + n.velocity * 0.8
  }

  let maxVal = 1
  for (let i = 0; i < bucketCount; i++) {
    if (buckets[i] > maxVal) maxVal = buckets[i]
  }

  for (let i = 0; i < bucketCount; i++) {
    buckets[i] = buckets[i] / maxVal
  }

  return buckets
}
