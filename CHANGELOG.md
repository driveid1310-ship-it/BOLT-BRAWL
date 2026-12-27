# Changelog

All notable changes to **BOLT BRAWL** are documented in this file.

## Phase 4 — Production Readiness & Documentation
- Added IP-based HTTP rate limiting (`/api/register`, `/api/login`, `/api/profile*`) and Socket.IO proxy keep-alive settings.
- Added persisted random fallback token secret (`server/data/.secret`) and graceful `SIGTERM`/`SIGINT` shutdown.
- Fixed reconnect grace-period preservation when the last human disconnects, updated client `localPlayerId` on reconnect, and added draw/tie match handling.
- Memoized HUD leaderboard, kill feed, and match-end standings DOM updates.
- Added `.env.example`, `DEPLOYMENT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `tests/phase4.test.ts`, and 3D asset preparation docs (`assets/3d/README.md`).

## Phase 3 — Competitive Multiplayer, Modes, Mobile & Progression
- Added multi-touch mobile virtual movement joystick, aim pad, `FIRE`, and `SURGE` controls.
- Added Quick Match, Public Matchmaking Queue, Private Rooms with 6-char codes, ready-up lobby, and reconnection support.
- Added 8-tier competitive Elo ranking, `scrypt` + HMAC-SHA256 player profiles, and 100% free unlockable cosmetics.
- Added 4 game modes (`classic`, `team`, `survival`, `king`), 4 industrial arenas (`foundry`, `factory`, `plasma_lab`, `combat_dome`), tactical bot AI, and spectator mode.

## Phase 2 — Physics & Audio/UI Polish
- Added 3-substepped collision physics, velocity clamping (`1050 px/s`), turning inertia, procedural Web Audio SFX, and QA test suites.

## Phase 1 — Baseline Implementation
- Initial authoritative 30 Hz Express + Socket.IO server, HTML5 Canvas arena renderer, and 3 playable robots (`Vortex Spinner`, `Hydra Flipper`, `Rail-MK4 Shooter`).
