# ArachnoPiano 3D (`Pauk`)

[English](#english) | [Русский](#русский)

---

<a id="english"></a>

## English

An interactive 3D web application built with React, Three.js, and Tone.js: a 10-legged robotic spider performs on a full-size 88-key grand piano (`A0`–`C8`), transcribing uploaded audio files in the browser or playing built-in demo tracks.

### Features

- **88-Key 3D Grand Piano** (`A0..C8`) with realistic white/black key geometry, key press animation, and strike point indicators.
- **10-Legged Robotic Spider with Inverse Kinematics (IK)**:
  - Procedural 3D model (`public/models/spider/robo-spider.glb`) generated in Blender (`scripts/build_spider_model.py`).
  - Non-crossing voice allocation for up to 10 simultaneous legs (`L5..L1`, `R1..R5`) with anticipatory torso movement.
- **In-Browser Audio Transcription** (`MP3`, `WAV`, `OGG`, `M4A`, `FLAC`, `AAC` via Drag & Drop or file picker):
  - Neural polyphonic transcription powered by `@spotify/basic-pitch` (`public/models/basic-pitch/`).
  - CQT-based DSP fallback analyzer (`src/audio/cqtFallback.ts`).
- **Built-in Demo Tracks**:
  - **Moonlight Etude** — expressive arpeggios and deep bass.
  - **Spider Flight** — virtuoso passages across all 88 keys.
  - **Rush E** — accelerating virtuoso etude in A minor.
  - **Interstellar — Main Theme** — hypnotic A-minor arpeggios.
- **Audio Engine** built on `Tone.js` with Salamander Grand Piano samples (plus automatic polyphonic synth fallback), reverb, and limiter.
- **Scene Modes & Visualization**:
  - Arrangement: **Exact** / **Virtuoso** (adds octave doubling and rapid arpeggio cascades).
  - Audio Mix: **Piano Only** / **Mix with Original Track** (for uploaded audio files).
  - Camera Modes: **Follow**, **88 Keys**, **Dynamic**, **Free Orbit** (`OrbitControls`).
  - Visual Themes: **Cyber / MIDI** (with Synthesia-style falling notes) and **Studio 3D**.
  - Playback rate control (`0.5x`–`1.5x`) and interactive note-density timeline for seeking.

### Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Lucide Icons
- **3D:** Three.js, `@react-three/fiber`, `@react-three/drei`
- **Audio & ML:** `tone`, `@spotify/basic-pitch`, `@tensorflow/tfjs`
- **Tooling:** `oxlint`, `tsc`

### Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run full check (linter + typecheck + production build)
npm run check
```

#### Useful Scripts

- `npm run dev` — start local Vite dev server
- `npm run build` — run TypeScript check (`tsc -b`) and build to `dist/`
- `npm run preview` — preview the production build locally
- `npm run lint` — run `oxlint`
- `npm run typecheck` — run `tsc -b` without emitting files
- `npm run verify:piano` — audit the 88-key layout and camera pitch angle

### Project Structure

```text
├── public/
│   └── models/
│       ├── basic-pitch/       # Basic Pitch ML transcription model weights
│       └── spider/            # 3D robotic spider model (robo-spider.glb)
├── scripts/
│   ├── build_spider_model.py  # Procedural Blender spider generator
│   └── verify-piano.cjs       # 88-key geometry and camera angle audit
└── src/
    ├── audio/                 # Audio decoder, Basic Pitch, CQT fallback, post-processing, demos, Tone.js engine
    ├── components/
    │   ├── 3d/                # Scene, PianoKeyboard, PianoKey, Spider, FallingNotes
    │   └── ui/                # Overlay HUD, player, demo selector, scene controls
    ├── config/                # 88-key layout & dimensions (pianoLayout.ts)
    ├── store/                 # Zustand store (playback, scene, analysis state)
    ├── types/                 # TypeScript definitions
    └── utils/                 # IK solver, 10-leg choreography, telemetry
```

---

<a id="русский"></a>

## Русский

Интерактивное 3D-приложение на React, Three.js и Tone.js: 10-лапый роботизированный паук играет на полноразмерном 88-клавишном рояле (`A0`–`C8`), транскрибируя загруженные аудиофайлы прямо в браузере или исполняя встроенные демо-композиции.

### Возможности

- **88-клавишный 3D-рояль** (`A0..C8`) с реалистичной геометрией белых и чёрных клавиш, анимацией нажатия и точками удара.
- **10-лапый робо-паук с обратной кинематикой (IK)**:
  - Процедурная 3D-модель (`public/models/spider/robo-spider.glb`), сгенерированная в Blender (`scripts/build_spider_model.py`).
  - Непересекающееся распределение до 10 одновременных голосов между лапами (`L5..L1`, `R1..R5`) с упреждающим движением корпуса.
- **Анализ и транскрипция аудио в браузере** (`MP3`, `WAV`, `OGG`, `M4A`, `FLAC`, `AAC` через Drag & Drop или выбор файла):
  - Нейросетевое распознавание полифонии через `@spotify/basic-pitch` (`public/models/basic-pitch/`).
  - Резервный DSP-анализатор на основе CQT (`src/audio/cqtFallback.ts`).
- **Встроенные демо-треки**:
  - **Лунный этюд** — выразительные арпеджио и глубокий бас.
  - **Полёт паука** — виртуозные пассажи по всем 88 клавишам.
  - **Rush E** — ускоряющийся виртуозный этюд в ля миноре.
  - **Interstellar — Main Theme** — гипнотические арпеджио в ля миноре.
- **Звуковой движок** на `Tone.js` с сэмплами Salamander Grand Piano (и автоматическим fallback-синтезатором), реверберацией и лимитером.
- **Режимы сцены и визуализация**:
  - Аранжировка: **Точный** / **Виртуоз** (добавляет октавное удвоение и быстрые арпеджио-каскады).
  - Звук: **Только пианино** / **Микс с треком** (для загруженных аудио).
  - Ракурс камеры: **Слежение**, **88 клавиш**, **Динамика**, **Свободный обзор** (`OrbitControls`).
  - Визуальные темы: **Кибер / MIDI** (с падающими нотами сверху) и **Студия 3D**.
  - Регулировка скорости воспроизведения (`0.5x`–`1.5x`) и интерактивная шкала плотности нот с перемоткой.

### Стек

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Lucide Icons
- **3D:** Three.js, `@react-three/fiber`, `@react-three/drei`
- **Audio & ML:** `tone`, `@spotify/basic-pitch`, `@tensorflow/tfjs`
- **Tooling:** `oxlint`, `tsc`

### Быстрый старт

```bash
# Установка зависимостей
npm install

# Запуск dev-сервера
npm run dev

# Полная проверка (линтер + проверка типов + production-сборка)
npm run check
```

#### Полезные скрипты

- `npm run dev` — запуск локального сервера разработки (Vite)
- `npm run build` — проверка типов (`tsc -b`) и сборка в `dist/`
- `npm run preview` — предпросмотр собранной версии
- `npm run lint` — проверка кода с помощью `oxlint`
- `npm run typecheck` — проверка TypeScript без генерации файлов
- `npm run verify:piano` — проверка геометрии и MIDI-раскладки 88 клавиш

### Структура проекта

```text
├── public/
│   └── models/
│       ├── basic-pitch/       # Веса модели транскрипции Basic Pitch
│       └── spider/            # 3D-модель робо-паука (robo-spider.glb)
├── scripts/
│   ├── build_spider_model.py  # Генератор 3D-модели паука для Blender
│   └── verify-piano.cjs       # Аудит раскладки 88 клавиш и угла камеры
└── src/
    ├── audio/                 # Декодер, Basic Pitch, CQT fallback, постобработка, демо-треки, Tone.js движок
    ├── components/
    │   ├── 3d/                # Scene, PianoKeyboard, PianoKey, Spider, FallingNotes
    │   └── ui/                # Overlay HUD, плеер, выбор демо и режимов сцены
    ├── config/                # Геометрия и параметры 88 клавиш (pianoLayout.ts)
    ├── store/                 # Zustand store (состояние плеера, сцены, анализа)
    ├── types/                 # TypeScript-типы
    └── utils/                 # IK-солвер, хореография 10 лап, телеметрия
```

---

## License / Лицензия

Distributed under the MIT License. See [LICENSE](./LICENSE) for more information.

Распространяется под лицензией MIT. Подробнее см. в файле [LICENSE](./LICENSE).
