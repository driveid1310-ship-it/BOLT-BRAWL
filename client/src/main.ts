import { io, Socket } from 'socket.io-client';
import { GAME_CONFIG, ROBOT_CONFIGS } from '@shared/config';
import { COSMETIC_CATALOG, DEFAULT_COSMETICS } from '@shared/cosmetics';
import { getTierForRating } from '@shared/ranking';
import {
  ArenaId,
  CombatEvent,
  CosmeticLoadout,
  GameMode,
  GameStateSnapshot,
  JoinAck,
  LeaderboardEntry,
  MatchPhase,
  PlayerInput,
  PlayerProfile,
  PublicLeaderboardEntry,
  RobotType,
  RoomStateSnapshot,
} from '@shared/types';
import { SoundEngine } from './audio';
import { EffectsManager } from './effects';
import { SnapshotBuffer } from './interpolation';
import { isTouchDevice, MobileControlsManager } from './mobileControls';
import { ArenaRenderer3D } from './render3d/arenaRenderer3d';
import { ArenaRenderer, drawRobotPreview } from './renderer';

// Screens
const homeScreen = document.getElementById('home-screen') as HTMLDivElement;
const roomLobbyScreen = document.getElementById('room-lobby-screen') as HTMLDivElement;
const gameScreen = document.getElementById('game-screen') as HTMLDivElement;

// Home & Account Elements
const accountStatus = document.getElementById('account-status') as HTMLSpanElement;
const authOpenBtn = document.getElementById('auth-open-btn') as HTMLButtonElement;
const logoutBtn = document.getElementById('logout-btn') as HTMLButtonElement;
const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
const modeSelect = document.getElementById('mode-select') as HTMLSelectElement;
const robotCardsContainer = document.getElementById('robot-cards') as HTMLDivElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const queueBtn = document.getElementById('queue-btn') as HTMLButtonElement;
const createRoomBtn = document.getElementById('create-room-btn') as HTMLButtonElement;
const roomCodeInput = document.getElementById('room-code-input') as HTMLInputElement;
const joinCodeBtn = document.getElementById('join-code-btn') as HTMLButtonElement;
const spectateCodeBtn = document.getElementById('spectate-code-btn') as HTMLButtonElement;
const joinError = document.getElementById('join-error') as HTMLDivElement;

// Nav & Modals
const navCustomizeBtn = document.getElementById('nav-customize-btn') as HTMLButtonElement;
const navProfileBtn = document.getElementById('nav-profile-btn') as HTMLButtonElement;
const navLeaderboardBtn = document.getElementById('nav-leaderboard-btn') as HTMLButtonElement;
const navSettingsBtn = document.getElementById('nav-settings-btn') as HTMLButtonElement;
const tutorialBtn = document.getElementById('tutorial-btn') as HTMLButtonElement;
const closeTutorialBtn = document.getElementById('close-tutorial-btn') as HTMLButtonElement;
const tutorialModal = document.getElementById('tutorial-modal') as HTMLDivElement;

// Auth Modal
const authModal = document.getElementById('auth-modal') as HTMLDivElement;
const closeAuthBtn = document.getElementById('close-auth-btn') as HTMLButtonElement;
const authUsername = document.getElementById('auth-username') as HTMLInputElement;
const authPassword = document.getElementById('auth-password') as HTMLInputElement;
const authError = document.getElementById('auth-error') as HTMLDivElement;
const loginSubmitBtn = document.getElementById('login-submit-btn') as HTMLButtonElement;
const registerSubmitBtn = document.getElementById('register-submit-btn') as HTMLButtonElement;

// Queue Modal
const queueModal = document.getElementById('queue-modal') as HTMLDivElement;
const queueStatusText = document.getElementById('queue-status-text') as HTMLParagraphElement;
const cancelQueueBtn = document.getElementById('cancel-queue-btn') as HTMLButtonElement;

// Room Lobby Elements
const lobbyVisibilityBadge = document.getElementById('lobby-visibility-badge') as HTMLDivElement;
const lobbyRoomCode = document.getElementById('lobby-room-code') as HTMLSpanElement;
const copyCodeBtn = document.getElementById('copy-code-btn') as HTMLButtonElement;
const leaveLobbyBtn = document.getElementById('leave-lobby-btn') as HTMLButtonElement;
const lobbyModeSelect = document.getElementById('lobby-mode-select') as HTMLSelectElement;
const lobbyArenaSelect = document.getElementById('lobby-arena-select') as HTMLSelectElement;
const lobbyRobotSelect = document.getElementById('lobby-robot-select') as HTMLSelectElement;
const lobbyPlayerList = document.getElementById('lobby-player-list') as HTMLUListElement;
const lobbyReadyBtn = document.getElementById('lobby-ready-btn') as HTMLButtonElement;
const lobbyStartBtn = document.getElementById('lobby-start-btn') as HTMLButtonElement;
const lobbyError = document.getElementById('lobby-error') as HTMLDivElement;

// Customize Modal
const customizeModal = document.getElementById('customize-modal') as HTMLDivElement;
const closeCustomizeBtn = document.getElementById('close-customize-btn') as HTMLButtonElement;
const customizePreviewCanvas = document.getElementById('customize-preview-canvas') as HTMLCanvasElement;
const customizePreviewTitle = document.getElementById('customize-preview-title') as HTMLDivElement;
const cosmeticOptionsEl = document.getElementById('cosmetic-options') as HTMLDivElement;
const saveCosmeticsBtn = document.getElementById('save-cosmetics-btn') as HTMLButtonElement;
const cosmeticSaveMsg = document.getElementById('cosmetic-save-msg') as HTMLDivElement;

// Profile & Leaderboard Modals
const profileModal = document.getElementById('profile-modal') as HTMLDivElement;
const closeProfileBtn = document.getElementById('close-profile-btn') as HTMLButtonElement;
const profileContent = document.getElementById('profile-content') as HTMLDivElement;
const leaderboardModal = document.getElementById('leaderboard-modal') as HTMLDivElement;
const closeLeaderboardBtn = document.getElementById('close-leaderboard-btn') as HTMLButtonElement;
const globalLeaderboardContent = document.getElementById('global-leaderboard-content') as HTMLDivElement;

// Settings / Pause Modal
const settingsModal = document.getElementById('settings-modal') as HTMLDivElement;
const closeSettingsBtn = document.getElementById('close-settings-btn') as HTMLButtonElement;
const settingsMuteBtn = document.getElementById('settings-mute-btn') as HTMLButtonElement;
const settingsVolumeSlider = document.getElementById('settings-volume-slider') as HTMLInputElement;
const settingsTouchBtn = document.getElementById('settings-touch-btn') as HTMLButtonElement;
const settingsRendererBtn = document.getElementById('settings-renderer-btn') as HTMLButtonElement;
const pauseActions = document.getElementById('pause-actions') as HTMLDivElement;
const resumeMatchBtn = document.getElementById('resume-match-btn') as HTMLButtonElement;
const pauseLeaveBtn = document.getElementById('pause-leave-btn') as HTMLDivElement;

// In-Game HUD & Overlays
const gameCanvas3d = document.getElementById('game-canvas-3d') as HTMLCanvasElement;
const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const gameCtx = gameCanvas.getContext('2d')!;
const minimapCtx = minimapCanvas.getContext('2d')!;

const matchTimerText = document.getElementById('match-timer-text') as HTMLSpanElement;
const matchGoalText = document.getElementById('match-goal-text') as HTMLSpanElement;
const modeStatusText = document.getElementById('mode-status-text') as HTMLSpanElement;
const hudName = document.getElementById('hud-name') as HTMLSpanElement;
const hudKills = document.getElementById('hud-kills') as HTMLSpanElement;
const hudHpFill = document.getElementById('hud-hp-fill') as HTMLDivElement;
const hudHpText = document.getElementById('hud-hp-text') as HTMLSpanElement;
const hudCdFill = document.getElementById('hud-cd-fill') as HTMLDivElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const volumeSlider = document.getElementById('volume-slider') as HTMLInputElement;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const leaveBtn = document.getElementById('leave-btn') as HTMLButtonElement;

const leaderboardList = document.getElementById('leaderboard-list') as HTMLUListElement;
const killFeedEl = document.getElementById('kill-feed') as HTMLDivElement;
const countdownOverlay = document.getElementById('countdown-overlay') as HTMLDivElement;
const countdownNumber = document.getElementById('countdown-number') as HTMLDivElement;
const connectionBanner = document.getElementById('connection-banner') as HTMLDivElement;
const respawnOverlay = document.getElementById('respawn-overlay') as HTMLDivElement;
const respawnTimer = document.getElementById('respawn-timer') as HTMLParagraphElement;

// Spectator Bar
const spectatorBar = document.getElementById('spectator-bar') as HTMLDivElement;
const spectatorLabel = document.getElementById('spectator-label') as HTMLSpanElement;
const specPrevBtn = document.getElementById('spec-prev-btn') as HTMLButtonElement;
const specNextBtn = document.getElementById('spec-next-btn') as HTMLButtonElement;
const specFreeBtn = document.getElementById('spec-free-btn') as HTMLButtonElement;

// Match End Overlay
const matchEndOverlay = document.getElementById('match-end-overlay') as HTMLDivElement;
const matchEndTitle = document.getElementById('match-end-title') as HTMLHeadingElement;
const matchEndSubtitle = document.getElementById('match-end-subtitle') as HTMLParagraphElement;
const matchHighlightsEl = document.getElementById('match-highlights') as HTMLDivElement;
const ratingDeltaBanner = document.getElementById('rating-delta-banner') as HTMLDivElement;
const standingsBody = document.getElementById('standings-body') as HTMLTableSectionElement;
const rematchBtn = document.getElementById('rematch-btn') as HTMLButtonElement;
const resultsProfileBtn = document.getElementById('results-profile-btn') as HTMLButtonElement;
const resultsLobbyBtn = document.getElementById('results-lobby-btn') as HTMLButtonElement;
const nextRoundTimer = document.getElementById('next-round-timer') as HTMLParagraphElement;

// Mobile Controls
const mobileControls = new MobileControlsManager(
  document.getElementById('mobile-controls')!,
  document.getElementById('touch-move-zone')!,
  document.getElementById('touch-move-knob')!,
  document.getElementById('touch-aim-zone')!,
  document.getElementById('touch-aim-knob')!,
  document.getElementById('touch-attack-btn')!,
  document.getElementById('touch-special-btn')!
);

// App State
const TOKEN_KEY = 'bolt_brawl_token';
let authToken: string | null = localStorage.getItem(TOKEN_KEY);
let currentProfile: PlayerProfile | null = null;
let selectedRobot: RobotType = 'spinner';
let localCosmetics: CosmeticLoadout = { ...DEFAULT_COSMETICS };
let touchPreference: 'auto' | 'on' | 'off' = 'auto';

let socket: Socket | null = null;
let localPlayerId: string | null = null;
let currentReconnectToken: string | null = null;
let currentRoom: RoomStateSnapshot | null = null;
let isPlaying = false;
let isSpectating = false;
let animFrameId = 0;
let inputIntervalId = 0;
let lastFrameTime = performance.now();
let lastProcessedTick = -1;
let lastPhase: MatchPhase | null = null;
let lastCountdownSec = -1;
let fightBannerUntil = 0;
let queueStartAt = 0;
let queueTimerId = 0;
let lastLeaderboardKey = '';
let lastRenderedSummaryId = '';
let lastKillFeedKey = '';

// Spectator camera state
let specFollowIndex = 0;
let specFreeCam = false;
let specFreeX = GAME_CONFIG.ARENA_WIDTH / 2;
let specFreeY = GAME_CONFIG.ARENA_HEIGHT / 2;

interface KillFeedEntry {
  text: string;
  expiresAt: number;
}
let killFeedItems: KillFeedEntry[] = [];

const snapshotBuffer = new SnapshotBuffer();
const effects = new EffectsManager();
const renderer = new ArenaRenderer();
let renderer3d: ArenaRenderer3D | null = null;
let use3dRenderer = true;
try {
  renderer3d = new ArenaRenderer3D(gameCanvas3d);
} catch {
  use3dRenderer = false;
}
const sound = new SoundEngine();

function syncRendererVisibility(): void {
  const active3d = use3dRenderer && renderer3d !== null;
  gameCanvas3d.hidden = !active3d;
  gameCanvas.hidden = active3d;
  settingsRendererBtn.textContent = active3d ? '3D WEBGL' : '2D CANVAS';
  settingsRendererBtn.disabled = renderer3d === null;
}
syncRendererVisibility();

// Desktop Input State
const keys = { up: false, down: false, left: false, right: false };
let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;
let mouseDown = false;
let inputSeq = 0;

// --- Account & Persistence Helpers ---
async function fetchProfile(): Promise<void> {
  if (!authToken) {
    currentProfile = null;
    updateAccountUI();
    return;
  }
  try {
    const res = await fetch('/api/profile', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (res.ok && data.ok && data.profile) {
      currentProfile = data.profile;
      selectedRobot = currentProfile!.selectedRobot;
      localCosmetics = { ...currentProfile!.cosmetics };
      nicknameInput.value = currentProfile!.username;
      nicknameInput.disabled = true;
    } else {
      authToken = null;
      localStorage.removeItem(TOKEN_KEY);
      currentProfile = null;
    }
  } catch {
    // Ignore transient network failure
  }
  updateAccountUI();
  initRobotCards();
}

function updateAccountUI(): void {
  if (currentProfile) {
    const tierDef = getTierForRating(currentProfile.rating);
    accountStatus.textContent = `${tierDef.badge} ${currentProfile.username} • ${currentProfile.tier} (${currentProfile.rating} SR)`;
    authOpenBtn.hidden = true;
    logoutBtn.hidden = false;
    nicknameInput.value = currentProfile.username;
    nicknameInput.disabled = true;
  } else {
    accountStatus.textContent = 'GUEST PILOT';
    authOpenBtn.hidden = false;
    logoutBtn.hidden = true;
    nicknameInput.disabled = false;
  }
}

async function handleAuth(endpoint: '/api/login' | '/api/register'): Promise<void> {
  authError.hidden = true;
  const username = authUsername.value.trim();
  const password = authPassword.value;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      authError.textContent = data.error || 'Authentication failed.';
      authError.hidden = false;
      return;
    }
    authToken = data.token;
    localStorage.setItem(TOKEN_KEY, authToken!);
    currentProfile = data.profile;
    localCosmetics = { ...currentProfile!.cosmetics };
    selectedRobot = currentProfile!.selectedRobot;
    authModal.hidden = true;
    updateAccountUI();
    initRobotCards();
  } catch {
    authError.textContent = 'Network error. Please try again.';
    authError.hidden = false;
  }
}

// --- Audio & Settings ---
function updateAudioLabels(): void {
  const muted = sound.isMuted();
  const label = muted ? 'SFX: OFF' : 'SFX: ON';
  muteBtn.textContent = label;
  muteBtn.classList.toggle('muted', muted);
  settingsMuteBtn.textContent = label;
  settingsMuteBtn.classList.toggle('muted', muted);
  const vol = String(Math.round(sound.getVolume() * 100));
  volumeSlider.value = vol;
  settingsVolumeSlider.value = vol;
}

function updateTouchControlsState(): void {
  const shouldEnable =
    touchPreference === 'on' || (touchPreference === 'auto' && isTouchDevice());
  mobileControls.setEnabled(isPlaying && !isSpectating && shouldEnable);
  settingsTouchBtn.textContent = touchPreference.toUpperCase();
}

// --- Robot Cards ---
function initRobotCards(): void {
  const types: RobotType[] = ['spinner', 'flipper', 'shooter'];
  robotCardsContainer.innerHTML = '';

  for (const type of types) {
    const cfg = ROBOT_CONFIGS[type];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `robot-card ${type === selectedRobot ? 'selected' : ''}`;
    card.dataset.robot = type;

    card.innerHTML = `
      <div class="robot-card-top">
        <canvas class="robot-preview-canvas" width="96" height="96"></canvas>
        <div>
          <div class="robot-name" style="color:${cfg.accentColor}">${cfg.displayName}</div>
          <div class="robot-tagline">${cfg.tagline}</div>
        </div>
      </div>
      <p class="robot-desc">${cfg.description}</p>
      <div class="stat-bars">
        ${renderStatRow('HP', cfg.uiStats.health, cfg.accentColor)}
        ${renderStatRow('SPD', cfg.uiStats.speed, cfg.accentColor)}
        ${renderStatRow('PWR', cfg.uiStats.power, cfg.accentColor)}
        ${renderStatRow('RNG', cfg.uiStats.range, cfg.accentColor)}
      </div>
    `;

    card.addEventListener('click', () => {
      selectedRobot = type;
      for (const el of robotCardsContainer.querySelectorAll('.robot-card')) {
        el.classList.toggle('selected', (el as HTMLElement).dataset.robot === type);
      }
    });

    robotCardsContainer.appendChild(card);
    const previewCanvas = card.querySelector('.robot-preview-canvas') as HTMLCanvasElement;
    drawRobotPreview(previewCanvas, type, localCosmetics);
  }
}

function renderStatRow(label: string, val: number, color: string): string {
  return `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track">
        <div class="stat-fill" style="width:${val * 10}%;background:${color}"></div>
      </div>
    </div>
  `;
}

// --- Socket Connection & Room Management ---
function ensureSocket(): Socket {
  if (socket && socket.connected) return socket;
  if (socket) {
    socket.disconnect();
  }
  socket = io();

  socket.on('room_state', (room: RoomStateSnapshot) => {
    currentRoom = room;
    renderRoomLobby(room);
  });

  socket.on('match_found', (payload: { room: RoomStateSnapshot; reconnectToken: string; playerId: string }) => {
    clearInterval(queueTimerId);
    queueModal.hidden = true;
    currentRoom = payload.room;
    currentReconnectToken = payload.reconnectToken;
    enterArenaScreen(false);
  });

  socket.on('state', (snapshot: GameStateSnapshot) => {
    if (!isPlaying) return;
    snapshotBuffer.push(snapshot);
    processServerEvents(snapshot);
    updateHud(snapshot);
  });

  socket.on('disconnect', () => {
    if (isPlaying) {
      connectionBanner.hidden = false;
    }
  });

  socket.on('connect', () => {
    connectionBanner.hidden = true;
    if (isPlaying && currentReconnectToken && !isSpectating) {
      socket?.emit('reconnect_session', currentReconnectToken, (res: { ok: boolean }) => {
        if (res?.ok) {
          localPlayerId = socket?.id ?? null;
        } else {
          leaveMatchToHome();
        }
      });
    }
  });

  return socket;
}

function getIdentityPayload() {
  return {
    nickname: nicknameInput.value.trim() || 'Player',
    robotType: selectedRobot,
    token: authToken ?? undefined,
    cosmetics: localCosmetics,
  };
}

function showJoinError(msg: string): void {
  joinError.textContent = msg;
  joinError.hidden = false;
}

function renderRoomLobby(room: RoomStateSnapshot): void {
  if (isPlaying) return;
  homeScreen.hidden = true;
  roomLobbyScreen.hidden = false;

  lobbyVisibilityBadge.textContent = `${room.visibility.toUpperCase()} ROOM`;
  lobbyRoomCode.textContent = room.code;
  lobbyModeSelect.value = room.mode;
  lobbyArenaSelect.value = room.arenaId;
  lobbyRobotSelect.value = selectedRobot;

  const me = room.players.find((p) => p.socketId === socket?.id);
  const isHost = Boolean(me?.isHost);
  lobbyModeSelect.disabled = !isHost;
  lobbyArenaSelect.disabled = !isHost;
  lobbyStartBtn.hidden = !isHost;
  lobbyReadyBtn.textContent = me?.ready ? 'UNREADY' : 'READY UP';

  lobbyPlayerList.innerHTML = '';
  for (const p of room.players) {
    const li = document.createElement('li');
    li.className = 'lobby-player-item';
    li.innerHTML = `
      <span>
        ${p.isHost ? '👑 ' : ''}[${p.rankTier}] <strong>${escapeHtml(p.nickname)}</strong>
        • ${ROBOT_CONFIGS[p.robotType].displayName}
        ${p.team ? `(${p.team.toUpperCase()})` : ''}
      </span>
      <span class="ready-pill ${p.ready ? 'ready' : 'waiting'}">
        ${p.ready ? 'READY' : 'WAITING'}
      </span>
    `;
    lobbyPlayerList.appendChild(li);
  }

  if (room.status === 'playing') {
    enterArenaScreen(isSpectating);
  }
}

function enterArenaScreen(spectating: boolean): void {
  isPlaying = true;
  isSpectating = spectating;
  localPlayerId = spectating ? null : socket?.id ?? null;

  homeScreen.hidden = true;
  roomLobbyScreen.hidden = true;
  gameScreen.hidden = false;
  spectatorBar.hidden = !spectating;
  matchEndOverlay.hidden = true;
  respawnOverlay.hidden = true;

  lastProcessedTick = -1;
  lastPhase = null;
  lastCountdownSec = -1;
  killFeedItems = [];
  killFeedEl.innerHTML = '';
  effects.clear();
  renderer3d?.clearEffects();

  updateTouchControlsState();
  resizeCanvas();

  cancelAnimationFrame(animFrameId);
  clearInterval(inputIntervalId);
  lastFrameTime = performance.now();
  animFrameId = requestAnimationFrame(renderLoop);
  if (!spectating) {
    inputIntervalId = window.setInterval(sendInputLoop, 33);
  }
}

function leaveMatchToHome(): void {
  isPlaying = false;
  isSpectating = false;
  currentReconnectToken = null;
  currentRoom = null;
  cancelAnimationFrame(animFrameId);
  clearInterval(inputIntervalId);
  mobileControls.setEnabled(false);

  socket?.emit('leave_room');
  gameScreen.hidden = true;
  roomLobbyScreen.hidden = true;
  settingsModal.hidden = true;
  pauseActions.hidden = true;
  homeScreen.hidden = false;

  if (authToken) {
    fetchProfile();
  }
}

// --- Customization, Profile & Leaderboard Modals ---
function openCustomizeModal(): void {
  cosmeticSaveMsg.textContent = '';
  const unlocked = new Set(
    currentProfile?.unlockedCosmetics ?? [
      'skin:standard',
      'armorColor:gunmetal',
      'weaponStyle:factory',
      'badge:rookie',
      'title:Arena Contender',
      'victoryAnim:pulse',
    ]
  );

  const categories: Array<{ key: keyof CosmeticLoadout; label: string; cat: string }> = [
    { key: 'armorColor', label: 'ARMOR COLOR', cat: 'armorColor' },
    { key: 'skin', label: 'CHASSIS FINISH', cat: 'skin' },
    { key: 'weaponStyle', label: 'WEAPON VISUAL', cat: 'weaponStyle' },
    { key: 'badge', label: 'PILOT BADGE', cat: 'badge' },
    { key: 'title', label: 'PILOT TITLE', cat: 'title' },
    { key: 'victoryAnim', label: 'VICTORY ANIMATION', cat: 'victoryAnim' },
  ];

  const renderOptions = () => {
    drawRobotPreview(customizePreviewCanvas, selectedRobot, localCosmetics);
    customizePreviewTitle.textContent = localCosmetics.title;
    cosmeticOptionsEl.innerHTML = '';

    for (const group of categories) {
      const div = document.createElement('div');
      div.className = 'cosmetic-group';
      div.innerHTML = `<h3>${group.label}</h3><div class="cosmetic-chips"></div>`;
      const chipsEl = div.querySelector('.cosmetic-chips')!;

      for (const item of COSMETIC_CATALOG.filter((c) => c.category === group.cat)) {
        const val = item.id.split(':')[1];
        const isUnlocked = unlocked.has(item.id);
        const isSelected = localCosmetics[group.key] === val;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cosmetic-chip ${isSelected ? 'selected' : ''} ${!isUnlocked ? 'locked' : ''}`;
        btn.title = isUnlocked ? item.description : `Locked: ${item.unlockRequirement}`;
        btn.textContent = isUnlocked ? item.name : `🔒 ${item.name}`;
        btn.disabled = !isUnlocked;
        btn.addEventListener('click', () => {
          localCosmetics[group.key] = val;
          renderOptions();
        });
        chipsEl.appendChild(btn);
      }

      cosmeticOptionsEl.appendChild(div);
    }
  };

  renderOptions();
  customizeModal.hidden = false;
}

async function saveCosmetics(): Promise<void> {
  initRobotCards();
  if (!authToken) {
    cosmeticSaveMsg.textContent = 'Applied for this session. Sign in to save permanently!';
    return;
  }
  try {
    const res = await fetch('/api/profile/loadout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ selectedRobot, cosmetics: localCosmetics }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      currentProfile = data.profile;
      cosmeticSaveMsg.textContent = 'Loadout saved to profile!';
    } else {
      cosmeticSaveMsg.textContent = data.error || 'Failed to save loadout.';
    }
  } catch {
    cosmeticSaveMsg.textContent = 'Network error saving loadout.';
  }
}

async function openProfileModal(): Promise<void> {
  profileModal.hidden = false;
  if (!authToken) {
    profileContent.innerHTML =
      '<p class="modal-sub">Sign in or register an account to track your competitive rank, career stats, and match history.</p>';
    return;
  }
  await fetchProfile();
  if (!currentProfile) return;

  const p = currentProfile;
  const winRate = p.totalMatches > 0 ? Math.round((p.wins / p.totalMatches) * 100) : 0;
  let favRobot: RobotType = 'spinner';
  let bestCount = -1;
  for (const rt of ['spinner', 'flipper', 'shooter'] as RobotType[]) {
    if ((p.robotMatches[rt] || 0) > bestCount) {
      bestCount = p.robotMatches[rt] || 0;
      favRobot = rt;
    }
  }
  const tierDef = getTierForRating(p.rating);

  const historyRows = p.matchHistory
    .slice(0, 10)
    .map(
      (m) => `
      <tr>
        <td>${m.mode.toUpperCase()}</td>
        <td>${ROBOT_CONFIGS[m.robotType].displayName}</td>
        <td>${m.kills}/${m.deaths}</td>
        <td>${m.damageDealt}</td>
        <td style="color:${m.won ? '#22c55e' : '#ef4444'}">${m.won ? 'WIN' : 'LOSS'}</td>
        <td style="color:${m.ratingDelta >= 0 ? '#22c55e' : '#ef4444'}">${m.ratingDelta >= 0 ? '+' : ''}${m.ratingDelta}</td>
      </tr>
    `
    )
    .join('');

  profileContent.innerHTML = `
    <div class="profile-stats-grid">
      <div class="stat-tile"><div class="label">RANK TIER</div><div class="val" style="color:${tierDef.color}">${tierDef.badge} ${p.tier}</div></div>
      <div class="stat-tile"><div class="label">SKILL RATING</div><div class="val">${p.rating} SR</div></div>
      <div class="stat-tile"><div class="label">WINS / LOSSES</div><div class="val">${p.wins}W - ${p.losses}L</div></div>
      <div class="stat-tile"><div class="label">WIN RATE</div><div class="val">${winRate}%</div></div>
      <div class="stat-tile"><div class="label">ELIMINATIONS</div><div class="val">${p.totalKills}</div></div>
      <div class="stat-tile"><div class="label">TOTAL DAMAGE</div><div class="val">${p.totalDamage.toLocaleString()}</div></div>
      <div class="stat-tile"><div class="label">FAVORITE CHASSIS</div><div class="val" style="font-size:14px">${ROBOT_CONFIGS[favRobot].displayName}</div></div>
      <div class="stat-tile"><div class="label">BEST SURVIVAL WAVE</div><div class="val">Wave ${p.bestSurvivalWave}</div></div>
    </div>
    <div class="section-label">RECENT MATCH HISTORY</div>
    <table class="standings-table">
      <thead><tr><th>MODE</th><th>CHASSIS</th><th>K/D</th><th>DMG</th><th>RESULT</th><th>SR</th></tr></thead>
      <tbody>${historyRows || '<tr><td colspan="6">No ranked matches recorded yet.</td></tr>'}</tbody>
    </table>
  `;
}

async function openLeaderboardModal(): Promise<void> {
  leaderboardModal.hidden = false;
  globalLeaderboardContent.innerHTML = '<p class="modal-sub">Loading rankings...</p>';
  try {
    const res = await fetch('/api/leaderboard');
    const data = await res.json();
    const list: PublicLeaderboardEntry[] = data.leaderboard || [];
    if (list.length === 0) {
      globalLeaderboardContent.innerHTML = '<p class="modal-sub">No ranked pilots yet. Be the first to compete!</p>';
      return;
    }
    const rows = list
      .map(
        (e, i) => `
        <tr>
          <td>${i + 1}</td>
          <td><strong>${escapeHtml(e.username)}</strong> <span style="color:#94a3b8;font-size:11px">${escapeHtml(e.title)}</span></td>
          <td style="color:${getTierForRating(e.rating).color}">${e.tier} (${e.rating})</td>
          <td>${e.wins}W / ${e.losses}L (${e.winRate}%)</td>
          <td>${e.totalKills}</td>
          <td>${ROBOT_CONFIGS[e.favoriteRobot].displayName}</td>
        </tr>
      `
      )
      .join('');
    globalLeaderboardContent.innerHTML = `
      <table class="standings-table">
        <thead><tr><th>#</th><th>PILOT</th><th>RANK</th><th>RECORD</th><th>KILLS</th><th>MAIN</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  } catch {
    globalLeaderboardContent.innerHTML = '<p class="modal-sub">Failed to load leaderboard.</p>';
  }
}

// --- Input & Rendering Loop ---
function sendInputLoop(): void {
  if (!socket || !isPlaying || isSpectating) return;

  // Check mobile touch controls first
  const touchInput = mobileControls.getInput(++inputSeq);
  if (touchInput) {
    socket.emit('input', touchInput);
    return;
  }

  let aimAngle = Math.atan2(mouseY - window.innerHeight / 2, mouseX - window.innerWidth / 2);
  if (use3dRenderer && renderer3d && localPlayerId) {
    const snap = snapshotBuffer.getInterpolatedState();
    const me = snap.robots.find((r) => r.id === localPlayerId);
    if (me) {
      aimAngle = renderer3d.screenToAimAngle(mouseX, mouseY, me.x, me.y);
    }
  }

  const payload: PlayerInput = {
    up: keys.up,
    down: keys.down,
    left: keys.left,
    right: keys.right,
    aimAngle,
    attacking: mouseDown,
    seq: ++inputSeq,
  };
  socket.emit('input', payload);
}

function renderLoop(now: number): void {
  if (!isPlaying) return;
  const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  const state = snapshotBuffer.getInterpolatedState();
  const arenaId: ArenaId = state.latestSnapshot?.arenaId ?? 'foundry';

  // Free-cam pan in spectator mode
  if (isSpectating && specFreeCam) {
    const panSpd = 650 * dtSec;
    if (keys.up) specFreeY -= panSpd;
    if (keys.down) specFreeY += panSpd;
    if (keys.left) specFreeX -= panSpd;
    if (keys.right) specFreeX += panSpd;
    specFreeX = Math.max(0, Math.min(GAME_CONFIG.ARENA_WIDTH, specFreeX));
    specFreeY = Math.max(0, Math.min(GAME_CONFIG.ARENA_HEIGHT, specFreeY));
  }

  let followId: string | null = null;
  if (isSpectating && !specFreeCam && state.robots.length > 0) {
    const alive = state.robots.filter((r) => r.alive);
    const pool = alive.length > 0 ? alive : state.robots;
    const target = pool[Math.abs(specFollowIndex) % pool.length];
    followId = target.id;
    spectatorLabel.textContent = `SPECTATING: ${target.nickname} (FOLLOW)`;
  } else if (isSpectating && specFreeCam) {
    spectatorLabel.textContent = 'SPECTATING: FREE CAMERA (WASD TO PAN)';
  }

  effects.update(dtSec);
  if (use3dRenderer && renderer3d) {
    renderer3d.render(
      state.robots,
      state.projectiles,
      localPlayerId,
      effects,
      state.estimatedServerNow,
      dtSec,
      arenaId,
      state.latestSnapshot?.kota,
      isSpectating
        ? { followId, freeX: specFreeX, freeY: specFreeY, isFree: specFreeCam }
        : undefined
    );
  } else {
    renderer.render(
      gameCtx,
      gameCanvas.width,
      gameCanvas.height,
      state.robots,
      state.projectiles,
      localPlayerId,
      effects,
      state.estimatedServerNow,
      dtSec,
      arenaId,
      state.latestSnapshot?.kota,
      isSpectating
        ? { followId, freeX: specFreeX, freeY: specFreeY, isFree: specFreeCam }
        : undefined
    );
  }

  if (now < fightBannerUntil) {
    gameCtx.save();
    gameCtx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    gameCtx.textAlign = 'center';
    gameCtx.fillStyle = '#ff7b00';
    gameCtx.shadowColor = 'rgba(255, 123, 0, 0.7)';
    gameCtx.shadowBlur = 18;
    gameCtx.fillText('FIGHT!', gameCanvas.width / 2, gameCanvas.height * 0.28);
    gameCtx.restore();
  }

  renderer.renderMinimap(
    minimapCtx,
    minimapCanvas.width,
    minimapCanvas.height,
    state.robots,
    localPlayerId,
    gameCanvas.width,
    gameCanvas.height,
    arenaId
  );

  animFrameId = requestAnimationFrame(renderLoop);
}

function processServerEvents(snap: GameStateSnapshot): void {
  if (snap.tick <= lastProcessedTick) return;
  lastProcessedTick = snap.tick;

  effects.processEvents(snap.events, localPlayerId);
  renderer3d?.processEvents(snap.events);
  sound.processEvents(snap.events, localPlayerId);

  for (const ev of snap.events) {
    if (ev.type === 'death' && ev.killerName && ev.victimName) {
      addKillFeedItem(`${ev.killerName} wrecked ${ev.victimName}`);
    } else if (ev.type === 'wave' && ev.message) {
      addKillFeedItem(ev.message);
    }
  }
}

function addKillFeedItem(text: string): void {
  killFeedItems.unshift({ text, expiresAt: performance.now() + 5500 });
  if (killFeedItems.length > 4) killFeedItems.length = 4;
  renderKillFeed();
}

function renderKillFeed(): void {
  const now = performance.now();
  killFeedItems = killFeedItems.filter((item) => item.expiresAt > now);
  const key = killFeedItems.map((i) => i.text).join('|');
  if (key === lastKillFeedKey) return;
  lastKillFeedKey = key;
  killFeedEl.innerHTML = '';
  for (const item of killFeedItems) {
    const div = document.createElement('div');
    div.className = 'kill-feed-item';
    div.textContent = item.text;
    killFeedEl.appendChild(div);
  }
}

function updateHud(snap: GameStateSnapshot): void {
  const totalSec = Math.ceil(snap.matchTimeRemainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  matchTimerText.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  if (snap.mode === 'team' && snap.teamScores) {
    matchGoalText.textContent = `TEAM BATTLE • FIRST TO ${GAME_CONFIG.TEAM_KILL_TARGET}`;
    modeStatusText.hidden = false;
    modeStatusText.textContent = `RED ${snap.teamScores.red}  —  ${snap.teamScores.blue} BLUE`;
  } else if (snap.mode === 'survival') {
    matchGoalText.textContent = 'SURVIVAL CO-OP';
    modeStatusText.hidden = false;
    modeStatusText.textContent = `WAVE ${snap.survivalWave ?? 1} • ${snap.survivalEnemiesRemaining ?? 0} HOSTILES`;
  } else if (snap.mode === 'king') {
    matchGoalText.textContent = `KING OF THE ARENA • ${GAME_CONFIG.KOTA_POINT_TARGET} PTS`;
    modeStatusText.hidden = false;
    modeStatusText.textContent = snap.kota?.contested
      ? 'ZONE CONTESTED'
      : snap.kota?.controllerId
      ? 'ZONE CONTROLLED'
      : 'ZONE NEUTRAL';
  } else {
    matchGoalText.textContent = `FIRST TO ${GAME_CONFIG.MATCH_KILL_TARGET} KILLS`;
    modeStatusText.hidden = true;
  }

  if (snap.phase === 'countdown') {
    countdownOverlay.hidden = false;
    const sec = Math.max(1, Math.ceil((snap.phaseEndsAt - snap.serverTime) / 1000));
    countdownNumber.textContent = String(sec);
    if (sec !== lastCountdownSec) {
      lastCountdownSec = sec;
      sound.playCountdownBeep(false);
    }
  } else {
    countdownOverlay.hidden = true;
    if (lastPhase === 'countdown' && snap.phase === 'active') {
      fightBannerUntil = performance.now() + 900;
      sound.playCountdownBeep(true);
    }
  }
  lastPhase = snap.phase;

  const me = localPlayerId ? snap.robots.find((r) => r.id === localPlayerId) : undefined;
  if (me) {
    hudName.textContent = me.nickname;
    hudKills.textContent =
      snap.mode === 'king' ? `${me.controlPoints} PTS` : `${me.kills} KILLS`;
    const hpPct = Math.max(0, Math.min(100, (me.health / me.maxHealth) * 100));
    hudHpFill.style.width = `${hpPct}%`;
    hudHpText.textContent = `${Math.ceil(me.health)} / ${me.maxHealth}`;

    const cfg = ROBOT_CONFIGS[me.robotType];
    const cdPct = Math.min(100, Math.max(0, ((snap.serverTime - me.lastAttackAt) / cfg.cooldownMs) * 100));
    hudCdFill.style.width = `${cdPct}%`;

    if (!me.alive && snap.phase === 'active') {
      const rem = Math.max(1, Math.ceil((me.respawnAt - snap.serverTime) / 1000));
      respawnTimer.textContent = `Respawning in ${rem}s...`;
      respawnOverlay.hidden = false;
    } else {
      respawnOverlay.hidden = true;
    }
  } else if (isSpectating) {
    hudName.textContent = 'SPECTATOR';
    hudKills.textContent = `${snap.spectatorCount} WATCHING`;
    hudHpFill.style.width = '100%';
    hudHpText.textContent = 'OBSERVER';
    respawnOverlay.hidden = true;
  }

  // In-game leaderboard (memoized to avoid 30 Hz DOM rebuilds)
  const top6 = snap.leaderboard.slice(0, 6);
  const lbKey = top6
    .map((e) => `${e.id}:${e.nickname}:${snap.mode === 'king' ? e.controlPoints : e.kills}`)
    .join('|');
  if (lbKey !== lastLeaderboardKey) {
    lastLeaderboardKey = lbKey;
    leaderboardList.innerHTML = '';
    for (const entry of top6) {
      const li = document.createElement('li');
      li.className = entry.id === localPlayerId ? 'me' : '';
      const scoreText =
        snap.mode === 'king' ? `${entry.controlPoints}p` : `${entry.kills}K`;
      li.innerHTML = `
        <span class="lb-name">${escapeHtml(entry.nickname)}</span>
        <span class="lb-score">${scoreText}</span>
      `;
      leaderboardList.appendChild(li);
    }
  }

  // Match-End Summary
  if (snap.phase === 'ended' && snap.summary) {
    matchEndOverlay.hidden = false;
    if (lastRenderedSummaryId !== snap.summary.matchId) {
      lastRenderedSummaryId = snap.summary.matchId;
      const isWin =
        snap.summary.mode === 'team'
          ? me?.team === snap.summary.winnerTeam
          : snap.summary.winnerId === localPlayerId;
      matchEndTitle.textContent = isSpectating
        ? 'MATCH COMPLETE'
        : isWin
        ? 'VICTORY'
        : 'ROUND COMPLETE';
      matchEndSubtitle.textContent = `${snap.summary.winnerName} • ${Math.round(snap.summary.durationMs / 1000)}s`;

      matchHighlightsEl.innerHTML = snap.summary.highlights
        .map(
          (h) =>
            `<div class="highlight-pill"><strong>${escapeHtml(h.label)}:</strong> ${escapeHtml(h.playerName)} (${escapeHtml(h.value)})</div>`
        )
        .join('');

      const myChange = currentProfile
        ? snap.summary.ratingChanges.find((c) => c.playerId === currentProfile!.playerId)
        : undefined;
      if (myChange) {
        ratingDeltaBanner.hidden = false;
        const sign = myChange.delta >= 0 ? '+' : '';
        ratingDeltaBanner.textContent = `RATING: ${myChange.oldRating} → ${myChange.newRating} (${sign}${myChange.delta} SR) • ${myChange.newTier}`;
      } else {
        ratingDeltaBanner.hidden = true;
      }

      standingsBody.innerHTML = '';
      snap.summary.standings.forEach((entry: LeaderboardEntry, idx: number) => {
        const acc =
          entry.shotsFired > 0
            ? `${Math.round((entry.shotsHit / entry.shotsFired) * 100)}%`
            : '—';
        const tr = document.createElement('tr');
        if (entry.id === localPlayerId) tr.className = 'me-row';
        tr.innerHTML = `
          <td>${idx + 1}</td>
          <td>${escapeHtml(entry.nickname)}</td>
          <td>${ROBOT_CONFIGS[entry.robotType].displayName}</td>
          <td>${entry.kills}</td>
          <td>${entry.deaths}</td>
          <td>${entry.damageDealt}</td>
          <td>${acc}</td>
        `;
        standingsBody.appendChild(tr);
      });
    }

    const secLeft = Math.max(0, Math.ceil(snap.summary.nextRoundInMs / 1000));
    nextRoundTimer.textContent = `Next round in ${secLeft}s...`;
  } else {
    lastRenderedSummaryId = '';
    matchEndOverlay.hidden = true;
  }

  renderKillFeed();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resizeCanvas(): void {
  gameCanvas.width = window.innerWidth;
  gameCanvas.height = window.innerHeight;
  renderer3d?.resize(window.innerWidth, window.innerHeight);
}

// --- Event Listeners ---
window.addEventListener('resize', () => {
  resizeCanvas();
  updateTouchControlsState();
});

function resetInputs(): void {
  keys.up = false;
  keys.down = false;
  keys.left = false;
  keys.right = false;
  mouseDown = false;
  mobileControls.reset();
}

window.addEventListener('blur', resetInputs);

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w' || k === 'arrowup') keys.up = true;
  if (k === 's' || k === 'arrowdown') keys.down = true;
  if (k === 'a' || k === 'arrowleft') keys.left = true;
  if (k === 'd' || k === 'arrowright') keys.right = true;
  if (k === 'escape' && isPlaying) {
    resetInputs();
    pauseActions.hidden = false;
    settingsModal.hidden = !settingsModal.hidden;
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w' || k === 'arrowup') keys.up = false;
  if (k === 's' || k === 'arrowdown') keys.down = false;
  if (k === 'a' || k === 'arrowleft') keys.left = false;
  if (k === 'd' || k === 'arrowright') keys.right = false;
});

const onCanvasMouseMove = (e: MouseEvent) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
};
const onCanvasMouseDown = (e: MouseEvent) => {
  if (e.button === 0) mouseDown = true;
};
gameCanvas.addEventListener('mousemove', onCanvasMouseMove);
gameCanvas3d.addEventListener('mousemove', onCanvasMouseMove);
gameCanvas.addEventListener('mousedown', onCanvasMouseDown);
gameCanvas3d.addEventListener('mousedown', onCanvasMouseDown);
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDown = false;
});

// Quick Match
playBtn.addEventListener('click', () => {
  sound.init();
  joinError.hidden = true;
  const s = ensureSocket();
  const payload = { ...getIdentityPayload(), mode: modeSelect.value };
  s.emit('quick_match', payload, (res: JoinAck & { ok: boolean }) => {
    if (!res?.ok) {
      showJoinError(res?.error || 'Failed to join match.');
      return;
    }
    currentReconnectToken = res.reconnectToken ?? null;
    enterArenaScreen(false);
  });
});

// Public Matchmaking Queue
queueBtn.addEventListener('click', () => {
  sound.init();
  joinError.hidden = true;
  const s = ensureSocket();
  const mode = modeSelect.value as GameMode;
  s.emit('queue_matchmaking', { ...getIdentityPayload(), mode }, () => {
    queueStartAt = Date.now();
    queueModal.hidden = false;
    clearInterval(queueTimerId);
    queueTimerId = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - queueStartAt) / 1000);
      queueStatusText.textContent = `Mode: ${mode.toUpperCase()} • Searching (${elapsed}s)...`;
    }, 500);
  });
});

cancelQueueBtn.addEventListener('click', () => {
  clearInterval(queueTimerId);
  queueModal.hidden = true;
  socket?.emit('cancel_matchmaking');
});

// Create Private Room
createRoomBtn.addEventListener('click', () => {
  sound.init();
  joinError.hidden = true;
  const s = ensureSocket();
  s.emit(
    'create_room',
    {
      ...getIdentityPayload(),
      visibility: 'private',
      mode: modeSelect.value,
      arenaId: 'random',
      fillBots: true,
    },
    (res: { ok: boolean; room?: RoomStateSnapshot; reconnectToken?: string; error?: string }) => {
      if (!res?.ok || !res.room) {
        showJoinError(res?.error || 'Failed to create room.');
        return;
      }
      currentReconnectToken = res.reconnectToken ?? null;
      currentRoom = res.room;
      renderRoomLobby(res.room);
    }
  );
});

// Join or Spectate by Room Code
function handleJoinByCode(spectate: boolean): void {
  sound.init();
  joinError.hidden = true;
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!code) {
    showJoinError('Please enter a room code.');
    return;
  }
  const s = ensureSocket();
  s.emit(
    'join_room',
    { ...getIdentityPayload(), code, spectate },
    (res: { ok: boolean; room?: RoomStateSnapshot; reconnectToken?: string; error?: string }) => {
      if (!res?.ok || !res.room) {
        showJoinError(res?.error || 'Could not join room.');
        return;
      }
      isSpectating = spectate;
      currentReconnectToken = res.reconnectToken ?? null;
      currentRoom = res.room;
      if (res.room.status === 'playing') {
        enterArenaScreen(spectate);
      } else {
        renderRoomLobby(res.room);
      }
    }
  );
}

joinCodeBtn.addEventListener('click', () => handleJoinByCode(false));
spectateCodeBtn.addEventListener('click', () => handleJoinByCode(true));

// Lobby Controls
copyCodeBtn.addEventListener('click', () => {
  if (currentRoom?.code && navigator.clipboard) {
    navigator.clipboard.writeText(currentRoom.code);
    copyCodeBtn.textContent = 'COPIED!';
    setTimeout(() => (copyCodeBtn.textContent = 'COPY CODE'), 1500);
  }
});
leaveLobbyBtn.addEventListener('click', leaveMatchToHome);
lobbyReadyBtn.addEventListener('click', () => {
  const me = currentRoom?.players.find((p) => p.socketId === socket?.id);
  socket?.emit('room_ready', !me?.ready);
});
lobbyRobotSelect.addEventListener('change', () => {
  selectedRobot = lobbyRobotSelect.value as RobotType;
  socket?.emit('room_select_robot', selectedRobot);
});
lobbyModeSelect.addEventListener('change', () => {
  socket?.emit('room_settings', { mode: lobbyModeSelect.value });
});
lobbyArenaSelect.addEventListener('change', () => {
  socket?.emit('room_settings', { arenaId: lobbyArenaSelect.value });
});
lobbyStartBtn.addEventListener('click', () => {
  lobbyError.hidden = true;
  socket?.emit('room_start', (res: { ok: boolean; error?: string }) => {
    if (!res?.ok) {
      lobbyError.textContent = res?.error || 'Could not start match.';
      lobbyError.hidden = false;
    }
  });
});

// Spectator Controls
specPrevBtn.addEventListener('click', () => {
  specFreeCam = false;
  specFollowIndex -= 1;
});
specNextBtn.addEventListener('click', () => {
  specFreeCam = false;
  specFollowIndex += 1;
});
specFreeBtn.addEventListener('click', () => {
  specFreeCam = !specFreeCam;
  if (specFreeCam) {
    const cam = renderer.getCameraPosition();
    specFreeX = cam.x;
    specFreeY = cam.y;
  }
  specFreeBtn.textContent = specFreeCam ? 'FOLLOW CAM' : 'FREE CAM';
});

// Navigation & Modals
authOpenBtn.addEventListener('click', () => {
  authError.hidden = true;
  authModal.hidden = false;
});
closeAuthBtn.addEventListener('click', () => (authModal.hidden = true));
loginSubmitBtn.addEventListener('click', () => handleAuth('/api/login'));
registerSubmitBtn.addEventListener('click', () => handleAuth('/api/register'));
logoutBtn.addEventListener('click', () => {
  authToken = null;
  localStorage.removeItem(TOKEN_KEY);
  currentProfile = null;
  localCosmetics = { ...DEFAULT_COSMETICS };
  updateAccountUI();
  initRobotCards();
});

navCustomizeBtn.addEventListener('click', openCustomizeModal);
closeCustomizeBtn.addEventListener('click', () => (customizeModal.hidden = true));
saveCosmeticsBtn.addEventListener('click', saveCosmetics);

navProfileBtn.addEventListener('click', openProfileModal);
closeProfileBtn.addEventListener('click', () => (profileModal.hidden = true));

navLeaderboardBtn.addEventListener('click', openLeaderboardModal);
closeLeaderboardBtn.addEventListener('click', () => (leaderboardModal.hidden = true));

navSettingsBtn.addEventListener('click', () => {
  pauseActions.hidden = true;
  settingsModal.hidden = false;
});
pauseBtn.addEventListener('click', () => {
  pauseActions.hidden = false;
  settingsModal.hidden = false;
});
closeSettingsBtn.addEventListener('click', () => (settingsModal.hidden = true));
resumeMatchBtn.addEventListener('click', () => (settingsModal.hidden = true));
pauseLeaveBtn.addEventListener('click', leaveMatchToHome);

settingsTouchBtn.addEventListener('click', () => {
  touchPreference =
    touchPreference === 'auto' ? 'on' : touchPreference === 'on' ? 'off' : 'auto';
  updateTouchControlsState();
});

settingsRendererBtn.addEventListener('click', () => {
  if (!renderer3d) return;
  use3dRenderer = !use3dRenderer;
  syncRendererVisibility();
});

tutorialBtn.addEventListener('click', () => (tutorialModal.hidden = false));
closeTutorialBtn.addEventListener('click', () => (tutorialModal.hidden = true));

// Audio Controls
function toggleMute() {
  sound.init();
  sound.toggleMute();
  updateAudioLabels();
}
muteBtn.addEventListener('click', toggleMute);
settingsMuteBtn.addEventListener('click', toggleMute);
volumeSlider.addEventListener('input', () => {
  sound.init();
  sound.setVolume(Number(volumeSlider.value) / 100);
  updateAudioLabels();
});
settingsVolumeSlider.addEventListener('input', () => {
  sound.init();
  sound.setVolume(Number(settingsVolumeSlider.value) / 100);
  updateAudioLabels();
});

leaveBtn.addEventListener('click', leaveMatchToHome);
rematchBtn.addEventListener('click', () => {
  socket?.emit('request_rematch');
  rematchBtn.textContent = 'WAITING...';
  setTimeout(() => (rematchBtn.textContent = 'REMATCH'), 2000);
});
resultsLobbyBtn.addEventListener('click', leaveMatchToHome);
resultsProfileBtn.addEventListener('click', openProfileModal);

// Boot
updateAudioLabels();
initRobotCards();
fetchProfile();
