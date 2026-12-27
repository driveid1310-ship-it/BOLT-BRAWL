# Security Policy

## Authoritative Server Model

BOLT BRAWL enforces strict server authority:
- Clients transmit only raw movement/aim/attack inputs (`PlayerInput`).
- All physics, collisions, damage, health, kills, match results, competitive ratings, and cosmetic unlocks are computed and validated on the server.
- Spectators are isolated from simulation entities and cannot submit gameplay inputs.

## Authentication & Persistence

- Account passwords are never stored in plaintext; they are hashed with Node `crypto.scryptSync` and a per-user 16-byte random salt, and verified with `crypto.timingSafeEqual`.
- Session tokens are signed with HMAC-SHA256 using `BOLT_BRAWL_SECRET` (or a locally generated 32-byte secret in `server/data/.secret`).
- HTTP endpoints (`/api/register`, `/api/login`, `/api/profile*`) and Socket.IO room/lobby events are rate-limited to prevent brute-force and flooding attacks.

## Reporting a Vulnerability

If you discover a security issue or competitive exploit:
1. Do **not** open a public issue with exploit details.
2. Report it privately to the repository maintainer via GitHub security advisories or direct contact, including reproduction steps and affected files.
