# BOLT BRAWL — Production Deployment Guide

BOLT BRAWL runs as a single unified Node.js service (`dist/server/src/index.js`) that serves both the built Vite client (`client/dist`) and the Express + Socket.IO authoritative game server.

## 1. Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | Set to `production` to serve `client/dist` statically |
| `PORT` | No | Listening port (defaults to `3001`, set automatically by Render/Railway/Fly) |
| `BOLT_BRAWL_SECRET` | Recommended | Random 32+ character string for HMAC-SHA256 session tokens |
| `BOLT_BRAWL_PROFILES_PATH` | Optional | Path to `profiles.json` on a persistent volume (defaults to `server/data/profiles.json`) |

## 2. Build & Start Commands

- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/health` (returns `200 OK` with `{ ok, uptimeSec, players, rooms, memoryMb }`)

## 3. Reverse Proxy & WebSockets

- `app.set('trust proxy', 1)` is enabled so IP-based rate limiting works behind Render, Railway, Fly.io, or Nginx.
- Socket.IO uses `pingInterval: 10000` and `pingTimeout: 20000` for reliable WebSocket keep-alive behind proxies.
- If using Nginx, ensure `Upgrade` and `Connection "upgrade"` headers are forwarded for `/socket.io/`.

## 4. Persistent Storage

- Mount a persistent disk (e.g. `/var/data/bolt-brawl`) and set `BOLT_BRAWL_PROFILES_PATH=/var/data/bolt-brawl/profiles.json` so player accounts, competitive ratings, and match history survive server restarts and redeployments.
- Graceful shutdown (`SIGTERM` / `SIGINT`) is configured to stop the simulation loop and close active connections cleanly.
