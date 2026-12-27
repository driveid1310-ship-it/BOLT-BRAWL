import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_COSMETICS,
  evaluateCosmeticUnlocks,
  sanitizeCosmetics,
} from '../../shared/cosmetics';
import { getRankTier, STARTING_RATING } from '../../shared/ranking';
import {
  CosmeticLoadout,
  MatchHistoryEntry,
  PlayerProfile,
  PublicLeaderboardEntry,
  RobotType,
} from '../../shared/types';

interface StoredAccount {
  profile: PlayerProfile;
  passwordHash: string; // "saltHex:hashHex"
}

interface PersistedDatabase {
  accounts: Record<string, StoredAccount>; // keyed by playerId
  usernameIndex: Record<string, string>; // lowercased username -> playerId
  processedMatchIds: string[];
}

function loadOrCreateSecret(): string {
  if (process.env.BOLT_BRAWL_SECRET && process.env.BOLT_BRAWL_SECRET.length >= 16) {
    return process.env.BOLT_BRAWL_SECRET;
  }
  const secretPath = path.resolve(process.cwd(), 'server/data/.secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const dir = path.dirname(secretPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const TOKEN_SECRET = loadOrCreateSecret();

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,16}$/;

export function isValidUsername(raw: unknown): raw is string {
  return typeof raw === 'string' && USERNAME_REGEX.test(raw.trim());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function createSessionToken(playerId: string, username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      playerId,
      username,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: unknown
): { playerId: string; username: string } | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.playerId !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return { playerId: parsed.playerId, username: parsed.username };
  } catch {
    return null;
  }
}

export class ProfileStore {
  private filePath: string;
  private db: PersistedDatabase = {
    accounts: {},
    usernameIndex: {},
    processedMatchIds: [],
  };

  constructor(customPath?: string) {
    this.filePath =
      customPath || path.resolve(process.cwd(), 'server/data/profiles.json');
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        this.db = {
          accounts: parsed.accounts || {},
          usernameIndex: parsed.usernameIndex || {},
          processedMatchIds: Array.isArray(parsed.processedMatchIds)
            ? parsed.processedMatchIds.slice(-500)
            : [],
        };
      }
    } catch (err) {
      console.error('[ProfileStore] Failed to load profiles, starting fresh:', err);
    }
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error('[ProfileStore] Failed to save profiles:', err);
    }
  }

  public isUsernameTaken(username: string): boolean {
    return Boolean(this.db.usernameIndex[username.trim().toLowerCase()]);
  }

  public register(
    rawUsername: unknown,
    rawPassword: unknown
  ): { ok: true; profile: PlayerProfile; token: string } | { ok: false; error: string } {
    if (!isValidUsername(rawUsername)) {
      return {
        ok: false,
        error: 'Username must be 3-16 characters (letters, numbers, _ or -).',
      };
    }
    if (typeof rawPassword !== 'string' || rawPassword.length < 6 || rawPassword.length > 72) {
      return {
        ok: false,
        error: 'Password must be 6-72 characters.',
      };
    }

    const username = rawUsername.trim();
    const key = username.toLowerCase();
    if (this.db.usernameIndex[key]) {
      return { ok: false, error: 'Username is already registered.' };
    }

    const playerId = `usr_${crypto.randomUUID()}`;
    const now = Date.now();
    const profile: PlayerProfile = {
      playerId,
      username,
      rating: STARTING_RATING,
      peakRating: STARTING_RATING,
      tier: getRankTier(STARTING_RATING),
      totalMatches: 0,
      wins: 0,
      losses: 0,
      totalKills: 0,
      totalDeaths: 0,
      totalDamage: 0,
      robotMatches: { spinner: 0, flipper: 0, shooter: 0 },
      selectedRobot: 'spinner',
      cosmetics: { ...DEFAULT_COSMETICS },
      unlockedCosmetics: [],
      achievements: [],
      bestKillsInMatch: 0,
      bestDamageInMatch: 0,
      bestSurvivalWave: 0,
      matchHistory: [],
      createdAt: now,
      lastActiveAt: now,
    };
    profile.unlockedCosmetics = evaluateCosmeticUnlocks(profile);

    this.db.accounts[playerId] = {
      profile,
      passwordHash: hashPassword(rawPassword),
    };
    this.db.usernameIndex[key] = playerId;
    this.save();

    return {
      ok: true,
      profile: this.cloneProfile(profile),
      token: createSessionToken(playerId, username),
    };
  }

  public login(
    rawUsername: unknown,
    rawPassword: unknown
  ): { ok: true; profile: PlayerProfile; token: string } | { ok: false; error: string } {
    if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
      return { ok: false, error: 'Invalid credentials.' };
    }
    const key = rawUsername.trim().toLowerCase();
    const playerId = this.db.usernameIndex[key];
    if (!playerId) {
      return { ok: false, error: 'Invalid username or password.' };
    }
    const account = this.db.accounts[playerId];
    if (!account || !verifyPassword(rawPassword, account.passwordHash)) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    account.profile.lastActiveAt = Date.now();
    account.profile.unlockedCosmetics = evaluateCosmeticUnlocks(account.profile);
    this.save();

    return {
      ok: true,
      profile: this.cloneProfile(account.profile),
      token: createSessionToken(playerId, account.profile.username),
    };
  }

  public getProfileById(playerId: string): PlayerProfile | null {
    const account = this.db.accounts[playerId];
    return account ? this.cloneProfile(account.profile) : null;
  }

  public getProfileByToken(token: unknown): PlayerProfile | null {
    const verified = verifySessionToken(token);
    if (!verified) return null;
    return this.getProfileById(verified.playerId);
  }

  public updateLoadout(
    playerId: string,
    selectedRobot?: RobotType,
    cosmetics?: Partial<CosmeticLoadout>
  ): PlayerProfile | null {
    const account = this.db.accounts[playerId];
    if (!account) return null;

    if (selectedRobot && ['spinner', 'flipper', 'shooter'].includes(selectedRobot)) {
      account.profile.selectedRobot = selectedRobot;
    }
    if (cosmetics) {
      account.profile.unlockedCosmetics = evaluateCosmeticUnlocks(account.profile);
      account.profile.cosmetics = sanitizeCosmetics(
        cosmetics,
        account.profile.unlockedCosmetics
      );
    }
    account.profile.lastActiveAt = Date.now();
    this.save();
    return this.cloneProfile(account.profile);
  }

  public hasProcessedMatch(matchId: string): boolean {
    return this.db.processedMatchIds.includes(matchId);
  }

  public markMatchProcessed(matchId: string): void {
    if (!this.db.processedMatchIds.includes(matchId)) {
      this.db.processedMatchIds.push(matchId);
      if (this.db.processedMatchIds.length > 500) {
        this.db.processedMatchIds.shift();
      }
      this.save();
    }
  }

  public recordMatchResult(
    playerId: string,
    entry: MatchHistoryEntry,
    newRating: number,
    survivalWave?: number
  ): PlayerProfile | null {
    const account = this.db.accounts[playerId];
    if (!account) return null;

    const p = account.profile;
    p.totalMatches += 1;
    if (entry.won) p.wins += 1;
    else p.losses += 1;
    p.totalKills += entry.kills;
    p.totalDeaths += entry.deaths;
    p.totalDamage += Math.round(entry.damageDealt);
    p.robotMatches[entry.robotType] = (p.robotMatches[entry.robotType] || 0) + 1;
    p.bestKillsInMatch = Math.max(p.bestKillsInMatch, entry.kills);
    p.bestDamageInMatch = Math.max(p.bestDamageInMatch, Math.round(entry.damageDealt));
    if (typeof survivalWave === 'number') {
      p.bestSurvivalWave = Math.max(p.bestSurvivalWave, survivalWave);
    }

    p.rating = newRating;
    p.peakRating = Math.max(p.peakRating, newRating);
    p.tier = getRankTier(newRating);
    p.lastActiveAt = Date.now();

    p.matchHistory.unshift(entry);
    if (p.matchHistory.length > 25) {
      p.matchHistory.length = 25;
    }

    p.unlockedCosmetics = evaluateCosmeticUnlocks(p);
    this.save();
    return this.cloneProfile(p);
  }

  public getLeaderboard(limit = 25): PublicLeaderboardEntry[] {
    const entries: PublicLeaderboardEntry[] = [];
    for (const acc of Object.values(this.db.accounts)) {
      const p = acc.profile;
      const winRate = p.totalMatches > 0 ? Math.round((p.wins / p.totalMatches) * 100) : 0;
      let fav: RobotType = 'spinner';
      let maxCount = -1;
      for (const rt of ['spinner', 'flipper', 'shooter'] as RobotType[]) {
        if ((p.robotMatches[rt] || 0) > maxCount) {
          maxCount = p.robotMatches[rt] || 0;
          fav = rt;
        }
      }
      entries.push({
        playerId: p.playerId,
        username: p.username,
        rating: p.rating,
        tier: p.tier,
        wins: p.wins,
        losses: p.losses,
        totalMatches: p.totalMatches,
        totalKills: p.totalKills,
        winRate,
        favoriteRobot: fav,
        title: p.cosmetics.title,
        badge: p.cosmetics.badge,
      });
    }
    entries.sort((a, b) => b.rating - a.rating || b.wins - a.wins);
    return entries.slice(0, limit);
  }

  private cloneProfile(p: PlayerProfile): PlayerProfile {
    return JSON.parse(JSON.stringify(p));
  }
}
