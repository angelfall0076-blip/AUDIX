# AUDIX — Phase 1 starter

AUDIX is an offline-first Android music player and audio effects studio. This repository is the Phase 1 React + TypeScript + Vite interface foundation, prepared for Capacitor and a native Kotlin audio engine.

## Requirements
- Node.js 20 or newer
- npm
- Android Studio with Android SDK (for Android packaging)

## Run the interface locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite.

## Build the web bundle
```bash
npm run build
```

## Generate the Android project
After installing dependencies and Android Studio:
```bash
npm run android:add
npm run android:sync
npm run android:open
```

The `android-template/` folder contains the planned native Kotlin plugin scaffold. It is a source template, not yet a generated Android Studio project. Copy it into the generated Android app and register the Capacitor plugin after the Android project exists.

## Current implementation status
- AUDIX black / violet / electric purple visual system: implemented
- Responsive Phase 1 app shell and navigation preview: implemented
- Speed slider and preset UI state: preview only; not connected to real audio
- Pitch-lock toggle UI state: preview only; native engine comes later
- Effect selection/intensity UI state: preview only; DSP comes later
- Local music scanning, playback, database, DSP and 3D visuals: not implemented yet

## Architecture guardrails
- Android Media3 / ExoPlayer for decoding, playback and media sessions.
- A native processing pipeline for tempo, pitch and effects. Do not claim effects are active until audio samples are actually processed.
- Evaluate SoundTouch and Rubber Band licensing and quality before choosing the time-stretch backend.
- SQLite/Room for playlists, favourites, history and presets.
- MediaStore plus Storage Access Framework for user-selected local music.
