import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { Server } from 'socket.io';
import { GAME_CONFIG } from '../../shared/config';
import { JoinAck, JoinPayload } from '../../shared/types';
import { GameEngine } from './gameEngine';

const PORT = Number(process.env.PORT) || 3001;

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const engine = new GameEngine();

app.get('/health', (_req, res) => {
  res.json({ ok: true, players: engine.getHumanCount() });
});

// Serve built client in production (works from both tsx dev and compiled dist/server/src)
const clientDistPath = fs.existsSync(path.resolve(__dirname, '../../client/dist'))
  ? path.resolve(__dirname, '../../client/dist')
  : path.resolve(process.cwd(), 'client/dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

io.on('connection', (socket) => {
  socket.on('join', (payload: JoinPayload, callback?: (ack: JoinAck) => void) => {
    const nickname = payload && typeof payload === 'object' ? payload.nickname : undefined;
    const robotType = payload && typeof payload === 'object' ? payload.robotType : undefined;

    const ack = engine.addPlayer(socket.id, nickname, robotType);
    if (typeof callback === 'function') {
      callback(ack);
    }
  });

  socket.on('input', (input: unknown) => {
    engine.handleInput(socket.id, input);
  });

  socket.on('disconnect', () => {
    engine.removePlayer(socket.id);
  });
});

// Authoritative fixed-rate simulation loop
let lastTickTime = Date.now();
setInterval(() => {
  const now = Date.now();
  const dtSec = Math.min(0.1, (now - lastTickTime) / 1000);
  lastTickTime = now;

  // Only step & broadcast when at least one human player is connected
  if (engine.getHumanCount() > 0) {
    const snapshot = engine.step(dtSec, now);
    io.emit('state', snapshot);
  }
}, GAME_CONFIG.TICK_INTERVAL_MS);

server.listen(PORT, () => {
  console.log(`[BOLT BRAWL] Server listening on http://localhost:${PORT}`);
});
