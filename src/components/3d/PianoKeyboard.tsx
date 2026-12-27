import { forwardRef, useImperativeHandle } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { PIANO_KEYS, PIANO_CONFIG, getKeyStrikePosition } from '../../config/pianoLayout'
import { PianoKey } from './PianoKey'
import { usePianoStore } from '../../store/usePianoStore'

export interface PianoKeyboardRef {
  getKeyStrikePosition: (midiNote: number, target?: THREE.Vector3) => THREE.Vector3
}

export interface PianoKeyboardProps {
  position?: [number, number, number]
  rotation?: [number, number, number]
}

// Elegant materials for grand piano casing and acoustic felt
const fallboardMaterial = new THREE.MeshPhysicalMaterial({
  color: '#0e0f13',
  roughness: 0.45,
  metalness: 0.06,
  clearcoat: 0.35,
  clearcoatRoughness: 0.18,
  reflectivity: 0.5,
})

const caseBaseMaterial = new THREE.MeshStandardMaterial({
  color: '#08090c',
  roughness: 0.75,
  metalness: 0.02,
})

const redFeltMaterial = new THREE.MeshStandardMaterial({
  color: '#9e121b',
  roughness: 0.95,
  metalness: 0.0,
})

const strikePointMaterial = new THREE.MeshBasicMaterial({
  color: '#00e5ff',
})

const activeStrikePointMaterial = new THREE.MeshBasicMaterial({
  color: '#ff2d55',
})

export const PianoKeyboard = forwardRef<PianoKeyboardRef, PianoKeyboardProps>(
  ({ position = [0, 0, 0], rotation = [0, 0, 0] }, ref) => {
    // Expose public method for querying strike positions
    useImperativeHandle(
      ref,
      () => ({
        getKeyStrikePosition: (midiNote: number, target?: THREE.Vector3) =>
          getKeyStrikePosition(midiNote, target),
      }),
      []
    )

    const showStrikePoints = usePianoStore((state) => state.showStrikePoints)
    const showFallingNotes = usePianoStore((state) => state.showFallingNotes)
    const visualTheme = usePianoStore((state) => state.visualTheme)
    const activeNotes = usePianoStore((state) => state.activeNotes)

    const halfSpanX = (PIANO_CONFIG.WHITE_KEY_COUNT - 1) * PIANO_CONFIG.KEY_STEP / 2
    const cheekBlockX = halfSpanX + 0.26
    const casingWidth = halfSpanX * 2 + 0.72

    return (
      <group position={position} rotation={rotation}>
        {/* 88 Piano Keys (A0 MIDI 21 to C8 MIDI 108) */}
        <group>
          {PIANO_KEYS.map((keyInfo) => (
            <PianoKey key={keyInfo.midi} info={keyInfo} />
          ))}
        </group>

        {/* Thin red acoustic felt strip / hit-line between keys and rear body */}
        <RoundedBox
          args={[
            PIANO_CONFIG.FELT_WIDTH,
            visualTheme === 'cyber' ? 0.045 : PIANO_CONFIG.FELT_HEIGHT,
            PIANO_CONFIG.FELT_DEPTH,
          ]}
          radius={0.005}
          smoothness={2}
          position={[0, 0.195, PIANO_CONFIG.FELT_Z]}
          castShadow
          receiveShadow
          material={redFeltMaterial}
        />

        {/* Dark matte piano case / fallboard along the rear (low-profile when waterfall is active) */}
        <RoundedBox
          args={[
            casingWidth,
            showFallingNotes ? 0.22 : 0.75,
            PIANO_CONFIG.FALLBOARD_DEPTH,
          ]}
          radius={0.015}
          smoothness={3}
          position={[0, showFallingNotes ? 0.08 : 0.42, PIANO_CONFIG.FALLBOARD_Z]}
          castShadow
          receiveShadow
          material={fallboardMaterial}
        />

        {/* Lower keybed / chassis under the keyboard */}
        <RoundedBox
          args={[casingWidth, 0.12, 1.88]}
          radius={0.012}
          smoothness={2}
          position={[0, -0.07, -0.03]}
          castShadow
          receiveShadow
          material={caseBaseMaterial}
        />

        {/* Left cheek block (side casing) */}
        <RoundedBox
          args={[0.26, 0.28, 1.84]}
          radius={0.015}
          smoothness={3}
          position={[-cheekBlockX, 0.08, -0.03]}
          castShadow
          receiveShadow
          material={fallboardMaterial}
        />

        {/* Right cheek block (side casing) */}
        <RoundedBox
          args={[0.26, 0.28, 1.84]}
          radius={0.015}
          smoothness={3}
          position={[cheekBlockX, 0.08, -0.03]}
          castShadow
          receiveShadow
          material={fallboardMaterial}
        />

        {/* Front key slip rail */}
        <RoundedBox
          args={[casingWidth, 0.08, 0.12]}
          radius={0.008}
          smoothness={2}
          position={[0, -0.01, 0.78]}
          castShadow
          receiveShadow
          material={fallboardMaterial}
        />

        {/* Visual 3D strike point indicators (when enabled) */}
        {showStrikePoints && (
          <group>
            {PIANO_KEYS.map((key) => {
              const isActive = activeNotes.has(key.midi)
              return (
                <mesh
                  key={key.midi}
                  position={[key.strikePosition.x, key.strikePosition.y, key.strikePosition.z]}
                  material={isActive ? activeStrikePointMaterial : strikePointMaterial}
                >
                  <sphereGeometry args={[0.022, 12, 12]} />
                </mesh>
              )
            })}
          </group>
        )}
      </group>
    )
  }
)

PianoKeyboard.displayName = 'PianoKeyboard'
