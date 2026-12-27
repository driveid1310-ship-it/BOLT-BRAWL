import crypto from 'crypto';
import { getRandomArenaId, isValidArenaId } from '../../shared/arenas';
import { GAME_CONFIG } from '../../shared/config';
import { DEFAULT_COSMETICS, sanitizeCosmetics } from '../../shared/cosmetics';
import { STARTING_RATING } from '../../shared/ranking';
import {
  ArenaId,
  CosmeticLoadout,
  GameMode,
  GameStateSnapshot,
  LobbyPlayerInfo,
  MatchSummary,
  RankTier,
  RobotType,
  RoomStateSnapshot,
  RoomStatus,
  RoomVisibility,
  TeamId,
} from '../../shared/types';
import { GameEngine, isValidRobotType, sanitizeNickname, ServerRobot } from './gameEngine';
import { ProfileStore, verifySessionToken } from './persistence';
import { MatchParticipantResult, processMatchRewards } from './ranking';

const VALID_MODES: GameMode[] = ['classic', 'team', 'survival', 'king'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function isValidGameMode(raw: unknown): raw is GameMode {
  return typeof raw === 'string' && VALID_MODES.includes(raw as GameMode);
}

interface RoomPlayer extends LobbyPlayerInfo {
  reconnectToken: string;
  rating: number;
  disconnectedAt: number | null;
}

interface MatchmakingTicket {
  socketId: string;
  playerId: string;
  nickname: string;
  robotType: RobotType;
  mode: GameMode;
  rating: number;
  rankTier: RankTier;
  cosmetics: CosmeticLoadout;
  title: string;
  joinedAt: number;
}

export interface ManagedRoom {
  roomId: string;
  code: string;
  visibility: RoomVisibility;
  mode: GameMode;
  arenaId: ArenaId;
  status: RoomStatus;
  maxPlayers: number;
  fillBots: boolean;
  countdownEndsAt: number | null;
  players: Map<string, RoomPlayer>; // keyed by current socketId (or `dc_<reconnectToken>` while disconnected)
  spectators: Set<string>;
  engine: GameEngine;
  createdAt: number;
  lastActiveAt: number;
}

export class RoomManager {
  private rooms = new Map<string, ManagedRoom>();
  private codeToRoomId = new Map<string, string>();
  private socketToRoomId = new Map<string, string>();
  private reconnectIndex = new Map<string, { roomId: string; oldKey: string }>();
  private queue: MatchmakingTicket[] = [];
  private failedCodeAttempts = new Map<string, { count: number; resetAt: number }>();

  constructor(private profileStore: ProfileStore) {}

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(6);
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
      }
      if (!this.codeToRoomId.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private resolveIdentity(
    socketId: string,
    rawNickname: unknown,
    token: unknown,
    rawCosmetics?: Partial<CosmeticLoadout>
  ): {
    playerId: string;
    nickname: string;
    isRegistered: boolean;
    rating: number;
    rankTier: RankTier;
    cosmetics: CosmeticLoadout;
    title: string;
  } {
    const profile = verifySessionToken(token)
      ? this.profileStore.getProfileByToken(token)
      : null;

    if (profile) {
      return {
        playerId: profile.playerId,
        nickname: profile.username,
        isRegistered: true,
        rating: profile.rating,
        rankTier: profile.tier,
        cosmetics: sanitizeCosmetics(rawCosmetics ?? profile.cosmetics, profile.unlockedCosmetics),
        title: profile.cosmetics.title,
      };
    }

    // Guest: prevent impersonation of registered usernames
    let nick = sanitizeNickname(rawNickname);
    if (this.profileStore.isUsernameTaken(nick)) {
      nick = `${nick.slice(0, 11)}-${Math.floor(100 + Math.random() * 900)}`;
    }

    return {
      playerId: `guest_${socketId}`,
      nickname: nick,
      isRegistered: false,
      rating: STARTING_RATING,
      rankTier: 'Silver',
      cosmetics: { ...DEFAULT_COSMETICS },
      title: 'Guest Pilot',
    };
  }

  public createRoom(
    socketId: string,
    opts: {
      visibility?: RoomVisibility;
      mode?: GameMode;
      arenaId?: ArenaId | 'random';
      fillBots?: boolean;
      nickname?: unknown;
      robotType?: unknown;
      token?: unknown;
      cosmetics?: Partial<CosmeticLoadout>;
      immediateStart?: boolean;
    }
  ): { ok: true; room: RoomStateSnapshot; reconnectToken: string; playerId: string } | { ok: false; error: string } {
    this.leaveCurrentRoom(socketId);

    const visibility: RoomVisibility = opts.visibility === 'private' ? 'private' : 'public';
    const mode: GameMode = isValidGameMode(opts.mode) ? opts.mode : 'classic';
    const arenaId: ArenaId =
      opts.arenaId === 'random' || !isValidArenaId(opts.arenaId)
        ? getRandomArenaId()
        : opts.arenaId;
    const fillBots = opts.fillBots !== false;

    const roomId = `room_${crypto.randomUUID().slice(0, 8)}`;
    const code = this.generateRoomCode();

    const room: ManagedRoom = {
      roomId,
      code,
      visibility,
      mode,
      arenaId,
      status: 'waiting',
      maxPlayers: GAME_CONFIG.MAX_HUMAN_PLAYERS,
      fillBots,
      countdownEndsAt: null,
      players: new Map(),
      spectators: new Set(),
      engine: new GameEngine({
        roomId,
        mode,
        arenaId,
        fillBots,
        onMatchEnd: (summary, robots) => this.handleMatchEnd(roomId, summary, robots),
      }),
      createdAt: Date.now(),
      lastActiveAt: Date.now(),
    };

    this.rooms.set(roomId, room);
    this.codeToRoomId.set(code, roomId);

    const idInfo = this.resolveIdentity(socketId, opts.nickname, opts.token, opts.cosmetics);
    const robotType: RobotType = isValidRobotType(opts.robotType) ? opts.robotType : 'spinner';
    const reconnectToken = crypto.randomBytes(16).toString('hex');

    const player: RoomPlayer = {
      playerId: idInfo.playerId,
      socketId,
      nickname: idInfo.nickname,
      robotType,
      team: mode === 'team' ? 'red' : mode === 'survival' ? 'red' : null,
      ready: Boolean(opts.immediateStart),
      isHost: true,
      connected: true,
      rankTier: idInfo.rankTier,
      rating: idInfo.rating,
      cosmetics: idInfo.cosmetics,
      reconnectToken,
      disconnectedAt: null,
    };

    room.players.set(socketId, player);
    this.socketToRoomId.set(socketId, roomId);

    if (opts.immediateStart) {
      this.startRoomMatch(room);
    }

    return {
      ok: true,
      room: this.buildRoomSnapshot(room),
      reconnectToken,
      playerId: idInfo.playerId,
    };
  }

  public joinRoomByCode(
    socketId: string,
    rawCode: unknown,
    opts: {
      nickname?: unknown;
      robotType?: unknown;
      token?: unknown;
      cosmetics?: Partial<CosmeticLoadout>;
      spectate?: boolean;
    } = {}
  ): { ok: true; room: RoomStateSnapshot; reconnectToken?: string; playerId?: string; spectating?: boolean } | { ok: false; error: string } {
    const now = Date.now();
    const fail = this.failedCodeAttempts.get(socketId);
    if (fail && fail.resetAt > now && fail.count >= 8) {
      return { ok: false, error: 'Too many invalid room code attempts. Please wait a moment.' };
    }

    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const roomId = this.codeToRoomId.get(code);
    const room = roomId ? this.rooms.get(roomId) : undefined;

    if (!room) {
      const nextCount = fail && fail.resetAt > now ? fail.count + 1 : 1;
      this.failedCodeAttempts.set(socketId, { count: nextCount, resetAt: now + 30_000 });
      return { ok: false, error: 'Room not found. Check the room code and try again.' };
    }

    this.leaveCurrentRoom(socketId);
    room.lastActiveAt = now;

    if (opts.spectate) {
      if (!room.engine.addSpectator(socketId)) {
        return { ok: false, error: 'Spectator slots are full.' };
      }
      room.spectators.add(socketId);
      this.socketToRoomId.set(socketId, room.roomId);
      return { ok: true, room: this.buildRoomSnapshot(room), spectating: true };
    }

    if (room.players.size >= room.maxPlayers) {
      return { ok: false, error: 'Room is full (max 8 players).' };
    }

    const idInfo = this.resolveIdentity(socketId, opts.nickname, opts.token, opts.cosmetics);
    const robotType: RobotType = isValidRobotType(opts.robotType) ? opts.robotType : 'spinner';
    const reconnectToken = crypto.randomBytes(16).toString('hex');

    let team: TeamId = null;
    if (room.mode === 'team') {
      let red = 0;
      let blue = 0;
      for (const p of room.players.values()) {
        if (p.team === 'red') red++;
        else if (p.team === 'blue') blue++;
      }
      team = red <= blue ? 'red' : 'blue';
    } else if (room.mode === 'survival') {
      team = 'red';
    }

    const player: RoomPlayer = {
      playerId: idInfo.playerId,
      socketId,
      nickname: idInfo.nickname,
      robotType,
      team,
      ready: room.status === 'playing',
      isHost: room.players.size === 0,
      connected: true,
      rankTier: idInfo.rankTier,
      rating: idInfo.rating,
      cosmetics: idInfo.cosmetics,
      reconnectToken,
      disconnectedAt: null,
    };

    room.players.set(socketId, player);
    this.socketToRoomId.set(socketId, room.roomId);

    // If match is already active, drop the player straight into the engine
    if (room.status === 'playing') {
      room.engine.addPlayer(socketId, player.nickname, player.robotType, {
        playerId: player.playerId,
        team: player.team,
        cosmetics: player.cosmetics,
        rankTier: player.rankTier,
        title: player.cosmetics.title,
      });
    }

    return {
      ok: true,
      room: this.buildRoomSnapshot(room),
      reconnectToken,
      playerId: idInfo.playerId,
    };
  }

  public joinDefaultArena(
    socketId: string,
    opts: {
      nickname?: unknown;
      robotType?: unknown;
      token?: unknown;
      cosmetics?: Partial<CosmeticLoadout>;
    }
  ): { ok: true; room: RoomStateSnapshot; reconnectToken: string; playerId: string } | { ok: false; error: string } {
    let room = this.rooms.get('default_arena');
    if (!room) {
      const created = this.createRoom(socketId, {
        visibility: 'public',
        mode: 'classic',
        arenaId: 'foundry',
        fillBots: true,
        nickname: opts.nickname,
        robotType: opts.robotType,
        token: opts.token,
        cosmetics: opts.cosmetics,
        immediateStart: true,
      });
      if (created.ok) {
        const r = this.rooms.get(created.room.roomId)!;
        this.rooms.delete(r.roomId);
        r.roomId = 'default_arena';
        r.engine = new GameEngine({
          roomId: 'default_arena',
          mode: 'classic',
          arenaId: 'foundry',
          fillBots: true,
          onMatchEnd: (summary, robots) => this.handleMatchEnd('default_arena', summary, robots),
        });
        this.rooms.set('default_arena', r);
        this.codeToRoomId.set(r.code, 'default_arena');
        this.socketToRoomId.set(socketId, 'default_arena');
        this.startRoomMatch(r);
        return { ...created, room: this.buildRoomSnapshot(r) };
      }
      return created;
    }

    const res = this.joinRoomByCode(socketId, room.code, opts);
    if (!res.ok || !res.reconnectToken || !res.playerId) {
      return { ok: false, error: res.ok ? 'Join failed' : res.error };
    }
    return {
      ok: true,
      room: res.room,
      reconnectToken: res.reconnectToken,
      playerId: res.playerId,
    };
  }

  public quickMatch(
    socketId: string,
    opts: {
      mode?: unknown;
      nickname?: unknown;
      robotType?: unknown;
      token?: unknown;
      cosmetics?: Partial<CosmeticLoadout>;
    }
  ): { ok: true; room: RoomStateSnapshot; reconnectToken: string; playerId: string } | { ok: false; error: string } {
    const mode: GameMode = isValidGameMode(opts.mode) ? opts.mode : 'classic';

    // Find an existing public room for this mode with open slots
    for (const room of this.rooms.values()) {
      if (
        room.visibility === 'public' &&
        room.mode === mode &&
        room.players.size < room.maxPlayers &&
        room.status !== 'ended'
      ) {
        const res = this.joinRoomByCode(socketId, room.code, {
          nickname: opts.nickname,
          robotType: opts.robotType,
          token: opts.token,
          cosmetics: opts.cosmetics,
        });
        if (res.ok && res.reconnectToken && res.playerId) {
          if (room.status === 'waiting') {
            this.startRoomMatch(room);
          }
          return {
            ok: true,
            room: this.buildRoomSnapshot(room),
            reconnectToken: res.reconnectToken,
            playerId: res.playerId,
          };
        }
      }
    }

    // Otherwise create a new public room and start immediately with bots
    return this.createRoom(socketId, {
      visibility: 'public',
      mode,
      arenaId: 'random',
      fillBots: true,
      nickname: opts.nickname,
      robotType: opts.robotType,
      token: opts.token,
      cosmetics: opts.cosmetics,
      immediateStart: true,
    });
  }

  public enqueueMatchmaking(
    socketId: string,
    opts: {
      mode?: unknown;
      nickname?: unknown;
      robotType?: unknown;
      token?: unknown;
      cosmetics?: Partial<CosmeticLoadout>;
    }
  ): { queued: true; mode: GameMode; position: number } {
    this.dequeueMatchmaking(socketId);
    this.leaveCurrentRoom(socketId);

    const mode: GameMode = isValidGameMode(opts.mode) ? opts.mode : 'classic';
    const idInfo = this.resolveIdentity(socketId, opts.nickname, opts.token, opts.cosmetics);
    const robotType: RobotType = isValidRobotType(opts.robotType) ? opts.robotType : 'spinner';

    this.queue.push({
      socketId,
      playerId: idInfo.playerId,
      nickname: idInfo.nickname,
      robotType,
      mode,
      rating: idInfo.rating,
      rankTier: idInfo.rankTier,
      cosmetics: idInfo.cosmetics,
      title: idInfo.title,
      joinedAt: Date.now(),
    });

    const position = this.queue.filter((t) => t.mode === mode).length;
    return { queued: true, mode, position };
  }

  public dequeueMatchmaking(socketId: string): void {
    this.queue = this.queue.filter((t) => t.socketId !== socketId);
  }

  /**
   * Processes matchmaking queue: pairs players of the same mode, or launches after timeout.
   * Returns newly formed matches so index.ts can notify sockets.
   */
  public processMatchmaking(now = Date.now()): Array<{
    room: RoomStateSnapshot;
    assignments: Array<{ socketId: string; reconnectToken: string; playerId: string }>;
  }> {
    const formed: Array<{
      room: RoomStateSnapshot;
      assignments: Array<{ socketId: string; reconnectToken: string; playerId: string }>;
    }> = [];

    for (const mode of VALID_MODES) {
      const candidates = this.queue.filter((t) => t.mode === mode);
      if (candidates.length === 0) continue;

      const oldest = candidates[0];
      const timedOut = now - oldest.joinedAt >= GAME_CONFIG.MATCHMAKING_TIMEOUT_MS;

      if (candidates.length >= 2 || timedOut) {
        const batch = candidates.slice(0, GAME_CONFIG.MAX_HUMAN_PLAYERS);
        const batchIds = new Set(batch.map((b) => b.socketId));
        this.queue = this.queue.filter((t) => !batchIds.has(t.socketId));

        const first = batch[0];
        const created = this.createRoom(first.socketId, {
          visibility: 'public',
          mode,
          arenaId: 'random',
          fillBots: true,
          nickname: first.nickname,
          robotType: first.robotType,
          cosmetics: first.cosmetics,
          immediateStart: false,
        });

        if (!created.ok) continue;
        const room = this.rooms.get(created.room.roomId)!;
        // Restore resolved identity for first player
        const p0 = room.players.get(first.socketId)!;
        p0.playerId = first.playerId;
        p0.rating = first.rating;
        p0.rankTier = first.rankTier;
        p0.ready = true;

        const assignments = [
          { socketId: first.socketId, reconnectToken: created.reconnectToken, playerId: first.playerId },
        ];

        for (let i = 1; i < batch.length; i++) {
          const t = batch[i];
          const joined = this.joinRoomByCode(t.socketId, room.code, {
            nickname: t.nickname,
            robotType: t.robotType,
            cosmetics: t.cosmetics,
          });
          if (joined.ok && joined.reconnectToken) {
            const p = room.players.get(t.socketId)!;
            p.playerId = t.playerId;
            p.rating = t.rating;
            p.rankTier = t.rankTier;
            p.ready = true;
            assignments.push({
              socketId: t.socketId,
              reconnectToken: joined.reconnectToken,
              playerId: t.playerId,
            });
          }
        }

        this.startRoomMatch(room);
        formed.push({
          room: this.buildRoomSnapshot(room),
          assignments,
        });
      }
    }

    return formed;
  }

  public setPlayerReady(socketId: string, ready: boolean): RoomStateSnapshot | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const player = room.players.get(socketId);
    if (!player) return null;

    player.ready = Boolean(ready);
    room.lastActiveAt = Date.now();

    if (room.status === 'waiting' && room.players.size >= 1) {
      const allReady = Array.from(room.players.values()).every((p) => p.ready);
      if (allReady && (room.players.size >= 2 || room.fillBots)) {
        this.startRoomMatch(room);
      }
    }
    return this.buildRoomSnapshot(room);
  }

  public selectRobot(socketId: string, robotType: unknown): RoomStateSnapshot | null {
    const room = this.getRoomForSocket(socketId);
    if (!room || !isValidRobotType(robotType)) return null;
    const player = room.players.get(socketId);
    if (!player) return null;

    player.robotType = robotType;
    room.lastActiveAt = Date.now();
    return this.buildRoomSnapshot(room);
  }

  public updateRoomSettings(
    socketId: string,
    settings: { mode?: unknown; arenaId?: unknown; fillBots?: unknown }
  ): RoomStateSnapshot | null {
    const room = this.getRoomForSocket(socketId);
    if (!room || room.status !== 'waiting') return null;
    const player = room.players.get(socketId);
    if (!player || !player.isHost) return null;

    if (isValidGameMode(settings.mode)) room.mode = settings.mode;
    if (isValidArenaId(settings.arenaId)) room.arenaId = settings.arenaId;
    if (typeof settings.fillBots === 'boolean') room.fillBots = settings.fillBots;

    room.engine.setConfig(room.mode, room.arenaId, room.fillBots);
    room.lastActiveAt = Date.now();
    return this.buildRoomSnapshot(room);
  }

  public requestStartMatch(socketId: string): { ok: boolean; room?: RoomStateSnapshot; error?: string } {
    const room = this.getRoomForSocket(socketId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const player = room.players.get(socketId);
    if (!player || !player.isHost) {
      return { ok: false, error: 'Only the room host can start the match.' };
    }
    if (room.status === 'playing') {
      return { ok: false, error: 'Match already in progress.' };
    }
    this.startRoomMatch(room);
    return { ok: true, room: this.buildRoomSnapshot(room) };
  }

  public requestRematch(socketId: string): RoomStateSnapshot | null {
    const room = this.getRoomForSocket(socketId);
    if (!room) return null;
    const player = room.players.get(socketId);
    if (!player) return null;

    player.ready = true;
    if (room.engine.getPhase() === 'ended') {
      const allReady = Array.from(room.players.values())
        .filter((p) => p.connected)
        .every((p) => p.ready);
      if (allReady) {
        room.engine.resetForNewMatch(Date.now());
      }
    }
    return this.buildRoomSnapshot(room);
  }

  private startRoomMatch(room: ManagedRoom): void {
    room.status = 'playing';
    room.countdownEndsAt = Date.now() + GAME_CONFIG.COUNTDOWN_DURATION_MS;
    room.engine.setConfig(room.mode, room.arenaId, room.fillBots);
    room.engine.resetForNewMatch(Date.now());

    for (const p of room.players.values()) {
      if (!p.connected) continue;
      room.engine.addPlayer(p.socketId, p.nickname, p.robotType, {
        playerId: p.playerId,
        team: p.team,
        cosmetics: p.cosmetics,
        rankTier: p.rankTier,
        title: p.cosmetics.title,
      });
    }
  }

  public handleDisconnect(socketId: string): { roomId?: string; room?: RoomStateSnapshot } {
    this.dequeueMatchmaking(socketId);
    const roomId = this.socketToRoomId.get(socketId);
    if (!roomId) return {};
    this.socketToRoomId.delete(socketId);

    const room = this.rooms.get(roomId);
    if (!room) return {};

    if (room.spectators.has(socketId)) {
      room.spectators.delete(socketId);
      room.engine.removeSpectator(socketId);
      return { roomId, room: this.buildRoomSnapshot(room) };
    }

    const player = room.players.get(socketId);
    if (!player) return {};

    if (room.status === 'playing' && room.players.size > 0) {
      // Hold slot during reconnect grace period
      player.connected = false;
      player.disconnectedAt = Date.now();
      room.lastActiveAt = Date.now();
      const dcKey = `dc_${player.reconnectToken}`;
      room.players.delete(socketId);
      room.players.set(dcKey, player);
      room.engine.reclaimPlayer(socketId, dcKey);
      this.reconnectIndex.set(player.reconnectToken, { roomId, oldKey: dcKey });
    } else {
      room.players.delete(socketId);
      room.engine.removePlayer(socketId);
      if (player.isHost && room.players.size > 0) {
        const next = room.players.values().next().value;
        if (next) next.isHost = true;
      }
    }

    if (room.players.size === 0 && room.spectators.size === 0) {
      this.deleteRoom(roomId);
      return {};
    }

    return { roomId, room: this.buildRoomSnapshot(room) };
  }

  public reconnectPlayer(
    newSocketId: string,
    reconnectToken: unknown
  ): { ok: true; room: RoomStateSnapshot; playerId: string } | { ok: false; error: string } {
    if (typeof reconnectToken !== 'string' || !reconnectToken) {
      return { ok: false, error: 'Invalid reconnect token.' };
    }
    const entry = this.reconnectIndex.get(reconnectToken);
    if (!entry) {
      return { ok: false, error: 'Reconnect session expired or not found.' };
    }

    const room = this.rooms.get(entry.roomId);
    if (!room) {
      this.reconnectIndex.delete(reconnectToken);
      return { ok: false, error: 'Room no longer exists.' };
    }

    const player = room.players.get(entry.oldKey);
    if (!player) {
      this.reconnectIndex.delete(reconnectToken);
      return { ok: false, error: 'Player slot expired.' };
    }

    this.reconnectIndex.delete(reconnectToken);
    room.players.delete(entry.oldKey);
    player.socketId = newSocketId;
    player.connected = true;
    player.disconnectedAt = null;
    room.players.set(newSocketId, player);
    this.socketToRoomId.set(newSocketId, room.roomId);

    room.engine.reclaimPlayer(entry.oldKey, newSocketId);
    room.lastActiveAt = Date.now();

    return { ok: true, room: this.buildRoomSnapshot(room), playerId: player.playerId };
  }

  public leaveCurrentRoom(socketId: string): void {
    const roomId = this.socketToRoomId.get(socketId);
    if (!roomId) return;
    this.socketToRoomId.delete(socketId);

    const room = this.rooms.get(roomId);
    if (!room) return;

    if (room.spectators.has(socketId)) {
      room.spectators.delete(socketId);
      room.engine.removeSpectator(socketId);
    } else {
      const p = room.players.get(socketId);
      if (p) {
        this.reconnectIndex.delete(p.reconnectToken);
      }
      room.players.delete(socketId);
      room.engine.removePlayer(socketId);
      if (p?.isHost && room.players.size > 0) {
        const next = room.players.values().next().value;
        if (next) next.isHost = true;
      }
    }

    if (room.players.size === 0 && room.spectators.size === 0) {
      this.deleteRoom(roomId);
    }
  }

  public handleInput(socketId: string, input: unknown): void {
    const room = this.getRoomForSocket(socketId);
    if (!room || room.status !== 'playing') return;
    room.engine.handleInput(socketId, input);
  }

  public stepAllRooms(dtSec: number, now: number): Array<{ roomId: string; snapshot: GameStateSnapshot }> {
    const snapshots: Array<{ roomId: string; snapshot: GameStateSnapshot }> = [];

    for (const room of this.rooms.values()) {
      // Cleanup expired disconnected players
      for (const [key, p] of room.players.entries()) {
        if (!p.connected && p.disconnectedAt && now - p.disconnectedAt > GAME_CONFIG.RECONNECT_GRACE_MS) {
          room.players.delete(key);
          this.reconnectIndex.delete(p.reconnectToken);
          room.engine.removePlayer(key);
        }
      }

      const activeHumans = Array.from(room.players.values()).filter((p) => p.connected).length;
      if (activeHumans === 0 && room.spectators.size === 0) {
        if (now - room.lastActiveAt > GAME_CONFIG.RECONNECT_GRACE_MS) {
          this.deleteRoom(room.roomId);
        }
        continue;
      }

      if (activeHumans > 0) {
        room.lastActiveAt = now;
      }

      if (room.status === 'playing') {
        const snap = room.engine.step(dtSec, now);
        snapshots.push({ roomId: room.roomId, snapshot: snap });
      }
    }

    return snapshots;
  }

  private handleMatchEnd(roomId: string, summary: MatchSummary, robots: ServerRobot[]): void {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Reset ready state for rematch voting
    for (const p of room.players.values()) {
      p.ready = false;
    }

    // Build ranked participant list (only registered accounts with persistent playerId)
    const participants: MatchParticipantResult[] = [];
    const standingsMap = new Map(summary.standings.map((s, idx) => [s.id, { s, rank: idx + 1 }]));

    for (const r of robots) {
      if (r.isBot || !r.playerId || r.playerId.startsWith('guest_')) continue;
      const profile = this.profileStore.getProfileById(r.playerId);
      if (!profile) continue;

      const st = standingsMap.get(r.id);
      const placement = st ? st.rank : summary.standings.length;
      let won = false;
      if (summary.mode === 'team') {
        won = r.team === summary.winnerTeam;
      } else if (summary.mode === 'survival') {
        won = (summary.survivalWave ?? 1) >= 2;
      } else {
        won = r.id === summary.winnerId;
      }

      participants.push({
        playerId: r.playerId,
        entityId: r.id,
        robotType: r.robotType,
        team: r.team,
        kills: r.kills,
        deaths: r.deaths,
        damageDealt: r.damageDealt,
        shotsFired: r.shotsFired,
        shotsHit: r.shotsHit,
        controlPoints: r.controlPoints,
        currentRating: profile.rating,
        placement,
        won,
      });
    }

    if (participants.length > 0) {
      summary.ratingChanges = processMatchRewards(this.profileStore, {
        matchId: summary.matchId,
        mode: summary.mode,
        arenaId: summary.arenaId,
        durationMs: summary.durationMs,
        survivalWave: summary.survivalWave,
        participants,
        totalEntitiesInMatch: robots.length,
      });
    }
  }

  public getRoomForSocket(socketId: string): ManagedRoom | undefined {
    const roomId = this.socketToRoomId.get(socketId);
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  public getPublicRooms(): RoomStateSnapshot[] {
    const list: RoomStateSnapshot[] = [];
    for (const r of this.rooms.values()) {
      if (r.visibility === 'public') {
        list.push(this.buildRoomSnapshot(r));
      }
    }
    return list;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getTotalActiveHumans(): number {
    let total = 0;
    for (const r of this.rooms.values()) {
      for (const p of r.players.values()) {
        if (p.connected) total++;
      }
    }
    return total;
  }

  private deleteRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.codeToRoomId.delete(room.code);
    for (const p of room.players.values()) {
      this.reconnectIndex.delete(p.reconnectToken);
      this.socketToRoomId.delete(p.socketId);
    }
    for (const sid of room.spectators) {
      this.socketToRoomId.delete(sid);
    }
    this.rooms.delete(roomId);
  }

  public buildRoomSnapshot(room: ManagedRoom): RoomStateSnapshot {
    const players: LobbyPlayerInfo[] = Array.from(room.players.values()).map((p) => ({
      playerId: p.playerId,
      socketId: p.socketId,
      nickname: p.nickname,
      robotType: p.robotType,
      team: p.team,
      ready: p.ready,
      isHost: p.isHost,
      connected: p.connected,
      rankTier: p.rankTier,
      rating: p.rating,
      cosmetics: p.cosmetics,
    }));

    return {
      roomId: room.roomId,
      code: room.code,
      visibility: room.visibility,
      mode: room.mode,
      arenaId: room.arenaId,
      status: room.status,
      maxPlayers: room.maxPlayers,
      fillBots: room.fillBots,
      countdownEndsAt: room.countdownEndsAt,
      players,
      spectatorCount: room.spectators.size,
    };
  }
}
