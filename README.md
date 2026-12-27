# BOLT BRAWL

**BOLT BRAWL** is an authoritative, real-time multiplayer robot battle arena built with **TypeScript**, **HTML5 Canvas**, **Vite**, **Node.js**, **Express**, and **Socket.IO**.

Players pilot heavy mechanical combat robots across industrial arenas with mass-weighted momentum physics, articulated weapons, environmental hazards, competitive ranking, tactical bot AI, mobile touch controls, and live spectator mode.

---

## Implemented Features

- **Authoritative 30 Hz Server Simulation**: Substepped collision physics, velocity clamping (`1050 px/s`), turning inertia, and mass-scaled knockback.
- **4 Game Modes**: Classic Battle (FFA), Team Battle (Red vs Blue), Survival (Co-op AI waves), and King of the Arena (zone control).
- **4 Industrial Arenas**: Industrial Foundry, Abandoned Factory, Plasma Research Facility, and Underground Combat Dome.
- **Matchmaking & Rooms**: Quick Match, Public Matchmaking Queue with timeout bot-backfill, Private Rooms with 6-character codes, ready-up lobby, host controls, rematch voting, and 20-second disconnect reconnection grace.
- **Competitive Ranking & Profiles**: 8 competitive tiers (`Scrap` to `Grandmaster`), Elo-based rating system, duplicate-reward prevention, `scrypt` salted password hashing, HMAC-SHA256 session tokens, and persistent JSON profile storage.
- **100% Free Cosmetic Progression**: Unlockable skins, armor colors, weapon glows, badges, titles, and victory animations with zero combat stat advantages.
- **Tactical Bot AI**: Role-specific AI for Vortex Spinner, Hydra Flipper, and Rail-MK4 Shooter using the same `PlayerInput` interface as human players.
- **Desktop & Mobile Controls**: `WASD` + mouse on desktop; multi-touch virtual movement joystick, virtual aim pad, `FIRE`, and `SURGE` buttons on mobile.
- **Spectator Mode**: Follow individual players (`PREV`/`NEXT`) or pan freely (`FREE CAM`) without affecting simulation.

---

## Combat Robots

| Robot | Role | Health | Mass | Speed | Weapon & Ability |
| --- | --- | --- | --- | --- | --- |
| **Vortex Spinner** | Close-Range Brawler | 135 | 1.15 | 315 px/s | Continuous spinning outer sawblade + **Overdrive Surge** lunge on attack. |
| **Hydra Flipper** | Heavy Wedge Tank | 165 | 1.65 | 268 px/s | Pneumatic lifting wedge that launches opponents **airborne** into walls or hazards. |
| **Rail-MK4 Shooter** | Long-Range Striker | 105 | 0.90 | 298 px/s | High-velocity electromagnetic rail slugs (`840 px/s`) with physical recoil. |

---

## Game Modes & Arenas

### Game Modes
- **Classic Battle (`classic`)**: Free-for-all; first to 10 kills or highest score in 2:00 wins.
- **Team Battle (`team`)**: Red vs Blue squads with friendly-fire protection; first to 15 kills or highest score in 2:30 wins.
- **Survival (`survival`)**: Co-op/solo defense against escalating waves of AI bots.
- **King of the Arena (`king`)**: Hold the central control zone to earn points; first to 100 points or highest score in 2:30 wins.

### Arenas
- **Industrial Foundry (`foundry`)**: Corner L-bunkers, central diamond barriers, twin grinder pits, plasma vents, and four kinetic bumpers.
- **Abandoned Factory (`factory`)**: Assembly-line flanking corridors, twin central press blocks, and four corner grinder pits.
- **Plasma Research Facility (`plasma_lab`)**: Wide rail-slug sightlines, containment baffles, and six superheated plasma vents.
- **Underground Combat Dome (`combat_dome`)**: Close-quarters bunker ring with five central kinetic bumpers.

---

## Technology Stack

- **Frontend**: TypeScript, HTML5 Canvas, Vite, Web Audio API, Socket.IO Client
- **Backend**: Node.js, Express, Socket.IO, TypeScript (`tsx` in dev, `tsc` for production)
- **Persistence & Security**: Atomic JSON store (`server/data/profiles.json`), Node `crypto.scryptSync` + `timingSafeEqual`, HMAC-SHA256 session tokens, IP & socket rate limiting

---

## Screenshots

> _Screenshots coming soon — placeholders below for lobby, arena combat, and mobile HUD._

| Main Menu & Lobby | Arena Combat | Mobile Touch HUD |
| :---: | :---: | :---: |
| `[Placeholder: Lobby Screenshot]` | `[Placeholder: 2D Arena Combat Screenshot]` | `[Placeholder: Mobile Controls Screenshot]` |

---

## Installation & Local Development

1. **Clone the repository**
   ```bash
   git clone https://github.com/driveid1310-ship-it/BOLT-BRAWL.git
   cd BOLT-BRAWL
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment (optional for local dev)**
   Copy `.env.example` to `.env` and set `BOLT_BRAWL_SECRET` if running in production mode.

4. **Start development servers**
   ```bash
   npm run dev
   ```
   - Client (Vite): `http://localhost:5173`
   - Server (Express + Socket.IO): `http://localhost:3001`

5. **Production build & run**
   ```bash
   npm run build
   npm start
   ```
   See [DEPLOYMENT.md](DEPLOYMENT.md) for reverse-proxy, health check, and persistent volume setup.

---

## Controls

### Desktop
- **`W` `A` `S` `D` / Arrow Keys** — Drive
- **Mouse** — Aim chassis / turret
- **Left Click** — Primary Attack / Surge
- **`Esc`** — Pause & Settings Menu

### Mobile
- **Left Virtual Joystick** — Drive (with deadzone & input smoothing)
- **Right Virtual Aim Pad** — Aim
- **`FIRE` / `SURGE` Buttons** — Primary Attack / Special Surge

---

## Project Structure

```text
├── .env.example              # Environment variable template (no real secrets)
├── CHANGELOG.md              # Release & phase history
├── CONTRIBUTING.md           # Contribution guidelines
├── DEPLOYMENT.md             # Production hosting & proxy guide
├── SECURITY.md               # Security policy & server-authoritative guarantees
├── package.json              # Scripts (dev, build, start, test)
├── shared/
│   ├── arenas.ts             # 4 industrial arena layouts & spawns
│   ├── config.ts             # Physics, mode rules & robot stats
│   ├── cosmetics.ts          # Free cosmetic catalog & unlock rules
│   ├── ranking.ts            # 8 competitive tiers & thresholds
│   └── types.ts              # Shared TypeScript interfaces
├── server/src/
│   ├── index.ts              # Express REST API, Socket.IO handlers, rate limits, 30 Hz loop
│   ├── roomManager.ts        # Matchmaking, private rooms, reconnects
│   ├── gameEngine.ts         # Authoritative 30 Hz simulation & 4 game modes
│   ├── botAI.ts              # Tactical AI for all 3 robot classes
│   ├── physics.ts            # Substepped collisions, LOS & safe spawns
│   ├── persistence.ts        # Scrypt auth, HMAC tokens & profile store
│   └── ranking.ts            # Elo rating & idempotent reward processor
├── client/src/
│   ├── main.ts               # Menus, lobbies, profiles, spectator & game loop
│   ├── mobileControls.ts     # Multi-touch virtual joysticks & smoothing
│   ├── renderer.ts           # Canvas renderer, cosmetics, KOTA zone & minimap
│   ├── interpolation.ts      # Snapshot buffer & smooth interpolation
│   ├── effects.ts            # Particles, shockwaves, decals & screen shake
│   ├── audio.ts              # Procedural Web Audio synthesizer
│   └── styles.css            # Industrial esports UI & responsive styles
├── assets/3d/                # Prepared directory structure & docs for 3D GLB assets
└── tests/
    ├── physics.test.ts
    ├── balance.test.ts
    ├── multiplayer_security.test.ts
    ├── phase3.test.ts
    └── phase4.test.ts
```

---

## Testing

Run TypeScript checks, production build, and all automated test suites:

```bash
npx tsc --noEmit -p client/tsconfig.json
npx tsc --noEmit -p server/tsconfig.json
npm run build
npm test
```

Individual test suites:
- `npx tsx tests/physics.test.ts`
- `npx tsx tests/balance.test.ts`
- `npx tsx --tsconfig client/tsconfig.json tests/multiplayer_security.test.ts`
- `npx tsx --tsconfig client/tsconfig.json tests/phase3.test.ts`
- `npx tsx --tsconfig client/tsconfig.json tests/phase4.test.ts`

---

## Current Status & Roadmap

- **Phases 1–3**: Completed (core physics, 3 robots, 4 modes, 4 arenas, matchmaking, competitive ranking, profiles, free cosmetics, mobile touch controls, spectator mode).
- **Phase 4 (Production Hardening)**: Completed (HTTP & Socket.IO rate limiting, reconnect & draw fixes, DOM memoization, deployment docs, regression suite).

### Planned 3D Upgrade Roadmap (Not Yet Implemented)
See [assets/3d/README.md](assets/3d/README.md) for Blender & GLB preparation guidelines.
1. Three.js foundation and Blender asset integration.
2. Robot models, weapons, materials and animations.
3. 3D arenas, lighting, camera and combat effects.
4. Multiplayer compatibility, optimization, QA and documentation.
