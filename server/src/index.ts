import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Server, Socket } from 'socket.io';
import { GAME_CONFIG } from '../../shared/config';
import { JoinAck, JoinPayload } from '../../shared/types';
import { ProfileStore, verifySessionToken } from './persistence';
import { RoomManager } from './roomManager';

const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  pingTimeout: 20000,
  pingInterval: 10000,
});

const profileStore = new ProfileStore(process.env.BOLT_BRAWL_PROFILES_PATH);
const roomManager = new RoomManager(profileStore);

// HTTP IP rate limiter (prevents auth brute-force & API abuse)
const httpRateMap = new Map<string, { count: number; resetAt: number }>();
function rateLimitMiddleware(maxPerMin: number): express.RequestHandler {
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${maxPerMin}`;
    const entry = httpRateMap.get(key);
    if (!entry || now >= entry.resetAt) {
      httpRateMap.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxPerMin) {
      res.status(429).json({ ok: false, error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
}

// Periodically prune stale HTTP rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of httpRateMap.entries()) {
    if (now >= v.resetAt) httpRateMap.delete(k);
  }
}, 60_000).unref();

// Per-socket control event rate limiter (prevents lobby/room event flooding)
const socketRateMap = new Map<string, { count: number; resetAt: number }>();
function checkControlRateLimit(socketId: string, maxPerSec = 20): boolean {
  const now = Date.now();
  const entry = socketRateMap.get(socketId);
  if (!entry || now >= entry.resetAt) {
    socketRateMap.set(socketId, { count: 1, resetAt: now + 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= maxPerSec;
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

app.get('/health', (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    players: roomManager.getTotalActiveHumans(),
    rooms: roomManager.getRoomCount(),
    memoryMb: Math.round(mem.rss / 1024 / 1024),
  });
});

app.post('/api/register', rateLimitMiddleware(15), (req, res) => {
  const { username, password } = req.body ?? {};
  const result = profileStore.register(username, password);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/login', rateLimitMiddleware(20), (req, res) => {
  const { username, password } = req.body ?? {};
  const result = profileStore.login(username, password);
  if (!result.ok) {
    res.status(401).json(result);
    return;
  }
  res.json(result);
});

app.get('/api/profile', rateLimitMiddleware(120), (req, res) => {
  const token = extractBearerToken(req);
  const profile = profileStore.getProfileByToken(token);
  if (!profile) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }
  res.json({ ok: true, profile });
});

app.post('/api/profile/loadout', (req, res) => {
  const token = extractBearerToken(req);
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return;
  }
  const { selectedRobot, cosmetics } = req.body ?? {};
  const updated = profileStore.updateLoadout(verified.playerId, selectedRobot, cosmetics);
  if (!updated) {
    res.status(404).json({ ok: false, error: 'Profile not found' });
    return;
  }
  res.json({ ok: true, profile: updated });
});

app.get('/api/leaderboard', (_req, res) => {
  res.json({ ok: true, leaderboard: profileStore.getLeaderboard(30) });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ ok: true, rooms: roomManager.getPublicRooms() });
});

// Serve built client in production
const clientDistPath = fs.existsSync(path.resolve(__dirname, '../../client/dist'))
  ? path.resolve(__dirname, '../../client/dist')
  : path.resolve(process.cwd(), 'client/dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

function joinSocketToRoomChannel(socket: Socket, roomId: string): void {
  for (const r of socket.rooms) {
    if (r !== socket.id) socket.leave(r);
  }
  socket.join(roomId);
}

io.on('connection', (socket) => {
  // Legacy / Default Arena compatibility (max 8 players in default arena)
  socket.on('join', (payload: JoinPayload, callback?: (ack: JoinAck) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const data = payload && typeof payload === 'object' ? payload : ({} as JoinPayload);
    const res = roomManager.joinDefaultArena(socket.id, {
      nickname: data.nickname,
      robotType: data.robotType,
      token: data.token,
      cosmetics: data.cosmetics,
    });
    if (res.ok) {
      joinSocketToRoomChannel(socket, res.room.roomId);
      io.to(res.room.roomId).emit('room_state', res.room);
      if (typeof callback === 'function') {
        callback({
          ok: true,
          playerId: socket.id,
          reconnectToken: res.reconnectToken,
          roomId: res.room.roomId,
        });
      }
    } else if (typeof callback === 'function') {
      callback({ ok: false, error: res.error });
    }
  });

  socket.on('quick_match', (payload: Record<string, unknown>, callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const res = roomManager.quickMatch(socket.id, {
      mode: data.mode,
      nickname: data.nickname,
      robotType: data.robotType,
      token: data.token,
      cosmetics: data.cosmetics as Record<string, string> | undefined,
    });
    if (res.ok) {
      joinSocketToRoomChannel(socket, res.room.roomId);
      io.to(res.room.roomId).emit('room_state', res.room);
    }
    if (typeof callback === 'function') callback(res);
  });

  socket.on('create_room', (payload: Record<string, unknown>, callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const res = roomManager.createRoom(socket.id, {
      visibility: data.visibility === 'private' ? 'private' : 'public',
      mode: data.mode as never,
      arenaId: data.arenaId as never,
      fillBots: data.fillBots !== false,
      nickname: data.nickname,
      robotType: data.robotType,
      token: data.token,
      cosmetics: data.cosmetics as never,
      immediateStart: false,
    });
    if (res.ok) {
      joinSocketToRoomChannel(socket, res.room.roomId);
      io.to(res.room.roomId).emit('room_state', res.room);
    }
    if (typeof callback === 'function') callback(res);
  });

  socket.on('join_room', (payload: Record<string, unknown>, callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const res = roomManager.joinRoomByCode(socket.id, data.code, {
      nickname: data.nickname,
      robotType: data.robotType,
      token: data.token,
      cosmetics: data.cosmetics as never,
      spectate: Boolean(data.spectate),
    });
    if (res.ok) {
      joinSocketToRoomChannel(socket, res.room.roomId);
      io.to(res.room.roomId).emit('room_state', res.room);
    }
    if (typeof callback === 'function') callback(res);
  });

  socket.on('queue_matchmaking', (payload: Record<string, unknown>, callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const res = roomManager.enqueueMatchmaking(socket.id, {
      mode: data.mode,
      nickname: data.nickname,
      robotType: data.robotType,
      token: data.token,
      cosmetics: data.cosmetics as never,
    });
    if (typeof callback === 'function') callback(res);
  });

  socket.on('cancel_matchmaking', () => {
    roomManager.dequeueMatchmaking(socket.id);
  });

  socket.on('room_ready', (ready: boolean) => {
    if (!checkControlRateLimit(socket.id)) return;
    const room = roomManager.setPlayerReady(socket.id, Boolean(ready));
    if (room) io.to(room.roomId).emit('room_state', room);
  });

  socket.on('room_select_robot', (robotType: unknown) => {
    if (!checkControlRateLimit(socket.id)) return;
    const room = roomManager.selectRobot(socket.id, robotType);
    if (room) io.to(room.roomId).emit('room_state', room);
  });

  socket.on('room_settings', (settings: Record<string, unknown>) => {
    if (!checkControlRateLimit(socket.id)) return;
    if (!settings || typeof settings !== 'object') return;
    const room = roomManager.updateRoomSettings(socket.id, settings);
    if (room) io.to(room.roomId).emit('room_state', room);
  });

  socket.on('room_start', (callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const res = roomManager.requestStartMatch(socket.id);
    if (res.ok && res.room) {
      io.to(res.room.roomId).emit('room_state', res.room);
    }
    if (typeof callback === 'function') callback(res);
  });

  socket.on('request_rematch', () => {
    if (!checkControlRateLimit(socket.id)) return;
    const room = roomManager.requestRematch(socket.id);
    if (room) io.to(room.roomId).emit('room_state', room);
  });

  socket.on('leave_room', () => {
    const prev = roomManager.getRoomForSocket(socket.id);
    const prevId = prev?.roomId;
    roomManager.leaveCurrentRoom(socket.id);
    if (prevId) {
      socket.leave(prevId);
      const updated = prev ? roomManager.buildRoomSnapshot(prev) : null;
      if (updated && updated.players.length > 0) {
        io.to(prevId).emit('room_state', updated);
      }
    }
  });

  socket.on('reconnect_session', (reconnectToken: unknown, callback?: (res: unknown) => void) => {
    if (!checkControlRateLimit(socket.id)) return;
    const res = roomManager.reconnectPlayer(socket.id, reconnectToken);
    if (res.ok) {
      joinSocketToRoomChannel(socket, res.room.roomId);
      io.to(res.room.roomId).emit('room_state', res.room);
    }
    if (typeof callback === 'function') callback(res);
  });

  socket.on('input', (input: unknown) => {
    roomManager.handleInput(socket.id, input);
  });

  socket.on('disconnect', () => {
    socketRateMap.delete(socket.id);
    const dc = roomManager.handleDisconnect(socket.id);
    if (dc.roomId && dc.room) {
      io.to(dc.roomId).emit('room_state', dc.room);
    }
  });
});

// Authoritative fixed-rate simulation loop (30 Hz)
const FIXED_DT_SEC = GAME_CONFIG.TICK_INTERVAL_MS / 1000;
const simInterval = setInterval(() => {
  const now = Date.now();

  // Process matchmaking queue
  const matched = roomManager.processMatchmaking(now);
  for (const m of matched) {
    for (const a of m.assignments) {
      const sock = io.sockets.sockets.get(a.socketId);
      if (sock) {
        joinSocketToRoomChannel(sock, m.room.roomId);
        sock.emit('match_found', {
          room: m.room,
          reconnectToken: a.reconnectToken,
          playerId: a.playerId,
        });
      }
    }
    io.to(m.room.roomId).emit('room_state', m.room);
  }

  // Step all active rooms
  const snapshots = roomManager.stepAllRooms(FIXED_DT_SEC, now);
  for (const { roomId, snapshot } of snapshots) {
    io.to(roomId).emit('state', snapshot);
  }
}, GAME_CONFIG.TICK_INTERVAL_MS);

server.listen(PORT, () => {
  console.log(`[BOLT BRAWL] Server listening on http://localhost:${PORT}`);
});

function gracefulShutdown(signal: string): void {
  console.log(`[BOLT BRAWL] Received ${signal}, shutting down gracefully...`);
  clearInterval(simInterval);
  io.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
