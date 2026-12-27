import { Suspense, useRef, type FC } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Environment, ContactShadows } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { PianoKeyboard, type PianoKeyboardRef } from './PianoKeyboard'
import { Spider } from './Spider'
import { spiderTelemetry } from '../../utils/spiderTelemetry'
import { FallingNotes } from './FallingNotes'
import { usePianoStore } from '../../store/usePianoStore'

interface SceneProps {
  onKeyboardReady?: (ref: PianoKeyboardRef) => void
}

// Camera coordinates configured for ~52° viewing angle from above
const CAMERA_POSITION: [number, number, number] = [0, 8.6, 6.7]
const CAMERA_TARGET: [number, number, number] = [0, 0.1, 0.05]

const _desiredCamPos = new THREE.Vector3()
const _desiredTarget = new THREE.Vector3()

const CameraRig: FC<{ controlsRef: React.RefObject<OrbitControlsImpl | null> }> = ({
  controlsRef,
}) => {
  const timeRef = useRef(0)

  useFrame(({ camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    timeRef.current += delta
    const state = usePianoStore.getState()
    const mode = state.cameraMode
    if (mode === 'free') return

    const isCyber = state.visualTheme === 'cyber'
    const controls = controlsRef.current
    if (!controls) return

    const sx = spiderTelemetry.bodyX

    if (mode === 'follow') {
      if (isCyber) {
        _desiredCamPos.set(sx * 0.88, 10.4, 3.6)
        _desiredTarget.set(sx * 0.9, 0.1, -1.7)
      } else {
        _desiredCamPos.set(sx * 0.88, 7.6, 5.95)
        _desiredTarget.set(sx * 0.92, 0.12, 0.08)
      }
    } else if (mode === 'wide') {
      if (isCyber) {
        _desiredCamPos.set(0, 14.2, 4.6)
        _desiredTarget.set(0, 0.0, -1.9)
      } else {
        _desiredCamPos.set(0, 11.4, 8.9)
        _desiredTarget.set(0, 0.0, 0.05)
      }
    } else {
      // Dynamic cinematic angle
      const sway = Math.sin(timeRef.current * 0.42) * 1.15
      _desiredCamPos.set(sx * 0.85 + sway, 5.4, 5.65)
      _desiredTarget.set(sx * 0.95, 0.18, 0.12)
    }

    const lambda = mode === 'dynamic' ? 3.2 : 4.5
    camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, lambda, delta)
    camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, lambda, delta)
    camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, lambda, delta)

    controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, lambda + 1, delta)
    controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, lambda + 1, delta)
    controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, lambda + 1, delta)
    controls.update()
  })

  return null
}

export const Scene: FC<SceneProps> = ({ onKeyboardReady }) => {
  const keyboardRef = useRef<PianoKeyboardRef>(null)
  const controlsRef = useRef<OrbitControlsImpl>(null)
  const cameraMode = usePianoStore((s) => s.cameraMode)
  const visualTheme = usePianoStore((s) => s.visualTheme)
  const isCyber = visualTheme === 'cyber'

  const handleRef = (ref: PianoKeyboardRef | null) => {
    if (ref) {
      keyboardRef.current = ref
      onKeyboardReady?.(ref)
    }
  }

  return (
    <div className="w-full h-full relative bg-[#07080b]">
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        camera={{
          position: CAMERA_POSITION,
          fov: 40,
          near: 0.1,
          far: 100,
        }}
        gl={{
          antialias: true,
          toneMappingExposure: 1.12,
          powerPreference: 'high-performance',
        }}
      >
        <color attach="background" args={[isCyber ? '#323438' : '#07080b']} />

        {/* Studio ambient fill */}
        <ambientLight intensity={0.35} color="#cad5e2" />

        {/* Overhead theatrical SpotLight for dramatic spider & key highlights */}
        <spotLight
          position={[0, 12.5, 3.5]}
          angle={0.62}
          penumbra={0.65}
          intensity={140}
          distance={30}
          decay={1.6}
          color="#f8fafc"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0002}
        />

        {/* Main overhead directional key light casting soft shadows across 88 keys */}
        <directionalLight
          position={[0, 11, 4.5]}
          intensity={1.55}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-7.8}
          shadow-camera-right={7.8}
          shadow-camera-top={3.5}
          shadow-camera-bottom={-3.5}
          shadow-camera-near={1}
          shadow-camera-far={22}
          shadow-bias={-0.0002}
        />

        {/* Rear rim light generating specular glints on polished ebony, fallboard & spider */}
        <directionalLight position={[0, 6.5, -6.5]} intensity={1.35} color="#e2e8f0" />

        {/* Subtle front fill for spider optical lenses, brass rings & chelicerae */}
        <directionalLight position={[0.8, 3.2, 6.5]} intensity={0.62} color="#f1f5f9" />

        {/* Flank fill lights */}
        <directionalLight position={[-7.5, 4.5, 2]} intensity={0.55} color="#e0e7ff" />
        <directionalLight position={[7.5, 4.5, 2]} intensity={0.55} color="#e0e7ff" />

        {/* Studio reflections for glossy clearcoat on keys & carbon/titanium spider */}
        <Environment preset="studio" environmentIntensity={isCyber ? 0.78 : 0.88} />

        {/* 88-Key Concert Grand Keyboard assembly */}
        <PianoKeyboard ref={handleRef} position={[0, 0, 0]} />

        {/* Falling Notes Waterfall (Synthesia / Black MIDI style) */}
        <FallingNotes />

        {/* Blender-Crafted 10-Legged Robotic Piano Spider */}
        <Suspense fallback={null}>
          <Spider />
        </Suspense>

        {/* Ground shadow under piano */}
        <ContactShadows
          position={[0, -0.14, 0]}
          opacity={0.75}
          scale={16}
          blur={2.4}
          far={3.5}
          resolution={1024}
          color="#000000"
        />

        {/* Subtle dark ground floor plane */}
        <mesh position={[0, -0.15, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial
            color={isCyber ? '#323438' : '#08090d'}
            roughness={isCyber ? 0.95 : 0.85}
            metalness={isCyber ? 0.0 : 0.1}
          />
        </mesh>

        {/* Smooth damped camera controls + mode rig */}
        <OrbitControls
          ref={controlsRef}
          enabled={cameraMode === 'free'}
          target={CAMERA_TARGET}
          enableDamping
          dampingFactor={0.06}
          minDistance={1.5}
          maxDistance={28}
          maxPolarAngle={Math.PI / 2 - 0.03}
        />
        <CameraRig controlsRef={controlsRef} />
      </Canvas>

      {/* Subtle studio vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, transparent 54%, rgba(3, 4, 7, 0.72) 100%)',
        }}
      />
    </div>
  )
}
