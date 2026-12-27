import { useRef, memo, type FC } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import type { KeyLayoutInfo } from '../../types/piano'
import { PIANO_CONFIG } from '../../config/pianoLayout'
import { usePianoStore } from '../../store/usePianoStore'
import { pianoAudio } from '../../audio/pianoAudio'

interface PianoKeyProps {
  info: KeyLayoutInfo
}

// Top-quality materials for piano keys
const whiteMaterial = new THREE.MeshPhysicalMaterial({
  color: '#f6f4ee',
  roughness: 0.25,
  metalness: 0.01,
  clearcoat: 0.35,
  clearcoatRoughness: 0.12,
  reflectivity: 0.5,
})

const whitePressedMaterial = new THREE.MeshPhysicalMaterial({
  color: '#e4dfd5',
  roughness: 0.22,
  metalness: 0.01,
  clearcoat: 0.45,
  clearcoatRoughness: 0.10,
  reflectivity: 0.55,
})

const whiteHoverMaterial = new THREE.MeshPhysicalMaterial({
  color: '#ffffff',
  roughness: 0.20,
  metalness: 0.01,
  clearcoat: 0.50,
  clearcoatRoughness: 0.08,
  reflectivity: 0.6,
})

const blackMaterial = new THREE.MeshPhysicalMaterial({
  color: '#111215',
  roughness: 0.12,
  metalness: 0.08,
  clearcoat: 0.90,
  clearcoatRoughness: 0.08,
  reflectivity: 0.85,
})

const blackPressedMaterial = new THREE.MeshPhysicalMaterial({
  color: '#090a0c',
  roughness: 0.08,
  metalness: 0.08,
  clearcoat: 0.98,
  clearcoatRoughness: 0.04,
  reflectivity: 0.95,
})

const blackHoverMaterial = new THREE.MeshPhysicalMaterial({
  color: '#252732',
  roughness: 0.12,
  metalness: 0.08,
  clearcoat: 0.92,
  clearcoatRoughness: 0.06,
  reflectivity: 0.88,
})

export const PianoKey: FC<PianoKeyProps> = memo(({ info }) => {
  const groupRef = useRef<THREE.Group>(null)
  const isPressedRef = useRef(false)

  // Selector-level memoization ensures only modified keys re-render
  const isPressed = usePianoStore((state) => state.activeNotes.has(info.midi))
  const isHovered = usePianoStore((state) => state.hoveredNote === info.midi)
  const noteOn = usePianoStore((state) => state.noteOn)
  const noteOff = usePianoStore((state) => state.noteOff)
  const setHoveredNote = usePianoStore((state) => state.setHoveredNote)

  isPressedRef.current = isPressed

  // Target angle: ~4.3° for white keys, ~3.3° for black keys
  const targetRotation = info.isBlack
    ? PIANO_CONFIG.BLACK_PRESS_ROTATION
    : PIANO_CONFIG.WHITE_PRESS_ROTATION

  useFrame((_, delta) => {
    if (!groupRef.current) return

    const target = isPressedRef.current ? targetRotation : 0
    const current = groupRef.current.rotation.x

    if (Math.abs(current - target) < 0.0001) {
      if (current !== target) {
        groupRef.current.rotation.x = target
      }
      return
    }

    // Snappy strike (lambda = 38), damped mechanical return (lambda = 18)
    const lambda = isPressedRef.current ? 38 : 18
    groupRef.current.rotation.x = THREE.MathUtils.damp(
      current,
      target,
      lambda,
      delta
    )
  })

  const radius = info.isBlack ? PIANO_CONFIG.BLACK_KEY_RADIUS : PIANO_CONFIG.WHITE_KEY_RADIUS

  // Choose corresponding pre-allocated physical material
  const material = info.isBlack
    ? isPressed
      ? blackPressedMaterial
      : isHovered
        ? blackHoverMaterial
        : blackMaterial
    : isPressed
      ? whitePressedMaterial
      : isHovered
        ? whiteHoverMaterial
        : whiteMaterial

  return (
    <group
      ref={groupRef}
      position={[info.x, info.y, info.z]}
      onPointerDown={(e) => {
        e.stopPropagation()
        noteOn(info.midi)
        void pianoAudio.ensureReady().then(() => pianoAudio.triggerNoteOn(info.midi, 0.8))
      }}
      onPointerUp={(e) => {
        e.stopPropagation()
        noteOff(info.midi)
        pianoAudio.triggerNoteOff(info.midi)
      }}
      onPointerLeave={() => {
        if (isPressed) {
          noteOff(info.midi)
          pianoAudio.triggerNoteOff(info.midi)
        }
        if (isHovered) setHoveredNote(null)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHoveredNote(info.midi)
        // Enable glissando when mouse is dragged across keys
        if (e.buttons === 1) {
          noteOn(info.midi)
          void pianoAudio.ensureReady().then(() => pianoAudio.triggerNoteOn(info.midi, 0.75))
        }
      }}
    >
      <RoundedBox
        args={[info.width, info.height, info.length]}
        radius={radius}
        smoothness={4}
        position={[0, info.height / 2, info.length / 2]}
        castShadow
        receiveShadow
        material={material}
      />
    </group>
  )
})
