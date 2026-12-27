import { io, Socket } from 'socket.io-client';
import { GAME_CONFIG, ROBOT_CONFIGS } from '@shared/config';
import {
  CombatEvent,
  GameStateSnapshot,
  JoinAck,
  LeaderboardEntry,
  MatchPhase,
  PlayerInput,
  RobotType,
} from '@shared/types';
import { SoundEngine } from './audio';
import { EffectsManager } from './effects';
import { SnapshotBuffer } from './interpolation';
import { ArenaRenderer, drawRobotPreview } from './renderer';

// DOM Elements
const homeScreen = document.getElementById('home-screen') as HTMLDivElement;
const gameScreen = document.getElementById('game-screen') as HTMLDivElement;
const nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
const robotCardsContainer = document.getElementById('robot-cards') as HTMLDivElement;
const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
const joinError = document.getElementById('join-error') as HTMLDivElement;
const leaveBtn = document.getElementById('leave-btn') as HTMLButtonElement;

const tutorialBtn = document.getElementById('tutorial-btn') as HTMLButtonElement;
const closeTutorialBtn = document.getElementById('close-tutorial-btn') as HTMLButtonElement;
const tutorialModal = document.getElementById('tutorial-modal') as HTMLDivElement;

const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const gameCtx = gameCanvas.getContext('2d')!;
const minimapCtx = minimapCanvas.getContext('2d')!;

const matchTimerText = document.getElementById('match-timer-text') as HTMLSpanElement;
const hudName = document.getElementById('hud-name') as HTMLSpanElement;
const hudKills = document.getElementById('hud-kills') as HTMLSpanElement;
const hudHpFill = document.getElementById('hud-hp-fill') as HTMLDivElement;
const hudHpText = document.getElementById('hud-hp-text') as HTMLSpanElement;
const hudCdFill = document.getElementById('hud-cd-fill') as HTMLDivElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const volumeSlider = document.getElementById('volume-slider') as HTMLInputElement;

const leaderboardList = document.getElementById('leaderboard-list') as HTMLUListElement;
const killFeedEl = document.getElementById('kill-feed') as HTMLDivElement;
const countdownOverlay = document.getElementById('countdown-overlay') as HTMLDivElement;
const countdownNumber = document.getElementById('countdown-number') as HTMLDivElement;
const respawnOverlay = document.getElementById('respawn-overlay') as HTMLDivElement;
const respawnTimer = document.getElementById('respawn-timer') as HTMLParagraphElement;

const matchEndOverlay = document.getElementById('match-end-overlay') as HTMLDivElement;
const matchEndTitle = document.getElementById('match-end-title') as HTMLHeadingElement;
const matchEndSubtitle = document.getElementById('match-end-subtitle') as HTMLParagraphElement;
const standingsBody = document.getElementById('standings-body') as HTMLTableSectionElement;
const nextRoundTimer = document.getElementById('next-round-timer') as HTMLParagraphElement;

// State
let selectedRobot: RobotType = 'spinner';
let socket: Socket | null = null;
let localPlayerId: string | null = null;
let isPlaying = false;
let animFrameId = 0;
let inputIntervalId = 0;
let lastFrameTime = performance.now();
let lastProcessedTick = -1;
let lastPhase: MatchPhase | null = null;
let lastCountdownSec = -1;
let fightBannerUntil = 0;

interface KillFeedEntry {
  text: string;
  expiresAt: number;
}
let killFeedItems: KillFeedEntry[] = [];

const snapshotBuffer = new SnapshotBuffer();
const effects = new EffectsManager();
const renderer = new ArenaRenderer();
const sound = new SoundEngine();

// Input State
const keys = {
  up: false,
  down: false,
  left: false,
  right: false,
};
let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2;
let mouseDown = false;
let inputSeq = 0;

function initAudioControls(): void {
  volumeSlider.value = String(Math.round(sound.getVolume() * 100));
  updateMuteButtonLabel();

  muteBtn.addEventListener('click', () => {
    sound.init();
    sound.toggleMute();
    updateMuteButtonLabel();
  });

  volumeSlider.addEventListener('input', () => {
    sound.init();
    sound.setVolume(Number(volumeSlider.value) / 100);
  });
}

function updateMuteButtonLabel(): void {
  const muted = sound.isMuted();
  muteBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
  muteBtn.classList.toggle('muted', muted);
}

function initRobotCards(): void {
  const types: RobotType[] = ['spinner', 'flipper', 'shooter'];
  robotCardsContainer.innerHTML = '';

  for (const type of types) {
    const cfg = ROBOT_CONFIGS[type];
    const card = document.createElement('div');
    card.className = `robot-card${type === selectedRobot ? ' selected' : ''}`;
    card.style.setProperty('--card-accent', cfg.accentColor);
    card.dataset.robot = type;

    card.innerHTML = `
      <div class="robot-card-header">
        <canvas class="robot-preview-canvas" width="64" height="64"></canvas>
        <div>
          <div class="robot-card-title">${cfg.displayName}</div>
          <div class="robot-card-tagline">${cfg.tagline}</div>
        </div>
      </div>
      <p class="robot-card-desc">${cfg.description}</p>
      <div class="stat-list">
        ${renderStatBar('HEALTH', cfg.uiStats.health)}
        ${renderStatBar('SPEED', cfg.uiStats.speed)}
        ${renderStatBar('POWER', cfg.uiStats.power)}
        ${renderStatBar('RANGE', cfg.uiStats.range)}
      </div>
    `;

    const previewCanvas = card.querySelector('canvas') as HTMLCanvasElement;
    drawRobotPreview(previewCanvas, type);

    card.addEventListener('click', () => {
      sound.init();
      sound.playUiClick();
      selectedRobot = type;
      document.querySelectorAll('.robot-card').forEach((el) => {
        el.classList.toggle('selected', (el as HTMLElement).dataset.robot === type);
      });
    });

    robotCardsContainer.appendChild(card);
  }
}

function renderStatBar(label: string, value: number): string {
  const pct = Math.max(0, Math.min(100, value * 10));
  return `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track">
        <div class="stat-fill" style="width: ${pct}%"></div>
      </div>
    </div>
  `;
}

function showError(msg: string): void {
  joinError.textContent = msg;
  joinError.hidden = false;
}

function clearError(): void {
  joinError.textContent = '';
  joinError.hidden = true;
}

function resizeCanvas(): void {
  gameCanvas.width = window.innerWidth;
  gameCanvas.height = window.innerHeight;
}

function resetInputs(): void {
  keys.up = false;
  keys.down = false;
  keys.left = false;
  keys.right = false;
  mouseDown = false;
}

function connectAndJoin(): void {
  sound.init();
  sound.playUiClick();
  clearError();

  const nickname = nicknameInput.value.trim() || 'Player';
  localStorage.setItem('boltbrawl_nick', nickname);

  playBtn.disabled = true;
  playBtn.textContent = 'CONNECTING...';

  socket = io({
    transports: ['websocket', 'polling'],
  });

  socket.on('connect', () => {
    socket?.emit(
      'join',
      { nickname, robotType: selectedRobot },
      (ack: JoinAck) => {
        if (!ack?.ok || !ack.playerId) {
          showError(ack?.error ?? 'Failed to join arena.');
          cleanupSession();
          return;
        }
        localPlayerId = ack.playerId;
        enterArena();
      }
    );
  });

  socket.on('state', (snapshot: GameStateSnapshot) => {
    snapshotBuffer.push(snapshot);
    if (snapshot.tick > lastProcessedTick) {
      lastProcessedTick = snapshot.tick;
      effects.processEvents(snapshot.events, localPlayerId);
      sound.processEvents(snapshot.events, localPlayerId);
      pushKillFeedEvents(snapshot.events);
      updateLeaderboard(snapshot.leaderboard);
      handlePhaseTransitions(snapshot);
    }
  });

  socket.on('connect_error', () => {
    showError('Unable to reach game server. Make sure the server is running.');
    cleanupSession();
  });

  socket.on('disconnect', () => {
    if (isPlaying) {
      cleanupSession();
      showError('Disconnected from server.');
    }
  });
}

function enterArena(): void {
  isPlaying = true;
  lastPhase = null;
  lastCountdownSec = -1;
  killFeedItems = [];
  killFeedEl.innerHTML = '';

  homeScreen.hidden = true;
  gameScreen.hidden = false;
  playBtn.disabled = false;
  playBtn.textContent = 'ENTER ARENA';
  resizeCanvas();

  lastFrameTime = performance.now();
  inputIntervalId = window.setInterval(sendInputToServer, GAME_CONFIG.TICK_INTERVAL_MS);
  animFrameId = requestAnimationFrame(gameLoop);
}

function cleanupSession(): void {
  isPlaying = false;
  localPlayerId = null;
  lastProcessedTick = -1;
  lastPhase = null;
  resetInputs();
  sound.updateEngineHum(false, 0, 0);

  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = 0;
  }
  if (inputIntervalId) {
    clearInterval(inputIntervalId);
    inputIntervalId = 0;
  }
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  snapshotBuffer.clear();
  effects.clear();

  gameScreen.hidden = true;
  homeScreen.hidden = false;
  respawnOverlay.hidden = true;
  countdownOverlay.hidden = true;
  matchEndOverlay.hidden = true;
  playBtn.disabled = false;
  playBtn.textContent = 'ENTER ARENA';
}

function sendInputToServer(): void {
  if (!socket || !isPlaying) return;

  const aimAngle = Math.atan2(
    mouseY - gameCanvas.height / 2,
    mouseX - gameCanvas.width / 2
  );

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

function gameLoop(now: number): void {
  if (!isPlaying) return;

  const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  effects.update(dtSec);

  const { robots, projectiles, latestSnapshot, estimatedServerNow } =
    snapshotBuffer.getInterpolatedState();

  effects.sampleRobotEffects(robots, dtSec);

  renderer.render(
    gameCtx,
    gameCanvas.width,
    gameCanvas.height,
    robots,
    projectiles,
    localPlayerId,
    effects,
    estimatedServerNow,
    dtSec
  );

  renderer.renderMinimap(
    minimapCtx,
    minimapCanvas.width,
    minimapCanvas.height,
    robots,
    localPlayerId,
    gameCanvas.width,
    gameCanvas.height
  );

  updatePlayerHud(robots, latestSnapshot, estimatedServerNow);
  refreshKillFeed();

  animFrameId = requestAnimationFrame(gameLoop);
}

function handlePhaseTransitions(snapshot: GameStateSnapshot): void {
  if (snapshot.phase !== lastPhase) {
    if (lastPhase === 'countdown' && snapshot.phase === 'active') {
      sound.playCountdownBeep(true);
      fightBannerUntil = performance.now() + 900;
    } else if (snapshot.phase === 'ended' && snapshot.summary) {
      const won = snapshot.summary.winnerId === localPlayerId;
      sound.playMatchEnd(won);
      renderMatchSummary(snapshot.summary);
    }
    lastPhase = snapshot.phase;
  }

  if (snapshot.phase === 'countdown') {
    const secs = Math.max(1, Math.ceil((snapshot.phaseEndsAt - snapshot.serverTime) / 1000));
    if (secs !== lastCountdownSec) {
      lastCountdownSec = secs;
      sound.playCountdownBeep(false);
    }
  }
}

function renderMatchSummary(summary: NonNullable<GameStateSnapshot['summary']>): void {
  const won = summary.winnerId === localPlayerId;
  matchEndTitle.textContent = won ? 'VICTORY' : 'ROUND OVER';
  matchEndTitle.className = `match-end-title ${won ? 'victory' : 'defeat'}`;
  matchEndSubtitle.textContent =
    summary.reason === 'kills'
      ? `${summary.winnerName} reached ${GAME_CONFIG.MATCH_KILL_TARGET} kills!`
      : `${summary.winnerName} led the arena when time expired!`;

  standingsBody.innerHTML = summary.standings
    .slice(0, 8)
    .map((s, idx) => {
      const isMe = s.id === localPlayerId;
      const chassisName = ROBOT_CONFIGS[s.robotType].displayName.split(' ')[0];
      return `
        <tr class="${isMe ? 'me-row' : ''}">
          <td>${idx + 1}</td>
          <td>${escapeHtml(s.nickname)}${s.isBot ? ' [BOT]' : ''}</td>
          <td>${chassisName}</td>
          <td>${s.kills}</td>
          <td>${s.deaths}</td>
          <td>${s.damageDealt}</td>
        </tr>
      `;
    })
    .join('');
}

function updatePlayerHud(
  robots: GameStateSnapshot['robots'],
  snapshot: GameStateSnapshot | null,
  serverNow: number
): void {
  // Match timer
  if (snapshot) {
    const totalSec = Math.ceil(snapshot.matchTimeRemainingMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    matchTimerText.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    if (snapshot.phase === 'countdown') {
      countdownOverlay.hidden = false;
      const cSecs = Math.max(1, Math.ceil((snapshot.phaseEndsAt - serverNow) / 1000));
      countdownNumber.textContent = String(cSecs);
    } else if (performance.now() < fightBannerUntil) {
      countdownOverlay.hidden = false;
      countdownNumber.textContent = 'FIGHT!';
    } else {
      countdownOverlay.hidden = true;
    }

    if (snapshot.phase === 'ended' && snapshot.summary) {
      matchEndOverlay.hidden = false;
      const nextSecs = Math.max(0, Math.ceil((snapshot.phaseEndsAt - serverNow) / 1000));
      nextRoundTimer.textContent = `Next round in ${nextSecs}s...`;
    } else {
      matchEndOverlay.hidden = true;
    }
  }

  const me = robots.find((r) => r.id === localPlayerId);
  if (!me) {
    sound.updateEngineHum(false, 0, 0);
    return;
  }

  hudName.textContent = me.nickname;
  hudKills.textContent = `${me.kills} ${me.kills === 1 ? 'KILL' : 'KILLS'}`;

  const hpPct = Math.max(0, Math.min(100, (me.health / me.maxHealth) * 100));
  hudHpFill.style.width = `${hpPct}%`;
  hudHpText.textContent = `${Math.ceil(me.health)} / ${me.maxHealth}`;

  const cfg = ROBOT_CONFIGS[me.robotType];
  const cdElapsed = Math.max(0, serverNow - me.lastAttackAt);
  const cdRatio = Math.min(1, cdElapsed / cfg.cooldownMs);
  hudCdFill.style.width = `${cdRatio * 100}%`;

  const speedRatio = Math.min(1, Math.hypot(me.vx, me.vy) / cfg.moveSpeed);
  sound.updateEngineHum(me.alive && snapshot?.phase === 'active', speedRatio, me.bladeSpin);

  if (!me.alive && snapshot?.phase === 'active') {
    respawnOverlay.hidden = false;
    const secsLeft = Math.max(0, Math.ceil((me.respawnAt - serverNow) / 1000));
    respawnTimer.textContent = `Respawning in ${secsLeft}s...`;
  } else {
    respawnOverlay.hidden = true;
  }
}

function pushKillFeedEvents(events: CombatEvent[]): void {
  const now = performance.now();
  for (const ev of events) {
    if (ev.type === 'death' && ev.victimName) {
      const killer = ev.killerName ?? 'ARENA HAZARD';
      killFeedItems.unshift({
        text: `${killer} wrecked ${ev.victimName}`,
        expiresAt: now + 5000,
      });
    }
  }
  killFeedItems = killFeedItems.slice(0, 4);
}

function refreshKillFeed(): void {
  const now = performance.now();
  const before = killFeedItems.length;
  killFeedItems = killFeedItems.filter((item) => item.expiresAt > now);
  if (killFeedItems.length !== before || killFeedEl.childElementCount !== killFeedItems.length) {
    killFeedEl.innerHTML = killFeedItems
      .map((item) => `<div class="kill-feed-item">${escapeHtml(item.text)}</div>`)
      .join('');
  }
}

let lastLeaderboardKey = '';

function updateLeaderboard(entries: LeaderboardEntry[]): void {
  const top = entries.slice(0, 8);
  const key = top.map((e) => `${e.id}:${e.kills}:${e.deaths}`).join('|');
  if (key === lastLeaderboardKey) return;
  lastLeaderboardKey = key;

  leaderboardList.innerHTML = top
    .map((entry, idx) => {
      const isMe = entry.id === localPlayerId;
      const tag = entry.isBot ? ' [BOT]' : '';
      return `
        <li class="leaderboard-item${isMe ? ' me' : ''}">
          <span class="lb-name">${idx + 1}. ${escapeHtml(entry.nickname)}${tag}</span>
          <span class="lb-kills">${entry.kills}</span>
        </li>
      `;
    })
    .join('');
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Event Listeners
window.addEventListener('resize', () => {
  if (isPlaying) resizeCanvas();
});

window.addEventListener('keydown', (e) => {
  if (!isPlaying) return;
  const k = e.key.toLowerCase();
  if (k === 'w') keys.up = true;
  else if (k === 's') keys.down = true;
  else if (k === 'a') keys.left = true;
  else if (k === 'd') keys.right = true;
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'w') keys.up = false;
  else if (k === 's') keys.down = false;
  else if (k === 'a') keys.left = false;
  else if (k === 'd') keys.right = false;
});

window.addEventListener('blur', resetInputs);

gameCanvas.addEventListener('mousemove', (e) => {
  mouseX = e.clientX;
  mouseY = e.clientY;
});

gameCanvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) mouseDown = true;
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDown = false;
});

gameCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

playBtn.addEventListener('click', connectAndJoin);
nicknameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') connectAndJoin();
});
leaveBtn.addEventListener('click', () => {
  sound.playUiClick();
  cleanupSession();
});

tutorialBtn.addEventListener('click', () => {
  sound.init();
  sound.playUiClick();
  tutorialModal.hidden = false;
});
closeTutorialBtn.addEventListener('click', () => {
  sound.playUiClick();
  tutorialModal.hidden = true;
});
tutorialModal.addEventListener('click', (e) => {
  if (e.target === tutorialModal) tutorialModal.hidden = true;
});

// Initialize Lobby
const savedNick = localStorage.getItem('boltbrawl_nick');
if (savedNick) nicknameInput.value = savedNick;
initAudioControls();
initRobotCards();
