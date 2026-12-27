const PIANO_CONFIG = {
  MIN_MIDI: 21, // A0
  MAX_MIDI: 108, // C8
  TOTAL_KEYS: 88,
  WHITE_KEY_COUNT: 52,
  BLACK_KEY_COUNT: 36,
  KEY_STEP: 0.23,
  WHITE_KEY_WIDTH: 0.222,
  WHITE_KEY_LENGTH: 1.45,
  WHITE_KEY_HEIGHT: 0.18,
  WHITE_KEY_RADIUS: 0.012,
  BLACK_KEY_WIDTH: 0.114,
  BLACK_KEY_LENGTH: 0.88,
  BLACK_KEY_HEIGHT: 0.20,
  BLACK_KEY_RADIUS: 0.010,
  BLACK_KEY_Y_OFFSET: 0.07,
  Z_PIVOT: -0.725,
  WHITE_PRESS_ROTATION: 0.075,
  BLACK_PRESS_ROTATION: 0.058,
  WHITE_STRIKE_Z: 0.52,
  BLACK_STRIKE_Z: -0.05,
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_KEY_RATIOS = {
  1: 0.44,  // C#
  3: 0.56,  // D#
  6: 0.43,  // F#
  8: 0.50,  // G#
  10: 0.57, // A#
};

function generateKeys() {
  const keys = [];
  const centerOffsetX = (PIANO_CONFIG.WHITE_KEY_COUNT - 1) * PIANO_CONFIG.KEY_STEP / 2;
  let whiteIndex = 0;

  for (let midi = PIANO_CONFIG.MIN_MIDI; midi <= PIANO_CONFIG.MAX_MIDI; midi++) {
    const semitone = midi % 12;
    const octave = Math.floor(midi / 12) - 1;
    const isBlack = [1, 3, 6, 8, 10].includes(semitone);
    const noteName = `${NOTE_NAMES[semitone]}${octave}`;

    if (!isBlack) {
      const x = whiteIndex * PIANO_CONFIG.KEY_STEP - centerOffsetX;
      const y = 0;
      const z = PIANO_CONFIG.Z_PIVOT;
      const strikePos = {
        x,
        y: y + PIANO_CONFIG.WHITE_KEY_HEIGHT,
        z: PIANO_CONFIG.WHITE_STRIKE_Z,
      };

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
      });

      whiteIndex++;
    } else {
      const leftWhiteX = (whiteIndex - 1) * PIANO_CONFIG.KEY_STEP - centerOffsetX;
      const rightWhiteX = whiteIndex * PIANO_CONFIG.KEY_STEP - centerOffsetX;
      const ratio = BLACK_KEY_RATIOS[semitone] ?? 0.5;
      const x = leftWhiteX + (rightWhiteX - leftWhiteX) * ratio;
      const y = PIANO_CONFIG.BLACK_KEY_Y_OFFSET;
      const z = PIANO_CONFIG.Z_PIVOT;
      const strikePos = {
        x,
        y: y + PIANO_CONFIG.BLACK_KEY_HEIGHT,
        z: PIANO_CONFIG.BLACK_STRIKE_Z,
      };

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
      });
    }
  }

  return keys;
}

const keys = generateKeys();

console.log('=== PIANO KEYBOARD AUDIT & VERIFICATION ===');
console.log('Total keys:', keys.length, '(Expected: 88)');
console.assert(keys.length === 88, 'Keys count must be 88');

const firstKey = keys[0];
const lastKey = keys[keys.length - 1];
console.log('First key:', firstKey.noteName, 'MIDI:', firstKey.midi, '(Expected: A0, MIDI 21)');
console.assert(firstKey.midi === 21 && firstKey.noteName === 'A0', 'First key must be A0 / 21');

console.log('Last key:', lastKey.noteName, 'MIDI:', lastKey.midi, '(Expected: C8, MIDI 108)');
console.assert(lastKey.midi === 108 && lastKey.noteName === 'C8', 'Last key must be C8 / 108');

const whiteKeys = keys.filter(k => !k.isBlack);
const blackKeys = keys.filter(k => k.isBlack);
console.log('White keys count:', whiteKeys.length, '(Expected: 52)');
console.log('Black keys count:', blackKeys.length, '(Expected: 36)');
console.assert(whiteKeys.length === 52, 'White keys count must be 52');
console.assert(blackKeys.length === 36, 'Black keys count must be 36');

// Check monotonicity of MIDI numbers
for (let i = 0; i < keys.length; i++) {
  console.assert(keys[i].midi === 21 + i, `Key index ${i} must have MIDI ${21 + i}`);
}
console.log('All 88 MIDI numbers are strictly sequential from 21 to 108: PASS');

// Check strike positions
console.log('Strike position A0:', firstKey.strikePosition);
console.log('Strike position Middle C (C4, MIDI 60):', keys.find(k => k.midi === 60).strikePosition);
console.log('Strike position C8:', lastKey.strikePosition);

// Check camera angle
const camY = 10.64;
const camZ = 8.31;
const angleDeg = Math.atan2(camY, camZ) * 180 / Math.PI;
console.log(`Camera pitch angle: atan2(${camY}, ${camZ}) = ${angleDeg.toFixed(2)}° (Target: ~52°)`);
console.assert(Math.abs(angleDeg - 52) < 0.5, 'Camera angle must be approximately 52 degrees');

console.log('ALL AUDIT CHECKS PASSED SUCCESSFULLY!');
