<div align="center">

# SKY DOMAIN
### AI-Powered 3D Tactical Fighter Simulator & Spatial Chair-Flying Cockpit Trainer

**Sukhoi Su-30MKI Flanker-H · Lohegaon Air Force Station, Pune (VAPO, Runway 28)**

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-sky--domain.web.app-f59e0b?style=for-the-badge&logo=firebase&logoColor=white)](https://sky-domain.web.app)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL_3D-000000?style=for-the-badge&logo=threedotjs)](https://threejs.org/)
[![MediaPipe AI](https://img.shields.io/badge/MediaPipe-21--Joint_Hand_AI-10b981?style=for-the-badge)](https://ai.google.dev/edge/mediapipe)
[![Gemini AI](https://img.shields.io/badge/Gemini_AI-WSO_%26_Tactical_Comms-4285F4?style=for-the-badge&logo=google)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

<br />

<a href="https://sky-domain.web.app">
  <img src="docs/screenshots/hero-golden-dusk.jpg" alt="Sky Domain — Su-30MKI Flanker-H over Lohegaon 28 at Golden Dusk" width="100%" />
</a>

</div>

---

## Overview

Real fighter pilots rehearse maneuvers and cockpit muscle memory on the ground through **"chair flying"**—sitting in front of a printed paper cockpit poster and visualizing every switch and turn. Full hardware simulators cost millions, and paper posters cannot react when you move.

**Sky Domain** turns any browser and webcam into an **AI-driven 3D tactical fighter cockpit** set over **Lohegaon AFS Pune (VAPO, Runway 28)** and the Horizon City coast. Fly a **Sukhoi Su-30MKI Flanker-H** (or swap across **10 PBR 3D aircraft**), command an **autonomous 6-jet AI squadron**, and fly hands-free with **21-joint MediaPipe hand tracking**—zero downloads required.

> **Play Live:** **[https://sky-domain.web.app](https://sky-domain.web.app)**

---

## AI Capabilities

| AI Layer | Technology | What It Does |
| :--- | :--- | :--- |
| **Spatial Chair-Fly Vision AI** | MediaPipe Hand Landmarker (WASM, 21 joints/hand) | Tracks both hands via webcam in real time—left hand controls throttle, right hand controls pitch/roll stick, and reaching forward flips interactive 3D switches in **Cold & Dark** mode. |
| **Autonomous AI Dogfight Squadron** | Tactical Flight & Combat AI | Commands a **6-jet AI wingman formation** (`Squadron Ops`) with instant live aircraft swap (`Tab` / `Shift+1..6`), plus adaptive hostile squadrons reacting to energy states, G-forces, and R-73 / R-77 missile locks. |
| **AI Tactical Comms & WSO Co-Pilot** | Gemini API (`@google/genai`) + Lyria Audio | Optional Express + WebSocket backend (`server.ts`) powering dynamic **AWACS**, **RITA** cockpit warnings, wingman callouts, live **WSO co-pilot** voice sessions, and adaptive combat music stems. |

---

## Screenshots

| 3D Cockpit & Spatial Chair-Fly HUD | 5.8 km Tactical Dogfight Arena |
| :---: | :---: |
| ![3D Cockpit & Chair-Fly](docs/screenshots/cockpit-chair-fly.jpg) | ![Dogfight Arena HUD](docs/screenshots/dogfight-arena.jpg) |
| **10-Aircraft Hangar & 6-Ship Squadron Builder** | **Dynamic HDRI Skies (Daylight → Golden Dusk → Night)** |
| ![Hangar & Squadron Builder](docs/screenshots/hangar-squadron.jpg) | ![Golden Dusk Afterburners](docs/screenshots/hero-golden-dusk.jpg) |

---

## Key Features

- **10 Flyable 3D PBR Aircraft (`.glb`):**
  - **Fighters & Interceptors:** `Su-30MKI Flanker-H`, `Su-27S Flanker-B`, `F-14B Super Tomcat`, `F/A-18F Super Hornet`, `F-22A Raptor`, `PW-Mk.I`
  - **Attack & Strategic Bombers:** `A-10C Thunderbolt II`, `B-1B Lancer`, `B-2 Spirit`, `Tu-160 Blackjack`
- **Multiple Mission Modes:**
  - **Dogfight Arena** (`5.8 km` high-intensity tactical cauldron against hostile squadrons)
  - **Free Roam** (`160 km` open world, no G-limit)
  - **Squadron Ops** (6-ship AI wing formation with live mid-flight aircraft swap)
  - **Runway 28 (Lohegaon VAPO)**, **Carrier CVN-69**, **Cockpit**, **Cold & Dark Startup**, and **Chair-Fly (Hands)**
- **Ordnance & Flight Physics:** Realistic G-force envelope, twin thrust-vectoring afterburners, `GSh-30-1 30mm` cannon, `6× R-73 IR` dogfight missiles, `4× R-77 BVR` radar missiles, flares, and chaff.
- **Spatial Web Audio:** Custom `AudioWorklet` jet engine physics (`jet-physics-processor.js`), cockpit canopy & alpine valley impulse responses, RWR lock/search tones, sonic booms, and dynamic combat scores.
- **5 Dynamic HDRI Environments:** `Daylight`, `Dawn`, `Golden Dusk`, `Twilight`, and `Night`.

---

## Controls

| Input | Action |
| :--- | :--- |
| `W` / `S` | Throttle Up / Down (Afterburner) |
| `A` / `D` | Roll / Bank Left & Right |
| `Q` / `E` | Rudder Yaw Left & Right |
| `Mouse` | Pitch & Aim Steering |
| `LMB` (Left Click) | Fire 30mm Cannon |
| `X` | Launch Locked Missile (R-73 IR / R-77 BVR) |
| `N` | Toggle Tactical Map |
| `Tab` / `Shift + 1..6` | Live Swap Across 6-Ship Squadron |
| **Chair-Fly (Webcam)** | Left Hand = Throttle · Right Hand = Flight Stick · Reach = Cockpit Switches |

---

## Tech Stack

- **3D & Rendering:** Three.js (`0.187`), custom HDRI lighting, PBR `.glb` aircraft & environment models
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Vision AI:** MediaPipe Tasks Vision (`hand_landmarker.task` + WASM)
- **Generative AI Backend (Optional):** Express, WebSockets (`ws`), `@google/genai` (Gemini TTS / Live WSO / Lyria)
- **Hosting:** Firebase Hosting (`https://sky-domain.web.app`)

---

## Quick Start

### 1. Run Locally (Full Stack with Optional Gemini AI Audio Server)

```bash
git clone https://github.com/shridharrags-cmyk/sky-domain.git
cd sky-domain
npm install --legacy-peer-deps

# Optional: configure Gemini API key for live WSO / TTS / Lyria routes
cp .env.example .env

# Start dev server (Express + Vite + WebSocket)
npm run dev
```

### 2. Production Static Build & Firebase Hosting Deploy

```bash
npm run build
firebase deploy --only hosting
```

---

## Project Structure

```text
sky-domain/
├── src/                  # React UI, Three.js 3D flight/combat engine, HUD, Chair-Fly controller
├── server/               # Gemini AI tactical audio & Live WSO session modules
├── server.ts             # Express + WebSocket backend for AI comms & dev middleware
├── public/
│   ├── models/           # 10 flyable aircraft .glb models, CVN-69 carrier, landmarks & terrain
│   ├── hdri/             # Daylight, Twilight, Night, and Cordium HDRI skyboxes
│   ├── audio/            # Impulse responses, Web AudioWorklet, SFX, and dynamic combat music
│   └── mediapipe/        # 21-joint Hand Landmarker model & WASM runtime
├── docs/screenshots/     # Live-captured in-engine screenshots
├── firebase.json         # Firebase Hosting config (SPA rewrites + WASM/GLB headers)
└── vite.config.ts        # Vite 8 + Tailwind v4 build configuration
```

---

## License

Released under the [MIT License](LICENSE).
