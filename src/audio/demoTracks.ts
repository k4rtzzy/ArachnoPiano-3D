import type { PianoNoteEvent } from '../types/piano'

export interface DemoTrackSpec {
  id: string
  title: string
  subtitle: string
  duration: number
  notes: PianoNoteEvent[]
}

const PITCH_MAP: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
}

function noteToMidi(note: string): number {
  const match = /^([A-G](?:#|b)?)(-?\d)$/.exec(note.trim())
  if (!match) {
    throw new Error(`Invalid note name: ${note}`)
  }
  const [, name, octStr] = match
  const semitone = PITCH_MAP[name]
  if (semitone === undefined) {
    throw new Error(`Unknown pitch class: ${name}`)
  }
  return (parseInt(octStr, 10) + 1) * 12 + semitone
}

function buildMoonlightDemo(): DemoTrackSpec {
  const notes: PianoNoteEvent[] = []
  let id = 0
  const push = (pitch: number, startTime: number, duration: number, velocity: number) => {
    notes.push({ id: `moon-${id++}`, pitch, startTime, duration, velocity })
  }

  // Progression: Am -> Fmaj7 -> Dm9 -> E7 -> Am -> C -> G -> E7 -> Am (8 bars, 3.0s per bar = 24s)
  const bars = [
    { bass: [33, 45], arp: [57, 60, 64, 69, 72, 76], melody: [[81, 0.0, 1.4], [79, 1.5, 0.7], [76, 2.25, 0.7]] },
    { bass: [29, 41], arp: [53, 57, 60, 65, 69, 72], melody: [[77, 0.0, 1.4], [76, 1.5, 0.7], [72, 2.25, 0.7]] },
    { bass: [26, 38], arp: [50, 53, 57, 62, 65, 69], melody: [[74, 0.0, 1.1], [76, 1.15, 0.7], [77, 1.9, 1.0]] },
    { bass: [28, 40], arp: [52, 56, 59, 64, 68, 71], melody: [[76, 0.0, 1.4], [74, 1.5, 0.7], [71, 2.25, 0.7]] },
    { bass: [33, 45], arp: [57, 60, 64, 69, 72, 76], melody: [[84, 0.0, 1.2], [83, 1.25, 0.6], [81, 1.9, 1.0]] },
    { bass: [36, 48], arp: [60, 64, 67, 72, 76, 79], melody: [[88, 0.0, 1.4], [84, 1.5, 0.7], [79, 2.25, 0.7]] },
    { bass: [31, 43], arp: [55, 59, 62, 67, 71, 74], melody: [[83, 0.0, 1.1], [86, 1.15, 0.7], [83, 1.9, 1.0]] },
    { bass: [28, 40], arp: [52, 56, 59, 64, 68, 76], melody: [[80, 0.0, 1.0], [83, 1.05, 0.8], [88, 1.9, 1.0]] },
  ]

  bars.forEach((bar, barIdx) => {
    const t0 = barIdx * 3.0
    // Deep bass octave strike
    push(bar.bass[0], t0, 2.75, 0.85)
    push(bar.bass[1], t0 + 0.02, 2.7, 0.78)

    // Flowing 16th-note triplets across middle register (12 steps per 3s bar)
    for (let step = 0; step < 12; step++) {
      const pitch = bar.arp[step % bar.arp.length]
      push(pitch, t0 + step * 0.25, 0.35, 0.48 + (step % 3 === 0 ? 0.14 : 0))
    }

    // Expressive upper melody
    for (const [pitch, off, dur] of bar.melody) {
      push(pitch, t0 + off, dur, 0.88)
    }
  })

  // Final grand Am11 resolving chord across 10 keys
  const finalT = bars.length * 3.0
  const finalChord = [21, 33, 45, 52, 57, 60, 64, 69, 76, 81]
  finalChord.forEach((p, idx) => {
    push(p, finalT + idx * 0.025, 2.4, 0.85)
  })

  notes.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  return {
    id: 'demo-moonlight',
    title: 'Лунный этюд (Демо)',
    subtitle: 'Выразительные арпеджио и глубокий бас',
    duration: finalT + 2.6,
    notes,
  }
}

function buildSpiderFlightDemo(): DemoTrackSpec {
  const notes: PianoNoteEvent[] = []
  let id = 0
  const push = (pitch: number, startTime: number, duration: number, velocity: number) => {
    notes.push({ id: `flight-${id++}`, pitch, startTime, duration, velocity })
  }

  let t = 0.15
  // 1. Rapid 10-leg chromatic & harmonic sweep from A0 to C8
  const step = 0.075
  const pattern = [0, 1, 2, 3, 2, 1, 4, 7, 12, 7]
  for (let cycle = 0; cycle < 8; cycle++) {
    const base = 24 + cycle * 9
    for (let k = 0; k < pattern.length; k++) {
      const p = Math.min(108, base + pattern[k])
      push(p, t, 0.11, 0.72 + (k % 4 === 0 ? 0.18 : 0))
      if (k === 0) {
        push(Math.max(21, base - 12), t, 0.45, 0.88)
      }
      t += step
    }
  }

  // 2. Syncopated 6-note / 8-note staccato chords bouncing left-to-right
  const staccatoChords = [
    [24, 36, 48, 55, 60, 67],
    [31, 43, 55, 62, 67, 74],
    [36, 48, 60, 67, 72, 79],
    [43, 55, 67, 74, 79, 86],
    [48, 60, 72, 79, 84, 91, 96],
    [55, 67, 79, 86, 91, 98, 103, 108],
  ]

  staccatoChords.forEach((chord) => {
    chord.forEach((p, idx) => {
      push(p, t + idx * 0.015, 0.22, 0.86)
    })
    t += 0.42
  })

  // 3. Descending virtuoso cascade back to A0
  for (let midi = 104; midi >= 24; midi -= 2) {
    push(midi, t, 0.12, 0.78)
    if (midi % 12 === 0) {
      push(Math.max(21, midi - 24), t, 0.35, 0.9)
    }
    t += 0.068
  }

  // Grand finale 10-finger slam
  ;[21, 28, 33, 45, 57, 64, 69, 81, 93, 108].forEach((p) => {
    push(p, t + 0.1, 2.0, 0.95)
  })

  notes.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  return {
    id: 'demo-spider-flight',
    title: 'Полёт паука (Демо)',
    subtitle: 'Виртуозные пассажи по всем 88 клавишам',
    duration: t + 2.3,
    notes,
  }
}

function buildRushEDemo(): DemoTrackSpec {
  const notes: PianoNoteEvent[] = []
  let id = 0
  const push = (note: string | number, startTime: number, duration: number, velocity: number) => {
    const pitch = typeof note === 'number' ? note : noteToMidi(note)
    notes.push({ id: `rushe-${id++}`, pitch, startTime, duration, velocity })
  }

  let t = 0.2

  // 1. Iconic accelerating "E" intro pulse
  const introSteps = [0.42, 0.36, 0.31, 0.27, 0.23, 0.20, 0.18, 0.16, 0.145, 0.135, 0.125, 0.12]
  introSteps.forEach((dt, i) => {
    if (i % 4 === 0) {
      push('A2', t, dt * 1.8, 0.68 + i * 0.015)
    } else if (i % 4 === 2) {
      push('E2', t, dt * 1.6, 0.62 + i * 0.015)
    }
    push(i % 2 === 0 ? 'E5' : 'E4', t, dt * 0.72, 0.58 + i * 0.025)
    t += dt
  })

  // Helper: classic Rush E "oom-pah" phrase with melody sequence
  type ChordKey = 'Am' | 'Dm' | 'E7' | 'C' | 'G' | 'F'
  const CHORD_VOICINGS: Record<ChordKey, { bass: string; highBass: string; chord: string[] }> = {
    Am: { bass: 'A2', highBass: 'E2', chord: ['A3', 'C4', 'E4'] },
    Dm: { bass: 'D2', highBass: 'A2', chord: ['D3', 'F3', 'A3'] },
    E7: { bass: 'E2', highBass: 'B2', chord: ['G#3', 'B3', 'E4'] },
    C: { bass: 'C2', highBass: 'G2', chord: ['C3', 'E3', 'G3'] },
    G: { bass: 'G2', highBass: 'D2', chord: ['G3', 'B3', 'D4'] },
    F: { bass: 'F2', highBass: 'C2', chord: ['F3', 'A3', 'C4'] },
  }

  const playOomPahBar = (
    melody: string[],
    chords: [ChordKey, ChordKey],
    step: number,
    velBase: number,
    octaveDouble = false
  ) => {
    melody.forEach((m, idx) => {
      const chordKey = idx < 4 ? chords[0] : chords[1]
      const voicing = CHORD_VOICINGS[chordKey]
      const beatInHalf = idx % 4

      if (beatInHalf === 0) {
        push(idx === 0 ? voicing.bass : voicing.highBass, t, step * 1.4, velBase)
      } else if (beatInHalf === 2) {
        voicing.chord.forEach((cp) => push(cp, t, step * 0.85, velBase * 0.78))
      }

      const accent = beatInHalf === 0 ? 0.08 : 0
      push(m, t, Math.max(0.055, step * 0.75), Math.min(1, velBase + accent))
      if (octaveDouble) {
        push(noteToMidi(m) + 12, t, Math.max(0.055, step * 0.75), Math.min(1, velBase * 0.88))
      }
      t += step
    })
  }

  // 2. Main Theme — Part A (building tempo from 0.14s -> 0.115s per eighth)
  playOomPahBar(['E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5'], ['Am', 'Am'], 0.135, 0.76)
  playOomPahBar(['E5', 'E5', 'E5', 'E5', 'F5', 'E5', 'D#5', 'E5'], ['Am', 'E7'], 0.13, 0.8)
  playOomPahBar(['C5', 'D5', 'B4', 'C5', 'A4', 'C5', 'E5', 'A5'], ['Am', 'Am'], 0.125, 0.82)
  playOomPahBar(['G#5', 'A5', 'E5', 'F5', 'E5', 'D#5', 'E5', 'C5'], ['E7', 'Am'], 0.12, 0.84)

  // Repeat Main Theme with punchy octave energy
  playOomPahBar(['E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5', 'E5'], ['Am', 'Am'], 0.115, 0.82)
  playOomPahBar(['E5', 'E5', 'E5', 'E5', 'F5', 'E5', 'D#5', 'E5'], ['Am', 'Dm'], 0.112, 0.85)
  playOomPahBar(['D5', 'E5', 'C5', 'D5', 'B4', 'C5', 'A4', 'G#4'], ['Dm', 'E7'], 0.11, 0.86)
  playOomPahBar(['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5'], ['E7', 'Am'], 0.105, 0.88)

  // 3. B Section — Virtuoso Scale & Chord Dance (C -> G -> Am -> E7)
  playOomPahBar(['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'], ['C', 'C'], 0.105, 0.86)
  playOomPahBar(['E6', 'D6', 'C6', 'B5', 'A5', 'G5', 'F5', 'E5'], ['G', 'G'], 0.102, 0.88)
  playOomPahBar(['F5', 'E5', 'D5', 'C5', 'B4', 'C5', 'D5', 'E5'], ['F', 'Dm'], 0.10, 0.86)
  playOomPahBar(['E5', 'D#5', 'E5', 'F5', 'E5', 'D#5', 'E5', 'G#4'], ['E7', 'E7'], 0.098, 0.9)

  // 4. Accelerando Climax — Octave-doubled main theme & rapid E barrage
  playOomPahBar(['E5', 'E5', 'E5', 'E5', 'F5', 'E5', 'D#5', 'E5'], ['Am', 'E7'], 0.095, 0.88, true)
  playOomPahBar(['C5', 'D5', 'B4', 'C5', 'A4', 'C5', 'E5', 'A5'], ['Am', 'Dm'], 0.09, 0.9, true)
  playOomPahBar(['F5', 'E5', 'D5', 'C5', 'B4', 'D5', 'C5', 'B4'], ['Dm', 'E7'], 0.086, 0.92, true)

  // Machine-gun alternating E octaves + rising chromatic rush
  const machineGunE = ['E4', 'E5', 'E6', 'E5', 'E4', 'E5', 'E6', 'E5', 'E4', 'E5', 'E6', 'E5', 'E4', 'E5', 'E6', 'E5']
  machineGunE.forEach((n, idx) => {
    const dt = Math.max(0.064, 0.09 - idx * 0.0015)
    if (idx % 4 === 0) {
      push('A1', t, 0.22, 0.92)
      push('A2', t, 0.22, 0.88)
    } else if (idx % 4 === 2) {
      push('E2', t, 0.16, 0.88)
      push('C4', t, 0.12, 0.78)
      push('E4', t, 0.12, 0.78)
    }
    push(n, t, 0.055, 0.94)
    t += dt
  })

  // Final chromatic sweep up into A minor 10-key slam
  const chromaticAscent = [
    'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4',
    'C5', 'C#5', 'D5', 'D#5', 'E5', 'F5', 'F#5', 'G5', 'G#5', 'A5', 'B5', 'C6', 'D6', 'E6',
  ]
  chromaticAscent.forEach((n, idx) => {
    const dt = 0.062
    if (idx % 6 === 0) {
      push('E2', t, 0.25, 0.9)
    }
    push(n, t, 0.08, 0.84 + idx * 0.006)
    t += dt
  })

  // Grand finale Am chord slam across 10 keys
  ;['A1', 'E2', 'A2', 'C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'E6'].forEach((n, idx) => {
    push(n, t + 0.05 + idx * 0.008, 2.2, 0.96)
  })

  notes.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  return {
    id: 'demo-rush-e',
    title: 'Rush E (Демо)',
    subtitle: 'Ускоряющийся виртуозный этюд в ля миноре',
    duration: t + 2.4,
    notes,
  }
}

function buildInterstellarDemo(): DemoTrackSpec {
  const notes: PianoNoteEvent[] = []
  let id = 0
  const push = (note: string | number, startTime: number, duration: number, velocity: number) => {
    const pitch = typeof note === 'number' ? note : noteToMidi(note)
    notes.push({ id: `interstellar-${id++}`, pitch, startTime, duration, velocity })
  }

  let t = 0.25

  // 1. Delicate Clockwork Intro ("First Step" / "Cornfield Chase" 3/4 motif)
  // Progression: Fmaj7 -> G6 -> Am -> Em/G
  const introBars: Array<{ bass: string[]; pattern: string[] }> = [
    { bass: ['F2', 'C3'], pattern: ['A4', 'E5', 'A4', 'E5', 'A4', 'E5'] },
    { bass: ['F2', 'C3'], pattern: ['A4', 'E5', 'A4', 'E5', 'A4', 'E5'] },
    { bass: ['G2', 'D3'], pattern: ['B4', 'E5', 'B4', 'E5', 'B4', 'E5'] },
    { bass: ['G2', 'D3'], pattern: ['B4', 'E5', 'B4', 'E5', 'B4', 'E5'] },
    { bass: ['A2', 'E3'], pattern: ['C5', 'E5', 'C5', 'E5', 'C5', 'E5'] },
    { bass: ['A2', 'E3'], pattern: ['C5', 'E5', 'C5', 'E5', 'C5', 'E5'] },
    { bass: ['G2', 'E3'], pattern: ['D5', 'E5', 'D5', 'E5', 'C5', 'E5'] },
    { bass: ['E2', 'B2'], pattern: ['B4', 'E5', 'B4', 'E5', 'A4', 'E5'] },
  ]

  const introStep = 0.24
  introBars.forEach((bar) => {
    push(bar.bass[0], t, introStep * 5.6, 0.56)
    push(bar.bass[1], t + 0.02, introStep * 5.2, 0.48)
    bar.pattern.forEach((p, idx) => {
      const isTop = idx % 2 === 1
      push(p, t + idx * introStep, introStep * 1.15, isTop ? 0.64 : 0.54)
    })
    t += bar.pattern.length * introStep
  })

  // 2. Flowing Arpeggio Development ("Cornfield Chase" driving pulse)
  const arpStep = 0.145
  const devBars: Array<{ bass: string; lhArp: string[]; rhOstinato: string[] }> = [
    {
      bass: 'F2',
      lhArp: ['F3', 'C4', 'F4', 'A4', 'C4', 'F4', 'F3', 'C4', 'F4', 'A4', 'C4', 'F4'],
      rhOstinato: ['A4', 'E5', 'A4', 'E5', 'A4', 'E5', 'A4', 'E5', 'A4', 'E5', 'A4', 'E5'],
    },
    {
      bass: 'G2',
      lhArp: ['G3', 'D4', 'G4', 'B4', 'D4', 'G4', 'G3', 'D4', 'G4', 'B4', 'D4', 'G4'],
      rhOstinato: ['B4', 'E5', 'B4', 'E5', 'B4', 'E5', 'B4', 'E5', 'B4', 'E5', 'B4', 'E5'],
    },
    {
      bass: 'A2',
      lhArp: ['A3', 'E4', 'A4', 'C5', 'E4', 'A4', 'A3', 'E4', 'A4', 'C5', 'E4', 'A4'],
      rhOstinato: ['C5', 'E5', 'C5', 'E5', 'C5', 'E5', 'C5', 'E5', 'C5', 'E5', 'C5', 'E5'],
    },
    {
      bass: 'G2',
      lhArp: ['E3', 'B3', 'E4', 'G4', 'B3', 'E4', 'E3', 'B3', 'E4', 'G4', 'B3', 'E4'],
      rhOstinato: ['D5', 'E5', 'D5', 'E5', 'C5', 'E5', 'B4', 'E5', 'B4', 'E5', 'A4', 'E5'],
    },
  ]

  // Play development twice, swelling in dynamics
  for (let pass = 0; pass < 2; pass++) {
    devBars.forEach((bar) => {
      const baseVel = pass === 0 ? 0.66 : 0.78
      push(bar.bass, t, arpStep * 11.5, baseVel + 0.08)
      if (pass === 1) {
        push(noteToMidi(bar.bass) - 12, t, arpStep * 11.5, baseVel + 0.04)
      }
      for (let i = 0; i < 12; i++) {
        push(bar.lhArp[i], t + i * arpStep, arpStep * 1.4, baseVel * 0.72)
        const rhNote = pass === 1 ? noteToMidi(bar.rhOstinato[i]) + 12 : bar.rhOstinato[i]
        push(rhNote, t + i * arpStep, arpStep * 1.1, baseVel + (i % 2 === 1 ? 0.08 : 0))
      }
      t += 12 * arpStep
    })
  }

  // 3. Monumental Pipe-Organ Climax
  const climaxStep = 0.135
  const climaxBars: Array<{ bass: [string, string]; chord: string[]; rh: string[] }> = [
    {
      bass: ['F1', 'F2'],
      chord: ['F3', 'A3', 'C4', 'E4'],
      rh: ['A5', 'E6', 'A5', 'E6', 'A5', 'E6', 'A5', 'E6', 'A5', 'E6', 'A5', 'E6'],
    },
    {
      bass: ['G1', 'G2'],
      chord: ['G3', 'B3', 'D4', 'E4'],
      rh: ['B5', 'E6', 'B5', 'E6', 'B5', 'E6', 'B5', 'E6', 'B5', 'E6', 'B5', 'E6'],
    },
    {
      bass: ['A1', 'A2'],
      chord: ['A3', 'C4', 'E4', 'A4'],
      rh: ['C6', 'E6', 'C6', 'E6', 'C6', 'E6', 'D6', 'E6', 'C6', 'E6', 'B5', 'E6'],
    },
    {
      bass: ['E1', 'E2'],
      chord: ['E3', 'G3', 'B3', 'E4'],
      rh: ['D6', 'E6', 'C6', 'E6', 'B5', 'E6', 'A5', 'E6', 'G5', 'E6', 'A5', 'E6'],
    },
  ]

  climaxBars.forEach((bar) => {
    push(bar.bass[0], t, climaxStep * 11.5, 0.94)
    push(bar.bass[1], t, climaxStep * 11.5, 0.9)
    // Pulsing organ chord on beats 1 & 2.5
    bar.chord.forEach((cp) => {
      push(cp, t, climaxStep * 5.5, 0.78)
      push(cp, t + climaxStep * 6, climaxStep * 5.5, 0.74)
    })
    bar.rh.forEach((p, idx) => {
      push(p, t + idx * climaxStep, climaxStep * 1.15, idx % 2 === 1 ? 0.92 : 0.82)
    })
    t += 12 * climaxStep
  })

  // 4. Quiet Cosmic Outro (fading back into stillness)
  const outroStep = 0.27
  const outroSeq = ['A4', 'E5', 'B4', 'E5', 'C5', 'E5', 'B4', 'E5', 'A4', 'E5']
  push('F2', t, outroStep * 4, 0.55)
  push('G2', t + outroStep * 4, outroStep * 4, 0.52)
  outroSeq.forEach((p, idx) => {
    push(p, t + idx * outroStep, outroStep * 1.35, Math.max(0.36, 0.62 - idx * 0.025))
  })
  t += outroSeq.length * outroStep

  // Warm resolving Am9 chord
  ;['A2', 'E3', 'A3', 'B4', 'C5', 'E5'].forEach((n, idx) => {
    push(n, t + idx * 0.035, 2.5, 0.58)
  })

  notes.sort((a, b) => a.startTime - b.startTime || a.pitch - b.pitch)
  return {
    id: 'demo-interstellar',
    title: 'Interstellar — Main Theme (Демо)',
    subtitle: 'Hans Zimmer • гипнотические арпеджио в ля миноре',
    duration: t + 2.7,
    notes,
  }
}

export const DEMO_TRACKS: DemoTrackSpec[] = [
  buildMoonlightDemo(),
  buildSpiderFlightDemo(),
  buildRushEDemo(),
  buildInterstellarDemo(),
]
