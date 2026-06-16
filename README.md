# AIGravity Live Studio Vtuber Tiktok

![Electron](https://img.shields.io/badge/Electron-Desktop-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111111)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-VRM-000000?logo=threedotjs&logoColor=white)

**AIGravity Live Studio Vtuber Tiktok** is a desktop livestream studio for building an AI-powered VTuber host. It combines a VRM avatar scene, AI reply workflow, local TTS, audio-driven lip-sync, TikTok Live event connector, FAQ automation, RTMP streaming tools, and camera/motion controls in one Electron application.

Repository name: `AIGravity-Live-Studio-Vtuber-Tiktok`

## Overview

This project is designed for creators, sellers, and developers who want to build an automated AI livestream assistant for TikTok Live or OBS-based streams. The app focuses on a practical live workflow: receive viewer messages, generate or match replies, synthesize voice, animate a VTuber avatar, and send the scene to a streaming pipeline.

```text
TikTok Live / FAQ input
        |
        v
AI reply or quick answer
        |
        v
Local TTS voice generation
        |
        v
Lip-sync + gesture + camera motion
        |
        v
VTuber live scene / OBS / RTMP
```

## Key Features

- VRM avatar loading and rendering with Three.js.
- Audio-driven lip-sync from generated TTS audio.
- AI response workflow with provider/model settings.
- FAQ and keyword/regex quick reply system.
- Local Omnivoice TTS plugin integration.
- TTS test panel with visible loading/status feedback.
- Gesture and idle states for avatar motion.
- Eye gaze, blink, head, body, hand, hip, and leg motion tuning.
- Camera height, zoom, look-at, and live camera motion modes.
- TikTok Live connector through a local WebSocket service.
- RTMP/OBS streaming helper through FFmpeg.
- Electron desktop runtime with release packaging support.

## Tech Stack

| Area | Technology |
| --- | --- |
| Desktop runtime | Electron |
| Frontend | React 19, TypeScript, Vite |
| 3D avatar | Three.js, `@pixiv/three-vrm` |
| Local bridge | Electron IPC |
| TTS plugin | Omnivoice local plugin |
| Live connector | Node.js, WebSocket, TikTok Live connector |
| Packaging | Electron Builder |

## Requirements

### Required for development

- Windows 10/11
- Node.js 20 or newer
- npm
- Git

### Optional but recommended

- FFmpeg in `PATH` for RTMP/OBS streaming.
- Python 3.10+ for running the Omnivoice plugin from source.
- NVIDIA GPU if you plan to run heavier local AI/TTS workloads.

### Suggested PC configuration

- CPU: Intel i5/Ryzen 5 or better
- RAM: 16 GB minimum, 32 GB recommended
- GPU: NVIDIA RTX 3060 or better for heavier local models
- Storage: SSD/NVMe recommended for model loading and build speed

## Installation

Clone the repository:

```powershell
git clone https://github.com/<your-username>/AIGravity-Live-Studio-Vtuber-Tiktok.git
cd AIGravity-Live-Studio-Vtuber-Tiktok
```

Install Node.js dependencies:

```powershell
npm install
```

Check that the project scripts are available:

```powershell
npm run
```

## Run In Development

Start the Electron desktop app:

```powershell
npm run electron
```

You can also use:

```powershell
npm run electron:dev
```

This command starts the Vite dev server, waits for the frontend, then opens the Electron app.

To run only the Vite frontend:

```powershell
npm run dev
```

## FFmpeg Setup For Streaming

RTMP streaming requires FFmpeg.

Check FFmpeg:

```powershell
ffmpeg -version
```

If the command is not found:

1. Download FFmpeg from the official FFmpeg website or install it through your preferred package manager.
2. Add the FFmpeg `bin` folder to Windows `PATH`.
3. Restart the terminal.
4. Run `ffmpeg -version` again.

## Omnivoice Local TTS Setup

The Omnivoice plugin entry file is:

```text
omnivoice/plugin.py
```

Check model status:

```powershell
python omnivoice\plugin.py model-status --model k2-fsa/OmniVoice
```

Download model files:

```powershell
python omnivoice\plugin.py download-model --model k2-fsa/OmniVoice
```

Test voice generation:

```powershell
python omnivoice\plugin.py synthesize --text "Xin chao moi nguoi" --voice vi_female_premium --model k2-fsa/OmniVoice --output test.wav
```

If Python is not available as `python`, set the path manually before starting Electron:

```powershell
$env:OMNIVOICE_PYTHON="C:\Path\To\python.exe"
npm run electron
```

## TikTok Live Connector

The connector source is located at:

```text
tiktok-connector/index.js
```

It exposes a local WebSocket server:

```text
ws://localhost:8081
```

The app uses this connector to receive TikTok Live events such as chat, gift, follow, and share events.

## Build

Build the frontend:

```powershell
npm run build
```

Build sidecar resources:

```powershell
npm run build:sidecars
```

Build the Electron release package:

```powershell
npm run electron:build
```

Build output:

```text
release/
```

## Project Structure

```text
AIGravity-Live-Studio-Vtuber-Tiktok/
  electron/              Electron main, preload, and native IPC files
  omnivoice/             Local Omnivoice TTS plugin
  public/                Static frontend assets
  scripts/               Build and packaging scripts
  src/                   React application source
  src/components/        Avatar viewer and UI components
  src/utils/             AI, native bridge, and TTS utilities
  tiktok-connector/      TikTok Live WebSocket connector
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite frontend only |
| `npm run electron` | Start Electron development app |
| `npm run electron:dev` | Alias for Electron development |
| `npm run build` | Build frontend assets |
| `npm run build:sidecars` | Build sidecar resources |
| `npm run electron:build` | Build Electron release package |
| `npm run build:bundle` | Alias for release build |

## Development Notes

- Use `.vrm` files for the avatar scene.
- Keep FFmpeg installed if you plan to stream to RTMP/OBS.
- Local TTS/model speed depends heavily on CPU, GPU, and storage speed.
- For distribution, prepare sidecar executables so end users do not need to install developer runtimes manually.
- Some AI provider model IDs may change over time, so update the model list when needed.

## Contact

Website: [https://suncodevn.com](https://suncodevn.com)

Telegram: [@suncodevn](https://t.me/suncodevn)

## License

Please contact SuncodeVN for commercial usage, customization, redistribution, or licensing questions.
