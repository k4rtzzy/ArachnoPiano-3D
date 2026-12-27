import type * as THREE from 'three'

export interface KeyLayoutInfo {
  midi: number
  noteName: string
  octave: number
  isBlack: boolean
  whiteIndex: number
  x: number
  y: number
  z: number
  width: number
  height: number
  length: number
  strikePosition: THREE.Vector3
}

export type KeyPressHandler = (midi: number) => void

export type PianoTestMode = 'wave' | 'bounce' | 'chords' | 'spider'

export type ArrangementStyle = 'exact' | 'virtuoso'
export type AudioMixMode = 'piano' | 'mix'
export type CameraMode = 'follow' | 'wide' | 'dynamic' | 'free'
export type VisualTheme = 'studio' | 'cyber'
export type TranscriptionEngine = 'basic-pitch' | 'cqt-dsp' | 'demo'

export interface PianoNoteEvent {
  id: string
  pitch: number // MIDI 21..108
  startTime: number // seconds
  duration: number // seconds
  velocity: number // 0..1
}

export interface AnalysisProgress {
  stage: 'idle' | 'decoding' | 'preprocessing' | 'transcribing' | 'postprocessing' | 'ready' | 'error'
  percent: number
  message: string
  engine?: TranscriptionEngine
}

export interface PianoStoreState {
  activeNotes: Set<number>
  hoveredNote: number | null
  isTestRunning: boolean
  testMode: PianoTestMode
  testSpeedMs: number
  showStrikePoints: boolean
  spiderActiveLeg: string | null

  // Audio & Track Playback State
  trackTitle: string | null
  trackDuration: number
  isPlaying: boolean
  currentTime: number
  playbackRate: number
  arrangementStyle: ArrangementStyle
  audioMixMode: AudioMixMode
  cameraMode: CameraMode
  visualTheme: VisualTheme
  showFallingNotes: boolean
  hudVisible: boolean
  analysisProgress: AnalysisProgress

  rawNotes: PianoNoteEvent[]
  arrangedNotes: PianoNoteEvent[]
  noteDensityBuckets: number[]
  originalAudioBuffer: AudioBuffer | null
  transcriptionEngine: TranscriptionEngine | null

  // Actions
  noteOn: (midi: number) => void
  noteOff: (midi: number) => void
  clearActiveNotes: () => void
  setHoveredNote: (midi: number | null) => void
  setTestMode: (mode: PianoTestMode) => void
  setSpiderActiveLeg: (legId: string | null) => void
  startTest: (mode?: PianoTestMode) => void
  stopTest: () => void
  setTestSpeed: (speedMs: number) => void
  setShowStrikePoints: (show: boolean) => void

  setArrangementStyle: (style: ArrangementStyle) => void
  setAudioMixMode: (mode: AudioMixMode) => void
  setCameraMode: (mode: CameraMode) => void
  setVisualTheme: (theme: VisualTheme) => void
  setShowFallingNotes: (show: boolean) => void
  setHudVisible: (visible: boolean) => void
  setPlaybackRate: (rate: number) => void
  setIsPlaying: (playing: boolean) => void
  setCurrentTime: (time: number) => void
  setAnalysisProgress: (progress: AnalysisProgress) => void
  loadTrackResult: (params: {
    title: string
    duration: number
    rawNotes: PianoNoteEvent[]
    originalAudioBuffer: AudioBuffer | null
    engine: TranscriptionEngine
  }) => void
}
