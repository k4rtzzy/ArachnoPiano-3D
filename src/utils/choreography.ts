import * as THREE from 'three'
import type { PianoNoteEvent } from '../types/piano'
import { KEY_BY_MIDI, getKeyStrikePosition } from '../config/pianoLayout'

export type LegId = 'L5' | 'L4' | 'L3' | 'L2' | 'L1' | 'R1' | 'R2' | 'R3' | 'R4' | 'R5'
export type LegPhase = 'idle' | 'lift' | 'strike' | 'hold' | 'release'

export const ORDERED_LEG_IDS: LegId[] = [
  'L5', 'L4', 'L3', 'L2', 'L1',
  'R1', 'R2', 'R3', 'R4', 'R5',
]

export interface LegSpec {
  id: LegId
  side: 'left' | 'right'
  orderIndex: number // 0..9 left to right
  // Attachment point relative to cephalothorax origin
  hipOffset: THREE.Vector3
  // Neutral hover position relative to body X
  restOffsetX: number
  // Strict anatomical horizontal reach bounds relative to body X (prevents cross-body piercing)
  minOffsetX: number
  maxOffsetX: number
  restY: number
  restZ: number
  // Pole direction bias (up + outward)
  poleBias: THREE.Vector3
  // Segment lengths [femur, tibia, tarsus]
  lengths: [number, number, number]
}

export const LEG_SPECS: Record<LegId, LegSpec> = {
  L5: {
    id: 'L5',
    side: 'left',
    orderIndex: 0,
    hipOffset: new THREE.Vector3(-0.34, 0.02, -0.22),
    restOffsetX: -1.85,
    minOffsetX: -2.95,
    maxOffsetX: -0.75,
    restY: 0.36,
    restZ: 0.20,
    poleBias: new THREE.Vector3(-0.75, 1.35, -0.35),
    lengths: [1.32, 1.35, 1.15],
  },
  L4: {
    id: 'L4',
    side: 'left',
    orderIndex: 1,
    hipOffset: new THREE.Vector3(-0.40, 0.03, -0.10),
    restOffsetX: -1.35,
    minOffsetX: -2.65,
    maxOffsetX: -0.45,
    restY: 0.38,
    restZ: 0.32,
    poleBias: new THREE.Vector3(-0.70, 1.40, -0.15),
    lengths: [1.26, 1.28, 1.08],
  },
  L3: {
    id: 'L3',
    side: 'left',
    orderIndex: 2,
    hipOffset: new THREE.Vector3(-0.42, 0.04, 0.03),
    restOffsetX: -0.90,
    minOffsetX: -2.25,
    maxOffsetX: -0.22,
    restY: 0.38,
    restZ: 0.40,
    poleBias: new THREE.Vector3(-0.60, 1.45, 0.05),
    lengths: [1.22, 1.24, 1.04],
  },
  L2: {
    id: 'L2',
    side: 'left',
    orderIndex: 3,
    hipOffset: new THREE.Vector3(-0.38, 0.04, 0.16),
    restOffsetX: -0.50,
    minOffsetX: -1.85,
    maxOffsetX: -0.04,
    restY: 0.36,
    restZ: 0.46,
    poleBias: new THREE.Vector3(-0.48, 1.48, 0.22),
    lengths: [1.18, 1.20, 1.00],
  },
  L1: {
    id: 'L1',
    side: 'left',
    orderIndex: 4,
    hipOffset: new THREE.Vector3(-0.28, 0.03, 0.27),
    restOffsetX: -0.18,
    minOffsetX: -1.45,
    maxOffsetX: 0.02,
    restY: 0.35,
    restZ: 0.50,
    poleBias: new THREE.Vector3(-0.32, 1.45, 0.35),
    lengths: [1.14, 1.16, 0.96],
  },
  R1: {
    id: 'R1',
    side: 'right',
    orderIndex: 5,
    hipOffset: new THREE.Vector3(0.28, 0.03, 0.27),
    restOffsetX: 0.18,
    minOffsetX: -0.02,
    maxOffsetX: 1.45,
    restY: 0.35,
    restZ: 0.50,
    poleBias: new THREE.Vector3(0.32, 1.45, 0.35),
    lengths: [1.14, 1.16, 0.96],
  },
  R2: {
    id: 'R2',
    side: 'right',
    orderIndex: 6,
    hipOffset: new THREE.Vector3(0.38, 0.04, 0.16),
    restOffsetX: 0.50,
    minOffsetX: 0.04,
    maxOffsetX: 1.85,
    restY: 0.36,
    restZ: 0.46,
    poleBias: new THREE.Vector3(0.48, 1.48, 0.22),
    lengths: [1.18, 1.20, 1.00],
  },
  R3: {
    id: 'R3',
    side: 'right',
    orderIndex: 7,
    hipOffset: new THREE.Vector3(0.42, 0.04, 0.03),
    restOffsetX: 0.90,
    minOffsetX: 0.22,
    maxOffsetX: 2.25,
    restY: 0.38,
    restZ: 0.40,
    poleBias: new THREE.Vector3(0.60, 1.45, 0.05),
    lengths: [1.22, 1.24, 1.04],
  },
  R4: {
    id: 'R4',
    side: 'right',
    orderIndex: 8,
    hipOffset: new THREE.Vector3(0.40, 0.03, -0.10),
    restOffsetX: 1.35,
    minOffsetX: 0.45,
    maxOffsetX: 2.65,
    restY: 0.38,
    restZ: 0.32,
    poleBias: new THREE.Vector3(0.70, 1.40, -0.15),
    lengths: [1.26, 1.28, 1.08],
  },
  R5: {
    id: 'R5',
    side: 'right',
    orderIndex: 9,
    hipOffset: new THREE.Vector3(0.34, 0.02, -0.22),
    restOffsetX: 1.85,
    minOffsetX: 0.75,
    maxOffsetX: 2.95,
    restY: 0.36,
    restZ: 0.20,
    poleBias: new THREE.Vector3(0.75, 1.35, -0.35),
    lengths: [1.32, 1.35, 1.15],
  },
}

export interface LegRuntimeState {
  id: LegId
  phase: LegPhase
  assignedNoteId: string | null
  assignedMidi: number | null
  noteStartTime: number
  noteEndTime: number
  velocity: number
  liftStartTime: number
  releaseStartTime: number
  startPos: THREE.Vector3
  targetPos: THREE.Vector3
  currentTipPos: THREE.Vector3
}

export interface ChoreographyOutput {
  bodyTargetX: number
  bodyTargetRoll: number
  bodyTargetPitch: number
  bassImpactImpulse: number
}

interface CandidateNote {
  id: string
  midi: number
  x: number
  startTime: number
  endTime: number
  velocity: number
}

export const LOOKAHEAD_SEC = 0.22
const BODY_LOOKAHEAD_SEC = 0.40
const RELEASE_DURATION_SEC = 0.14
const KEY_DEPRESS_Y = 0.055

const _tempStrike = new THREE.Vector3()
const _tempRest = new THREE.Vector3()

/**
 * Computes assignment cost for leg `legIdx` taking a key at `noteX`.
 * Returns Infinity if the key violates the leg's anatomical side/reach bounds,
 * preventing left legs from piercing across to the right side or vice versa.
 */
function computeLegNoteCost(
  leg: LegRuntimeState,
  legIdx: number,
  note: CandidateNote,
  bodyX: number
): number {
  const spec = LEG_SPECS[leg.id]
  const dx = note.x - bodyX
  if (dx < spec.minOffsetX || dx > spec.maxOffsetX) {
    return Infinity
  }

  let cost = Math.abs(dx - spec.restOffsetX)

  // Soft penalty when inner front legs (L1/R1) reach slightly across centerline
  if ((legIdx < 5 && dx > 0) || (legIdx >= 5 && dx < 0)) {
    cost += 0.45
  }

  // Slight continuity preference so a leg already lifting toward this note keeps it
  if (leg.assignedNoteId === note.id) {
    cost -= 0.25
  }

  return cost
}

/**
 * Exact 1D monotonic non-crossing assignment DP between ordered legs `[legLo..legHi]`
 * and X-sorted notes `notes`. Maximizes assigned note count first, then minimizes total cost.
 */
function solveIntervalDP(
  legs: LegRuntimeState[],
  legLo: number,
  legHi: number,
  notes: CandidateNote[],
  bodyX: number
): Array<{ legIdx: number; note: CandidateNote }> {
  const m = legHi - legLo + 1
  const k = notes.length
  if (m <= 0 || k <= 0) return []

  // dpCount[i][j] = max notes matched using first i legs and first j notes
  // dpCost[i][j]  = min cost achieving dpCount[i][j]
  const stride = k + 1
  const dpCount = new Int16Array((m + 1) * stride)
  const dpCost = new Float64Array((m + 1) * stride)
  const choice = new Uint8Array((m + 1) * stride) // 0: skip leg, 1: skip note, 2: match (i-1, j-1)

  for (let i = 1; i <= m; i++) {
    const legIdx = legLo + i - 1
    const leg = legs[legIdx]

    for (let j = 1; j <= k; j++) {
      const idx = i * stride + j
      const upIdx = (i - 1) * stride + j
      const leftIdx = i * stride + (j - 1)

      // Option A: leave leg i-1 unused
      let bestCount = dpCount[upIdx]
      let bestCost = dpCost[upIdx]
      let bestChoice = 0

      // Option B: skip note j-1
      if (
        dpCount[leftIdx] > bestCount ||
        (dpCount[leftIdx] === bestCount && dpCost[leftIdx] < bestCost)
      ) {
        bestCount = dpCount[leftIdx]
        bestCost = dpCost[leftIdx]
        bestChoice = 1
      }

      // Option C: match leg i-1 to note j-1
      const c = computeLegNoteCost(leg, legIdx, notes[j - 1], bodyX)
      if (Number.isFinite(c)) {
        const diagIdx = (i - 1) * stride + (j - 1)
        const candCount = dpCount[diagIdx] + 1
        const candCost = dpCost[diagIdx] + c
        if (candCount > bestCount || (candCount === bestCount && candCost < bestCost)) {
          bestCount = candCount
          bestCost = candCost
          bestChoice = 2
        }
      }

      dpCount[idx] = bestCount
      dpCost[idx] = bestCost
      choice[idx] = bestChoice
    }
  }

  // Backtrack matched pairs
  const result: Array<{ legIdx: number; note: CandidateNote }> = []
  let i = m
  let j = k
  while (i > 0 && j > 0) {
    const ch = choice[i * stride + j]
    if (ch === 2) {
      result.push({ legIdx: legLo + i - 1, note: notes[j - 1] })
      i--
      j--
    } else if (ch === 0) {
      i--
    } else {
      j--
    }
  }
  result.reverse()
  return result
}

export class SpiderChoreographer {
  public readonly legs: LegRuntimeState[]
  private readonly noteToLeg = new Map<string, number>() // note.id -> leg orderIndex
  private lastTime = -1

  constructor() {
    this.legs = ORDERED_LEG_IDS.map((id) => {
      const spec = LEG_SPECS[id]
      const initPos = new THREE.Vector3(spec.restOffsetX, spec.restY, spec.restZ)
      return {
        id,
        phase: 'idle',
        assignedNoteId: null,
        assignedMidi: null,
        noteStartTime: 0,
        noteEndTime: 0,
        velocity: 0,
        liftStartTime: 0,
        releaseStartTime: 0,
        startPos: initPos.clone(),
        targetPos: initPos.clone(),
        currentTipPos: initPos.clone(),
      }
    })
  }

  public reset(): void {
    this.noteToLeg.clear()
    this.lastTime = -1
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]
      const spec = LEG_SPECS[leg.id]
      leg.phase = 'idle'
      leg.assignedNoteId = null
      leg.assignedMidi = null
      leg.startPos.set(spec.restOffsetX, spec.restY, spec.restZ)
      leg.targetPos.copy(leg.startPos)
      leg.currentTipPos.copy(leg.startPos)
    }
  }

  /**
   * Computes optimal bodyTargetX ahead of time so left/right legs stay centered over notes.
   */
  private computeAnticipatoryBodyX(
    activeOrLookahead: CandidateNote[],
    futureNotes: PianoNoteEvent[],
    currentBodyX: number
  ): number {
    const sample = activeOrLookahead.length > 0 ? activeOrLookahead : []
    let minX = Infinity
    let maxX = -Infinity
    let sumX = 0
    let wSum = 0

    for (let i = 0; i < sample.length; i++) {
      const n = sample[i]
      minX = Math.min(minX, n.x)
      maxX = Math.max(maxX, n.x)
      sumX += n.x
      wSum += 1
    }

    // Blend in slightly further lookahead notes (up to BODY_LOOKAHEAD_SEC) for smooth torso anticipation
    for (let i = 0; i < futureNotes.length; i++) {
      const k = KEY_BY_MIDI.get(futureNotes[i].pitch)
      if (!k) continue
      minX = Math.min(minX, k.x)
      maxX = Math.max(maxX, k.x)
      sumX += k.x * 0.45
      wSum += 0.45
    }

    if (wSum <= 0) {
      return currentBodyX * 0.992
    }

    const centroidX = sumX / wSum
    const midSpanX = (minX + maxX) * 0.5
    // Blending centroid with midpoint prevents one extreme bass/treble note from dragging
    // the body away from a cluster, while centering the torso between left and right hands
    return THREE.MathUtils.clamp(centroidX * 0.55 + midSpanX * 0.45, -4.4, 4.4)
  }

  /**
   * Assigns candidate notes to legs with strict global non-crossing & anatomical bounds:
   * - Legs in `strike`/`hold` whose note is still active remain anchored on their keys.
   * - All remaining (`idle`/`release`/`lift`) legs are solved per-interval via exact DP
   *   strictly between anchored legs, guaranteeing 0 crossings and 0 cross-body reaches.
   */
  private allocateNonCrossing(
    candidates: CandidateNote[],
    bodyX: number,
    currentTime: number
  ): void {
    // Sort unique notes left-to-right by physical key X
    const sorted = candidates
      .slice()
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.midi - b.midi))
      .slice(0, 10)

    const candidateById = new Map<string, CandidateNote>()
    for (const c of sorted) candidateById.set(c.id, c)

    // 1. Keep anchored legs (currently depressing a key) unless their note ended OR
    //    body moved so far that holding would force a severe cross-body pierce.
    const anchored: Array<{ legIdx: number; x: number; noteId: string }> = []
    const anchoredNoteIds = new Set<string>()

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]
      if (!leg.assignedNoteId) continue
      const cand = candidateById.get(leg.assignedNoteId)
      const isPressed = leg.phase === 'strike' || leg.phase === 'hold'

      if (!cand) {
        this.noteToLeg.delete(leg.assignedNoteId)
        leg.assignedNoteId = null
        leg.assignedMidi = null
        if (leg.phase !== 'idle') {
          leg.phase = 'release'
          leg.releaseStartTime = currentTime
          leg.startPos.copy(leg.currentTipPos)
        }
        continue
      }

      const spec = LEG_SPECS[leg.id]
      const dx = cand.x - bodyX
      const outOfSideBounds = dx < spec.minOffsetX - 0.03 || dx > spec.maxOffsetX + 0.03

      if (isPressed && !outOfSideBounds) {
        // Verify monotonic ordering with already-kept anchored legs
        const prevAnchored = anchored[anchored.length - 1]
        if (!prevAnchored || prevAnchored.x < cand.x - 1e-4) {
          anchored.push({ legIdx: i, x: cand.x, noteId: cand.id })
          anchoredNoteIds.add(cand.id)
          leg.noteStartTime = cand.startTime
          leg.noteEndTime = cand.endTime
          leg.velocity = cand.velocity
          continue
        }
      }

      // Otherwise mark flexible (either still in 'lift' air phase or needs clean reassignment)
      if (!isPressed) {
        // Leave assignedNoteId briefly for continuity bonus in DP, cleared below if not re-picked
      } else {
        this.noteToLeg.delete(leg.assignedNoteId)
        leg.assignedNoteId = null
        leg.assignedMidi = null
        leg.phase = 'release'
        leg.releaseStartTime = currentTime
        leg.startPos.copy(leg.currentTipPos)
      }
    }

    // 2. Partition remaining unanchored notes into intervals strictly between anchored legs
    const remainingNotes = sorted.filter((n) => !anchoredNoteIds.has(n.id))
    const newAssignments = new Map<number, CandidateNote>()

    for (let k = 0; k <= anchored.length; k++) {
      const legLo = k === 0 ? 0 : anchored[k - 1].legIdx + 1
      const legHi = k === anchored.length ? this.legs.length - 1 : anchored[k].legIdx - 1
      if (legLo > legHi) continue

      const xMin = k === 0 ? -Infinity : anchored[k - 1].x + 0.001
      const xMax = k === anchored.length ? Infinity : anchored[k].x - 0.001

      const intervalNotes = remainingNotes.filter((n) => n.x >= xMin && n.x <= xMax)
      if (intervalNotes.length === 0) continue

      const matched = solveIntervalDP(this.legs, legLo, legHi, intervalNotes, bodyX)
      for (const pair of matched) {
        newAssignments.set(pair.legIdx, pair.note)
      }
    }

    // 3. Apply new assignments & release any flexible legs that weren't re-assigned
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]
      if (leg.assignedNoteId && anchoredNoteIds.has(leg.assignedNoteId)) continue

      const nextNote = newAssignments.get(i)
      if (nextNote) {
        const sameNote = leg.assignedNoteId === nextNote.id
        if (!sameNote) {
          if (leg.assignedNoteId) this.noteToLeg.delete(leg.assignedNoteId)
          this.noteToLeg.set(nextNote.id, i)
          leg.assignedNoteId = nextNote.id
          leg.assignedMidi = nextNote.midi
          leg.noteStartTime = nextNote.startTime
          leg.noteEndTime = nextNote.endTime
          leg.velocity = nextNote.velocity
          leg.liftStartTime = currentTime
          leg.startPos.copy(leg.currentTipPos)
          getKeyStrikePosition(nextNote.midi, leg.targetPos)
          leg.phase = currentTime >= nextNote.startTime ? 'strike' : 'lift'
        } else {
          leg.noteStartTime = nextNote.startTime
          leg.noteEndTime = nextNote.endTime
          leg.velocity = nextNote.velocity
        }
      } else if (leg.assignedNoteId !== null) {
        this.noteToLeg.delete(leg.assignedNoteId)
        leg.assignedNoteId = null
        leg.assignedMidi = null
        if (leg.phase !== 'idle') {
          leg.phase = 'release'
          leg.releaseStartTime = currentTime
          leg.startPos.copy(leg.currentTipPos)
        }
      }
    }
  }

  /**
   * Updates all 10 legs using lookahead note-to-leg allocation without crossings.
   */
  public updateFromTrack(
    notes: PianoNoteEvent[],
    currentTime: number,
    bodyX: number,
    out: ChoreographyOutput
  ): void {
    // Handle seek / scrub jump
    if (this.lastTime >= 0 && Math.abs(currentTime - this.lastTime) > 0.35) {
      this.noteToLeg.clear()
      for (const leg of this.legs) {
        leg.phase = 'idle'
        leg.assignedNoteId = null
        leg.assignedMidi = null
      }
    }
    this.lastTime = currentTime

    const windowEnd = currentTime + LOOKAHEAD_SEC
    const bodyWindowEnd = currentTime + BODY_LOOKAHEAD_SEC

    const candidates: CandidateNote[] = []
    const futureNotes: PianoNoteEvent[] = []
    const seenMidi = new Set<number>()

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i]
      if (n.startTime > bodyWindowEnd) break
      if (n.startTime + n.duration < currentTime - 0.01) continue

      if (n.startTime <= windowEnd) {
        const keyInfo = KEY_BY_MIDI.get(n.pitch)
        if (!keyInfo || seenMidi.has(n.pitch)) continue
        seenMidi.add(n.pitch)
        candidates.push({
          id: n.id,
          midi: n.pitch,
          x: keyInfo.x,
          startTime: n.startTime,
          endTime: n.startTime + n.duration,
          velocity: n.velocity,
        })
      } else {
        futureNotes.push(n)
      }
    }

    // Use actual current bodyX for anatomical side bounds so legs never pierce
    // across the torso while the body is gliding toward targetBodyX.
    const targetBodyX = this.computeAnticipatoryBodyX(candidates, futureNotes, bodyX)

    this.allocateNonCrossing(candidates, bodyX, currentTime)
    this.advanceTrajectories(currentTime, bodyX, targetBodyX, out)
  }

  /**
   * Fallback mode when no track is playing (e.g., manual key clicks or key tests).
   */
  public updateFromActiveSet(
    activeNotes: Set<number>,
    currentTime: number,
    bodyX: number,
    out: ChoreographyOutput
  ): void {
    const candidates: CandidateNote[] = []
    activeNotes.forEach((midi) => {
      const keyInfo = KEY_BY_MIDI.get(midi)
      if (!keyInfo) return
      candidates.push({
        id: `manual-${midi}`,
        midi,
        x: keyInfo.x,
        startTime: currentTime,
        endTime: currentTime + 10,
        velocity: 0.8,
      })
    })

    const targetBodyX = this.computeAnticipatoryBodyX(candidates, [], bodyX)
    this.allocateNonCrossing(candidates, bodyX, currentTime)
    this.advanceTrajectories(currentTime, bodyX, targetBodyX, out)
  }

  private advanceTrajectories(
    currentTime: number,
    bodyX: number,
    anticipatoryBodyX: number,
    out: ChoreographyOutput
  ): void {
    let weightedX = 0
    let totalWeight = 0
    let leftEnergy = 0
    let rightEnergy = 0
    let bassImpulse = 0

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]
      const spec = LEG_SPECS[leg.id]
      _tempRest.set(bodyX + spec.restOffsetX, spec.restY, spec.restZ)

      if (leg.assignedMidi !== null) {
        getKeyStrikePosition(leg.assignedMidi, _tempStrike)
        const timeToStrike = leg.noteStartTime - currentTime

        if (timeToStrike > 0) {
          // Phase 1: Lift (parabolic Bezier arc toward key)
          leg.phase = 'lift'
          const totalLift = Math.max(0.04, leg.noteStartTime - leg.liftStartTime)
          const u = Math.min(1, Math.max(0, 1 - timeToStrike / totalLift))
          const smoothU = u * u * (3 - 2 * u)
          const arcLift = 0.40 * 4 * u * (1 - u)

          leg.currentTipPos.lerpVectors(leg.startPos, _tempStrike, smoothU)
          leg.currentTipPos.y += arcLift
        } else {
          // Phase 2 & 3: Strike & Hold (locked to depressed key surface)
          const elapsed = currentTime - leg.noteStartTime
          leg.phase = elapsed < 0.055 ? 'strike' : 'hold'
          leg.currentTipPos.copy(_tempStrike)
          leg.currentTipPos.y -= KEY_DEPRESS_Y

          if (elapsed < 0.06 && leg.assignedMidi < 54) {
            bassImpulse = Math.max(bassImpulse, leg.velocity)
          }
        }

        const w = leg.phase === 'lift' ? 0.55 : 1.0
        weightedX += _tempStrike.x * w
        totalWeight += w

        if (spec.side === 'left') leftEnergy += leg.velocity * w
        else rightEnergy += leg.velocity * w
      } else if (leg.phase === 'release') {
        // Phase 4: Release (lift back to neutral hover position)
        const u = Math.min(1, (currentTime - leg.releaseStartTime) / RELEASE_DURATION_SEC)
        const smoothU = 1 - Math.pow(1 - u, 2)
        const arcLift = 0.16 * 4 * u * (1 - u)

        leg.currentTipPos.lerpVectors(leg.startPos, _tempRest, smoothU)
        leg.currentTipPos.y += arcLift

        if (u >= 1) {
          leg.phase = 'idle'
        }
      } else {
        // Idle hover with subtle organic breathing
        leg.phase = 'idle'
        const breath = Math.sin(currentTime * 2.2 + i * 0.7) * 0.015
        leg.currentTipPos.lerp(_tempRest, 0.34)
        leg.currentTipPos.y += breath
      }
    }

    // 5. Real-time Spatial Corridor & Non-Crossing Guard:
    //    Ensure airborne legs (idle/release/lift) never lag across the torso centerline
    //    or cross neighboring legs mid-flight while planted legs stay locked to their keys.
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i]
      if (leg.phase === 'strike' || leg.phase === 'hold') continue
      const spec = LEG_SPECS[leg.id]
      leg.currentTipPos.x = THREE.MathUtils.clamp(
        leg.currentTipPos.x,
        bodyX + spec.minOffsetX,
        bodyX + spec.maxOffsetX
      )
    }

    const minLegGap = 0.08
    for (let i = 1; i < this.legs.length; i++) {
      const prev = this.legs[i - 1]
      const curr = this.legs[i]
      if (curr.currentTipPos.x < prev.currentTipPos.x + minLegGap) {
        const currPlanted = curr.phase === 'strike' || curr.phase === 'hold'
        const prevPlanted = prev.phase === 'strike' || prev.phase === 'hold'
        if (!currPlanted && prevPlanted) {
          curr.currentTipPos.x = prev.currentTipPos.x + minLegGap
        } else if (currPlanted && !prevPlanted) {
          prev.currentTipPos.x = curr.currentTipPos.x - minLegGap
        } else if (!currPlanted && !prevPlanted) {
          const mid = (prev.currentTipPos.x + curr.currentTipPos.x) * 0.5
          prev.currentTipPos.x = mid - minLegGap * 0.5
          curr.currentTipPos.x = mid + minLegGap * 0.5
        }
      }
    }
    for (let i = this.legs.length - 2; i >= 0; i--) {
      const curr = this.legs[i]
      const next = this.legs[i + 1]
      if (curr.currentTipPos.x > next.currentTipPos.x - minLegGap) {
        const currPlanted = curr.phase === 'strike' || curr.phase === 'hold'
        if (!currPlanted) {
          curr.currentTipPos.x = next.currentTipPos.x - minLegGap
        }
      }
    }

    if (totalWeight > 0) {
      const activeCenter = weightedX / totalWeight
      out.bodyTargetX = THREE.MathUtils.clamp(
        activeCenter * 0.65 + anticipatoryBodyX * 0.35,
        -4.4,
        4.4
      )
    } else {
      out.bodyTargetX = anticipatoryBodyX
    }

    // Roll toward active side, pitch slightly forward when playing
    out.bodyTargetRoll = THREE.MathUtils.clamp((leftEnergy - rightEnergy) * 0.045, -0.18, 0.18)
    out.bodyTargetPitch = totalWeight > 0 ? Math.min(0.12, totalWeight * 0.022) : 0
    out.bassImpactImpulse = bassImpulse
  }
}
