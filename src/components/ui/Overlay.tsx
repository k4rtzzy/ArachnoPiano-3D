import { useRef, useState, useCallback, useEffect, type FC, type DragEvent, type ChangeEvent } from 'react'
import { usePianoStore } from '../../store/usePianoStore'
import { KEY_BY_MIDI } from '../../config/pianoLayout'
import { decodeAndPreprocessAudio } from '../../audio/preprocess'
import { transcribeAudioToPiano } from '../../audio/transcriber'
import { DEMO_TRACKS, type DemoTrackSpec } from '../../audio/demoTracks'
import { pianoAudio } from '../../audio/pianoAudio'
import { spiderTelemetry } from '../../utils/spiderTelemetry'
import {
  Play,
  Pause,
  Upload,
  Eye,
  EyeOff,
  Music,
  Sparkles,
  Camera,
  Volume2,
  AlertCircle,
  Loader2,
  Sliders,
} from 'lucide-react'

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const Overlay: FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)

  const trackTitle = usePianoStore((s) => s.trackTitle)
  const trackDuration = usePianoStore((s) => s.trackDuration)
  const isPlaying = usePianoStore((s) => s.isPlaying)
  const currentTime = usePianoStore((s) => s.currentTime)
  const playbackRate = usePianoStore((s) => s.playbackRate)
  const arrangementStyle = usePianoStore((s) => s.arrangementStyle)
  const audioMixMode = usePianoStore((s) => s.audioMixMode)
  const cameraMode = usePianoStore((s) => s.cameraMode)
  const visualTheme = usePianoStore((s) => s.visualTheme)
  const showFallingNotes = usePianoStore((s) => s.showFallingNotes)
  const hudVisible = usePianoStore((s) => s.hudVisible)
  const analysisProgress = usePianoStore((s) => s.analysisProgress)
  const noteDensityBuckets = usePianoStore((s) => s.noteDensityBuckets)
  const originalAudioBuffer = usePianoStore((s) => s.originalAudioBuffer)
  const transcriptionEngine = usePianoStore((s) => s.transcriptionEngine)
  const activeNotes = usePianoStore((s) => s.activeNotes)
  const hoveredNote = usePianoStore((s) => s.hoveredNote)

  const setArrangementStyle = usePianoStore((s) => s.setArrangementStyle)
  const setAudioMixMode = usePianoStore((s) => s.setAudioMixMode)
  const setCameraMode = usePianoStore((s) => s.setCameraMode)
  const setVisualTheme = usePianoStore((s) => s.setVisualTheme)
  const setShowFallingNotes = usePianoStore((s) => s.setShowFallingNotes)
  const setHudVisible = usePianoStore((s) => s.setHudVisible)
  const setPlaybackRate = usePianoStore((s) => s.setPlaybackRate)
  const setIsPlaying = usePianoStore((s) => s.setIsPlaying)
  const setCurrentTime = usePianoStore((s) => s.setCurrentTime)
  const setAnalysisProgress = usePianoStore((s) => s.setAnalysisProgress)
  const loadTrackResult = usePianoStore((s) => s.loadTrackResult)
  const clearActiveNotes = usePianoStore((s) => s.clearActiveNotes)

  const [telemetry, setTelemetry] = useState({ notesPlayed: 0, notesPerSec: 0 })

  useEffect(() => {
    const id = setInterval(() => {
      setTelemetry({
        notesPlayed: spiderTelemetry.notesPlayed,
        notesPerSec: spiderTelemetry.notesPerSec,
      })
    }, 100)
    return () => clearInterval(id)
  }, [])

  const currentMidi = hoveredNote ?? (activeNotes.size > 0 ? Array.from(activeNotes)[0] : null)
  const noteInfo = currentMidi ? KEY_BY_MIDI.get(currentMidi) : null

  const isAnalyzing =
    analysisProgress.stage === 'decoding' ||
    analysisProgress.stage === 'preprocessing' ||
    analysisProgress.stage === 'transcribing' ||
    analysisProgress.stage === 'postprocessing'

  const handleAudioFile = useCallback(
    async (file: File) => {
      const validExt = /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name)
      if (!file.type.startsWith('audio/') && !validExt) {
        setAnalysisProgress({
          stage: 'error',
          percent: 0,
          message: 'Неподдерживаемый формат. Загрузите MP3, WAV или OGG.',
        })
        return
      }

      // Stop current playback
      setIsPlaying(false)
      pianoAudio.releaseAll()
      pianoAudio.stopOriginalTrack()
      clearActiveNotes()

      try {
        setAnalysisProgress({
          stage: 'decoding',
          percent: 5,
          message: 'Декодирование аудиофайла...',
        })

        const preprocessed = await decodeAndPreprocessAudio(file, (percent, message) => {
          setAnalysisProgress({
            stage: percent < 30 ? 'preprocessing' : 'transcribing',
            percent,
            message,
          })
        })

        const { notes, engine } = await transcribeAudioToPiano(preprocessed, (percent, message) => {
          setAnalysisProgress({
            stage: 'transcribing',
            percent,
            message,
          })
        })

        if (notes.length === 0) {
          setAnalysisProgress({
            stage: 'error',
            percent: 0,
            message: 'Не удалось распознать ноты в этом аудиофайле.',
          })
          return
        }

        const cleanTitle = file.name.replace(/\.[^.]+$/, '')
        spiderTelemetry.notesPlayed = 0
        loadTrackResult({
          title: cleanTitle,
          duration: preprocessed.duration,
          rawNotes: notes,
          originalAudioBuffer: preprocessed.originalBuffer,
          engine,
        })

        await pianoAudio.ensureReady()
        setIsPlaying(true)
        if (usePianoStore.getState().audioMixMode === 'mix') {
          pianoAudio.startOriginalTrack(preprocessed.originalBuffer, 0, playbackRate, true)
        }
      } catch (err) {
        console.error('Audio processing error:', err)
        setAnalysisProgress({
          stage: 'error',
          percent: 0,
          message:
            err instanceof Error
              ? `Ошибка обработки аудио: ${err.message}`
              : 'Не удалось декодировать аудиофайл.',
        })
      }
    },
    [clearActiveNotes, loadTrackResult, playbackRate, setAnalysisProgress, setIsPlaying]
  )

  const handleLoadDemo = async (demo: DemoTrackSpec) => {
    setIsPlaying(false)
    pianoAudio.releaseAll()
    pianoAudio.stopOriginalTrack()
    clearActiveNotes()
    spiderTelemetry.notesPlayed = 0

    loadTrackResult({
      title: demo.title,
      duration: demo.duration,
      rawNotes: demo.notes,
      originalAudioBuffer: null,
      engine: 'demo',
    })

    await pianoAudio.ensureReady()
    setIsPlaying(true)
  }

  const handlePlayPause = async () => {
    if (!trackTitle || trackDuration <= 0) return
    await pianoAudio.ensureReady()

    if (isPlaying) {
      setIsPlaying(false)
      pianoAudio.releaseAll()
      pianoAudio.stopOriginalTrack()
    } else {
      const startAt = currentTime >= trackDuration - 0.05 ? 0 : currentTime
      if (startAt === 0) setCurrentTime(0)
      setIsPlaying(true)
      if (audioMixMode === 'mix' && originalAudioBuffer) {
        pianoAudio.startOriginalTrack(originalAudioBuffer, startAt, playbackRate, true)
      }
    }
  }

  const handleTimelineSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (trackDuration <= 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const targetTime = ratio * trackDuration
    setCurrentTime(targetTime)

    if (isPlaying && audioMixMode === 'mix' && originalAudioBuffer) {
      pianoAudio.startOriginalTrack(originalAudioBuffer, targetTime, playbackRate, true)
    }
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!isDragging) setIsDragging(true)
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (e.currentTarget === e.target) {
      setIsDragging(false)
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void handleAudioFile(file)
    }
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      void handleAudioFile(file)
    }
    e.target.value = ''
  }

  const progressRatio = trackDuration > 0 ? Math.min(1, Math.max(0, currentTime / trackDuration)) : 0

  return (
    <div
      className="pointer-events-auto absolute inset-0 select-none"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{ pointerEvents: isDragging ? 'auto' : 'none' }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.wav,.ogg,audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Fullscreen Drag & Drop Overlay */}
      {isDragging && (
        <div className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-neutral-950/80 backdrop-blur-md border-2 border-dashed border-sky-400/60 m-4 rounded-3xl">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <Upload className="w-7 h-7" />
            </div>
            <p className="text-lg font-medium text-neutral-100">
              Отпустите MP3 / WAV / OGG файл для анализа
            </p>
            <p className="text-xs text-neutral-400">
              Паук транскрибирует композицию и сыграет её на 88 клавишах в реальном времени
            </p>
          </div>
        </div>
      )}

      {/* Floating Toggle Button when HUD is hidden */}
      {!hudVisible && (
        <button
          type="button"
          onClick={() => setHudVisible(true)}
          className="pointer-events-auto absolute top-5 right-5 z-30 flex items-center gap-2 rounded-full bg-neutral-950/70 px-3.5 py-2 text-xs text-neutral-300 backdrop-blur-md border border-white/10 hover:bg-neutral-900/90 hover:text-white transition cursor-pointer shadow-xl"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Показать интерфейс</span>
        </button>
      )}

      {/* Main HUD */}
      {hudVisible && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
          {/* Top Bar */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* Top-Left: Brand + Track/Upload + Demo Tracks */}
            <div className="pointer-events-auto flex flex-col gap-3 rounded-2xl bg-neutral-950/72 p-4 backdrop-blur-md border border-white/10 shadow-2xl max-w-sm">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
                  <div>
                    <h1 className="text-sm font-semibold tracking-wide text-neutral-100">
                      ArachnoPiano 3D
                    </h1>
                    <p className="text-[11px] text-neutral-400">
                      10-лапый виртуоз &bull; 88 клавиш
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing}
                  className="flex items-center gap-1.5 rounded-xl bg-sky-500/90 hover:bg-sky-400 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-neutral-950 transition cursor-pointer shadow-lg shadow-sky-950/40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Загрузить MP3</span>
                </button>
              </div>

              {/* Built-in Demo Tracks */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-neutral-500 mr-1">Демо:</span>
                {DEMO_TRACKS.map((demo) => (
                  <button
                    key={demo.id}
                    type="button"
                    disabled={isAnalyzing}
                    title={demo.subtitle}
                    onClick={() => void handleLoadDemo(demo)}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] transition cursor-pointer border ${
                      trackTitle === demo.title
                        ? 'bg-white/15 border-white/25 text-white font-medium'
                        : 'bg-white/5 border-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Music className="w-3 h-3 text-sky-400" />
                    <span>{demo.title.replace(' (Демо)', '')}</span>
                  </button>
                ))}
              </div>

              {/* Analysis Progress or Error */}
              {analysisProgress.stage !== 'idle' && (
                <div className="flex flex-col gap-1.5 border-t border-white/5 pt-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={`flex items-center gap-1.5 ${
                        analysisProgress.stage === 'error'
                          ? 'text-rose-400'
                          : analysisProgress.stage === 'ready'
                            ? 'text-emerald-300'
                            : 'text-sky-300'
                      }`}
                    >
                      {isAnalyzing && <Loader2 className="w-3 h-3 animate-spin" />}
                      {analysisProgress.stage === 'error' && <AlertCircle className="w-3 h-3" />}
                      {analysisProgress.message}
                    </span>
                    {isAnalyzing && (
                      <span className="font-mono text-neutral-400">{analysisProgress.percent}%</span>
                    )}
                  </div>
                  {isAnalyzing && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-200"
                        style={{ width: `${analysisProgress.percent}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Active Note Readout */}
              <div className="flex items-center justify-between border-t border-white/5 pt-2 text-[11px]">
                <span className="text-neutral-500">
                  {noteInfo ? (
                    <span className="font-mono text-amber-300">
                      {noteInfo.noteName} (MIDI {noteInfo.midi})
                    </span>
                  ) : (
                    'Перетащите MP3 в окно или выберите демо'
                  )}
                </span>
                {transcriptionEngine && (
                  <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400">
                    {transcriptionEngine === 'basic-pitch'
                      ? 'Basic Pitch ML'
                      : transcriptionEngine === 'cqt-dsp'
                        ? 'CQT DSP'
                        : 'Demo'}
                  </span>
                )}
              </div>
            </div>

            {/* Top-Right: Camera, Arrangement, Audio Mix & Hide UI */}
            <div className="pointer-events-auto flex flex-col gap-2.5 rounded-2xl bg-neutral-950/72 p-4 backdrop-blur-md border border-white/10 shadow-2xl min-w-[265px]">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-300">
                  <Sliders className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Режимы сцены</span>
                </div>
                <button
                  type="button"
                  onClick={() => setHudVisible(false)}
                  title="Скрыть интерфейс"
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-neutral-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Скрыть</span>
                </button>
              </div>

              {/* Arrangement Style */}
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  Аранжировка:
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-900/80 p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setArrangementStyle('exact')}
                    className={`py-1 text-xs rounded-lg transition cursor-pointer ${
                      arrangementStyle === 'exact'
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Точный
                  </button>
                  <button
                    type="button"
                    onClick={() => setArrangementStyle('virtuoso')}
                    className={`py-1 text-xs rounded-lg transition cursor-pointer ${
                      arrangementStyle === 'virtuoso'
                        ? 'bg-amber-500/25 text-amber-200 font-medium border border-amber-400/20'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Виртуоз
                  </button>
                </div>
              </div>

              {/* Audio Mix */}
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Volume2 className="w-3 h-3 text-emerald-400" />
                  Звук:
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-900/80 p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setAudioMixMode('piano')}
                    className={`py-1 text-xs rounded-lg transition cursor-pointer ${
                      audioMixMode === 'piano'
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Только пианино
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudioMixMode('mix')}
                    disabled={!originalAudioBuffer}
                    title={
                      originalAudioBuffer
                        ? 'Пианино + оригинальный трек'
                        : 'Доступно для загруженных MP3/WAV'
                    }
                    className={`py-1 text-xs rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      audioMixMode === 'mix'
                        ? 'bg-emerald-500/25 text-emerald-200 font-medium border border-emerald-400/20'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Микс с треком
                  </button>
                </div>
              </div>

              {/* Camera Mode */}
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] text-neutral-400">
                  <Camera className="w-3 h-3 text-sky-400" />
                  Ракурс камеры:
                </span>
                <div
                  role="group"
                  aria-label="Ракурс камеры"
                  className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-900/80 p-1 border border-white/5"
                >
                  {(
                    [
                      { id: 'follow', label: 'Слежение' },
                      { id: 'wide', label: '88 клавиш' },
                      { id: 'dynamic', label: 'Динамика' },
                      { id: 'free', label: 'Свободный обзор' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      aria-pressed={cameraMode === cam.id}
                      onClick={() => setCameraMode(cam.id)}
                      className={`px-2 py-1 text-[11px] rounded-lg transition cursor-pointer ${
                        cameraMode === cam.id
                          ? cam.id === 'free'
                            ? 'bg-sky-500/25 text-sky-200 font-medium ring-1 ring-inset ring-sky-400/30'
                            : 'bg-white/15 text-white font-medium'
                          : 'text-neutral-400 hover:text-neutral-200'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
                {cameraMode === 'free' && (
                  <p className="px-1 text-[10px] text-sky-300/80">
                    ЛКМ — вращение &bull; ПКМ — сдвиг &bull; Колесо — зум
                  </p>
                )}
              </div>

              {/* Visual Theme & Falling Notes */}
              <div className="flex flex-col gap-1.5 border-t border-white/5 pt-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-900/80 p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setVisualTheme('cyber')}
                    className={`py-1 text-xs rounded-lg transition cursor-pointer ${
                      visualTheme === 'cyber'
                        ? 'bg-pink-500/25 text-pink-200 font-medium border border-pink-400/25'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Кибер / MIDI
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualTheme('studio')}
                    className={`py-1 text-xs rounded-lg transition cursor-pointer ${
                      visualTheme === 'studio'
                        ? 'bg-white/15 text-white font-medium'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    Студия 3D
                  </button>
                </div>

                <label className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-neutral-300 cursor-pointer">
                  <span>Падающие ноты сверху</span>
                  <input
                    type="checkbox"
                    checked={showFallingNotes}
                    onChange={(e) => setShowFallingNotes(e.target.checked)}
                    className="accent-pink-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Bottom Bar: Live Telemetry + Player & Note Density Timeline */}
          <div className="flex flex-col items-center gap-2">
            {trackTitle && (
              <div className="flex items-center gap-3 rounded-lg bg-neutral-950/75 px-3 py-1 font-mono text-[11px] tracking-wider text-neutral-200 border border-white/10 backdrop-blur-sm">
                <span>
                  NOTES PLAYED{' '}
                  <strong className="text-emerald-300">
                    {telemetry.notesPlayed.toString().padStart(5, '0')}
                  </strong>
                </span>
                <span className="text-neutral-600">|</span>
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300 border border-sky-400/25">
                  CRAWLER/01 &bull; {telemetry.notesPerSec} n/s
                </span>
              </div>
            )}

            <div className="pointer-events-auto flex w-full max-w-3xl flex-col gap-2.5 rounded-2xl bg-neutral-950/75 px-4 py-3.5 backdrop-blur-md border border-white/10 shadow-2xl">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => void handlePlayPause()}
                    disabled={!trackTitle || isAnalyzing}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-neutral-950 hover:bg-neutral-200 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer shadow-md"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-neutral-100">
                      {trackTitle ?? 'Трек не выбран'}
                    </div>
                    <div className="font-mono text-[11px] text-neutral-400">
                      {formatTime(currentTime)} / {formatTime(trackDuration)}
                    </div>
                  </div>
                </div>

                {/* Speed Control (0.5x - 1.5x) */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-neutral-400">Скорость:</span>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                    className="w-20 accent-sky-400 cursor-pointer"
                  />
                  <span className="w-9 text-right font-mono text-[11px] text-neutral-200">
                    {playbackRate.toFixed(2).replace(/0$/, '')}x
                  </span>
                </div>
              </div>

              {/* Interactive Note Density Timeline */}
              <div
                onClick={handleTimelineSeek}
                className="relative flex h-8 w-full items-end gap-[2px] rounded-lg bg-neutral-900/90 px-1.5 py-1 border border-white/5 cursor-pointer overflow-hidden"
                title="Нажмите для перемотки"
              >
                {noteDensityBuckets.length > 0 ? (
                  noteDensityBuckets.map((density, idx) => {
                    const bucketPos = idx / noteDensityBuckets.length
                    const isPassed = bucketPos <= progressRatio
                    const heightPct = Math.max(12, Math.round(density * 100))
                    return (
                      <div
                        key={idx}
                        className={`flex-1 rounded-t-[2px] transition-colors ${
                          isPassed ? 'bg-sky-400/90' : 'bg-white/15'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    )
                  })
                ) : (
                  <div className="m-auto text-[11px] text-neutral-600">
                    Загрузите MP3 или выберите демо-трек для визуализации партии
                  </div>
                )}

                {/* Playhead Line */}
                {trackDuration > 0 && (
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                    style={{ left: `${progressRatio * 100}%` }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
