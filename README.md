# BOLT BRAWL

A competitive, authoritative top-down robot battle arena built with **TypeScript**, **HTML5 Canvas**, **Vite**, **Node.js**, **Express**, and **Socket.IO**.

Players pilot heavy mechanical combat robots across 4 industrial arenas in 4 game modes—with desktop & mobile touch controls, server-authoritative matchmaking, private rooms, competitive ranking, cosmetic progression, tactical bot AI, and live spectator mode.

---

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Run client and server together**
   ```bash
   npm run dev
   ```
   - Client (Vite): `http://localhost:5173`
   - Server (Express + Socket.IO): `http://localhost:3001`

3. **Run production build**
   ```bash
   npm run build
   npm start
   ```

---

## Phase 3 Features

### 1. Game Modes
- **Classic Battle (`classic`)**: Free-for-all combat. First to 10 kills or highest score when the 2:00 timer expires wins.
- **Team Battle (`team`)**: Red vs Blue squads with friendly-fire protection, team score tracking, and 15-kill / 2:30 victory rules.
- **Survival (`survival`)**: Co-op / solo defense against escalating waves of tactical AI bots.
- **King of the Arena (`king`)**: Contest and hold the central control zone to generate control points (first to 100 pts or 2:30 timer).

### 2. Industrial Arenas
- **Industrial Foundry (`foundry`)**: Classic L-bunkers, grinder pits, plasma vents, and kinetic bumpers.
- **Abandoned Factory (`factory`)**: Assembly-line flanking corridors and twin central press blocks.
- **Plasma Research Facility (`plasma_lab`)**: Long rail-slug sightlines and high-energy plasma vent matrix.
- **Underground Combat Dome (`combat_dome`)**: Close-quarters octagonal bunker ring and dense kinetic bumper cluster.

### 3. Mobile Gameplay & Touch Controls
- Multi-touch virtual movement joystick with deadzone & exponential input smoothing.
- Dedicated virtual aim pad, Fire button, and Surge/Special button.
- Responsive HUD for portrait & landscape viewports + in-game pause/settings menu (`AUTO` / `ON` / `OFF` touch toggle).

### 4. Multiplayer Matchmaking, Rooms & Spectators
- **Quick Match**, **Public Matchmaking Queue** (with timeout bot-backfill), **Create Private Room** (6-character room code), and **Join / Spectate by Code**.
- Lobby ready status, host mode/arena configuration, 3-second countdown, and **Reconnection Support** (20-second grace period with `reconnectToken`).
- **Spectator Mode**: Follow individual players (`PREV`/`NEXT`) or pan freely with `FREE CAM` without affecting match simulation.

### 5. Competitive Ranking, Profiles & Free Cosmetics
- **8 Competitive Tiers**: Scrap, Bronze, Silver, Gold, Platinum, Diamond, Master, Grandmaster.
- Server-authoritative Elo-based rating system with match validity checks and duplicate-reward prevention.
- Persistent player profiles (`scrypt` salted password hashing + HMAC-SHA256 session tokens, match history, global leaderboard).
- **100% Free Cosmetics**: Unlockable armor colors, chassis finishes, weapon visuals, badges, titles, and victory animations with zero combat stat advantages.

---

## Controls

- **Desktop**: `W` `A` `S` `D` (Drive) • `Mouse` (Aim) • `Left Click` (Primary Attack / Surge) • `Esc` (Pause/Settings)
- **Mobile**: Left Virtual Joystick (Drive) • Right Aim Pad (Aim) • `FIRE` / `SURGE` Buttons

---

## Folder Structure

```text
├── package.json
├── tsconfig.base.json
├── shared/
│   ├── arenas.ts             # 4 industrial arena layouts, walls, hazards, bumpers & spawns
│   ├── config.ts             # Game balance, physics, mode targets & robot stats
│   ├── cosmetics.ts          # Free cosmetic catalog, unlock evaluation & sanitization
│   ├── ranking.ts            # 8 competitive rank tiers & rating thresholds
│   └── types.ts              # Shared TypeScript interfaces
├── server/
│   └── src/
│       ├── index.ts          # Express REST API, Socket.IO handlers, rate limits, 30 Hz loop
│       ├── roomManager.ts    # Matchmaking queue, private/public rooms, reconnects
│       ├── gameEngine.ts     # Authoritative 30 Hz simulation, 4 modes, spectators
│       ├── botAI.ts          # Tactical AI (Spinner flank/surge, Flipper hazard launch, Shooter lead/kite)
│       ├── physics.ts        # Substepped collisions, velocity cap, LOS & safe spawns
│       ├── persistence.ts    # Scrypt auth, HMAC tokens & atomic JSON profile store
│       └── ranking.ts        # Elo rating calculation & idempotent reward processor
├── client/
│   └── src/
│       ├── main.ts           # Menus, lobbies, customization, profiles, spectator & game loop
│       ├── mobileControls.ts # Multi-touch virtual joysticks & smoothing
│       ├── renderer.ts       # Multi-arena Canvas renderer, cosmetics, KOTA zone & minimap
│       ├── interpolation.ts  # Snapshot buffer & smooth interpolation
│       ├── effects.ts        # Sparks, shockwaves, scorch decals & screen shake
│       ├── audio.ts          # Procedural Web Audio synthesizer
│       └── styles.css        # Industrial esports UI & mobile responsive styles
└── tests/
    ├── physics.test.ts
    ├── balance.test.ts
    ├── multiplayer_security.test.ts
    └── phase3.test.ts
```

---

## Testing & Quality Assurance

Run TypeScript checks, production build, and tests:

```bash
npx tsc --noEmit -p client/tsconfig.json
npx tsc --noEmit -p server/tsconfig.json
npm run build
npx tsx tests/physics.test.ts
npx tsx --tsconfig client/tsconfig.json tests/multiplayer_security.test.ts
npx tsx --tsconfig client/tsconfig.json tests/phase3.test.ts
```
