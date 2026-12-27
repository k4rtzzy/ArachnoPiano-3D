import * as THREE from 'three'

export type LegJoints = [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]
export type LegLengths = [number, number, number]

export interface IKSolveResult {
  clamped: boolean
  reached: boolean
}

const _UP_Y = new THREE.Vector3(0, 1, 0)

/**
 * 3D Inverse Kinematics solver for 3-segment spider legs using FABRIK
 * with pole vector plane projection, continuous arch enforcement, and
 * exact analytical 2-bone closure on the distal triangle [knee1, knee2, tip].
 *
 * Pre-allocates all temporary vectors to ensure 0 GC allocations inside
 * the 60-120 FPS animation render loop.
 */
export class LegIKSolver {
  private readonly _vTargetClamped = new THREE.Vector3()
  private readonly _vRootToTarget = new THREE.Vector3()
  private readonly _vDir = new THREE.Vector3()
  private readonly _vPoleNorm = new THREE.Vector3()
  private readonly _vPlaneNorm = new THREE.Vector3()
  private readonly _vPlaneUp = new THREE.Vector3()
  private readonly _vProj = new THREE.Vector3()
  private readonly _vTemp = new THREE.Vector3()
  private readonly _v13 = new THREE.Vector3()
  private readonly _vOut13 = new THREE.Vector3()

  public solve(
    root: THREE.Vector3,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    lengths: LegLengths,
    outJoints: LegJoints,
    iterations = 10
  ): IKSolveResult {
    const l0 = lengths[0]
    const l1 = lengths[1]
    const l2 = lengths[2]
    const totalLength = l0 + l1 + l2

    outJoints[0].copy(root)

    this._vRootToTarget.subVectors(target, root)
    const dist = this._vRootToTarget.length()

    // Safe distance clamping to 98.8% of total reach to avoid straight-line singularities
    const maxReach = totalLength * 0.988
    let clamped = false

    if (dist > maxReach) {
      this._vTargetClamped
        .copy(root)
        .addScaledVector(this._vRootToTarget, maxReach / (dist > 1e-6 ? dist : 1))
      clamped = true
    } else if (dist < 0.08) {
      this._vTargetClamped.copy(root).addScaledVector(pole, 0.08)
      clamped = true
    } else {
      this._vTargetClamped.copy(target)
    }

    const t = this._vTargetClamped
    this._vDir.subVectors(t, root).normalize()
    this._vPoleNorm.copy(pole).normalize()

    // Bending plane normal N = dir x pole
    this._vPlaneNorm.crossVectors(this._vDir, this._vPoleNorm)
    if (this._vPlaneNorm.lengthSq() < 1e-6) {
      this._vPlaneNorm.set(0, 0, 1).cross(this._vDir)
      if (this._vPlaneNorm.lengthSq() < 1e-6) {
        this._vPlaneNorm.set(1, 0, 0).cross(this._vDir)
      }
    }
    this._vPlaneNorm.normalize()

    // In-plane upward vector perpendicular to chord
    this._vPlaneUp.crossVectors(this._vPlaneNorm, this._vDir).normalize()
    if (this._vPlaneUp.dot(this._vPoleNorm) < 0) {
      this._vPlaneUp.negate()
    }

    const p0 = outJoints[0]
    const p1 = outJoints[1]
    const p2 = outJoints[2]
    const p3 = outJoints[3]

    // Initial arched seed
    p1.copy(p0)
      .addScaledVector(this._vDir, l0 * 0.36)
      .addScaledVector(this._vPlaneUp, l0 * 0.93)

    p2.copy(p1)
      .addScaledVector(this._vDir, l1 * 0.62)
      .addScaledVector(this._vPlaneUp, -l1 * 0.28)

    p3.copy(t)

    // FABRIK iterative relaxation
    for (let i = 0; i < iterations; i++) {
      p3.copy(t)

      this._vTemp.subVectors(p2, p3)
      let len = this._vTemp.length()
      p2.copy(p3).addScaledVector(this._vTemp, l2 / (len > 1e-6 ? len : 1))

      this._vTemp.subVectors(p1, p2)
      len = this._vTemp.length()
      p1.copy(p2).addScaledVector(this._vTemp, l1 / (len > 1e-6 ? len : 1))

      p0.copy(root)

      this._vTemp.subVectors(p1, p0)
      len = this._vTemp.length()
      p1.copy(p0).addScaledVector(this._vTemp, l0 / (len > 1e-6 ? len : 1))

      // Project p1 onto bending plane and enforce elevated arch before distal pass
      this._vProj.subVectors(p1, root)
      p1.addScaledVector(this._vPlaneNorm, -this._vProj.dot(this._vPlaneNorm))
      const dotUp = this._vProj.dot(this._vPlaneUp)
      const minElevation = 0.26 * l0
      if (dotUp < minElevation) {
        p1.addScaledVector(this._vPlaneUp, minElevation - dotUp)
      }
      // Re-normalize p1 onto exact sphere of radius l0 around root
      this._vTemp.subVectors(p1, p0)
      len = this._vTemp.length()
      p1.copy(p0).addScaledVector(this._vTemp, l0 / (len > 1e-6 ? len : 1))

      this._vTemp.subVectors(p2, p1)
      len = this._vTemp.length()
      p2.copy(p1).addScaledVector(this._vTemp, l1 / (len > 1e-6 ? len : 1))

      this._vProj.subVectors(p2, root)
      p2.addScaledVector(this._vPlaneNorm, -this._vProj.dot(this._vPlaneNorm))

      this._vTemp.subVectors(p3, p2)
      len = this._vTemp.length()
      p3.copy(p2).addScaledVector(this._vTemp, l2 / (len > 1e-6 ? len : 1))
    }

    // Final exact rigid-body closure:
    // 1. Lock p3 to clamped target
    p3.copy(t)

    // 2. Ensure p1 is strictly at distance l0 from p0 in the bending plane
    this._vProj.subVectors(p1, p0)
    p1.addScaledVector(this._vPlaneNorm, -this._vProj.dot(this._vPlaneNorm))
    this._vTemp.subVectors(p1, p0)
    let len0 = this._vTemp.length()
    p1.copy(p0).addScaledVector(this._vTemp, l0 / (len0 > 1e-6 ? len0 : 1))

    // 3. Guarantee p1->p3 distance is strictly reachable by (l1, l2)
    this._v13.subVectors(p3, p1)
    let d13 = this._v13.length()
    const maxDist13 = l1 + l2 - 0.008
    const minDist13 = Math.abs(l1 - l2) + 0.035

    if (d13 > maxDist13 && d13 > 1e-6) {
      // Gently pull p1 toward target along bending plane while keeping ||p1 - p0|| == l0
      const pull = Math.min(0.65, (d13 - maxDist13) / l0)
      p1.lerp(p3, pull * 0.45)
      this._vProj.subVectors(p1, p0)
      p1.addScaledVector(this._vPlaneNorm, -this._vProj.dot(this._vPlaneNorm))
      this._vTemp.subVectors(p1, p0)
      len0 = this._vTemp.length()
      p1.copy(p0).addScaledVector(this._vTemp, l0 / (len0 > 1e-6 ? len0 : 1))
      this._v13.subVectors(p3, p1)
      d13 = this._v13.length()
    }

    // 4. Analytical Law-of-Cosines closure for p2 so ||p2-p1|| == l1 and ||p3-p2|| == l2 exactly
    if (d13 > 1e-5) {
      const clampedD13 = Math.min(maxDist13, Math.max(minDist13, d13))
      const dir13 = this._v13.multiplyScalar(1 / d13)
      const cosA = THREE.MathUtils.clamp(
        (l1 * l1 + clampedD13 * clampedD13 - l2 * l2) / (2 * l1 * clampedD13),
        -0.998,
        0.998
      )
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))

      // Outward/dorsal perpendicular to p1->p3 inside the bending plane
      this._vOut13.copy(this._vPlaneNorm).cross(dir13)
      if (this._vOut13.lengthSq() < 1e-6) {
        this._vOut13.copy(this._vPoleNorm)
      } else {
        this._vOut13.normalize()
      }
      if (this._vOut13.dot(this._vPoleNorm) < 0) {
        this._vOut13.negate()
      }

      p2.copy(p1)
        .addScaledVector(dir13, l1 * cosA)
        .addScaledVector(this._vOut13, l1 * sinA)
    }

    const reached = p3.distanceTo(target) < 0.05
    return { clamped, reached }
  }
}

export const ikSolver = new LegIKSolver()

// Scratch variables for zero-GC segment transform & frame calculation
const _segDir = new THREE.Vector3()
const _xAxis = new THREE.Vector3()
const _zAxis = new THREE.Vector3()
const _basisMat = new THREE.Matrix4()

/**
 * Computes midpoint, orientation quaternion, and length for a cylinder segment connecting pA to pB.
 */
export function computeSegmentTransform(
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  outMid: THREE.Vector3,
  outQuat: THREE.Quaternion
): number {
  _segDir.subVectors(pB, pA)
  const len = _segDir.length()
  if (len > 1e-6) {
    _segDir.multiplyScalar(1 / len)
    outQuat.setFromUnitVectors(_UP_Y, _segDir)
  } else {
    outQuat.identity()
  }
  outMid.addVectors(pA, pB).multiplyScalar(0.5)
  return len
}

/**
 * Computes twist-free orthonormal segment frame matching the Blender GLB leg part axes:
 *   - local +Y = bone direction (pA -> pB)
 *   - local +X = hinge axle perpendicular to bending plane
 *   - local +Z = dorsal direction (guaranteed dot(+Z, pole) >= 0 on both left and right sides)
 * Returns segment length.
 */
export function computeSegmentFrame(
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  pole: THREE.Vector3,
  outQuat: THREE.Quaternion
): number {
  _segDir.subVectors(pB, pA)
  const len = _segDir.length()
  if (len < 1e-6) {
    outQuat.identity()
    return 0
  }
  _segDir.multiplyScalar(1 / len)

  _xAxis.crossVectors(_segDir, pole)
  if (_xAxis.lengthSq() < 1e-6) {
    _xAxis.set(1, 0, 0).cross(_segDir)
    if (_xAxis.lengthSq() < 1e-6) {
      _xAxis.set(0, 0, 1).cross(_segDir)
    }
  }
  _xAxis.normalize()

  _zAxis.crossVectors(_xAxis, _segDir).normalize()
  if (_zAxis.dot(pole) < 0) {
    _xAxis.negate()
    _zAxis.negate()
  }

  _basisMat.makeBasis(_xAxis, _segDir, _zAxis)
  outQuat.setFromRotationMatrix(_basisMat)
  return len
}
