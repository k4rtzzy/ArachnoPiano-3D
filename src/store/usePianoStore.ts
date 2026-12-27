import { create } from 'zustand'
import type {
  ArrangementStyle,
  AudioMixMode,
  CameraMode,
  PianoNoteEvent,
  PianoStoreState,
  PianoTestMode,
  TranscriptionEngine,
  VisualTheme,
} from '../types/piano'
import { PIANO_CONFIG } from '../config/pianoLayout'
import { computeNoteDensity, postProcessNotes } from '../audio/postprocess'
import { pianoAudio } from '../audio/pianoAudio'

let testIntervalId: ReturnType<typeof setInterval> | null = null
const activeTimeouts: ReturnType<typeof setTimeout>[] = []

function clearAllTimers() {
  if (testIntervalId !== null) {
    clearInterval(testIntervalId)
    testIntervalId = null
  }
  while (activeTimeouts.length > 0) {
    const t = activeTimeouts.pop()
    if (t !== undefined) clearTimeout(t)
  }
}

export const usePianoStore = create<PianoStoreState>((set, get) => ({
  activeNotes: new Set<number>(),
  hoveredNote: null,
  isTestRunning: false,
  testMode: 'wave',
  testSpeedMs: 55,
  showStrikePoints: false,
  spiderActiveLeg: null,

  // Track & Playback State
  trackTitle: null,
  trackDuration: 0,
  isPlaying: false,
  currentTime: 0,
  playbackRate: 1.0,
  arrangementStyle: 'exact',
  audioMixMode: 'piano',
  cameraMode: 'follow',
  visualTheme: 'cyber',
  showFallingNotes: true,
  hudVisible: true,
  analysisProgress: {
    stage: 'idle',
    percent: 0,
    message: '',
  },

  rawNotes: [],
  arrangedNotes: [],
  noteDensityBuckets: [],
  originalAudioBuffer: null,
  transcriptionEngine: null,

  noteOn: (midi: number) => {
    set((state) => {
      if (state.activeNotes.has(midi)) return state
      const next = new Set(state.activeNotes)
      next.add(midi)
      return { activeNotes: next }
    })
  },

  noteOff: (midi: number) => {
    set((state) => {
      if (!state.activeNotes.has(midi)) return state
      const next = new Set(state.activeNotes)
      next.delete(midi)
      return { activeNotes: next }
    })
  },

  clearActiveNotes: () => {
    set({ activeNotes: new Set<number>() })
  },

  setHoveredNote: (midi: number | null) => {
    set({ hoveredNote: midi })
  },

  setTestMode: (mode: PianoTestMode) => {
    clearAllTimers()
    set({ testMode: mode, isTestRunning: false, activeNotes: new Set<number>() })
  },

  setSpiderActiveLeg: (legId: string | null) => {
    set({ spiderActiveLeg: legId })
  },

  setShowStrikePoints: (show: boolean) => {
    set({ showStrikePoints: show })
  },

  setTestSpeed: (speedMs: number) => {
    set({ testSpeedMs: speedMs })
  },

  setArrangementStyle: (style: ArrangementStyle) => {
    const { rawNotes, trackDuration } = get()
    if (rawNotes.length === 0) {
      set({ arrangementStyle: style })
      return
    }
    const arrangedNotes = postProcessNotes(rawNotes, style)
    const noteDensityBuckets = computeNoteDensity(arrangedNotes, trackDuration, 120)
    set({
      arrangementStyle: style,
      arrangedNotes,
      noteDensityBuckets,
    })
  },

  setAudioMixMode: (mode: AudioMixMode) => {
    set({ audioMixMode: mode })
    pianoAudio.setOriginalTrackVolume(mode === 'mix')
    const { isPlaying, originalAudioBuffer, currentTime, playbackRate } = get()
    if (isPlaying && mode === 'mix' && originalAudioBuffer) {
      pianoAudio.startOriginalTrack(originalAudioBuffer, currentTime, playbackRate, true)
    } else if (mode === 'piano') {
      pianoAudio.stopOriginalTrack()
    }
  },

  setCameraMode: (mode: CameraMode) => {
    set({ cameraMode: mode })
  },

  setVisualTheme: (visualTheme: VisualTheme) => {
    set({ visualTheme })
  },

  setShowFallingNotes: (showFallingNotes: boolean) => {
    set({ showFallingNotes })
  },

  setHudVisible: (visible: boolean) => {
    set({ hudVisible: visible })
  },

  setPlaybackRate: (rate: number) => {
    const clamped = Math.max(0.5, Math.min(1.5, rate))
    set({ playbackRate: clamped })
    pianoAudio.updateOriginalTrackRate(clamped)
  },

  setIsPlaying: (playing: boolean) => {
    set({ isPlaying: playing })
  },

  setCurrentTime: (time: number) => {
    set({ currentTime: time })
  },

  setAnalysisProgress: (analysisProgress) => {
    set({ analysisProgress })
  },

  loadTrackResult: ({
    title,
    duration,
    rawNotes,
    originalAudioBuffer,
    engine,
  }: {
    title: string
    duration: number
    rawNotes: PianoNoteEvent[]
    originalAudioBuffer: AudioBuffer | null
    engine: TranscriptionEngine
  }) => {
    clearAllTimers()
    const style = get().arrangementStyle
    const arrangedNotes = postProcessNotes(rawNotes, style)
    const noteDensityBuckets = computeNoteDensity(arrangedNotes, duration, 120)

    set({
      isTestRunning: false,
      isPlaying: false,
      currentTime: 0,
      activeNotes: new Set<number>(),
      trackTitle: title,
      trackDuration: duration,
      rawNotes,
      arrangedNotes,
      noteDensityBuckets,
      originalAudioBuffer,
      transcriptionEngine: engine,
      analysisProgress: {
        stage: 'ready',
        percent: 100,
        message: `Готово • ${arrangedNotes.length} нот`,
        engine,
      },
    })
  },

  startTest: (modeParam?: PianoTestMode) => {
    clearAllTimers()

    const currentMode = modeParam ?? get().testMode
    set({
      isTestRunning: true,
      isPlaying: false,
      testMode: currentMode,
      activeNotes: new Set<number>(),
    })

    const { noteOn, noteOff, testSpeedMs } = get()
    const holdDuration = Math.max(120, testSpeedMs * 2.8)

    if (currentMode === 'wave') {
      let currentMidi = PIANO_CONFIG.MIN_MIDI

      testIntervalId = setInterval(() => {
        const midi = currentMidi
        noteOn(midi)
        pianoAudio.triggerNoteOn(midi, 0.72)

        const timeout = setTimeout(() => {
          noteOff(midi)
          pianoAudio.triggerNoteOff(midi)
        }, holdDuration)
        activeTimeouts.push(timeout)

        currentMidi++
        if (currentMidi > PIANO_CONFIG.MAX_MIDI) {
          if (testIntervalId !== null) {
            clearInterval(testIntervalId)
            testIntervalId = null
          }
          const finishTimeout = setTimeout(() => {
            set({ isTestRunning: false, activeNotes: new Set<number>() })
          }, holdDuration + 50)
          activeTimeouts.push(finishTimeout)
        }
      }, testSpeedMs)
    } else if (currentMode === 'bounce') {
      let currentMidi = PIANO_CONFIG.MIN_MIDI
      let direction = 1
      let bounces = 0

      testIntervalId = setInterval(() => {
        const midi = currentMidi
        noteOn(midi)
        pianoAudio.triggerNoteOn(midi, 0.72)

        const timeout = setTimeout(() => {
          noteOff(midi)
          pianoAudio.triggerNoteOff(midi)
        }, holdDuration)
        activeTimeouts.push(timeout)

        currentMidi += direction
        if (currentMidi >= PIANO_CONFIG.MAX_MIDI) {
          direction = -1
          bounces++
        } else if (currentMidi <= PIANO_CONFIG.MIN_MIDI && bounces > 0) {
          if (testIntervalId !== null) {
            clearInterval(testIntervalId)
            testIntervalId = null
          }
          const finishTimeout = setTimeout(() => {
            set({ isTestRunning: false, activeNotes: new Set<number>() })
          }, holdDuration + 50)
          activeTimeouts.push(finishTimeout)
        }
      }, testSpeedMs)
    } else if (currentMode === 'chords') {
      const chords = [
        [21, 28, 33, 40],
        [36, 40, 43, 48, 52],
        [41, 45, 48, 53, 57],
        [43, 47, 50, 55, 59],
        [45, 48, 52, 57, 60],
        [48, 52, 55, 60, 64, 67, 72],
        [60, 64, 67, 71, 74, 79],
        [84, 88, 91, 96, 100, 108],
      ]

      let chordIndex = 0
      testIntervalId = setInterval(() => {
        const chord = chords[chordIndex]
        chord.forEach((m) => {
          noteOn(m)
          pianoAudio.triggerNoteOn(m, 0.76)
          const timeout = setTimeout(() => {
            noteOff(m)
            pianoAudio.triggerNoteOff(m)
          }, 360)
          activeTimeouts.push(timeout)
        })

        chordIndex++
        if (chordIndex >= chords.length) {
          if (testIntervalId !== null) {
            clearInterval(testIntervalId)
            testIntervalId = null
          }
          const finishTimeout = setTimeout(() => {
            set({ isTestRunning: false, activeNotes: new Set<number>() })
          }, 450)
          activeTimeouts.push(finishTimeout)
        }
      }, 420)
    } else if (currentMode === 'spider') {
      const demoSequence = [
        24, 28, 33, 36, 41, 45, 48, 53, 57, 60, 64, 67, 72, 76, 79, 84, 88, 93, 96, 101, 108,
        105, 96, 91, 84, 79, 72, 67, 60, 55, 48, 43, 36, 29, 21,
      ]

      let stepIndex = 0
      testIntervalId = setInterval(() => {
        const midi = demoSequence[stepIndex]
        noteOn(midi)
        pianoAudio.triggerNoteOn(midi, 0.8)

        const timeout = setTimeout(() => {
          noteOff(midi)
          pianoAudio.triggerNoteOff(midi)
        }, Math.max(160, testSpeedMs * 3.2))
        activeTimeouts.push(timeout)

        stepIndex++
        if (stepIndex >= demoSequence.length) {
          if (testIntervalId !== null) {
            clearInterval(testIntervalId)
            testIntervalId = null
          }
          const finishTimeout = setTimeout(() => {
            set({ isTestRunning: false, activeNotes: new Set<number>() })
          }, 400)
          activeTimeouts.push(finishTimeout)
        }
      }, Math.max(140, testSpeedMs * 2.4))
    }
  },

  stopTest: () => {
    clearAllTimers()
    pianoAudio.releaseAll()
    set({
      isTestRunning: false,
      activeNotes: new Set<number>(),
    })
  },
}))
