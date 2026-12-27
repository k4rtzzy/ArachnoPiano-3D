import { useRef, useMemo, type FC } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { usePianoStore } from '../../store/usePianoStore'
import { KEY_BY_MIDI, PIANO_CONFIG } from '../../config/pianoLayout'

const MAX_INSTANCES = 900
const FALL_SPEED = 4.2 // 3D world units per second
const LOOKAHEAD_WINDOW = 3.2 // seconds visible ahead of hit line
const HIT_LINE_Z = PIANO_CONFIG.Z_PIVOT // -0.725 (red felt line)

const _dummy = new THREE.Object3D()
const _color = new THREE.Color()

// Palette inspired by classic Black MIDI / Synthesia waterfalls
const COLOR_BASS = new THREE.Color('#4ade80') // green
const COLOR_LOW_MID = new THREE.Color('#facc15') // gold/yellow
const COLOR_MID = new THREE.Color('#3b82f6') // electric blue
const COLOR_HIGH_MID = new THREE.Color('#f472b6') // neon pink
const COLOR_TREBLE = new THREE.Color('#f97316') // bright orange
const COLOR_ACTIVE_BOOST = new THREE.Color('#ffffff')

function getNoteColor(midi: number, isActive: boolean, out: THREE.Color): THREE.Color {
  if (midi < 44) out.copy(COLOR_BASS)
  else if (midi < 60) out.copy(COLOR_LOW_MID)
  else if (midi < 74) out.copy(COLOR_MID)
  else if (midi < 86) out.copy(COLOR_HIGH_MID)
  else out.copy(COLOR_TREBLE)

  if (isActive) {
    out.lerp(COLOR_ACTIVE_BOOST, 0.35)
  }
  return out
}

export const FallingNotes: FC = () => {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const showFallingNotes = usePianoStore((s) => s.showFallingNotes)

  const geometry = useMemo(() => new THREE.BoxGeometry(1, 0.045, 1), [])
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        toneMapped: false,
      }),
    []
  )

  useFrame(() => {
    const mesh = meshRef.current
    if (!mesh) return

    const state = usePianoStore.getState()
    if (!state.showFallingNotes || state.arrangedNotes.length === 0) {
      mesh.count = 0
      return
    }

    const notes = state.arrangedNotes
    const now = state.currentTime
    const maxVisibleTime = now + LOOKAHEAD_WINDOW

    // Binary search for first note that hasn't ended yet
    let lo = 0
    let hi = notes.length - 1
    let startIdx = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (notes[mid].startTime + notes[mid].duration < now - 0.15) {
        lo = mid + 1
      } else {
        startIdx = mid
        hi = mid - 1
      }
    }

    // Scan slightly earlier in case a long note started earlier
    startIdx = Math.max(0, startIdx - 16)

    let count = 0
    for (let i = startIdx; i < notes.length && count < MAX_INSTANCES; i++) {
      const n = notes[i]
      if (n.startTime > maxVisibleTime) break

      const endTime = n.startTime + n.duration
      if (endTime <= now) continue

      const keyInfo = KEY_BY_MIDI.get(n.pitch)
      if (!keyInfo) continue

      // Clip the leading edge at HIT_LINE_Z once the note starts playing
      const effectiveStart = Math.max(now, n.startTime)
      const remainingDur = endTime - effectiveStart
      if (remainingDur <= 0.005) continue

      const barLength = Math.max(0.14, remainingDur * FALL_SPEED)
      const frontZ = HIT_LINE_Z - (effectiveStart - now) * FALL_SPEED
      const centerZ = frontZ - barLength * 0.5

      const barWidth = keyInfo.isBlack
        ? keyInfo.width * 0.92
        : keyInfo.width * 0.84

      const y = keyInfo.isBlack ? 0.26 : 0.21

      _dummy.position.set(keyInfo.x, y, centerZ)
      _dummy.scale.set(barWidth, 1, barLength)
      _dummy.updateMatrix()

      mesh.setMatrixAt(count, _dummy.matrix)

      const isActive = n.startTime <= now && endTime > now
      getNoteColor(n.pitch, isActive, _color)
      mesh.setColorAt(count, _color)

      count++
    }

    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true
    }
  })

  if (!showFallingNotes) return null

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, MAX_INSTANCES]}
      frustumCulled={false}
    />
  )
}
