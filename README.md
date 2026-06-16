# AIGravity Live Studio

**Repo name:** `aigravity-live-studio`

AIGravity Live Studio is an Electron + React desktop application for building a local AI VTuber livestream studio. It combines a VRM avatar viewer, AI reply flow, local TTS integration, TikTok Live connector support, OBS/RTMP streaming helpers, camera motion, gesture states, and lip-sync controls in one desktop app.

The project is designed for creators who want to run an AI livestream assistant locally, especially for Vietnamese livestream selling, FAQ automation, and VTuber-style interactive shows.

## Features

- Electron desktop app built with React, TypeScript, Vite, and Three.js.
- VRM avatar loading and rendering with `@pixiv/three-vrm`.
- AI provider settings for live reply generation.
- FAQ / quick reply system with gesture state selection.
- Omnivoice local TTS plugin integration.
- TTS test panel with loading/status feedback.
- Audio-driven lip-sync using Web Audio analysis.
- Idle, talk, expression, gaze, blink, hand, body, and camera motion tuning.
- TikTok Live connector through local WebSocket.
- RTMP/OBS streaming helper via FFmpeg.
- Electron build pipeline with bundled sidecar resources.

## Tech Stack

- Electron
- React 19
- TypeScript
- Vite
- Three.js
- `@pixiv/three-vrm`
- Node.js WebSocket connector
- Python Omnivoice plugin sidecar
- Electron Builder

## Project Structure

```text
aigravity-live-studio/
  electron/              Electron main/preload/runtime files
  omnivoice/             Local Omnivoice plugin source
  scripts/               Build scripts for sidecar resources
  src/                   React app source
  src/components/        Avatar viewer and UI components
  src/utils/             AI, native bridge, and TTS utilities
  tiktok-connector/      TikTok Live WebSocket connector
```

## Requirements

For development:

- Node.js 20+
- npm
- FFmpeg available in PATH if using RTMP streaming
- Python environment with Omnivoice dependencies if testing local TTS from source

For packaged end-user builds, the goal is to bundle the required sidecar executables so users do not need to install Node.js or Python manually.

## Installation

```powershell
npm install
```

## Development

Run the Electron app in development mode:

```powershell
npm run electron
```

Alias:

```powershell
npm run electron:dev
```

Run only the Vite frontend:

```powershell
npm run dev
```

## Build

Build the frontend:

```powershell
npm run build
```

Build sidecar resources:

```powershell
npm run build:sidecars
```

Build the Electron installer/package:

```powershell
npm run electron:build
```

Output is generated in:

```text
release/
```

## Omnivoice Local TTS

The app uses a local Omnivoice plugin flow for TTS:

```text
AI response -> Omnivoice audio -> Web Audio lip-sync -> Avatar motion
```

The plugin source is located in:

```text
omnivoice/plugin.py
```

The Electron native bridge calls Omnivoice through:

```text
electron/main.cjs
src/utils/native.ts
src/utils/tts.ts
```

## TikTok Live Connector

The TikTok connector runs as a local WebSocket service and is located in:

```text
tiktok-connector/index.js
```

The React app connects to:

```text
ws://localhost:8081
```

## Notes

- This project no longer uses Tauri. The desktop runtime is Electron.
- VRM animation and lip-sync are driven locally in the renderer.
- Talking-head / human-realistic avatar generation is not included by default because it requires heavier GPU-based tools such as SadTalker or LivePortrait.
- Some AI provider model IDs may need to be updated depending on provider availability.

## Contact

Website: [https://suncodevn.com](https://suncodevn.com)

Telegram: [@suncodevn](https://t.me/suncodevn)

## License

Private / custom license. Contact SuncodeVN for commercial usage or redistribution terms.
