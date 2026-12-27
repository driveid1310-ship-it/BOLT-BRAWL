# BOLT BRAWL

A fast-paced, top-down `.io`-style robot battle arena built with **TypeScript**, **HTML5 Canvas**, **Vite**, **Node.js**, **Express**, and **Socket.IO**.

Players drive heavy mechanical combat robots in an industrial facility with realistic mass/momentum physics, articulated weapons, arena hazards, kinetic bumpers, procedural Web Audio SFX, 2-minute rounds, a live kill feed, and a minimap.

---

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Run client and server together (one command)**
   ```bash
   npm run dev
   ```
   - Client (Vite): `http://localhost:5173`
   - Server (Express + Socket.IO): `http://localhost:3001`

3. **Open two browser tabs** at `http://localhost:5173`, enter different callsigns, pick your robots, and battle!

---

## Controls & Combat Mechanics

- **`W` `A` `S` `D`** — Drive (tread acceleration, momentum, and ground friction)
- **Mouse** — Aim chassis / turret (governed by each robot's turning inertia)
- **Left Click** — Primary weapon:
  - **Vortex Spinner**: Momentum-driven titanium sawblade deals continuous contact damage; Left Click triggers an **Overdrive Surge** forward lunge.
  - **Hydra Flipper**: Heavy armored tank (`1.65` mass); Left Click fires a pneumatic lifting wedge that launches opponents **airborne** into walls or hazards.
  - **Rail-MK4 Shooter**: Lightweight agile striker (`0.9` mass); Left Click fires high-velocity electromagnetic rail slugs with physical recoil.
- **Arena Hazards & Bumpers**:
  - **Grinder Pits (Orange)** & **Plasma Vents (Cyan)**: Floor hazards that damage and spark any grounded robot pushed onto them (airborne bots fly over them).
  - **Kinetic Bumper Posts**: Hydraulic pillars in the center pit that rebound colliding robots at high speed.

---

## Folder Structure

```text
├── package.json              # Root scripts (dev, build, start)
├── tsconfig.base.json        # Shared TypeScript compiler settings
├── shared/
│   ├── config.ts             # Speed, mass, acceleration, turnRate, damage, hazards & arena config
│   └── types.ts              # Shared TypeScript interfaces for snapshots, inputs, match state
├── server/
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          # Express + Socket.IO server, static prod serving, 30 Hz loop
│       ├── gameEngine.ts     # Authoritative physics, elastic collisions, hazards, match rounds
│       ├── physics.ts        # Turning inertia, wall/bumper bounce, line-of-sight, safe spawns
│       └── botAI.ts          # AI steering, hazard/wall avoidance, and target engagement
└── client/
    ├── index.html            # Lobby, tutorial modal, HUD, countdown, kill feed & match summary
    ├── tsconfig.json
    ├── vite.config.ts        # Vite config with /socket.io proxy to port 3001
    └── src/
        ├── main.ts           # Lobby UI, input capture, Socket.IO client, match loop
        ├── renderer.ts       # Procedural Canvas robots, damage cracks, hazards, minimap
        ├── interpolation.ts  # Snapshot buffer & smooth entity interpolation
        ├── effects.ts        # Sparks, smoke, scrap, floor scorch/skid decals, screen shake
        ├── audio.ts          # Procedural Web Audio synthesizer with mute & volume controls
        └── styles.css        # Dark metal industrial theme & responsive menus
```

---

## How the Design & Multiplayer Work

### 1. Authoritative Physics & Fixed Tick Rate
The server (`server/src/gameEngine.ts`) is the **single source of truth**:
- Clients send only raw inputs (`up`, `down`, `left`, `right`, `aimAngle`, `attacking`).
- Every input is validated and sanitized on the server (`sanitizeNickname`, `isValidRobotType`, finite `aimAngle` checks).
- At **30 ticks per second**, the server integrates acceleration, mass-weighted elastic collisions, wall rebounds, turning inertia, projectiles, hazards, and round win conditions (`10` kills or `2:00` timer).

### 2. Smooth Client Interpolation & Procedural Audio/Visuals
- `SnapshotBuffer` (`client/src/interpolation.ts`) renders 90ms behind real time so 30 Hz server updates interpolate smoothly at 60+ FPS.
- `ArenaRenderer` (`client/src/renderer.ts`) draws animated treads, spinning blades, hydraulic wedges, recoil barrels, armor damage cracks, and facility hazards purely with HTML5 Canvas shapes.
- `SoundEngine` (`client/src/audio.ts`) synthesizes all engine hums, weapon shots, pneumatic hits, metal clangs, and explosions in real time via Web Audio API with mute/volume controls.

---

## Free Deployment Steps (Render / Railway / Fly.io)

Because the production Express server (`server/src/index.ts`) serves `client/dist` automatically when `NODE_ENV=production`, you can deploy the entire game as **one single Node.js service**:

1. Push this repository to **GitHub**.
2. Create a free **Web Service** on [Render](https://render.com) (or Railway / Fly.io) connected to your repo.
3. Configure the service:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Environment Variable:** `NODE_ENV=production`
4. Deploy and share the public URL!

---

## Testing & Quality Assurance

Run the automated test suite (physics unit tests, robot combat balance simulation, and 8-client multiplayer stress & security tests):

```bash
npm test
```

Run TypeScript typechecks and production build:

```bash
npx tsc -p client/tsconfig.json --noEmit
npx tsc -p server/tsconfig.json --noEmit
npm run build
```

---

## Known Limitations

- **Desktop Controls**: Gameplay requires a keyboard (`WASD`) and mouse (aim + left click). While the HUD adapts to tablet and mobile viewports, touch joysticks are not included.
- **No Persistent Accounts**: Scores and callsigns are session-based (only callsign & audio preferences are saved in `localStorage`).
- **Single-Region Server**: Runs as a single authoritative Node.js arena instance (up to 8 concurrent human players).
