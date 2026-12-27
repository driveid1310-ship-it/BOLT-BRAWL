# Changelog

All notable changes to **BOLT BRAWL** are documented in this file.

## Phase 4 — 3D Upgrade (Three.js + Blender Pipeline) & Production Readiness
- Integrated Three.js WebGL 3D rendering (`SceneManager`, `ArenaRenderer3D`, `AssetPipeline`) with automatic 2D Canvas fallback and a Settings renderer toggle.
- Added articulated 3D PBR robot rigs (`Vortex Spinner`, `Hydra Flipper`, `Rail-MK4 Shooter`) with weapon animations, hit flashes, overhead nameplates/HP bars, and Blender Python export script (`assets/3d/scripts/generate_robots.py`).
- Upgraded all 4 arenas in 3D with arena-specific lighting, rotating hazards, pulsing kinetic bumpers, KOTA control zone, and pooled instanced 3D particles/shockwaves/scorch decals (`Effects3DManager`).
- Added IP-based HTTP rate limiting (`/api/register`, `/api/login`, `/api/profile*`), Socket.IO proxy keep-alive settings, persisted random token secret, and graceful shutdown.
- Fixed reconnect grace-period preservation, client `localPlayerId` on reconnect, draw/tie handling, and memoized HUD DOM updates.
- Added `tests/phase4.test.ts` and `tests/render3d.test.ts`, plus Vite `three` vendor chunk splitting.

## Phase 3 — Competitive Multiplayer, Modes, Mobile & Progression
- Added multi-touch mobile virtual movement joystick, aim pad, `FIRE`, and `SURGE` controls.
- Added Quick Match, Public Matchmaking Queue, Private Rooms with 6-char codes, ready-up lobby, and reconnection support.
- Added 8-tier competitive Elo ranking, `scrypt` + HMAC-SHA256 player profiles, and 100% free unlockable cosmetics.
- Added 4 game modes (`classic`, `team`, `survival`, `king`), 4 industrial arenas (`foundry`, `factory`, `plasma_lab`, `combat_dome`), tactical bot AI, and spectator mode.

## Phase 2 — Physics & Audio/UI Polish
- Added 3-substepped collision physics, velocity clamping (`1050 px/s`), turning inertia, procedural Web Audio SFX, and QA test suites.

## Phase 1 — Baseline Implementation
- Initial authoritative 30 Hz Express + Socket.IO server, HTML5 Canvas arena renderer, and 3 playable robots (`Vortex Spinner`, `Hydra Flipper`, `Rail-MK4 Shooter`).
