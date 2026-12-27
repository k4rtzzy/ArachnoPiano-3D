import { useRef, useMemo, useEffect, type FC } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { usePianoStore } from '../../store/usePianoStore'
import {
  ikSolver,
  computeSegmentFrame,
  type LegJoints,
} from '../../utils/ikSolver'
import {
  LEG_SPECS,
  ORDERED_LEG_IDS,
  SpiderChoreographer,
  type ChoreographyOutput,
} from '../../utils/choreography'
import { pianoAudio } from '../../audio/pianoAudio'
import { spiderTelemetry } from '../../utils/spiderTelemetry'

const SPIDER_GLB_URL = '/models/spider/robo-spider.glb'

// Reference lengths matching scripts/build_spider_model.py
const REF_FEMUR_LEN = 1.22
const REF_TIBIA_LEN = 1.24
const REF_TARSUS_LEN = 1.04

// Scratch vectors & matrices for zero-GC physics & actuator transforms
const _UP_Y = new THREE.Vector3(0, 1, 0)
const _bodyPos = new THREE.Vector3(0, 1.06, -0.18)
const _bodyUp = new THREE.Vector3(0, 1, 0)
const _rootWorld = new THREE.Vector3()
const _poleWorld = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _quatTibia = new THREE.Quaternion()
const _quatTarsus = new THREE.Quaternion()
const _bodyQuat = new THREE.Quaternion()
const _bodyEuler = new THREE.Euler()

const _coxaDir = new THREE.Vector3()
const _coxaX = new THREE.Vector3()
const _coxaMat = new THREE.Matrix4()

const _dorsalVec = new THREE.Vector3()
const _ventralF = new THREE.Vector3()
const _ventralT = new THREE.Vector3()

const _actA = new THREE.Vector3()
const _actB = new THREE.Vector3()
const _actDir = new THREE.Vector3()
const _actQuat = new THREE.Quaternion()

function updateTelescopingPiston(
  a: THREE.Vector3,
  b: THREE.Vector3,
  barrel: THREE.Object3D | null,
  mid: THREE.Object3D | null,
  rod: THREE.Object3D | null
): void {
  _actDir.subVectors(b, a)
  const dist = _actDir.length()
  if (dist < 1e-4) return
  _actDir.multiplyScalar(1 / dist)
  _actQuat.setFromUnitVectors(_UP_Y, _actDir)

  if (barrel) {
    barrel.position.copy(a)
    barrel.quaternion.copy(_actQuat)
  }
  if (mid) {
    mid.position.addVectors(a, b).multiplyScalar(0.5)
    mid.quaternion.copy(_actQuat)
    // Smoothly hide intermediate sleeve if piston is very compressed (< 0.34)
    mid.visible = dist > 0.32
  }
  if (rod) {
    rod.position.copy(b)
    rod.quaternion.copy(_actQuat)
  }
}

/**
 * Clones a named modular sub-assembly from the Blender GLB scene,
 * configures shadow casting and physical optical lens transparency.
 */
function clonePart(rootScene: THREE.Object3D, partName: string): THREE.Object3D {
  const source = rootScene.getObjectByName(partName)
  if (!source) {
    console.warn(`Spider GLB part missing: ${partName}`)
    return new THREE.Group()
  }

  const clone = source.clone(true)
  clone.position.set(0, 0, 0)
  clone.rotation.set(0, 0, 0)
  clone.scale.set(1, 1, 1)

  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh
      const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial
      const isGlass = mat?.name === 'Mat_OpticGlass'
      mesh.castShadow = !isGlass
      mesh.receiveShadow = !isGlass

      if (mat) {
        if ('envMapIntensity' in mat) {
          mat.envMapIntensity = 1.35
        }
        if (isGlass) {
          mat.transparent = true
          mat.opacity = 0.22
          mat.depthWrite = false
          mat.roughness = 0.03
        }
      }
    }
  })

  return clone
}

interface LegRefs {
  coxa: THREE.Group | null
  knee1: THREE.Group | null
  knee2: THREE.Group | null
  tip: THREE.Group | null
  femur: THREE.Group | null
  femurDorsalCollar: THREE.Group | null
  femurVentralCollar: THREE.Group | null
  tibia: THREE.Group | null
  tibiaCollar: THREE.Group | null
  tarsus: THREE.Group | null
  femurBarrel: THREE.Group | null
  femurMid: THREE.Group | null
  femurRod: THREE.Group | null
  kneeBarrel: THREE.Group | null
  kneeMid: THREE.Group | null
  kneeRod: THREE.Group | null
}

export const Spider: FC = () => {
  const gltf = useGLTF(SPIDER_GLB_URL)
  const visualTheme = usePianoStore((s) => s.visualTheme)
  const isCyber = visualTheme === 'cyber'

  const bodyGroupRef = useRef<THREE.Group>(null)
  const abdomenGroupRef = useRef<THREE.Group>(null)

  const choreographer = useMemo(() => new SpiderChoreographer(), [])
  const legJointsPool = useMemo<LegJoints[]>(
    () =>
      ORDERED_LEG_IDS.map(() => [
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]),
    []
  )

  // Instantiate modular Blender PBR assemblies once
  const spiderInstances = useMemo(() => {
    const cephalo = clonePart(gltf.scene, 'Cephalothorax')
    const abdomen = clonePart(gltf.scene, 'Abdomen')
    const legs = ORDERED_LEG_IDS.map(() => ({
      coxa: clonePart(gltf.scene, 'CoxaTurret'),
      femur: clonePart(gltf.scene, 'FemurSpar'),
      femurDorsalCollar: clonePart(gltf.scene, 'FemurDorsalCollar'),
      femurVentralCollar: clonePart(gltf.scene, 'FemurVentralCollar'),
      knee1: clonePart(gltf.scene, 'KneeServo'),
      tibia: clonePart(gltf.scene, 'TibiaSpar'),
      tibiaCollar: clonePart(gltf.scene, 'TibiaCollar'),
      knee2: clonePart(gltf.scene, 'KneeServo'),
      tarsus: clonePart(gltf.scene, 'TarsusSpar'),
      tip: clonePart(gltf.scene, 'StrikerTip'),
      femurBarrel: clonePart(gltf.scene, 'ActuatorBarrel'),
      femurMid: clonePart(gltf.scene, 'ActuatorMidSleeve'),
      femurRod: clonePart(gltf.scene, 'ActuatorRod'),
      kneeBarrel: clonePart(gltf.scene, 'ActuatorBarrel'),
      kneeMid: clonePart(gltf.scene, 'ActuatorMidSleeve'),
      kneeRod: clonePart(gltf.scene, 'ActuatorRod'),
    }))
    return { cephalo, abdomen, legs }
  }, [gltf.scene])

  // Subtle theme accent tuning on emissive sensors without sacrificing PBR realism
  useEffect(() => {
    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (!mat) return
        if (mat.name === 'Mat_EmissiveAccent') {
          mat.emissive.set(isCyber ? '#22d3ee' : '#38bdf8')
          mat.emissiveIntensity = isCyber ? 2.4 : 1.6
        } else if (mat.name === 'Mat_CoreGlow') {
          mat.emissive.set(isCyber ? '#f43f5e' : '#e879f9')
          mat.emissiveIntensity = isCyber ? 2.2 : 1.5
        }
      }
    })
  }, [gltf.scene, isCyber])

  const legRefs = useRef<LegRefs[]>(
    ORDERED_LEG_IDS.map(() => ({
      coxa: null,
      knee1: null,
      knee2: null,
      tip: null,
      femur: null,
      femurDorsalCollar: null,
      femurVentralCollar: null,
      tibia: null,
      tibiaCollar: null,
      tarsus: null,
      femurBarrel: null,
      femurMid: null,
      femurRod: null,
      kneeBarrel: null,
      kneeMid: null,
      kneeRod: null,
    }))
  )

  // Rigid-body 2nd-order physics state (position + velocity + strike recoil)
  const phys = useRef({
    bodyX: 0,
    velX: 0,
    bodyY: 1.06,
    velY: 0,
    roll: 0,
    velRoll: 0,
    pitch: 0,
    velPitch: 0,
    yaw: 0,
    velYaw: 0,
    abdomenPitch: 0,
    abdomenYaw: 0,
    prevLegPhases: ORDERED_LEG_IDS.map(() => 'idle'),
    soundingIds: new Set<string>(),
    recentNoteTimestamps: [] as number[],
    lastPlayhead: 0,
    clockAccum: 0,
  })

  const choreoOut = useMemo<ChoreographyOutput>(
    () => ({
      bodyTargetX: 0,
      bodyTargetRoll: 0,
      bodyTargetPitch: 0,
      bassImpactImpulse: 0,
    }),
    []
  )

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.04)
    const state = usePianoStore.getState()
    const p = phys.current
    p.clockAccum += delta

    // 1. Advance track playback & fire synchronized noteOn/noteOff
    if (state.isPlaying && state.arrangedNotes.length > 0) {
      const prevTime = p.lastPlayhead
      if (Math.abs(state.currentTime - prevTime) > 0.25) {
        p.soundingIds.clear()
        state.clearActiveNotes()
        pianoAudio.releaseAll()
        if (state.audioMixMode === 'mix' && state.originalAudioBuffer) {
          pianoAudio.startOriginalTrack(
            state.originalAudioBuffer,
            state.currentTime,
            state.playbackRate,
            true
          )
        }
      }

      const nextTime = state.currentTime + delta * state.playbackRate
      p.lastPlayhead = nextTime

      const notes = state.arrangedNotes
      const activeNow = new Set<number>()

      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]
        const end = n.startTime + n.duration
        if (n.startTime > nextTime + 0.02) break

        if (n.startTime <= nextTime && end > nextTime) {
          activeNow.add(n.pitch)
          if (!p.soundingIds.has(n.id)) {
            p.soundingIds.add(n.id)
            state.noteOn(n.pitch)
            pianoAudio.triggerNoteOn(n.pitch, n.velocity)
            spiderTelemetry.notesPlayed++
            p.recentNoteTimestamps.push(p.clockAccum)
          }
        } else if (end <= nextTime && p.soundingIds.has(n.id)) {
          p.soundingIds.delete(n.id)
        }
      }

      state.activeNotes.forEach((midi) => {
        if (!activeNow.has(midi)) {
          state.noteOff(midi)
          pianoAudio.triggerNoteOff(midi)
        }
      })

      if (nextTime >= state.trackDuration) {
        state.setIsPlaying(false)
        state.setCurrentTime(0)
        state.clearActiveNotes()
        pianoAudio.releaseAll()
        pianoAudio.stopOriginalTrack()
        p.soundingIds.clear()
        p.lastPlayhead = 0
      } else {
        state.setCurrentTime(nextTime)
      }

      choreographer.updateFromTrack(notes, nextTime, p.bodyX, choreoOut)
    } else {
      if (p.soundingIds.size > 0) {
        p.soundingIds.clear()
        state.clearActiveNotes()
        pianoAudio.releaseAll()
        pianoAudio.stopOriginalTrack()
      }
      p.lastPlayhead = state.currentTime
      choreographer.updateFromActiveSet(state.activeNotes, p.clockAccum, p.bodyX, choreoOut)
    }

    const cutoff = p.clockAccum - 1.0
    while (p.recentNoteTimestamps.length > 0 && p.recentNoteTimestamps[0] < cutoff) {
      p.recentNoteTimestamps.shift()
    }
    spiderTelemetry.notesPerSec = p.recentNoteTimestamps.length

    // 2. Rigid-Body Spring-Damper Physics & Newton's 3rd Law Strike Recoil
    const kX = 76
    const cX = 15.8
    const accelX = kX * (choreoOut.bodyTargetX - p.bodyX) - cX * p.velX
    p.velX += accelX * delta
    p.bodyX = THREE.MathUtils.clamp(p.bodyX + p.velX * delta, -4.6, 4.6)

    for (let i = 0; i < ORDERED_LEG_IDS.length; i++) {
      const leg = choreographer.legs[i]
      const prevPhase = p.prevLegPhases[i]
      if (leg.phase === 'strike' && prevPhase !== 'strike') {
        const force = 0.4 + leg.velocity * 0.85
        const leverArmX = leg.currentTipPos.x - p.bodyX
        p.velY += 0.28 * force
        p.velRoll += leverArmX * 0.11 * force
        p.velPitch -= 0.14 * force
      }
      p.prevLegPhases[i] = leg.phase
    }

    if (choreoOut.bassImpactImpulse > 0.35) {
      p.velY -= choreoOut.bassImpactImpulse * 0.85
    }

    const restY = 1.06 + Math.sin(p.clockAccum * 2.3) * 0.015
    const accelY = 165 * (restY - p.bodyY) - 16 * p.velY
    p.velY += accelY * delta
    p.bodyY = THREE.MathUtils.clamp(p.bodyY + p.velY * delta, 0.88, 1.24)

    const targetRoll = THREE.MathUtils.clamp(choreoOut.bodyTargetRoll - accelX * 0.008, -0.24, 0.24)
    const accelRoll = 95 * (targetRoll - p.roll) - 14 * p.velRoll
    p.velRoll += accelRoll * delta
    p.roll = THREE.MathUtils.clamp(p.roll + p.velRoll * delta, -0.28, 0.28)

    const targetPitch = choreoOut.bodyTargetPitch + Math.min(0.08, Math.abs(p.velX) * 0.012)
    const accelPitch = 100 * (targetPitch - p.pitch) - 15 * p.velPitch
    p.velPitch += accelPitch * delta
    p.pitch = THREE.MathUtils.clamp(p.pitch + p.velPitch * delta, -0.22, 0.22)

    const targetYaw = THREE.MathUtils.clamp(p.velX * 0.035, -0.18, 0.18)
    const accelYaw = 70 * (targetYaw - p.yaw) - 12 * p.velYaw
    p.velYaw += accelYaw * delta
    p.yaw += p.velYaw * delta

    spiderTelemetry.bodyX = p.bodyX

    _bodyPos.set(p.bodyX, p.bodyY, -0.18)
    _bodyEuler.set(p.pitch, p.yaw, p.roll, 'YXZ')
    _bodyQuat.setFromEuler(_bodyEuler)
    _bodyUp.copy(_UP_Y).applyQuaternion(_bodyQuat).normalize()

    if (bodyGroupRef.current) {
      bodyGroupRef.current.position.copy(_bodyPos)
      bodyGroupRef.current.quaternion.copy(_bodyQuat)
    }

    // Inertial counterweight abdomen pivoting on Cardan waist joint
    if (abdomenGroupRef.current) {
      p.abdomenPitch = THREE.MathUtils.damp(
        p.abdomenPitch,
        -p.pitch * 0.75 - p.velY * 0.08,
        6.0,
        delta
      )
      p.abdomenYaw = THREE.MathUtils.damp(p.abdomenYaw, -p.velX * 0.04, 5.5, delta)
      abdomenGroupRef.current.rotation.set(p.abdomenPitch, p.abdomenYaw, -p.roll * 0.5)
    }

    // 3. Solve Exact Hybrid IK + Twist-Free Joint Frames + 2-Stage Telescoping Pistons
    for (let i = 0; i < ORDERED_LEG_IDS.length; i++) {
      const legId = ORDERED_LEG_IDS[i]
      const spec = LEG_SPECS[legId]
      const legState = choreographer.legs[i]
      const joints = legJointsPool[i]
      const refs = legRefs.current[i]

      _rootWorld.copy(spec.hipOffset).applyQuaternion(_bodyQuat).add(_bodyPos)
      _poleWorld.copy(spec.poleBias).applyQuaternion(_bodyQuat).normalize()

      ikSolver.solve(_rootWorld, legState.currentTipPos, _poleWorld, spec.lengths, joints, 8)

      const [p0, p1, p2, p3] = joints

      // Coxa Yaw Turret: coaxial with torso socket (_bodyUp), fork opening tracks femur azimuth
      if (refs.coxa) {
        refs.coxa.position.copy(p0)
        _coxaDir.subVectors(p1, p0)
        _coxaDir.addScaledVector(_bodyUp, -_coxaDir.dot(_bodyUp))
        if (_coxaDir.lengthSq() > 1e-6) {
          _coxaDir.normalize()
          _coxaX.crossVectors(_bodyUp, _coxaDir).normalize()
          _coxaMat.makeBasis(_coxaX, _bodyUp, _coxaDir)
          refs.coxa.quaternion.setFromRotationMatrix(_coxaMat)
        }
      }

      // Femur Spar + Dorsal/Ventral Collars + Knee 1 Harmonic Servo
      const len0 = computeSegmentFrame(p0, p1, _poleWorld, _quat)
      if (refs.femur) {
        refs.femur.position.copy(p0)
        refs.femur.quaternion.copy(_quat)
        refs.femur.scale.set(1, len0 / REF_FEMUR_LEN, 1)
      }
      if (refs.femurDorsalCollar) {
        refs.femurDorsalCollar.position.lerpVectors(p0, p1, 0.44)
        refs.femurDorsalCollar.quaternion.copy(_quat)
      }
      if (refs.femurVentralCollar) {
        refs.femurVentralCollar.position.lerpVectors(p0, p1, 0.68)
        refs.femurVentralCollar.quaternion.copy(_quat)
      }
      if (refs.knee1) {
        refs.knee1.position.copy(p1)
        refs.knee1.quaternion.copy(_quat)
      }

      // Tibia Truss Blade + Ventral Collar + Knee 2 Harmonic Servo
      const len1 = computeSegmentFrame(p1, p2, _poleWorld, _quatTibia)
      if (refs.tibia) {
        refs.tibia.position.copy(p1)
        refs.tibia.quaternion.copy(_quatTibia)
        refs.tibia.scale.set(1, len1 / REF_TIBIA_LEN, 1)
      }
      if (refs.tibiaCollar) {
        refs.tibiaCollar.position.lerpVectors(p1, p2, 0.26)
        refs.tibiaCollar.quaternion.copy(_quatTibia)
      }
      if (refs.knee2) {
        refs.knee2.position.copy(p2)
        refs.knee2.quaternion.copy(_quatTibia)
      }

      // Tarsus Coilover Suspension + Tactile Fingertip Pad
      const len2 = computeSegmentFrame(p2, p3, _poleWorld, _quatTarsus)
      const isStriking = legState.phase === 'strike' || legState.phase === 'hold'
      if (refs.tarsus) {
        refs.tarsus.position.copy(p2)
        refs.tarsus.quaternion.copy(_quatTarsus)
        const strikeCompression = legState.phase === 'strike' ? 0.965 : 1.0
        refs.tarsus.scale.set(1, (len2 / REF_TARSUS_LEN) * strikeCompression, 1)
      }
      if (refs.tip) {
        refs.tip.position.copy(p3)
        refs.tip.quaternion.copy(_quatTarsus)
        const padSquash = isStriking ? 0.88 : 1.0
        refs.tip.scale.set(isStriking ? 1.08 : 1.0, padSquash, isStriking ? 1.08 : 1.0)
      }

      // Working Actuator 1: Torso Shoulder Clevis Lug -> Femur Dorsal Clevis Pin
      _actA
        .copy(spec.hipOffset)
        .add(_dorsalVec.set(spec.side === 'left' ? 0.055 : -0.055, 0.135, 0))
        .applyQuaternion(_bodyQuat)
        .add(_bodyPos)
      _dorsalVec.set(0, 0, 1).applyQuaternion(_quat)
      _actB.lerpVectors(p0, p1, 0.44).addScaledVector(_dorsalVec, 0.056)
      updateTelescopingPiston(
        _actA,
        _actB,
        refs.femurBarrel,
        refs.femurMid,
        refs.femurRod
      )

      // Working Actuator 2: Femur Ventral Clevis Pin -> Tibia Ventral Horn Pin
      _ventralF.set(0, 0, -1).applyQuaternion(_quat)
      _actA.lerpVectors(p0, p1, 0.68).addScaledVector(_ventralF, 0.056)
      _ventralT.set(0, 0, -1).applyQuaternion(_quatTibia)
      _actB.lerpVectors(p1, p2, 0.26).addScaledVector(_ventralT, 0.056)
      updateTelescopingPiston(
        _actA,
        _actB,
        refs.kneeBarrel,
        refs.kneeMid,
        refs.kneeRod
      )
    }
  })

  return (
    <group>
      {/* Sculpted Blender Cephalothorax & Cardan Abdomen Counterweight */}
      <group ref={bodyGroupRef} position={[0, 1.06, -0.18]}>
        <primitive object={spiderInstances.cephalo} />
        <group ref={abdomenGroupRef} position={[0, 0.04, -0.34]}>
          <primitive object={spiderInstances.abdomen} />
        </group>
      </group>

      {/* 10 Physical Articulated Legs with Harmonic Servos & 2-Stage Hydraulics */}
      {ORDERED_LEG_IDS.map((legId, idx) => {
        const inst = spiderInstances.legs[idx]
        return (
          <group key={legId}>
            <group ref={(el) => { legRefs.current[idx].coxa = el }}>
              <primitive object={inst.coxa} />
            </group>
            <group ref={(el) => { legRefs.current[idx].femur = el }}>
              <primitive object={inst.femur} />
            </group>
            <group ref={(el) => { legRefs.current[idx].femurDorsalCollar = el }}>
              <primitive object={inst.femurDorsalCollar} />
            </group>
            <group ref={(el) => { legRefs.current[idx].femurVentralCollar = el }}>
              <primitive object={inst.femurVentralCollar} />
            </group>
            <group ref={(el) => { legRefs.current[idx].knee1 = el }}>
              <primitive object={inst.knee1} />
            </group>
            <group ref={(el) => { legRefs.current[idx].tibia = el }}>
              <primitive object={inst.tibia} />
            </group>
            <group ref={(el) => { legRefs.current[idx].tibiaCollar = el }}>
              <primitive object={inst.tibiaCollar} />
            </group>
            <group ref={(el) => { legRefs.current[idx].knee2 = el }}>
              <primitive object={inst.knee2} />
            </group>
            <group ref={(el) => { legRefs.current[idx].tarsus = el }}>
              <primitive object={inst.tarsus} />
            </group>
            <group ref={(el) => { legRefs.current[idx].tip = el }}>
              <primitive object={inst.tip} />
            </group>

            {/* Actuator 1: Shoulder -> Femur Dorsal */}
            <group ref={(el) => { legRefs.current[idx].femurBarrel = el }}>
              <primitive object={inst.femurBarrel} />
            </group>
            <group ref={(el) => { legRefs.current[idx].femurMid = el }}>
              <primitive object={inst.femurMid} />
            </group>
            <group ref={(el) => { legRefs.current[idx].femurRod = el }}>
              <primitive object={inst.femurRod} />
            </group>

            {/* Actuator 2: Femur Ventral -> Tibia Ventral */}
            <group ref={(el) => { legRefs.current[idx].kneeBarrel = el }}>
              <primitive object={inst.kneeBarrel} />
            </group>
            <group ref={(el) => { legRefs.current[idx].kneeMid = el }}>
              <primitive object={inst.kneeMid} />
            </group>
            <group ref={(el) => { legRefs.current[idx].kneeRod = el }}>
              <primitive object={inst.kneeRod} />
            </group>
          </group>
        )
      })}
    </group>
  )
}

useGLTF.preload(SPIDER_GLB_URL)
