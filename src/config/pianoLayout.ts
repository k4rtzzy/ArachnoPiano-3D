import * as THREE from 'three'
import type { KeyLayoutInfo } from '../types/piano'

export const PIANO_CONFIG = {
  MIN_MIDI: 21, // A0
  MAX_MIDI: 108, // C8
  TOTAL_KEYS: 88,
  WHITE_KEY_COUNT: 52,
  BLACK_KEY_COUNT: 36,

  // Geometric dimensions (in 3D world units)
  KEY_STEP: 0.23, // Distance between consecutive white key centers
  WHITE_KEY_WIDTH: 0.222,
  WHITE_KEY_LENGTH: 1.45,
  WHITE_KEY_HEIGHT: 0.18,
  WHITE_KEY_RADIUS: 0.012,

  BLACK_KEY_WIDTH: 0.114,
  BLACK_KEY_LENGTH: 0.88,
  BLACK_KEY_HEIGHT: 0.20,
  BLACK_KEY_RADIUS: 0.010,
  BLACK_KEY_Y_OFFSET: 0.07, // Height elevation above white key base

  // Rear pivot axis around which keys rotate downwards
  Z_PIVOT: -0.725,

  // Angular rotation upon key press (~4.3° to 5°)
  WHITE_PRESS_ROTATION: 0.075, // radians (~4.3 degrees)
  BLACK_PRESS_ROTATION: 0.058, // radians (~3.3 degrees)

  // Piano body dimensions
  BODY_WIDTH: 12.5,
  BODY_DEPTH: 1.85,
  BODY_HEIGHT: 0.2,
  FALLBOARD_HEIGHT: 1.45,
  FALLBOARD_DEPTH: 0.16,
  FALLBOARD_Z: -0.80,
  FELT_Z: -0.725,
  FELT_WIDTH: 12.02,
  FELT_HEIGHT: 0.038,
  FELT_DEPTH: 0.055,

  // Strike point offsets relative to key origin
  WHITE_STRIKE_Z: 0.52, // Front section sweet spot
  BLACK_STRIKE_Z: -0.05, // Raised surface sweet spot
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

// Realistic acoustic piano horizontal black key shift ratios between left and right white keys
const BLACK_KEY_RATIOS: Record<number, number> = {
  1: 0.44,  // C# (slightly shifted toward left key C)
  3: 0.56,  // D# (slightly shifted toward right key E)
  6: 0.43,  // F# (shifted toward F)
  8: 0.50,  // G# (dead center between G and A)
  10: 0.57, // A# (shifted toward B)
}

function generateKeys(): KeyLayoutInfo[] {
  const keys: KeyLayoutInfo[] = []
  const centerOffsetX = (PIANO_CONFIG.WHITE_KEY_COUNT - 1) * PIANO_CONFIG.KEY_STEP / 2

  let whiteIndex = 0

  for (let midi = PIANO_CONFIG.MIN_MIDI; midi <= PIANO_CONFIG.MAX_MIDI; midi++) {
    const semitone = midi % 12
    const octave = Math.floor(midi / 12) - 1
    const isBlack = [1, 3, 6, 8, 10].includes(semitone)
    const noteName = `${NOTE_NAMES[semitone]}${octave}`

    if (!isBlack) {
      const x = whiteIndex * PIANO_CONFIG.KEY_STEP - centerOffsetX
      const y = 0
      const z = PIANO_CONFIG.Z_PIVOT

      const strikePos = new THREE.Vector3(
        x,
        y + PIANO_CONFIG.WHITE_KEY_HEIGHT,
        PIANO_CONFIG.WHITE_STRIKE_Z
      )

      keys.push({
        midi,
        noteName,
        octave,
        isBlack: false,
        whiteIndex,
        x,
        y,
        z,
        width: PIANO_CONFIG.WHITE_KEY_WIDTH,
        height: PIANO_CONFIG.WHITE_KEY_HEIGHT,
        length: PIANO_CONFIG.WHITE_KEY_LENGTH,
        strikePosition: strikePos,
      })

      whiteIndex++
    } else {
      const leftWhiteX = (whiteIndex - 1) * PIANO_CONFIG.KEY_STEP - centerOffsetX
      const rightWhiteX = whiteIndex * PIANO_CONFIG.KEY_STEP - centerOffsetX
      const ratio = BLACK_KEY_RATIOS[semitone] ?? 0.5
      const x = leftWhiteX + (rightWhiteX - leftWhiteX) * ratio
      const y = PIANO_CONFIG.BLACK_KEY_Y_OFFSET
      const z = PIANO_CONFIG.Z_PIVOT

      const strikePos = new THREE.Vector3(
        x,
        y + PIANO_CONFIG.BLACK_KEY_HEIGHT,
        PIANO_CONFIG.BLACK_STRIKE_Z
      )

      keys.push({
        midi,
        noteName,
        octave,
        isBlack: true,
        whiteIndex: -1,
        x,
        y,
        z,
        width: PIANO_CONFIG.BLACK_KEY_WIDTH,
        height: PIANO_CONFIG.BLACK_KEY_HEIGHT,
        length: PIANO_CONFIG.BLACK_KEY_LENGTH,
        strikePosition: strikePos,
      })
    }
  }

  return keys
}

export const PIANO_KEYS: KeyLayoutInfo[] = generateKeys()

export const KEY_BY_MIDI: Map<number, KeyLayoutInfo> = new Map(
  PIANO_KEYS.map((k) => [k.midi, k])
)

/**
 * Returns exact world 3D coordinates of the strike target point for any of the 88 keys (MIDI 21 to 108).
 * Can write into optional target vector or return a newly cloned Vector3.
 */
export function getKeyStrikePosition(midiNote: number, target?: THREE.Vector3): THREE.Vector3 {
  const key = KEY_BY_MIDI.get(midiNote)
  const vec = target || new THREE.Vector3()

  if (!key) {
    console.warn(`getKeyStrikePosition: Note ${midiNote} out of 88-key range (21-108).`)
    return vec.set(0, 0, 0)
  }

  return vec.copy(key.strikePosition)
}

// Attach to window object for convenient debugging / external tool integration
if (typeof window !== 'undefined') {
  ;(window as unknown as { getKeyStrikePosition: typeof getKeyStrikePosition }).getKeyStrikePosition =
    getKeyStrikePosition
}
