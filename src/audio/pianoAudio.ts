import * as Tone from 'tone'
import { KEY_BY_MIDI } from '../config/pianoLayout'

/**
 * Salamander Grand Piano sample map (official Tone.js CDN).
 * Uses sparse chromatic anchors; Tone.Sampler pitch-shifts intermediate notes cleanly.
 */
const SALAMANDER_SAMPLES: Record<string, string> = {
  A0: 'A0.mp3',
  C1: 'C1.mp3',
  'D#1': 'Ds1.mp3',
  'F#1': 'Fs1.mp3',
  A1: 'A1.mp3',
  C2: 'C2.mp3',
  'D#2': 'Ds2.mp3',
  'F#2': 'Fs2.mp3',
  A2: 'A2.mp3',
  C3: 'C3.mp3',
  'D#3': 'Ds3.mp3',
  'F#3': 'Fs3.mp3',
  A3: 'A3.mp3',
  C4: 'C4.mp3',
  'D#4': 'Ds4.mp3',
  'F#4': 'Fs4.mp3',
  A4: 'A4.mp3',
  C5: 'C5.mp3',
  'D#5': 'Ds5.mp3',
  'F#5': 'Fs5.mp3',
  A5: 'A5.mp3',
  C6: 'C6.mp3',
  'D#6': 'Ds6.mp3',
  'F#6': 'Fs6.mp3',
  A6: 'A6.mp3',
  C7: 'C7.mp3',
  'D#7': 'Ds7.mp3',
  'F#7': 'Fs7.mp3',
  A7: 'A7.mp3',
  C8: 'C8.mp3',
}

const SALAMANDER_BASE_URL = 'https://tonejs.github.io/audio/salamander/'

function midiToNoteName(midi: number): string {
  const info = KEY_BY_MIDI.get(midi)
  if (info) return info.noteName
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const oct = Math.floor(midi / 12) - 1
  return `${names[midi % 12]}${oct}`
}

class PianoAudioEngine {
  private sampler: Tone.Sampler | null = null
  private fallbackSynth: Tone.PolySynth | null = null
  private reverb: Tone.Reverb | null = null
  private limiter: Tone.Limiter | null = null
  private samplerLoaded = false
  private initPromise: Promise<void> | null = null

  // Original track playback nodes (Web Audio API via Tone raw context)
  private originalSource: AudioBufferSourceNode | null = null
  private originalGain: GainNode | null = null

  public async ensureReady(): Promise<void> {
    if (Tone.getContext().state !== 'running') {
      await Tone.start()
    }

    if (this.initPromise) {
      return this.initPromise
    }

    this.initPromise = (async () => {
      this.limiter = new Tone.Limiter(-1.5).toDestination()
      this.reverb = new Tone.Reverb({
        decay: 1.9,
        preDelay: 0.015,
        wet: 0.2,
      }).connect(this.limiter)

      // Always initialize lightweight fallback synth immediately so notes never drop while loading
      this.fallbackSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: {
          attack: 0.008,
          decay: 0.45,
          sustain: 0.2,
          release: 0.9,
        },
      }).connect(this.reverb)
      this.fallbackSynth.maxPolyphony = 24
      this.fallbackSynth.volume.value = -8

      // Load Salamander Grand Piano samples in background
      try {
        this.sampler = new Tone.Sampler({
          urls: SALAMANDER_SAMPLES,
          baseUrl: SALAMANDER_BASE_URL,
          release: 1.2,
          onload: () => {
            this.samplerLoaded = true
          },
          onerror: (err) => {
            console.warn('Salamander sample load error, using synth fallback:', err)
          },
        }).connect(this.reverb)
        this.sampler.volume.value = -2
      } catch (err) {
        console.warn('Failed to create Tone.Sampler:', err)
      }
    })()

    return this.initPromise
  }

  public triggerNoteOn(midi: number, velocity = 0.75): void {
    if (Tone.getContext().state !== 'running') return
    const note = midiToNoteName(midi)
    const vel = Math.min(1, Math.max(0.1, velocity))

    if (this.sampler && this.samplerLoaded) {
      this.sampler.triggerAttack(note, Tone.now(), vel)
    } else if (this.fallbackSynth) {
      this.fallbackSynth.triggerAttack(note, Tone.now(), vel)
    }
  }

  public triggerNoteOff(midi: number): void {
    if (Tone.getContext().state !== 'running') return
    const note = midiToNoteName(midi)

    if (this.sampler && this.samplerLoaded) {
      this.sampler.triggerRelease(note, Tone.now())
    } else if (this.fallbackSynth) {
      this.fallbackSynth.triggerRelease(note, Tone.now())
    }
  }

  public releaseAll(): void {
    if (this.sampler && this.samplerLoaded) {
      this.sampler.releaseAll(Tone.now())
    }
    if (this.fallbackSynth) {
      this.fallbackSynth.releaseAll(Tone.now())
    }
  }

  public startOriginalTrack(
    buffer: AudioBuffer | null,
    offsetSec: number,
    playbackRate: number,
    enabled: boolean
  ): void {
    this.stopOriginalTrack()
    if (!buffer || !enabled) return

    try {
      const rawCtx = Tone.getContext().rawContext as AudioContext
      if (rawCtx.state !== 'running') return

      const source = rawCtx.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = playbackRate

      const gain = rawCtx.createGain()
      gain.gain.value = 0.42

      source.connect(gain)
      gain.connect(rawCtx.destination)

      const safeOffset = Math.max(0, Math.min(buffer.duration - 0.05, offsetSec))
      source.start(0, safeOffset)

      this.originalSource = source
      this.originalGain = gain
    } catch (err) {
      console.warn('Original track playback error:', err)
    }
  }

  public updateOriginalTrackRate(playbackRate: number): void {
    if (this.originalSource) {
      this.originalSource.playbackRate.value = playbackRate
    }
  }

  public setOriginalTrackVolume(enabled: boolean): void {
    if (this.originalGain) {
      this.originalGain.gain.value = enabled ? 0.42 : 0
    }
  }

  public stopOriginalTrack(): void {
    if (this.originalSource) {
      try {
        this.originalSource.stop()
        this.originalSource.disconnect()
      } catch {
        // Ignore if already stopped
      }
      this.originalSource = null
    }
    if (this.originalGain) {
      try {
        this.originalGain.disconnect()
      } catch {
        // Ignore
      }
      this.originalGain = null
    }
  }
}

export const pianoAudio = new PianoAudioEngine()
