import QRCode from 'qrcode';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  CHARACTERS,
  CHARACTER_VARIANTS,
  CARD_LABELS,
  GAME_PHASES,
  GAME_MODES,
  TABLE_LAYOUTS,
  EMOTES,
  SEAT_POSITIONS,
  getSeatPositions
} from '../../shared/constants.js';
import { createGameSocket } from './localSocket.js';
import { SoundEngine } from './soundEngine.js';
import { SpatialVoiceChat } from './voiceChat.js';
import { PubScene, QUALITY_PRESETS } from './pubScene.js';

const TABLE_TITLES = {
  ACE: 'TAVOLO DEGLI ASSI',
  KING: 'TAVOLO DEI RE',
  QUEEN: 'TAVOLO DELLE REGINE'
};

const CHAR_ICONS = {
  scubby: '🐕',
  foxy: '🦊',
  bristle: '🐗',
  toar: '🐂'
};

// Connects to Socket.IO backend locally/remotely, or runs full GameRoom engine in-browser on GitHub Pages
const socket = createGameSocket();
const sound = new SoundEngine();
const voice = new SpatialVoiceChat(socket, sound);

let currentState = null;
let selectedCardIds = [];
let bannerTimer = null;
let toastTimer = null;

// DOM refs
const el = {
  canvas: document.getElementById('scene-canvas'),
  vignette: document.getElementById('vignette'),
  screenFlash: document.getElementById('screen-flash'),
  seatLabels: document.getElementById('seat-labels'),

  lobbyOverlay: document.getElementById('lobby-overlay'),
  bootScreen: document.getElementById('boot-screen'),
  bootProgressFill: document.getElementById('boot-progress-fill'),
  bootPercent: document.getElementById('boot-percent'),
  bootStatusText: document.getElementById('boot-status-text'),
  bootVersionBadge: document.getElementById('boot-version-badge'),
  bootUpdatePill: document.getElementById('boot-update-pill'),
  bootStepAssets: document.getElementById('boot-step-assets'),
  bootStepAssetsLabel: document.getElementById('boot-step-assets-label'),
  bootStepScene: document.getElementById('boot-step-scene'),
  bootStepUpdate: document.getElementById('boot-step-update'),
  bootStepUpdateLabel: document.getElementById('boot-step-update-label'),
  bootUpdateBanner: document.getElementById('boot-update-banner'),
  bootUpdateTitle: document.getElementById('boot-update-title'),
  bootUpdateDetail: document.getElementById('boot-update-detail'),
  bootTip: document.getElementById('boot-tip'),
  envModePill: document.getElementById('env-mode-pill'),
  lobbyVersionBadge: document.getElementById('lobby-version-badge'),
  lobbyVersionText: document.getElementById('lobby-version-text'),
  btnLobbyAudio: document.getElementById('btn-lobby-audio'),
  lobbyAudioIco: document.getElementById('lobby-audio-ico'),
  btnMenuSettings: document.getElementById('btn-menu-settings'),
  btnToggleJoin: document.getElementById('btn-toggle-join'),
  joinDrawer: document.getElementById('join-drawer'),
  selectedModeTag: document.getElementById('selected-mode-tag'),
  entryCharPicker: document.getElementById('entry-char-picker'),
  entryPanel: document.getElementById('entry-panel'),
  inviteWelcomeBox: document.getElementById('invite-welcome-box'),
  inviteRoomBadge: document.getElementById('invite-room-badge'),
  inviteNameInput: document.getElementById('invite-name-input'),
  btnInviteQuickJoin: document.getElementById('btn-invite-quick-join'),
  btnInviteDismiss: document.getElementById('btn-invite-dismiss'),
  entryStandardWrap: document.getElementById('entry-standard-wrap'),
  roomPanel: document.getElementById('room-panel'),
  playerNameInput: document.getElementById('player-name-input'),
  btnEntryModeDeck: document.getElementById('btn-entry-mode-deck'),
  btnEntryModeDice: document.getElementById('btn-entry-mode-dice'),
  entryDevilWrap: document.getElementById('entry-devil-wrap'),
  entryDiceNote: document.getElementById('entry-dice-note'),
  createDevilToggle: document.getElementById('create-devil-toggle'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  btnPlaySolo: document.getElementById('btn-play-solo'),
  btnPlaySoloTitle: document.getElementById('btn-play-solo-title'),
  btnPlaySoloSub: document.getElementById('btn-play-solo-sub'),
  entrySeatsPicker: document.getElementById('entry-seats-picker'),
  entryLayoutPicker: document.getElementById('entry-layout-picker'),
  entrySetupHint: document.getElementById('entry-setup-hint'),
  roomCodeInput: document.getElementById('room-code-input'),
  btnJoinRoom: document.getElementById('btn-join-room'),
  entryError: document.getElementById('entry-error'),

  lobbyRoomCode: document.getElementById('lobby-room-code'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnJumpQr: document.getElementById('btn-jump-qr'),
  lanInfoBox: document.getElementById('lan-info-box'),
  tabBtnTable: document.getElementById('tab-btn-table'),
  tabBtnQr: document.getElementById('tab-btn-qr'),
  tabPanelTable: document.getElementById('tab-panel-table'),
  tabPanelQr: document.getElementById('tab-panel-qr'),
  lobbyQrCanvas: document.getElementById('lobby-qr-canvas'),
  btnQrModeLan: document.getElementById('btn-qr-mode-lan'),
  btnQrModeOnline: document.getElementById('btn-qr-mode-online'),
  qrLanControls: document.getElementById('qr-lan-controls'),
  qrOnlineControls: document.getElementById('qr-online-controls'),
  qrIpSelect: document.getElementById('qr-ip-select'),
  qrPublicUrlInput: document.getElementById('qr-public-url-input'),
  qrOnlineHelp: document.getElementById('qr-online-help'),
  qrActiveUrl: document.getElementById('qr-active-url'),
  btnCopyQrUrl: document.getElementById('btn-copy-qr-url'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  characterGrid: document.getElementById('character-grid'),
  lobbyPlayers: document.getElementById('lobby-players'),
  btnLobbyModeToggle: document.getElementById('btn-lobby-mode-toggle'),
  lobbyModeBadge: document.getElementById('lobby-mode-badge'),
  btnLobbyLayoutToggle: document.getElementById('btn-lobby-layout-toggle'),
  lobbyLayoutBadge: document.getElementById('lobby-layout-badge'),
  lobbySeatsWrap: document.getElementById('lobby-seats-wrap'),
  btnAddBot: document.getElementById('btn-add-bot'),
  btnFillBots: document.getElementById('btn-fill-bots'),
  btnRemoveBot: document.getElementById('btn-remove-bot'),
  lobbyDevilWrap: document.getElementById('lobby-devil-wrap'),
  lobbyDevilToggle: document.getElementById('lobby-devil-toggle'),
  lobbyDevilBadge: document.getElementById('lobby-devil-badge'),
  lobbyError: document.getElementById('lobby-error'),
  btnLeaveRoom: document.getElementById('btn-leave-room'),
  btnEnableMicLobby: document.getElementById('btn-enable-mic-lobby'),
  btnStartMatch: document.getElementById('btn-start-match'),
  waitingHostMsg: document.getElementById('waiting-host-msg'),

  gameHud: document.getElementById('game-hud'),
  hudRoomCode: document.getElementById('hud-room-code'),
  hudRound: document.getElementById('hud-round'),
  hudTableCard: document.getElementById('hud-table-card'),
  hudTableSuit: document.getElementById('hud-table-suit'),
  hudDevilPill: document.getElementById('hud-devil-pill'),
  hudChamberWidget: document.getElementById('hud-chamber-widget'),
  chamberSvgWrap: document.getElementById('chamber-svg-wrap'),
  chamberOddsText: document.getElementById('chamber-odds-text'),
  btnHudQr: document.getElementById('btn-hud-qr'),
  btnRecenterCam: document.getElementById('btn-recenter-cam'),
  btnFpsBadge: document.getElementById('btn-fps-badge'),
  btnLobbySettings: document.getElementById('btn-lobby-settings'),
  btnHudSettings: document.getElementById('btn-hud-settings'),
  settingsModal: document.getElementById('settings-modal'),
  btnSettingsClose: document.getElementById('btn-settings-close'),
  btnSettingsDone: document.getElementById('btn-settings-done'),
  btnSettingsReset: document.getElementById('btn-settings-reset'),
  btnSettingsLeave: document.getElementById('btn-settings-leave'),
  settingsQualityHint: document.getElementById('settings-quality-hint'),
  setShowFps: document.getElementById('set-show-fps'),
  setSensitivity: document.getElementById('set-sensitivity'),
  setSensitivityVal: document.getElementById('set-sensitivity-val'),
  setSfxEnabled: document.getElementById('set-sfx-enabled'),
  setSfxVol: document.getElementById('set-sfx-vol'),
  setSfxVolVal: document.getElementById('set-sfx-vol-val'),
  setMusicEnabled: document.getElementById('set-music-enabled'),
  setMusicVol: document.getElementById('set-music-vol'),
  setMusicVolVal: document.getElementById('set-music-vol-val'),
  qrModal: document.getElementById('qr-modal'),
  modalRoomCode: document.getElementById('modal-room-code'),
  modalQrCanvas: document.getElementById('modal-qr-canvas'),
  modalQrUrl: document.getElementById('modal-qr-url'),
  btnModalCopyUrl: document.getElementById('btn-modal-copy-url'),
  btnQrModalClose: document.getElementById('btn-qr-modal-close'),
  btnQualityToggle: document.getElementById('btn-quality-toggle'),
  btnMicToggle: document.getElementById('btn-mic-toggle'),
  micStatusText: document.getElementById('mic-status-text'),
  btnMusicToggle: document.getElementById('btn-music-toggle'),
  btnSfxToggle: document.getElementById('btn-sfx-toggle'),
  btnChatToggle: document.getElementById('btn-chat-toggle'),
  btnHudLeave: document.getElementById('btn-hud-leave'),

  turnIndicator: document.getElementById('turn-indicator'),
  turnText: document.getElementById('turn-text'),
  lastPlayText: document.getElementById('last-play-text'),
  multiTableBar: document.getElementById('multi-table-bar'),
  spectateBanner: document.getElementById('spectate-banner'),
  spectateBannerText: document.getElementById('spectate-banner-text'),
  btnReturnMyTable: document.getElementById('btn-return-my-table'),
  centerBanner: document.getElementById('center-banner'),
  centerBannerTitle: document.getElementById('center-banner-title'),
  centerBannerSub: document.getElementById('center-banner-sub'),
  hudRoster: document.getElementById('hud-roster'),

  chatDrawer: document.getElementById('chat-drawer'),
  btnChatClose: document.getElementById('btn-chat-close'),
  chatMessages: document.getElementById('chat-messages'),
  chatForm: document.getElementById('chat-form'),
  chatInput: document.getElementById('chat-input'),
  toastBox: document.getElementById('toast-box'),

  deckControlsWrap: document.getElementById('deck-controls-wrap'),
  hudHandTray: document.getElementById('hud-hand-tray'),
  actionHint: document.getElementById('action-hint'),
  btnPlayCards: document.getElementById('btn-play-cards'),
  btnCallLiar: document.getElementById('btn-call-liar'),

  diceControlsWrap: document.getElementById('dice-controls-wrap'),
  hudDiceTray: document.getElementById('hud-dice-tray'),
  btnPeekDice: document.getElementById('btn-peek-dice'),
  diceActionHint: document.getElementById('dice-action-hint'),
  btnQtyMinus: document.getElementById('btn-qty-minus'),
  btnQtyPlus: document.getElementById('btn-qty-plus'),
  bidQtyDisplay: document.getElementById('bid-qty-display'),
  bidFacePicker: document.getElementById('bid-face-picker'),
  btnPlaceBid: document.getElementById('btn-place-bid'),
  btnDiceLiar: document.getElementById('btn-dice-liar'),
  btnDiceSpotOn: document.getElementById('btn-dice-spoton'),

  matchOverOverlay: document.getElementById('match-over-overlay'),
  matchOverKicker: document.getElementById('match-over-kicker'),
  winnerTitle: document.getElementById('winner-title'),
  winnerSubtitle: document.getElementById('winner-subtitle'),
  multiTableStandings: document.getElementById('multi-table-standings'),
  btnWatchOtherTables: document.getElementById('btn-watch-other-tables'),
  btnRematch: document.getElementById('btn-rematch'),
  btnBackLobby: document.getElementById('btn-back-lobby'),
  btnExitMatch: document.getElementById('btn-exit-match'),
  matchOverWait: document.getElementById('match-over-wait')
};

const QUALITY_ORDER = ['balanced', 'high', 'turbo'];
let qualityIdx = 0;

const DEFAULT_SETTINGS = {
  quality: 'balanced',
  showFps: true,
  sensitivity: 1.0,
  sfxEnabled: true,
  sfxVolume: 85,
  musicEnabled: true,
  musicVolume: 70
};

let userSettings = { ...DEFAULT_SETTINGS };
try {
  const raw = localStorage.getItem('dubito_settings_v1');
  if (raw) userSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
} catch {}

function saveSettings() {
  try {
    localStorage.setItem('dubito_settings_v1', JSON.stringify(userSettings));
  } catch {}
}

let bootAssetsResolve = null;
const bootAssetsReadyPromise = new Promise((resolve) => {
  bootAssetsResolve = resolve;
});

function setBootProgress(pct, statusMsg) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (el.bootProgressFill) el.bootProgressFill.style.width = `${clamped}%`;
  if (el.bootPercent) el.bootPercent.textContent = `${clamped}%`;
  if (statusMsg && el.bootStatusText) el.bootStatusText.textContent = statusMsg;
}

const pubScene = new PubScene(el.canvas, {
  onAssetProgress: (loaded, total, name) => {
    const pct = Math.min(68, 4 + Math.round((loaded / Math.max(1, total)) * 64));
    const prettyName = name ? ` • ${name.replace(/_/g, ' ')}` : '';
    setBootProgress(pct, `Caricamento modelli 3D Blender (${loaded}/${total})${prettyName}`);
    if (el.bootStepAssetsLabel) el.bootStepAssetsLabel.textContent = `Modelli 3D (${loaded}/${total})`;
  },
  onAssetsReady: () => {
    el.bootStepAssets?.classList.remove('active');
    el.bootStepAssets?.classList.add('done');
    el.bootStepScene?.classList.add('done');
    setBootProgress(82, 'Scena 3D e shader 60 FPS pronti!');
    bootAssetsResolve?.();
  },
  onSelectionChange: (ids) => {
    selectedCardIds = ids;
    sound.playCardSelect();
    updateActionButtons();
  },
  onLookChange: (yaw, pitch) => {
    if (currentState && currentState.phase !== GAME_PHASES.LOBBY) {
      socket.emit('player:look', { yaw, pitch });
    }
  },
  onFpsUpdate: (fps) => {
    el.btnFpsBadge.textContent = `${fps} FPS`;
    const perf = pubScene.getPerfStats?.();
    if (perf) {
      el.btnFpsBadge.title = `${fps} FPS • ${perf.calls} calls • ${Math.round(perf.triangles / 1000)}k tri • DPR ${perf.pixelRatio} (${perf.quality})`;
    }
    el.btnFpsBadge.classList.toggle('fps-mid', fps >= 30 && fps < 50);
    el.btnFpsBadge.classList.toggle('fps-low', fps < 30);
  }
});

// Semver helper & cross-platform Online Version Check + macOS Auto-Update
function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v\s*/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v\s*/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

async function checkVersionOnline(manual = false) {
  const desktop = typeof window !== 'undefined' ? window.dubitoDesktop : null;

  // 1. Native macOS Electron App updater (checks GitHub Pages + GitHub Releases, auto-downloads & relaunches!)
  if (desktop?.isDesktop && desktop.checkForUpdates) {
    const res = await desktop.checkForUpdates();
    const displayVer = res?.currentDisplay || APP_VERSION_LABEL;
    if (el.bootVersionBadge) el.bootVersionBadge.textContent = displayVer;
    if (el.lobbyVersionText) el.lobbyVersionText.textContent = displayVer;

    if (res?.updateAvailable) {
      if (el.bootUpdatePill) {
        el.bootUpdatePill.textContent = `Aggiornamento ${res.latestDisplay} trovato!`;
        el.bootUpdatePill.className = 'update-pill updating';
      }
      if (el.bootUpdateBanner) el.bootUpdateBanner.classList.remove('hidden');
      if (el.bootUpdateTitle) el.bootUpdateTitle.textContent = `Nuova versione ${res.latestDisplay} disponibile!`;
      if (el.bootUpdateDetail) el.bootUpdateDetail.textContent = 'Aggiornamento automatico dell’app macOS in corso…';
      setBootProgress(88, `Download aggiornamento ${res.latestDisplay}…`);

      const unsub = desktop.onUpdateProgress?.((p) => {
        if (typeof p?.percent === 'number') {
          setBootProgress(82 + Math.round(p.percent * 0.18), p.message || 'Aggiornamento in corso…');
        }
        if (p?.message && el.bootUpdateDetail) el.bootUpdateDetail.textContent = p.message;
      });
      const upd = await desktop.performAutoUpdate(res);
      unsub?.();
      if (upd?.restarting) {
        setBootProgress(100, 'Aggiornamento completato! Riavvio automatico di Dubito!…');
        return { restarting: true, ...res };
      }
      if (manual) showToast(upd?.message || upd?.error || `Nuova versione ${res.latestDisplay} disponibile su GitHub.`);
      return { restarting: false, ...res };
    }

    if (el.bootUpdatePill) {
      el.bootUpdatePill.textContent = res?.offline ? 'Modalità offline' : `✓ Aggiornato (${displayVer})`;
      el.bootUpdatePill.className = `update-pill ${res?.offline ? '' : 'ok'}`;
    }
    if (manual) {
      showToast(res?.offline ? `Offline — versione in uso: ${displayVer}` : `✓ Dubito! ${displayVer} è già aggiornato all’ultima versione.`);
    }
    return { restarting: false, ...res };
  }

  // 2. Web / GitHub Pages version check against live version.json
  try {
    const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4000);
    const r = await fetch(`${baseUrl}version.json?t=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const remote = await r.json();
    const remoteVer = String(remote.version || APP_VERSION).replace(/^v\s*/i, '');
    const remoteLabel = remote.displayVersion || APP_VERSION_LABEL;

    if (compareSemver(remoteVer, APP_VERSION) > 0) {
      if (el.bootUpdatePill) {
        el.bootUpdatePill.textContent = `Aggiornamento ${remoteLabel}…`;
        el.bootUpdatePill.className = 'update-pill updating';
      }
      if (el.bootUpdateBanner) el.bootUpdateBanner.classList.remove('hidden');
      if (el.bootUpdateTitle) el.bootUpdateTitle.textContent = `Nuova versione ${remoteLabel} online!`;
      if (el.bootUpdateDetail) el.bootUpdateDetail.textContent = 'Aggiornamento automatico pagina in corso…';
      setBootProgress(100, `Aggiornamento a ${remoteLabel}…`);
      setTimeout(() => {
        const u = new URL(window.location.href);
        u.searchParams.set('v', remoteVer);
        window.location.replace(u.toString());
      }, 900);
      return { restarting: true, updateAvailable: true, latestDisplay: remoteLabel };
    }

    if (el.bootUpdatePill) {
      el.bootUpdatePill.textContent = `✓ Aggiornato (${APP_VERSION_LABEL})`;
      el.bootUpdatePill.className = 'update-pill ok';
    }
    if (manual) showToast(`✓ Dubito! ${APP_VERSION_LABEL} è già l’ultima versione online.`);
    return { restarting: false, updateAvailable: false, currentDisplay: APP_VERSION_LABEL };
  } catch {
    if (el.bootUpdatePill) {
      el.bootUpdatePill.textContent = `${APP_VERSION_LABEL} • Pronto`;
      el.bootUpdatePill.className = 'update-pill ok';
    }
    if (manual) showToast(`Versione locale attiva: ${APP_VERSION_LABEL}`);
    return { restarting: false, offline: true, currentDisplay: APP_VERSION_LABEL };
  }
}

async function runBootSequence() {
  const isDesktop = Boolean(window.dubitoDesktop?.isDesktop);
  if (el.envModePill) {
    el.envModePill.textContent = isDesktop
      ? 'APP MACOS • METAL 60 FPS'
      : socket.isLocalEngine
        ? 'GITHUB LIVE • 60 FPS'
        : 'SERVER MULTIPLAYER';
  }
  if (el.bootVersionBadge) el.bootVersionBadge.textContent = APP_VERSION_LABEL;
  if (el.lobbyVersionText) el.lobbyVersionText.textContent = APP_VERSION_LABEL;

  const tips = [
    'Consiglio: osserva gli occhi dei tuoi avversari… e premi Spazio per chiamare Dubito!',
    'Consiglio: in modalità Dadi & Veleno, l’1 ★ vale come Jolly su ogni scommessa!',
    'Consiglio: attiva la Carta del Diavolo per ribaltare la Roulette Russa contro tutti gli altri!',
    'Consiglio: tieni premuto il tasto destro del mouse per guardarti intorno nel pub 3D!'
  ];
  if (el.bootTip) el.bootTip.textContent = tips[Math.floor(Math.random() * tips.length)];

  // Wait for all 38 Blender GLB assets + shader compile (with 8s safety fallback so boot never stalls)
  await Promise.race([bootAssetsReadyPromise, new Promise((r) => setTimeout(r, 8000))]);

  // Step 3: Online version & auto-update check
  el.bootStepUpdate?.classList.add('active');
  if (el.bootStepUpdateLabel) el.bootStepUpdateLabel.textContent = 'Verifica versione online…';
  setBootProgress(90, `Controllo aggiornamenti online (${APP_VERSION_LABEL})…`);

  const updResult = await checkVersionOnline(false);
  if (updResult?.restarting) return; // App is auto-updating & restarting!

  el.bootStepUpdate?.classList.remove('active');
  el.bootStepUpdate?.classList.add('done');
  if (el.bootStepUpdateLabel) el.bootStepUpdateLabel.textContent = `Versione ${APP_VERSION_LABEL} OK`;
  setBootProgress(100, 'Tutto pronto — Benvenuto nel tavolo clandestino!');

  await new Promise((r) => setTimeout(r, 340));
  if (el.bootScreen) {
    el.bootScreen.classList.add('boot-leaving');
    setTimeout(() => el.bootScreen.classList.add('hidden'), 660);
  }
  el.lobbyOverlay?.classList.add('title-ready');
}

runBootSequence();

function applySettingsToEngine(persist = true) {
  const qKey = QUALITY_PRESETS[userSettings.quality] ? userSettings.quality : 'balanced';
  qualityIdx = Math.max(0, QUALITY_ORDER.indexOf(qKey));
  pubScene.setQuality(qKey);
  pubScene.setLookSensitivity(userSettings.sensitivity);

  sound.setEnabled(userSettings.sfxEnabled);
  sound.setSfxVolume((userSettings.sfxVolume || 0) / 100);
  sound.setMusicEnabled(userSettings.musicEnabled);
  sound.setMusicVolume((userSettings.musicVolume || 0) / 100);

  // Sync HUD & Modal controls
  el.btnQualityToggle.textContent = QUALITY_PRESETS[qKey].label;
  el.btnFpsBadge.classList.toggle('hidden', !userSettings.showFps);
  el.btnMusicToggle.classList.toggle('music-on', userSettings.musicEnabled);
  el.btnLobbyAudio?.classList.toggle('is-muted', !userSettings.musicEnabled);
  el.btnSfxToggle.textContent = userSettings.sfxEnabled ? 'SFX ON' : 'SFX OFF';

  if (el.settingsQualityHint) el.settingsQualityHint.textContent = QUALITY_PRESETS[qKey].label;
  document.querySelectorAll('.quality-opt').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.quality === qKey);
  });
  if (el.setShowFps) el.setShowFps.checked = Boolean(userSettings.showFps);
  if (el.setSensitivity) el.setSensitivity.value = String(userSettings.sensitivity);
  if (el.setSensitivityVal) el.setSensitivityVal.textContent = `${Number(userSettings.sensitivity).toFixed(1)}×`;
  if (el.setSfxEnabled) el.setSfxEnabled.checked = Boolean(userSettings.sfxEnabled);
  if (el.setSfxVol) el.setSfxVol.value = String(userSettings.sfxVolume);
  if (el.setSfxVolVal) el.setSfxVolVal.textContent = `${userSettings.sfxVolume}%`;
  if (el.setMusicEnabled) el.setMusicEnabled.checked = Boolean(userSettings.musicEnabled);
  if (el.setMusicVol) el.setMusicVol.value = String(userSettings.musicVolume);
  if (el.setMusicVolVal) el.setMusicVolVal.textContent = `${userSettings.musicVolume}%`;

  if (persist) saveSettings();
}

function openSettingsModal() {
  applySettingsToEngine(false);
  const inMatch = Boolean(currentState && currentState.phase !== GAME_PHASES.LOBBY);
  el.btnSettingsLeave?.classList.toggle('hidden', !inMatch);
  el.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  el.settingsModal.classList.add('hidden');
}

el.btnLobbySettings?.addEventListener('click', openSettingsModal);
el.btnMenuSettings?.addEventListener('click', openSettingsModal);
el.btnHudSettings?.addEventListener('click', openSettingsModal);
el.btnLobbyAudio?.addEventListener('click', () => {
  sound.startAmbience();
  userSettings.musicEnabled = !userSettings.musicEnabled;
  applySettingsToEngine(true);
  showToast(userSettings.musicEnabled ? '🎵 Musica Jazz attivata' : '🔇 Musica Jazz disattivata');
});
el.lobbyVersionBadge?.addEventListener('click', () => {
  sound.playCardSelect();
  checkVersionOnline(true);
});
el.btnToggleJoin?.addEventListener('click', () => {
  sound.playCardSelect();
  const isOpen = !el.joinDrawer.classList.contains('hidden');
  el.joinDrawer.classList.toggle('hidden', isOpen);
  el.btnToggleJoin.setAttribute('aria-expanded', String(!isOpen));
  if (!isOpen) setTimeout(() => el.roomCodeInput.focus(), 60);
});
el.btnSettingsClose?.addEventListener('click', closeSettingsModal);
el.btnSettingsDone?.addEventListener('click', closeSettingsModal);
el.settingsModal?.addEventListener('click', (e) => {
  if (e.target === el.settingsModal) closeSettingsModal();
});

document.querySelectorAll('.settings-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.stab;
    document.querySelectorAll('.settings-tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.settings-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.spane !== target));
  });
});

document.querySelectorAll('.quality-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    userSettings.quality = btn.dataset.quality;
    applySettingsToEngine(true);
    showToast(`Qualità grafica: ${QUALITY_PRESETS[userSettings.quality].label}`);
  });
});

el.setShowFps?.addEventListener('change', () => {
  userSettings.showFps = el.setShowFps.checked;
  applySettingsToEngine(true);
});

el.setSensitivity?.addEventListener('input', () => {
  userSettings.sensitivity = Number(el.setSensitivity.value);
  applySettingsToEngine(true);
});

el.setSfxEnabled?.addEventListener('change', () => {
  userSettings.sfxEnabled = el.setSfxEnabled.checked;
  applySettingsToEngine(true);
});

el.setSfxVol?.addEventListener('input', () => {
  userSettings.sfxVolume = Number(el.setSfxVol.value);
  applySettingsToEngine(true);
});

el.setMusicEnabled?.addEventListener('change', () => {
  sound.startAmbience();
  userSettings.musicEnabled = el.setMusicEnabled.checked;
  applySettingsToEngine(true);
});

el.setMusicVol?.addEventListener('input', () => {
  sound.startAmbience();
  userSettings.musicVolume = Number(el.setMusicVol.value);
  applySettingsToEngine(true);
});

el.btnSettingsReset?.addEventListener('click', () => {
  userSettings = { ...DEFAULT_SETTINGS };
  applySettingsToEngine(true);
  showToast('Impostazioni ripristinate ai valori predefiniti.');
});

el.btnSettingsLeave?.addEventListener('click', () => {
  closeSettingsModal();
  leaveRoom();
});

applySettingsToEngine(false);

el.btnQualityToggle.addEventListener('click', () => {
  qualityIdx = (qualityIdx + 1) % QUALITY_ORDER.length;
  userSettings.quality = QUALITY_ORDER[qualityIdx];
  applySettingsToEngine(true);
  showToast(`Qualità grafica: ${QUALITY_PRESETS[userSettings.quality].label}`);
});

el.btnFpsBadge.addEventListener('click', () => {
  userSettings.showFps = !userSettings.showFps;
  applySettingsToEngine(true);
});

// Pre-fill saved player name & URL ?room=XXXX (QR code direct invite experience!)
const savedName = localStorage.getItem('liarsbar_name');
if (savedName) {
  el.playerNameInput.value = savedName;
  el.inviteNameInput.value = savedName;
}

const urlParams = new URLSearchParams(window.location.search);
const inviteRoom = (urlParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
if (inviteRoom.length >= 2) {
  el.roomCodeInput.value = inviteRoom;
  el.inviteRoomBadge.textContent = inviteRoom;
  el.inviteWelcomeBox.classList.remove('hidden');
  el.entryStandardWrap.classList.add('hidden');
  setTimeout(() => el.inviteNameInput.focus(), 120);
}

el.btnInviteQuickJoin.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.inviteNameInput.value.trim() || 'Amico';
  localStorage.setItem('liarsbar_name', playerName);
  el.playerNameInput.value = playerName;
  socket.emit('room:join', { roomCode: inviteRoom, playerName }, (res) => {
    if (!res?.ok) showError(el.entryError, res?.error || 'Impossibile entrare nella stanza.');
  });
});

el.inviteNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.btnInviteQuickJoin.click();
});

el.btnInviteDismiss.addEventListener('click', () => {
  el.inviteWelcomeBox.classList.add('hidden');
  el.entryStandardWrap.classList.remove('hidden');
});

// QR Code & Invite URL Management (Smart LAN IP + Public Online URL)
let serverLanIps = [];
let serverPort = window.location.port || '3000';
const isCurrentHostLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(window.location.hostname);
let qrMode = isCurrentHostLocal ? 'lan' : 'online';
let activeInviteUrl = '';

const currentBasePageUrl = `${window.location.origin}${window.location.pathname}`.replace(/\/+$/, '');
const savedPublicUrl = localStorage.getItem('liarsbar_public_url');
if (!isCurrentHostLocal) {
  el.qrPublicUrlInput.value = currentBasePageUrl;
} else if (savedPublicUrl) {
  el.qrPublicUrlInput.value = savedPublicUrl;
}

function setLobbyTab(tabName) {
  const isQr = tabName === 'qr';
  el.tabBtnTable.classList.toggle('active', !isQr);
  el.tabBtnTable.setAttribute('aria-selected', String(!isQr));
  el.tabBtnQr.classList.toggle('active', isQr);
  el.tabBtnQr.setAttribute('aria-selected', String(isQr));
  el.tabPanelTable.classList.toggle('hidden', isQr);
  el.tabPanelQr.classList.toggle('hidden', !isQr);
  if (isQr) renderQrCodes();
}

function setQrMode(mode) {
  qrMode = mode;
  el.btnQrModeLan.classList.toggle('active', mode === 'lan');
  el.btnQrModeOnline.classList.toggle('active', mode === 'online');
  el.qrLanControls.classList.toggle('hidden', mode !== 'lan');
  el.qrOnlineControls.classList.toggle('hidden', mode !== 'online');
  renderQrCodes();
}

function computeInviteUrl(roomCode) {
  if (!roomCode) return '';
  if (qrMode === 'online') {
    const raw = (el.qrPublicUrlInput.value || '').trim().replace(/\/+$/, '');
    if (raw) {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return `${normalized}/?room=${roomCode}`;
    }
    if (!isCurrentHostLocal) {
      return `${currentBasePageUrl}/?room=${roomCode}`;
    }
  }

  // LAN mode (or fallback): use selected Mac LAN IP so phones on Wi-Fi can reach it!
  const chosenIp = el.qrIpSelect.value || serverLanIps[0];
  if (chosenIp && isCurrentHostLocal) {
    const portPart = serverPort ? `:${serverPort}` : '';
    return `http://${chosenIp}${portPart}/?room=${roomCode}`;
  }
  return `${currentBasePageUrl}/?room=${roomCode}`;
}

async function renderQrCodes() {
  if (!currentState?.code) return;
  activeInviteUrl = computeInviteUrl(currentState.code);
  el.qrActiveUrl.textContent = activeInviteUrl;
  el.modalQrUrl.textContent = activeInviteUrl;
  el.modalRoomCode.textContent = currentState.code;

  const opts = {
    width: 230,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#140c08', light: '#ffffff' }
  };

  try {
    await QRCode.toCanvas(el.lobbyQrCanvas, activeInviteUrl, opts);
    await QRCode.toCanvas(el.modalQrCanvas, activeInviteUrl, { ...opts, width: 240 });
  } catch (err) {
    console.warn('[QR] Render error:', err);
  }
}

el.tabBtnTable.addEventListener('click', () => setLobbyTab('table'));
el.tabBtnQr.addEventListener('click', () => setLobbyTab('qr'));
el.btnJumpQr.addEventListener('click', () => setLobbyTab('qr'));
el.btnQrModeLan.addEventListener('click', () => setQrMode('lan'));
el.btnQrModeOnline.addEventListener('click', () => setQrMode('online'));
el.qrIpSelect.addEventListener('change', () => renderQrCodes());
el.qrPublicUrlInput.addEventListener('input', () => {
  localStorage.setItem('liarsbar_public_url', el.qrPublicUrlInput.value.trim());
  renderQrCodes();
});

async function copyCurrentInviteUrl(btnEl, defaultLabel) {
  if (!currentState) return;
  const link = computeInviteUrl(currentState.code);
  try {
    await navigator.clipboard.writeText(link);
    btnEl.textContent = 'Copiato ✓';
    setTimeout(() => (btnEl.textContent = defaultLabel), 1800);
  } catch {
    showToast(`Link invito: ${link}`);
  }
}

el.btnCopyQrUrl.addEventListener('click', () => copyCurrentInviteUrl(el.btnCopyQrUrl, 'Copia'));
el.btnModalCopyUrl.addEventListener('click', () => copyCurrentInviteUrl(el.btnModalCopyUrl, 'Copia'));

el.btnHudQr.addEventListener('click', () => {
  renderQrCodes();
  el.qrModal.classList.remove('hidden');
});
el.btnQrModalClose.addEventListener('click', () => el.qrModal.classList.add('hidden'));
el.qrModal.addEventListener('click', (e) => {
  if (e.target === el.qrModal) el.qrModal.classList.add('hidden');
});

// Fetch LAN info for friend invitations & QR Code
async function refreshServerInfo(roomCode) {
  if (socket.isLocalEngine) {
    el.lanInfoBox.innerHTML = `Versione Web GitHub Pages:<br/><code>${currentBasePageUrl}/</code>`;
    el.qrOnlineHelp.innerHTML = `Condividi questo QR per aprire subito <strong>Dubito!</strong> su GitHub Pages (${currentBasePageUrl}/) in modalità giocatore singolo contro i Bot!`;
    setQrMode('online');
    return;
  }
  try {
    const res = await fetch('/api/server-info');
    if (!res.ok) return;
    const data = await res.json();
    serverPort = window.location.port || String(data.port || '3000');
    serverLanIps = Array.isArray(data.ips) ? data.ips : [];

    // Populate LAN IP dropdown
    el.qrIpSelect.innerHTML = '';
    if (serverLanIps.length > 0) {
      for (const ip of serverLanIps) {
        const opt = document.createElement('option');
        opt.value = ip;
        opt.textContent = `http://${ip}:${serverPort}`;
        el.qrIpSelect.appendChild(opt);
      }
      const lanUrl = `http://${serverLanIps[0]}:${serverPort}/?room=${roomCode}`;
      el.lanInfoBox.innerHTML = `Rete locale (Wi-Fi):<br/><code>${lanUrl}</code>`;
    } else {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = window.location.origin;
      el.qrIpSelect.appendChild(opt);
      el.lanInfoBox.textContent = `Indirizzo: ${window.location.origin}/?room=${roomCode}`;
    }

    if (!isCurrentHostLocal) {
      el.qrOnlineHelp.innerHTML = `Sei già collegato tramite <strong>URL pubblico</strong> (${window.location.origin}): i tuoi amici possono inquadrare il QR da ovunque!`;
    }

    setQrMode(qrMode);
  } catch {
    el.lanInfoBox.textContent = '';
    renderQrCodes();
  }
}

function showError(targetEl, msg) {
  targetEl.textContent = msg;
  targetEl.classList.remove('hidden');
  setTimeout(() => targetEl.classList.add('hidden'), 4000);
}

function showToast(msg) {
  el.toastBox.textContent = msg;
  el.toastBox.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toastBox.classList.add('hidden'), 3200);
}

function showCenterBanner(title, sub = '', danger = false, duration = 2600) {
  el.centerBannerTitle.textContent = title;
  el.centerBannerSub.textContent = sub;
  el.centerBanner.classList.toggle('danger', danger);
  el.centerBanner.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.centerBanner.classList.add('hidden'), duration);
}

function triggerScreenFlash(cls = 'flash-red', duration = 260) {
  el.screenFlash.className = cls;
  setTimeout(() => {
    el.screenFlash.className = '';
  }, duration);
}

function addChatMessage(name, text, isSystem = false) {
  const div = document.createElement('div');
  div.className = `chat-msg ${isSystem ? 'system' : ''}`;
  if (isSystem) {
    div.textContent = text;
  } else {
    const strong = document.createElement('strong');
    strong.textContent = `${name}:`;
    div.appendChild(strong);
    div.appendChild(document.createTextNode(text));
  }
  el.chatMessages.appendChild(div);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
}

function updateMicUI() {
  const active = voice.enabled && !voice.muted;
  el.btnMicToggle.classList.toggle('mic-on', active);
  el.micStatusText.textContent = !voice.enabled ? 'Voce OFF' : voice.muted ? 'Muto' : 'Voce ON';
  el.btnEnableMicLobby.textContent = active ? 'VOCE 3D ATTIVA' : voice.enabled ? 'VOCE IN MUTO' : 'ATTIVA VOCE 3D';
}

async function handleToggleMic() {
  const res = await voice.toggleMute();
  if (!res.ok) {
    showToast(res.error || 'Impossibile attivare il microfono.');
  }
  updateMicUI();
}

let selectedEntryMode = GAME_MODES.DECK;
let selectedEntryCharacter = localStorage.getItem('liarsbar_char') || 'scubby';
let selectedEntrySeats = 4;
let selectedEntryLayout = TABLE_LAYOUTS.SINGLE;
let lastViewingTableIndex = 0;
let dismissedPartialMatchOverlay = false;
let lastNotifiedTurnAction = false;
let selectedBidQty = 2;
let selectedBidFace = 4;
let peekingDice = false;

function refreshEntryTableSetupUI() {
  el.entrySeatsPicker?.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.seats) === selectedEntrySeats);
  });
  el.entryLayoutPicker?.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === selectedEntryLayout);
  });

  const botCount = Math.max(1, selectedEntrySeats - 1);
  if (el.btnPlaySoloTitle) {
    el.btnPlaySoloTitle.textContent = `GIOCA VS ${botCount} BOT`;
  }

  const isMulti = selectedEntryLayout === TABLE_LAYOUTS.MULTI && selectedEntrySeats >= 4;
  const tableCount = isMulti ? (selectedEntrySeats <= 8 ? 2 : 3) : 1;
  const deckCount = isMulti ? 1 : Math.max(1, Math.ceil(selectedEntrySeats / 4));

  if (el.btnPlaySoloSub) {
    if (isMulti) {
      el.btnPlaySoloSub.textContent = `${tableCount} tavoli paralleli in contemporanea (${selectedEntrySeats} giocatori)`;
    } else if (selectedEntrySeats > 4) {
      el.btnPlaySoloSub.textContent = `Gran Tavolo unico 3D da ${selectedEntrySeats} giocatori`;
    } else {
      el.btnPlaySoloSub.textContent = 'Partita rapida immediata al tavolo 3D';
    }
  }

  if (el.entrySetupHint) {
    if (isMulti) {
      const perTable = Math.ceil(selectedEntrySeats / tableCount);
      el.entrySetupHint.textContent = `${tableCount} tavoli paralleli indipendenti (fino a ${perTable} per tavolo) • classifica live`;
    } else if (selectedEntryMode === GAME_MODES.DICE) {
      el.entrySetupHint.textContent = `Tavolo unico da ${selectedEntrySeats} giocatori • ${selectedEntrySeats * 5} dadi totali sul panno`;
    } else {
      el.entrySetupHint.textContent =
        selectedEntrySeats <= 4
          ? 'Tavolo classico da 4 giocatori • 1 mazzo (20 carte)'
          : `Gran Tavolo da ${selectedEntrySeats} giocatori • ${deckCount} mazzi scalati (${deckCount * 20} carte)`;
    }
  }
}

el.entrySeatsPicker?.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playCardSelect();
    selectedEntrySeats = Number(btn.dataset.seats) || 4;
    refreshEntryTableSetupUI();
  });
});

el.entryLayoutPicker?.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playCardSelect();
    selectedEntryLayout = btn.dataset.layout === TABLE_LAYOUTS.MULTI ? TABLE_LAYOUTS.MULTI : TABLE_LAYOUTS.SINGLE;
    refreshEntryTableSetupUI();
  });
});

function setEntryCharacter(charId) {
  selectedEntryCharacter = CHARACTERS.some((c) => c.id === charId) ? charId : 'scubby';
  localStorage.setItem('liarsbar_char', selectedEntryCharacter);
  el.entryCharPicker?.querySelectorAll('.char-medallion').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.char === selectedEntryCharacter);
  });
}

el.entryCharPicker?.querySelectorAll('.char-medallion').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playCardSelect();
    setEntryCharacter(btn.dataset.char);
  });
});
setEntryCharacter(selectedEntryCharacter);

function setEntryMode(mode) {
  selectedEntryMode = mode === GAME_MODES.DICE ? GAME_MODES.DICE : GAME_MODES.DECK;
  el.btnEntryModeDeck.classList.toggle('active', selectedEntryMode === GAME_MODES.DECK);
  el.btnEntryModeDice.classList.toggle('active', selectedEntryMode === GAME_MODES.DICE);
  el.entryDevilWrap.classList.toggle('hidden', selectedEntryMode !== GAME_MODES.DECK);
  el.entryDiceNote.classList.toggle('hidden', selectedEntryMode !== GAME_MODES.DICE);
  if (el.selectedModeTag) {
    el.selectedModeTag.textContent = selectedEntryMode === GAME_MODES.DICE
      ? 'DADI & VELENO'
      : 'CARTE & REVOLVER';
  }
  refreshEntryTableSetupUI();
}

refreshEntryTableSetupUI();

el.btnEntryModeDeck.addEventListener('click', () => {
  sound.playCardSelect();
  setEntryMode(GAME_MODES.DECK);
});
el.btnEntryModeDice.addEventListener('click', () => {
  sound.playCardSelect();
  setEntryMode(GAME_MODES.DICE);
});

// Entry Actions
el.btnCreateRoom.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.playerNameInput.value.trim() || 'Host';
  localStorage.setItem('liarsbar_name', playerName);
  socket.emit(
    'room:create',
    {
      playerName,
      characterId: selectedEntryCharacter,
      devilMode: el.createDevilToggle.checked,
      gameMode: selectedEntryMode,
      maxPlayers: selectedEntrySeats,
      tableLayout: selectedEntryLayout
    },
    (res) => {
      if (!res?.ok) showError(el.entryError, res?.error || 'Errore creazione stanza.');
    }
  );
});

el.btnPlaySolo.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.playerNameInput.value.trim() || 'Matteo';
  localStorage.setItem('liarsbar_name', playerName);
  socket.emit(
    'room:createSolo',
    {
      playerName,
      characterId: selectedEntryCharacter,
      devilMode: el.createDevilToggle.checked,
      gameMode: selectedEntryMode,
      maxPlayers: selectedEntrySeats,
      botCount: Math.max(1, selectedEntrySeats - 1),
      tableLayout: selectedEntryLayout
    },
    (res) => {
      if (!res?.ok) showError(el.entryError, res?.error || 'Errore avvio partita singola.');
    }
  );
});

el.btnLobbyModeToggle.addEventListener('click', () => {
  if (!currentState) return;
  const next = currentState.gameMode === GAME_MODES.DICE ? GAME_MODES.DECK : GAME_MODES.DICE;
  socket.emit('room:setGameMode', { gameMode: next });
});

el.btnLobbyLayoutToggle?.addEventListener('click', () => {
  if (!currentState) return;
  const next = currentState.tableLayout === TABLE_LAYOUTS.MULTI ? TABLE_LAYOUTS.SINGLE : TABLE_LAYOUTS.MULTI;
  socket.emit('room:setTableLayout', { tableLayout: next }, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Errore cambio disposizione.');
  });
});

el.lobbySeatsWrap?.querySelectorAll('.seat-cap-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cap = Number(btn.dataset.cap) || 4;
    socket.emit('room:setMaxPlayers', { maxPlayers: cap }, (res) => {
      if (!res?.ok) showError(el.lobbyError, res?.error || 'Errore capienza stanza.');
    });
  });
});

el.btnAddBot.addEventListener('click', () => {
  socket.emit('room:addBot', {}, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Impossibile aggiungere bot.');
  });
});

el.btnFillBots?.addEventListener('click', () => {
  if (!currentState) return;
  socket.emit('room:fillBots', { targetCount: currentState.maxPlayers }, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Impossibile riempire i posti.');
  });
});

el.btnReturnMyTable?.addEventListener('click', () => {
  if (!currentState) return;
  socket.emit('room:spectateTable', { tableIndex: currentState.myTableIndex });
});

el.btnWatchOtherTables?.addEventListener('click', () => {
  if (!currentState) return;
  dismissedPartialMatchOverlay = true;
  const activeOther = (currentState.tablesSummary || []).find(
    (t) => t.tableIndex !== currentState.viewingTableIndex && t.phase !== GAME_PHASES.MATCH_OVER
  );
  if (activeOther) {
    socket.emit('room:spectateTable', { tableIndex: activeOther.tableIndex });
  } else {
    el.matchOverOverlay.classList.add('hidden');
  }
});

el.btnRemoveBot.addEventListener('click', () => {
  socket.emit('room:removeBot', {}, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Nessun bot da rimuovere.');
  });
});

el.btnJoinRoom.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.playerNameInput.value.trim() || 'Giocatore';
  const roomCode = el.roomCodeInput.value.trim().toUpperCase();
  if (roomCode.length < 2) {
    showError(el.entryError, 'Inserisci un codice stanza valido.');
    return;
  }
  localStorage.setItem('liarsbar_name', playerName);
  socket.emit('room:join', { roomCode, playerName }, (res) => {
    if (!res?.ok) showError(el.entryError, res?.error || 'Impossibile entrare nella stanza.');
  });
});

el.roomCodeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') el.btnJoinRoom.click();
});

// Lobby Controls
el.btnCopyInvite.addEventListener('click', () => copyCurrentInviteUrl(el.btnCopyInvite, 'Copia Link'));

el.lobbyDevilToggle.addEventListener('change', () => {
  socket.emit('room:toggleDevilMode', { devilMode: el.lobbyDevilToggle.checked });
});

el.btnStartMatch.addEventListener('click', () => {
  sound.startAmbience();
  socket.emit('room:start', {}, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Impossibile avviare.');
  });
});

function leaveRoom() {
  socket.emit('room:leave');
  voice.disconnectAll();
  currentState = null;
  selectedCardIds = [];
  lastViewingTableIndex = 0;
  dismissedPartialMatchOverlay = false;
  lastNotifiedTurnAction = false;
  pubScene.setMode('LOBBY', 0, 'scubby', 'DECK', 4, 0);
  pubScene.syncPlayers([], null, 4);
  el.seatLabels.innerHTML = '';
  el.multiTableBar?.classList.add('hidden');
  el.spectateBanner?.classList.add('hidden');
  el.gameHud.classList.add('hidden');
  el.matchOverOverlay.classList.add('hidden');
  el.lobbyOverlay.classList.remove('hidden');
  el.lobbyOverlay.classList.remove('in-room');
  el.entryPanel.classList.remove('hidden');
  el.roomPanel.classList.add('hidden');
}

el.btnLeaveRoom.addEventListener('click', leaveRoom);
el.btnHudLeave.addEventListener('click', leaveRoom);
el.btnExitMatch.addEventListener('click', leaveRoom);
el.btnEnableMicLobby.addEventListener('click', handleToggleMic);
el.btnMicToggle.addEventListener('click', handleToggleMic);

el.btnMusicToggle.addEventListener('click', () => {
  sound.startAmbience();
  userSettings.musicEnabled = !userSettings.musicEnabled;
  applySettingsToEngine(true);
});

el.btnSfxToggle.addEventListener('click', () => {
  userSettings.sfxEnabled = !userSettings.sfxEnabled;
  applySettingsToEngine(true);
});

// Emotes (click or keys 1-4)
function sendEmote(emote) {
  if (!currentState || currentState.phase === GAME_PHASES.LOBBY) return;
  socket.emit('player:emote', { emote });
}

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => sendEmote(btn.dataset.emote));
});

el.btnRecenterCam?.addEventListener('click', () => {
  pubScene.recenterCamera(false);
  sound.playCardSelect();
});

// Liar's Dice Bid Controls
function refreshDiceBidUI() {
  const aliveCount = currentState ? currentState.players.filter((p) => p.alive).length : 4;
  const maxDice = Math.max(1, aliveCount * 5);
  selectedBidQty = Math.max(1, Math.min(maxDice, selectedBidQty));
  el.bidQtyDisplay.textContent = String(selectedBidQty);
  el.bidFacePicker.querySelectorAll('.face-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.face) === selectedBidFace);
  });
  const faceStr = selectedBidFace === 1 ? '★1' : String(selectedBidFace);
  el.btnPlaceBid.textContent = `RILANCIA (${selectedBidQty} × ${faceStr})`;

  if (!currentState || currentState.gameMode !== GAME_MODES.DICE) return;
  const isMyTurn =
    !currentState.isSpectatingOtherTable &&
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId;
  const cur = currentState.currentBid;
  const validHigher = !cur || selectedBidQty > cur.quantity || (selectedBidQty === cur.quantity && selectedBidFace > cur.face);
  el.btnPlaceBid.disabled = !(isMyTurn && validHigher);
  el.btnDiceLiar.disabled = !(isMyTurn && cur && cur.playerId !== currentState.yourId);
  el.btnDiceSpotOn.disabled = !(isMyTurn && cur && cur.playerId !== currentState.yourId);
}

el.btnQtyMinus.addEventListener('click', () => {
  selectedBidQty = Math.max(1, selectedBidQty - 1);
  refreshDiceBidUI();
});
el.btnQtyPlus.addEventListener('click', () => {
  selectedBidQty += 1;
  refreshDiceBidUI();
});
el.bidFacePicker.querySelectorAll('.face-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedBidFace = Number(btn.dataset.face);
    refreshDiceBidUI();
  });
});

el.btnPeekDice.addEventListener('click', () => {
  peekingDice = !peekingDice;
  pubScene.setPeekingDice(peekingDice);
  el.btnPeekDice.textContent = peekingDice ? 'Copri Bicchiere' : 'Sbircia Bicchiere';
});

el.btnPlaceBid.addEventListener('click', () => {
  socket.emit('game:placeBid', { quantity: selectedBidQty, face: selectedBidFace }, (res) => {
    if (!res?.ok) showToast(res?.error || 'Rilancio non valido.');
  });
});

el.btnDiceLiar.addEventListener('click', () => submitCallLiar());
el.btnDiceSpotOn.addEventListener('click', () => {
  socket.emit('game:callSpotOn', {}, (res) => {
    if (!res?.ok) showToast(res?.error || 'Non puoi chiamare SPOT ON ora.');
  });
});

el.btnChatToggle.addEventListener('click', () => {
  el.chatDrawer.classList.toggle('hidden');
  if (!el.chatDrawer.classList.contains('hidden')) el.chatInput.focus();
});
el.btnChatClose.addEventListener('click', () => el.chatDrawer.classList.add('hidden'));

el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  socket.emit('chat:send', { text });
  el.chatInput.value = '';
});

document.querySelectorAll('.taunt-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    socket.emit('chat:send', { text: btn.dataset.text });
  });
});

// In-Game Actions
function submitPlayCards() {
  if (!currentState || selectedCardIds.length === 0) return;
  socket.emit('game:playCards', { cardIds: selectedCardIds }, (res) => {
    if (!res?.ok) {
      showToast(res?.error || 'Azione non valida.');
    } else {
      selectedCardIds = [];
      updateActionButtons();
    }
  });
}

function submitCallLiar() {
  if (!currentState) return;
  socket.emit('game:callLiar', {}, (res) => {
    if (!res?.ok) showToast(res?.error || 'Non puoi chiamare DUBITO ora.');
  });
}

el.btnPlayCards.addEventListener('click', submitPlayCards);
el.btnCallLiar.addEventListener('click', submitCallLiar);

el.btnRematch.addEventListener('click', () => {
  socket.emit('room:rematch', {}, (res) => {
    if (!res?.ok) showToast(res?.error || 'Errore rivincita.');
  });
});

el.btnBackLobby.addEventListener('click', () => {
  socket.emit('room:returnLobby', {}, (res) => {
    if (!res?.ok) showToast(res?.error || 'Errore ritorno lobby.');
  });
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!el.settingsModal.classList.contains('hidden')) {
      closeSettingsModal();
    } else if (!el.qrModal.classList.contains('hidden')) {
      el.qrModal.classList.add('hidden');
    } else {
      openSettingsModal();
    }
    return;
  }
  if (document.activeElement?.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'v') {
    handleToggleMic();
  } else if (k === 'm') {
    el.btnMusicToggle.click();
  } else if (k === 'c') {
    pubScene.recenterCamera(false);
    sound.playCardSelect();
  } else if (k === 'f') {
    userSettings.showFps = !userSettings.showFps;
    applySettingsToEngine(true);
  } else if (k === '1') {
    sendEmote('SLAM');
  } else if (k === '2') {
    sendEmote('POINT');
  } else if (k === '3') {
    sendEmote('LAUGH');
  } else if (k === '4') {
    sendEmote('SWEAT');
  } else if (e.key === 'Enter' && currentState?.gameMode === GAME_MODES.DECK && !el.btnPlayCards.disabled) {
    submitPlayCards();
  } else if (e.key === 'Enter' && currentState?.gameMode === GAME_MODES.DICE && !el.btnPlaceBid.disabled) {
    el.btnPlaceBid.click();
  } else if ((e.key === ' ' || k === 'l') && currentState?.gameMode === GAME_MODES.DECK && !el.btnCallLiar.disabled) {
    e.preventDefault();
    submitCallLiar();
  }
});

// Render Lobby State
function renderLobby(state) {
  el.lobbyOverlay.classList.remove('hidden');
  el.lobbyOverlay.classList.add('in-room');
  el.entryPanel.classList.add('hidden');
  el.roomPanel.classList.remove('hidden');
  el.gameHud.classList.add('hidden');
  el.matchOverOverlay.classList.add('hidden');
  dismissedPartialMatchOverlay = false;

  if (el.lobbyRoomCode.textContent !== state.code) {
    el.lobbyRoomCode.textContent = state.code;
    refreshServerInfo(state.code);
  }

  const allPlayers = state.allPlayers || state.players || [];
  const maxPlayers = state.maxPlayers || 4;
  const isMulti = state.tableLayout === TABLE_LAYOUTS.MULTI;
  const tablesSummary = state.tablesSummary || [];
  const isHost = state.hostId === state.yourId;
  const me = allPlayers.find((p) => p.id === state.yourId);

  el.lobbyPlayerCount.textContent = isMulti && tablesSummary.length > 1
    ? `${allPlayers.length} / ${maxPlayers} • ${tablesSummary.length} tavoli paralleli`
    : `${allPlayers.length} / ${maxPlayers} al tavolo`;

  // Game mode, layout, capacity, Devil mode & bot controls
  const isDiceMode = state.gameMode === GAME_MODES.DICE;
  const hasBots = allPlayers.some((p) => p.isBot);
  el.btnLobbyModeToggle.classList.toggle('hidden', !isHost);
  el.btnLobbyModeToggle.textContent = isDiceMode ? 'Modalità: Dadi & Veleno' : 'Modalità: Carte & Revolver';
  el.lobbyModeBadge.classList.toggle('hidden', isHost);
  el.lobbyModeBadge.textContent = isDiceMode ? 'DADI & VELENO' : 'CARTE & REVOLVER';

  el.btnLobbyLayoutToggle?.classList.toggle('hidden', !isHost);
  if (el.btnLobbyLayoutToggle) {
    el.btnLobbyLayoutToggle.textContent = isMulti ? 'Tavoli: Più Tavoli' : 'Tavoli: Unico';
  }
  el.lobbyLayoutBadge?.classList.toggle('hidden', isHost);
  if (el.lobbyLayoutBadge) {
    el.lobbyLayoutBadge.textContent = isMulti ? 'PIÙ TAVOLI' : 'TAVOLO UNICO';
  }

  el.lobbySeatsWrap?.classList.toggle('hidden', !isHost);
  el.lobbySeatsWrap?.querySelectorAll('.seat-cap-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.cap) === maxPlayers);
  });

  el.btnAddBot.classList.toggle('hidden', !isHost || allPlayers.length >= maxPlayers);
  el.btnFillBots?.classList.toggle('hidden', !isHost || allPlayers.length >= maxPlayers);
  el.btnRemoveBot.classList.toggle('hidden', !isHost || !hasBots);
  el.lobbyDevilWrap.classList.toggle('hidden', !isHost || isDiceMode);
  el.lobbyDevilToggle.checked = state.devilMode;
  el.lobbyDevilBadge.classList.toggle('hidden', isHost || isDiceMode || !state.devilMode);

  // Character selection grid (supports 1 per char in <=4p, or up to 3 style variants per char in 5-12p!)
  el.characterGrid.innerHTML = '';
  const maxPerChar = maxPlayers <= 4 ? 1 : CHARACTER_VARIANTS.length;
  for (const ch of CHARACTERS) {
    const holders = allPlayers.filter((p) => p.characterId === ch.id);
    const humanHolders = holders.filter((p) => !p.isBot && p.id !== state.yourId);
    const isMine = me?.characterId === ch.id;
    const isTakenByHuman = humanHolders.length >= maxPerChar;

    const card = document.createElement('div');
    card.className = `char-card ${isMine ? 'selected' : ''} ${isTakenByHuman ? 'taken' : ''}`;
    const hex = `#${ch.furColor.toString(16).padStart(6, '0')}`;
    let ownerLabel = 'Disponibile';
    if (isMine) {
      const myVar = CHARACTER_VARIANTS[(me?.variantIndex ?? 0) % CHARACTER_VARIANTS.length];
      ownerLabel = maxPlayers > 4 ? `✓ Tu (${myVar.label})` : '✓ Scelto da te';
    } else if (maxPlayers > 4) {
      ownerLabel = `${holders.length}/${maxPerChar} stili in uso`;
    } else if (holders[0]) {
      ownerLabel = holders[0].isBot ? `Bot: ${holders[0].name}` : `Preso da ${holders[0].name}`;
    }

    card.innerHTML = `
      <div class="char-swatch" style="background:${hex}">${CHAR_ICONS[ch.id] || '🎭'}</div>
      <div class="char-name">${ch.name}</div>
      <div class="char-species">${ch.species}</div>
      <div class="char-owner">${ownerLabel}</div>
    `;
    if (!isTakenByHuman && !isMine) {
      card.addEventListener('click', () => {
        socket.emit('room:selectCharacter', { characterId: ch.id });
      });
    }
    el.characterGrid.appendChild(card);
  }

  // Seated players list (grouped by Parallel Table in MULTI mode, or flat grid in SINGLE mode)
  el.lobbyPlayers.innerHTML = '';
  const showMultiColumns = isMulti && tablesSummary.length > 1;
  el.lobbyPlayers.classList.toggle('multi-grid', showMultiColumns);

  if (showMultiColumns) {
    for (const tbl of tablesSummary) {
      const col = document.createElement('div');
      const isMyTable = me?.tableIndex === tbl.tableIndex;
      col.className = `lobby-table-col ${isMyTable ? 'my-table' : ''}`;

      const head = document.createElement('div');
      head.className = 'lobby-table-head';
      head.innerHTML = `<span>${tbl.label} (${tbl.totalCount}/4)</span>`;

      if (!isMyTable && tbl.totalCount < 4) {
        const sitBtn = document.createElement('button');
        sitBtn.type = 'button';
        sitBtn.className = 'btn-chip';
        sitBtn.textContent = 'Siediti qui';
        sitBtn.addEventListener('click', () => {
          socket.emit('room:moveTable', { tableIndex: tbl.tableIndex }, (res) => {
            if (!res?.ok) showError(el.lobbyError, res?.error || 'Tavolo pieno.');
          });
        });
        head.appendChild(sitBtn);
      } else if (isMyTable) {
        const tag = document.createElement('span');
        tag.className = 'badge-host';
        tag.textContent = 'TUO TAVOLO';
        head.appendChild(tag);
      }
      col.appendChild(head);

      for (const p of tbl.players) {
        const ch = CHARACTERS.find((c) => c.id === p.characterId);
        const variant = CHARACTER_VARIANTS[(p.variantIndex ?? 0) % CHARACTER_VARIANTS.length];
        const row = document.createElement('div');
        row.className = 'lobby-player-item';
        row.innerHTML = `
          <span><span class="variant-dot" style="background:${variant.badgeColor}" title="Stile ${variant.label}"></span><strong>${p.name}</strong> <span class="muted">(${ch?.name || ''})</span></span>
          ${p.id === state.hostId ? '<span class="badge-host">HOST</span>' : p.isBot ? '<span class="badge-host">BOT</span>' : '<span class="muted">Pronto</span>'}
        `;
        col.appendChild(row);
      }
      el.lobbyPlayers.appendChild(col);
    }
  } else {
    for (const p of allPlayers) {
      const ch = CHARACTERS.find((c) => c.id === p.characterId);
      const variant = CHARACTER_VARIANTS[(p.variantIndex ?? 0) % CHARACTER_VARIANTS.length];
      const div = document.createElement('div');
      div.className = 'lobby-player-item';
      div.innerHTML = `
        <span><span class="variant-dot" style="background:${variant.badgeColor}" title="Stile ${variant.label}"></span><strong>${p.name}</strong> <span class="muted">(${ch?.name || ''}${maxPlayers > 4 ? ' • ' + variant.label : ''})</span></span>
        ${p.id === state.hostId ? '<span class="badge-host">HOST</span>' : p.isBot ? '<span class="badge-host">BOT IA</span>' : '<span class="muted">Pronto</span>'}
      `;
      el.lobbyPlayers.appendChild(div);
    }
  }

  // Start button
  el.btnStartMatch.classList.toggle('hidden', !isHost);
  el.waitingHostMsg.classList.toggle('hidden', isHost);
  if (isHost) {
    const canStart = allPlayers.length >= 2;
    el.btnStartMatch.disabled = !canStart;
    const layoutSuffix = isMulti && tablesSummary.length > 1 ? ` • ${tablesSummary.length} TAVOLI` : '';
    el.btnStartMatch.textContent = canStart
      ? `AVVIA PARTITA (${allPlayers.length} GIOCATORI${layoutSuffix})`
      : 'AVVIA PARTITA (servono almeno 2)';
  }

  // Preview 3D table in lobby (own table in MULTI, full grand table in SINGLE)
  const previewPlayers = isMulti && tablesSummary.length > 1
    ? (tablesSummary[me?.tableIndex ?? 0]?.players || allPlayers.slice(0, 4))
    : allPlayers;
  const previewSlots = isMulti ? 4 : Math.max(4, previewPlayers.length);
  pubScene.setMode('LOBBY', me?.seatIndex || 0, me?.characterId || 'scubby', state.gameMode, previewSlots, me?.variantIndex || 0);
  pubScene.syncPlayers(previewPlayers, state.yourId, previewSlots);
}

function renderHandTray() {
  el.hudHandTray.innerHTML = '';
  if (!currentState || currentState.phase === GAME_PHASES.LOBBY) return;
  const hand = currentState.yourHand || [];
  const canPick =
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId &&
    !currentState.mustCallLiar;

  const symbols = { ACE: 'A♠', KING: 'K♚', QUEEN: 'Q♛', JOKER: '★', DEVIL: 'Ψ' };

  for (const card of hand) {
    const btn = document.createElement('button');
    const isSelected = selectedCardIds.includes(card.id);
    const isMatch = card.type === currentState.tableCard || card.type === 'JOKER';
    const typeClass = card.type === 'JOKER' ? 'card-joker' : card.type === 'DEVIL' ? 'card-devil' : '';
    btn.className = `hand-card-btn ${typeClass} ${isSelected ? 'selected' : ''} ${isMatch ? 'is-match' : ''}`;
    btn.disabled = !canPick;
    btn.innerHTML = `
      <span class="hand-card-symbol">${symbols[card.type] || card.type}</span>
      <span class="hand-card-label">${CARD_LABELS[card.type]?.singular || card.type}</span>
    `;
    btn.addEventListener('mouseenter', () => {
      pubScene.setExternalHoverCardId(card.id);
      if (canPick) sound.playCardHover();
    });
    btn.addEventListener('mouseleave', () => {
      pubScene.setExternalHoverCardId(null);
    });
    btn.addEventListener('click', () => {
      if (!canPick) return;
      pubScene.toggleCardSelectionById(card.id);
    });
    el.hudHandTray.appendChild(btn);
  }
}

function updateActionButtons() {
  if (!currentState) return;
  const validHandIds = new Set((currentState.yourHand || []).map((c) => c.id));
  selectedCardIds = selectedCardIds.filter((id) => validHandIds.has(id));
  pubScene.setSelectedCardIds(selectedCardIds);

  const isMyTurn =
    !currentState.isSpectatingOtherTable &&
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId;
  const me = currentState.players.find((p) => p.id === currentState.yourId);
  const canCall = isMyTurn && Boolean(currentState.lastPlay) && currentState.lastPlay.playerId !== currentState.yourId;
  const mustCall = isMyTurn && currentState.mustCallLiar;

  const canPlay = isMyTurn && !mustCall && selectedCardIds.length >= 1 && selectedCardIds.length <= 3;

  el.btnPlayCards.disabled = !canPlay;
  const selCards = (currentState.yourHand || []).filter((c) => selectedCardIds.includes(c.id));
  const isBluff = selCards.some((c) => c.type !== currentState.tableCard && c.type !== 'JOKER');
  const tblLbl = CARD_LABELS[currentState.tableCard];
  if (selectedCardIds.length > 0 && tblLbl) {
    const word = selectedCardIds.length === 1 ? tblLbl.singular : tblLbl.name;
    el.btnPlayCards.textContent = isBluff
      ? `BLUFFA ${selectedCardIds.length} ${word.toUpperCase()}`
      : `GIOCA ${selectedCardIds.length} ${word.toUpperCase()}`;
  } else {
    el.btnPlayCards.textContent = `GIOCA CARTE (${selectedCardIds.length})`;
  }
  el.btnPlayCards.classList.toggle('is-bluff-cta', canPlay && isBluff);
  el.btnCallLiar.disabled = !canCall;

  pubScene.setCanSelectCards(isMyTurn && !mustCall);
  renderHandTray();

  if (!me?.alive) {
    el.actionHint.textContent = 'Sei stato eliminato — modalità spettatore al tavolo.';
  } else if (currentState.phase === GAME_PHASES.DEALING) {
    el.actionHint.textContent = 'Distribuzione delle carte in corso…';
  } else if (currentState.phase === GAME_PHASES.REVEALING) {
    el.actionHint.textContent = 'Scoperta delle carte sul tavolo…';
  } else if (currentState.phase === GAME_PHASES.ROULETTE) {
    el.actionHint.textContent = 'Momento della verità: Roulette Russa!';
  } else if (mustCall) {
    el.actionHint.textContent = '⚠️ Tutti gli altri hanno finito le carte: DEVI chiamare DUBITO!';
  } else if (isMyTurn) {
    el.actionHint.textContent = selectedCardIds.length > 0
      ? `Hai selezionato ${selectedCardIds.length} carta/e. Premi GIOCA CARTE o Invio.`
      : 'È il TUO turno! Clicca 1–3 carte (in 3D o qui sotto) per bluffare, oppure chiama DUBITO!';
  } else {
    const cur = currentState.players.find((p) => p.id === currentState.currentTurnId);
    el.actionHint.textContent = cur ? `In attesa della mossa di ${cur.name}…` : 'In attesa…';
  }
}

function renderInGame(state) {
  el.lobbyOverlay.classList.add('hidden');
  el.gameHud.classList.remove('hidden');

  const tableCount = state.tableCount || 1;
  const viewingIdx = state.viewingTableIndex ?? 0;
  const myTableIdx = state.myTableIndex ?? 0;
  const isSpectating = Boolean(state.isSpectatingOtherTable);

  // Clear table pile/dice cleanly when switching which parallel table we are watching
  if (viewingIdx !== lastViewingTableIndex) {
    lastViewingTableIndex = viewingIdx;
    pubScene.clearPile();
    pubScene.clearRevealedDice();
    selectedCardIds = [];
  }

  if (state.allTablesFinished) {
    dismissedPartialMatchOverlay = false;
  }

  const isTableOver = state.phase === GAME_PHASES.MATCH_OVER;
  const showMatchOverlay =
    tableCount > 1
      ? Boolean(state.allTablesFinished || (isTableOver && !dismissedPartialMatchOverlay))
      : isTableOver;
  el.matchOverOverlay.classList.toggle('hidden', !showMatchOverlay);

  const allPlayers = state.allPlayers || state.players || [];
  const me = allPlayers.find((p) => p.id === state.yourId);
  const mySeat = me ? me.seatIndex : 0;
  const isDice = state.gameMode === GAME_MODES.DICE;
  const seatSlots = state.tableSeatCount || (state.players.length > 4 ? state.players.length : 4);

  const sceneMode = isSpectating ? 'SPECTATE' : 'SEATED';
  pubScene.setMode(sceneMode, mySeat, me?.characterId || 'scubby', state.gameMode, seatSlots, me?.variantIndex || 0);
  const activeTurnId = state.phase === GAME_PHASES.PLAYING ? state.currentTurnId : null;
  pubScene.syncPlayers(state.players, state.yourId, seatSlots, activeTurnId);

  if (isSpectating) {
    pubScene.clearHand();
  } else if (isDice) {
    pubScene.syncMyDice(state.yourDice, state.diceRevealData?.face ?? null);
  } else {
    pubScene.syncHand(state.yourHand, mySeat);
  }

  // Toggle Deck vs Dice bottom controls (hide action trays while spectating another table)
  el.deckControlsWrap.classList.toggle('hidden', isDice || isSpectating);
  el.diceControlsWrap.classList.toggle('hidden', !isDice || isSpectating);

  // Multi-Table Live Switcher Bar (for 2-3 parallel tables)
  if (el.multiTableBar) {
    const showMultiBar = tableCount > 1;
    el.multiTableBar.classList.toggle('hidden', !showMultiBar);
    if (showMultiBar) {
      el.multiTableBar.innerHTML = '';
      for (const tbl of state.tablesSummary || []) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isViewingThis = tbl.tableIndex === viewingIdx;
        const isMyTbl = tbl.tableIndex === myTableIdx;
        const needsMe = isMyTbl && Boolean(state.myTableNeedsAction);
        const done = tbl.phase === GAME_PHASES.MATCH_OVER;
        btn.className = `mt-card ${isViewingThis ? 'viewing' : ''} ${needsMe ? 'needs-action' : ''}`;
        const badgeText = done ? 'CONCLUSO' : isMyTbl ? 'TUO' : 'LIVE';
        const statusLine = done
          ? `Vince ${tbl.winnerName || '—'}`
          : `R${tbl.roundNumber || 1} • ${tbl.aliveCount}/${tbl.totalCount} vivi`;
        btn.innerHTML = `
          <div class="mt-top">
            <span>${tbl.label}</span>
            <span class="mt-badge ${done ? 'done' : ''}">${badgeText}</span>
          </div>
          <div class="mt-meta">
            <span>${statusLine}</span>
            <span>${isViewingThis ? 'In vista' : 'Osserva'}</span>
          </div>
        `;
        btn.addEventListener('click', () => {
          sound.playCardSelect();
          if (tbl.tableIndex !== viewingIdx) {
            dismissedPartialMatchOverlay = !state.allTablesFinished;
            socket.emit('room:spectateTable', { tableIndex: tbl.tableIndex });
          }
        });
        el.multiTableBar.appendChild(btn);
      }
    }
  }

  // Spectator return banner + urgent turn chime if it becomes your turn while watching another table
  if (el.spectateBanner) {
    el.spectateBanner.classList.toggle('hidden', !isSpectating);
    el.spectateBanner.classList.toggle('urgent', Boolean(state.myTableNeedsAction));
    if (isSpectating) {
      if (state.myTableNeedsAction) {
        el.spectateBannerText.textContent = `È IL TUO TURNO AL TAVOLO ${myTableIdx + 1}!`;
        el.btnReturnMyTable.textContent = 'TORNA SUBITO';
        if (!lastNotifiedTurnAction) {
          lastNotifiedTurnAction = true;
          sound.playCardSelect();
        }
      } else {
        lastNotifiedTurnAction = false;
        el.spectateBannerText.textContent = `STAI OSSERVANDO TAVOLO ${viewingIdx + 1} (SPETTATORE)`;
        el.btnReturnMyTable.textContent = `TORNA AL TAVOLO ${myTableIdx + 1}`;
      }
    } else {
      lastNotifiedTurnAction = false;
    }
  }

  // Heartbeat red tension vignette & dramatic 3D spotlight tightening during Reveal, Roulette & Poison!
  const isTension =
    state.phase === GAME_PHASES.ROULETTE ||
    state.phase === GAME_PHASES.POISON ||
    state.phase === GAME_PHASES.REVEALING;
  el.vignette.classList.toggle('tension', isTension);
  pubScene.setTensionMode(isTension);

  // Sync 3D voice panner coordinates for each seated player around dynamic seat ring
  const seats = getSeatPositions(seatSlots);
  for (const p of state.players) {
    const seat = seats[p.seatIndex] || seats[0] || SEAT_POSITIONS[0];
    voice.setPlayerSeatPosition(p.id, seat.x, 1.4, seat.z);
  }

  // Top bar
  el.hudRoomCode.textContent = tableCount > 1 ? `${state.code} • T${viewingIdx + 1}` : state.code;
  el.hudRound.textContent = `ROUND ${state.roundNumber}`;
  const tLabel = CARD_LABELS[state.tableCard];
  const suitMedallions = { ACE: 'A♠', KING: 'K♚', QUEEN: 'Q♛', JOKER: '★', DEVIL: 'Ψ' };
  if (isDice) {
    el.hudTableCard.textContent = state.currentBid
      ? `SCOMMESSA: ${state.currentBid.quantity} × ${state.currentBid.face === 1 ? '★1' : state.currentBid.face}`
      : 'TAVOLO DADI (1 ★ = JOLLY)';
    if (el.hudTableSuit) el.hudTableSuit.textContent = '🎲';
    el.hudDevilPill.classList.add('hidden');
  } else {
    el.hudTableCard.textContent = TABLE_TITLES[state.tableCard] || 'PREPARAZIONE…';
    if (el.hudTableSuit) el.hudTableSuit.textContent = suitMedallions[state.tableCard] || '♦';
    el.hudDevilPill.classList.toggle('hidden', !state.devilMode);
  }

  // Diegetic Bottom-Right Survival Widget (6-Chamber Brass Revolver Cylinder or 2 Emerald Poison Vials!)
  if (el.hudChamberWidget && el.chamberSvgWrap && el.chamberOddsText) {
    const showWidget = !isSpectating && Boolean(me);
    el.hudChamberWidget.classList.toggle('hidden', !showWidget);
    if (showWidget) {
      const headEl = el.hudChamberWidget.querySelector('.chamber-widget-head');
      if (isDice) {
        const drunk = me.poisonDrunk || 0;
        if (headEl) headEl.textContent = 'FIALE VELENO';
        el.hudChamberWidget.classList.toggle('high-risk', drunk >= 1 || !me.alive);
        const sig = `DICE:${drunk}:${me.alive}`;
        if (el.chamberSvgWrap.dataset.sig !== sig) {
          el.chamberSvgWrap.dataset.sig = sig;
          el.chamberSvgWrap.innerHTML = `
            <svg viewBox="0 0 88 46" class="chamber-svg" aria-hidden="true">
              ${[0, 1].map((idx) => {
                const spent = idx < drunk;
                const cx = idx === 0 ? 28 : 60;
                return `<g transform="translate(${cx}, 23)">
                  <rect x="-4" y="-18" width="8" height="7" rx="1.5" fill="#9a7242" stroke="#d4a048" stroke-width="1"/>
                  <circle cx="0" cy="4" r="13" fill="${spent ? '#1e1414' : '#0a2a14'}" stroke="${spent ? '#7f1d1d' : '#4ade80'}" stroke-width="1.8"/>
                  ${spent ? '<line x1="-6" y1="-2" x2="6" y2="10" stroke="#ef4444" stroke-width="2"/><line x1="6" y1="-2" x2="-6" y2="10" stroke="#ef4444" stroke-width="2"/>' : '<circle cx="0" cy="4" r="7.5" fill="#22c55e" opacity="0.72"/>'}
                </g>`;
              }).join('')}
            </svg>`;
        }
        el.chamberOddsText.textContent = !me.alive ? 'AVVELENATO' : drunk === 0 ? '0/2 • 2 VITE' : '1/2 • LETALE';
      } else {
        const fired = me.chambersFired || 0;
        const left = Math.max(1, 6 - fired);
        const pct = !me.alive ? 100 : Math.round(100 / left);
        if (headEl) headEl.textContent = 'IL TUO TAMBURO';
        el.hudChamberWidget.classList.toggle('high-risk', fired >= 3 || !me.alive);
        const sig = `DECK:${fired}:${me.alive}`;
        if (el.chamberSvgWrap.dataset.sig !== sig) {
          el.chamberSvgWrap.dataset.sig = sig;
          const chambers = Array.from({ length: 6 }, (_, i) => {
            const ang = (i * 60 - 90) * (Math.PI / 180);
            const cx = (34 + Math.cos(ang) * 16.5).toFixed(1);
            const cy = (34 + Math.sin(ang) * 16.5).toFixed(1);
            const isSpent = i < fired;
            return `<circle cx="${cx}" cy="${cy}" r="6.2" fill="${isSpent ? '#4c1111' : '#12100f'}" stroke="${isSpent ? '#ef4444' : '#d4a048'}" stroke-width="1.6"/>${isSpent ? `<circle cx="${cx}" cy="${cy}" r="2.2" fill="#f87171"/>` : ''}`;
          }).join('');
          el.chamberSvgWrap.innerHTML = `
            <svg viewBox="0 0 68 68" class="chamber-svg" style="transform: rotate(${fired * 60}deg)" aria-hidden="true">
              <circle cx="34" cy="34" r="30" fill="#1d1612" stroke="#c9953e" stroke-width="2.2"/>
              <circle cx="34" cy="34" r="26.5" fill="none" stroke="rgba(220,169,85,0.28)" stroke-width="1"/>
              ${chambers}
              <circle cx="34" cy="34" r="5.2" fill="#c9953e" stroke="#452b10" stroke-width="1.4"/>
            </svg>`;
        }
        el.chamberOddsText.textContent = !me.alive ? 'ELIMINATO' : `${fired}/6 • ${pct}% RISCHIO`;
      }
    }
  }

  // Turn indicator
  const curPlayer = state.players.find((p) => p.id === state.currentTurnId);
  const isMyTurn = state.phase === GAME_PHASES.PLAYING && state.currentTurnId === state.yourId;
  el.turnIndicator.classList.toggle('your-turn', isMyTurn);

  if (state.phase === GAME_PHASES.PLAYING) {
    el.turnText.textContent = isMyTurn ? '🔥 È IL TUO TURNO' : `Turno di ${curPlayer?.name || '…'}`;
  } else if (state.phase === GAME_PHASES.REVEALING) {
    el.turnText.textContent = isDice ? '🎲 ALZATA DEI BICCHIERI!' : '👀 RIVELAZIONE CARTE';
  } else if (state.phase === GAME_PHASES.ROULETTE) {
    el.turnText.textContent = `🔫 ROULETTE: ${state.currentRoulette?.targetName || ''}`;
  } else if (state.phase === GAME_PHASES.POISON) {
    el.turnText.textContent = `🧪 VELENO: ${state.currentPoison?.targetName || ''}`;
  } else {
    el.turnText.textContent = `Round ${state.roundNumber}`;
  }

  if (isDice && state.currentBid) {
    const fTxt = state.currentBid.face === 1 ? '★1' : state.currentBid.face;
    el.lastPlayText.textContent = `• ${state.currentBid.playerName} punta ${state.currentBid.quantity} × [${fTxt}]`;
    // Auto-bump bid stepper to next valid minimum when it becomes our turn
    if (isMyTurn) {
      if (selectedBidQty < state.currentBid.quantity || (selectedBidQty === state.currentBid.quantity && selectedBidFace <= state.currentBid.face)) {
        if (state.currentBid.face < 6) {
          selectedBidQty = state.currentBid.quantity;
          selectedBidFace = state.currentBid.face + 1;
        } else {
          selectedBidQty = state.currentBid.quantity + 1;
          selectedBidFace = 2;
        }
      }
    }
  } else if (!isDice && state.lastPlay) {
    const lp = state.players.find((p) => p.id === state.lastPlay.playerId);
    const cardWord = state.lastPlay.count === 1 ? tLabel?.singular || 'carta' : tLabel?.name || 'carte';
    el.lastPlayText.textContent = `• ${lp?.name || '?'} dichiara ${state.lastPlay.count} ${cardWord}`;
  } else {
    el.lastPlayText.textContent = '';
  }

  // Render Dice Tray & Hint if Liar's Dice
  if (isDice) {
    el.hudDiceTray.innerHTML = '';
    for (const d of state.yourDice || []) {
      const chip = document.createElement('div');
      chip.className = `die-chip ${d === 1 ? 'die-wild' : ''}`;
      chip.textContent = d === 1 ? '★1' : String(d);
      el.hudDiceTray.appendChild(chip);
    }
    if (!me?.alive) {
      el.diceActionHint.textContent = 'Sei stato avvelenato — modalità spettatore al tavolo.';
    } else if (isMyTurn) {
      el.diceActionHint.textContent = state.currentBid
        ? 'Rilancia la scommessa, oppure chiama DUBITO! o 🎯 ESATTO!'
        : 'Sei il primo: fai la scommessa iniziale sui dadi del tavolo!';
    } else {
      el.diceActionHint.textContent = curPlayer ? `In attesa della puntata di ${curPlayer.name}…` : 'In attesa…';
    }
    refreshDiceBidUI();
  }

  // Roster sidebar (compact scrollable layout when 7-12 players sit at the Grand Table)
  el.hudRoster.innerHTML = '';
  el.hudRoster.classList.toggle('compact-roster', state.players.length > 6);
  for (const p of state.players) {
    const variant = CHARACTER_VARIANTS[(p.variantIndex ?? 0) % CHARACTER_VARIANTS.length];
    const div = document.createElement('div');
    div.className = `roster-item ${p.id === state.currentTurnId && state.phase === GAME_PHASES.PLAYING ? 'turn' : ''} ${!p.alive ? 'dead' : ''}`;
    const pipsHtml = !p.alive
      ? '<span>💀</span>'
      : isDice
        ? `<span class="chamber-pips" title="Fiale bevute">${Array.from({ length: 2 }, (_, idx) => `<span class="chamber-pip poison ${idx < (p.poisonDrunk || 0) ? 'drunk' : ''}"></span>`).join('')}</span>`
        : `<span class="chamber-pips" title="Colpi tirati (${p.chambersFired}/6)">${Array.from({ length: 6 }, (_, idx) => `<span class="chamber-pip ${idx < p.chambersFired ? 'fired' : ''}"></span>`).join('')}</span>`;
    const itemStat = isDice ? `🎲 ${p.diceCount || 0} dadi` : `🃏 ${p.cardCount} carte`;
    div.innerHTML = `
      <div class="roster-top">
        <span class="roster-name"><span class="variant-dot" style="background:${variant.badgeColor}"></span>${p.name}${p.id === state.yourId ? ' (Tu)' : ''}</span>
        ${pipsHtml}
      </div>
      <div class="roster-sub">
        <span>${p.alive ? itemStat : 'Eliminato'}</span>
        <span>${p.muted ? '🔇' : '🎙️'}</span>
      </div>
    `;
    el.hudRoster.appendChild(div);
  }

  // Match over screen (single grand table OR parallel multi-table live standings!)
  if (showMatchOverlay) {
    const winner = state.players.find((p) => p.id === state.winnerId);
    const isHost = state.hostId === state.yourId;
    const isMultiMatch = tableCount > 1;
    const allDone = Boolean(state.allTablesFinished);

    if (isMultiMatch) {
      if (el.matchOverKicker) {
        el.matchOverKicker.textContent = allDone
          ? `TUTTI I ${tableCount} TAVOLI CONCLUSI`
          : `TAVOLO ${viewingIdx + 1} CONCLUSO`;
      }
      if (allDone) {
        el.winnerTitle.textContent = 'CLASSIFICA FINALE TAVOLI';
        el.winnerSubtitle.textContent = 'Tutti i tavoli paralleli della stanza hanno decretato il loro sopravvissuto.';
      } else {
        el.winnerTitle.textContent = winner ? `${winner.name.toUpperCase()} VINCE IL TAVOLO ${viewingIdx + 1}!` : `TAVOLO ${viewingIdx + 1} TERMINATO`;
        el.winnerSubtitle.textContent = 'Gli altri tavoli stanno ancora giocando: puoi osservarli in diretta 3D!';
      }

      if (el.multiTableStandings) {
        el.multiTableStandings.classList.remove('hidden');
        el.multiTableStandings.innerHTML = '';
        for (const tbl of state.tablesSummary || []) {
          const done = tbl.phase === GAME_PHASES.MATCH_OVER;
          const card = document.createElement('div');
          card.className = `standings-card ${done ? 'finished' : ''}`;
          card.innerHTML = `
            <div class="standings-head">
              <span>${tbl.label}${tbl.tableIndex === myTableIdx ? ' (Tuo)' : ''}</span>
              <span>${done ? 'FINITO' : `R${tbl.roundNumber || 1}`}</span>
            </div>
            <div class="standings-winner">${done ? (tbl.winnerName || 'Nessuno') : `${tbl.aliveCount}/${tbl.totalCount} vivi`}</div>
            <div class="standings-sub">${done ? 'Sopravvissuto del tavolo' : 'Partita ancora in corso…'}</div>
          `;
          el.multiTableStandings.appendChild(card);
        }
      }

      el.btnWatchOtherTables?.classList.toggle('hidden', allDone);
      el.btnRematch.classList.toggle('hidden', !isHost || !allDone);
      el.btnBackLobby.classList.toggle('hidden', !isHost || !allDone);
      el.matchOverWait.classList.toggle('hidden', isHost || !allDone);
    } else {
      if (el.matchOverKicker) el.matchOverKicker.textContent = 'PARTITA CONCLUSA';
      el.multiTableStandings?.classList.add('hidden');
      el.btnWatchOtherTables?.classList.add('hidden');
      el.winnerTitle.textContent = winner ? `🏆 ${winner.name.toUpperCase()} VINCE!` : 'PARTITA TERMINATA';
      el.winnerSubtitle.textContent = winner?.id === state.yourId
        ? 'Sei l’ultimo sopravvissuto del tavolo di Dubito!'
        : `${winner?.name || 'Un giocatore'} ha dominato il tavolo.`;
      el.btnRematch.classList.toggle('hidden', !isHost);
      el.btnBackLobby.classList.toggle('hidden', !isHost);
      el.matchOverWait.classList.toggle('hidden', isHost);
    }
  }

  updateActionButtons();
}

// Socket listeners
socket.on('connect', () => {
  voice.setMyId(socket.id);
});

socket.on('room:state', (state) => {
  currentState = state;
  voice.setMyId(state.yourId);
  if (state.phase === GAME_PHASES.LOBBY) {
    renderLobby(state);
  } else {
    renderInGame(state);
  }
});

function isEventForViewedTable(payload) {
  if (!payload || typeof payload.tableIndex !== 'number') return true;
  if (!currentState || (currentState.tableCount || 1) <= 1) return true;
  return payload.tableIndex === (currentState.viewingTableIndex ?? 0);
}

socket.on('game:roundStart', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { gameMode, roundNumber, tableCard, devilMode } = payload;
  pubScene.clearPile();
  pubScene.clearRevealedDice();
  pubScene.recenterCamera(false);
  peekingDice = false;
  if (gameMode !== GAME_MODES.DICE) {
    sound.playCardDealRiffle(5);
  }
  el.btnPeekDice.textContent = 'Sbircia Bicchiere';
  selectedCardIds = [];

  if (gameMode === GAME_MODES.DICE) {
    selectedBidQty = 2;
    selectedBidFace = 4;
    sound.playDiceShake();
    showCenterBanner(
      `ROUND ${roundNumber} — DADI & VELENO`,
      'Agita i bicchieri! L’1 ★ vale come Jolly. 2 fiale di veleno = morte.',
      false,
      2300
    );
  } else {
    sound.playCardThrow();
    const title = TABLE_TITLES[tableCard] || `TAVOLO ${tableCard}`;
    showCenterBanner(
      `ROUND ${roundNumber} — ${title}`,
      devilMode ? 'Attenzione: la Carta del Diavolo è nel mazzo!' : 'Bluffa o scopri chi mente.',
      false,
      2200
    );
  }
});

socket.on('game:bidPlaced', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { playerName, quantity, face } = payload;
  sound.playCardSelect();
  const fTxt = face === 1 ? '★1' : face;
  addChatMessage('', `🎲 ${playerName} scommette ${quantity} × [${fTxt}].`, true);
});

socket.on('game:diceReveal', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { challengerId, bidderId, quantity, face, actualCount, allDice, outcome } = payload;
  const challenger = currentState?.players.find((p) => p.id === challengerId);
  const bidder = currentState?.players.find((p) => p.id === bidderId);
  pubScene.triggerPlayerAccuse(challengerId);
  pubScene.animateDiceReveal(allDice, face, currentState?.yourId);

  if (outcome === 'SPOT_ON_HIT') {
    sound.playSpotOn();
    showCenterBanner(
      `🎯 SPOT ON ESATTO! (${actualCount} × ${face === 1 ? '★1' : face})`,
      `${challenger?.name} ha indovinato al millimetro! Tutti gli ALTRI bevono veleno!`,
      true,
      3200
    );
  } else if (outcome === 'SPOT_ON_MISS') {
    sound.playLiarCall();
    showCenterBanner(
      `SPOT ON SBAGLIATO! (Erano ${actualCount}, non ${quantity})`,
      `${challenger?.name} deve bere il veleno!`,
      true,
      3200
    );
  } else if (outcome === 'LIED') {
    sound.playLiarCall();
    showCenterBanner(
      `BUGIA! SOLO ${actualCount} SU ${quantity}!`,
      `${bidder?.name} ha bluffato — tocca alla fiala di veleno!`,
      true,
      3200
    );
  } else {
    sound.playLiarCall();
    showCenterBanner(
      `ERA VERO! CE N'ERANO ${actualCount}!`,
      `${challenger?.name} ha sbagliato — tocca alla fiala di veleno!`,
      true,
      3200
    );
  }
});

socket.on('game:poison', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { targetId, targetName, seatIndex, poisonNumber, fatal } = payload;
  showCenterBanner(
    `🧪 ${targetName.toUpperCase()} — VELENO ${poisonNumber}/2`,
    fatal ? 'Seconda dose letale…' : 'Prima dose di veleno!',
    true,
    1800
  );

  pubScene.animatePoison(targetId, seatIndex, fatal, (didDie) => {
    sound.playPoisonDrink(didDie);
    triggerScreenFlash('flash-poison', didDie ? 550 : 320);
    if (didDie) {
      showCenterBanner('☠️ AVVELENATO!', `${targetName} è crollato sul tavolo!`, true, 2200);
      addChatMessage('', `☠️ ${targetName} è stato eliminato dal veleno (2/2)!`, true);
    } else {
      showCenterBanner('🧪 SOPRAVVISSUTO (1/2)', `${targetName} resiste… un’altra dose sarà fatale!`, false, 1800);
      addChatMessage('', `🧪 ${targetName} ha bevuto la prima fiala di veleno (1/2).`, true);
    }
  });
});

socket.on('player:emote', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { playerId, playerName, emote } = payload;
  sound.playEmoteSfx(emote);
  pubScene.triggerPlayerEmote(playerId, emote);
  const em = EMOTES[emote];
  if (em) {
    addChatMessage('', `${em.icon} ${playerName}: ${em.label}`, true);
  }
});

socket.on('game:cardsPlayed', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { playerId, playerName, seatIndex, count, tableCard } = payload;
  sound.playCardThrow();
  pubScene.animateCardsPlayed(playerId, seatIndex, count);
  const word = count === 1 ? CARD_LABELS[tableCard]?.singular : CARD_LABELS[tableCard]?.name;
  addChatMessage('', `${playerName} gioca ${count} ${word || 'carte'}.`, true);
});

socket.on('game:liarCalled', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { challengerId, accusedId, cards, outcome } = payload;
  sound.playLiarCall();
  pubScene.triggerPlayerAccuse(challengerId);
  const challenger = currentState?.players.find((p) => p.id === challengerId);
  const accused = currentState?.players.find((p) => p.id === accusedId);

  showCenterBanner(
    `${challenger?.name?.toUpperCase() || 'QUALCUNO'} CHIAMA DUBITO!`,
    `Si scoprono le carte di ${accused?.name || ''}…`,
    true,
    1800
  );

  pubScene.animateRevealCards(cards, () => {
    sound.playCardFlip();
  });

  const verdictDelay = 850 + cards.length * 450;
  setTimeout(() => {
    if (outcome === 'DEVIL') {
      sound.playDevilStinger();
      triggerScreenFlash('flash-devil', 550);
      showCenterBanner(
        'Ψ CARTA DEL DIAVOLO!',
        `Trappola di ${accused?.name}! Tutti gli ALTRI tirano il grilletto!`,
        true,
        2400
      );
    } else if (outcome === 'LIED') {
      showCenterBanner(
        'BUGIA SCOPERTA!',
        `${accused?.name} ha mentito — tocca al suo revolver!`,
        true,
        2100
      );
    } else {
      showCenterBanner(
        'ERA VERITÀ!',
        `${challenger?.name} ha sbagliato accusa — tocca al suo revolver!`,
        true,
        2100
      );
    }
  }, verdictDelay);
});

socket.on('game:roulette', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { targetId, targetName, seatIndex, chamberNumber, fired } = payload;
  sound.playCylinderSpin();
  setTimeout(() => sound.playHeartbeat(), 850);
  setTimeout(() => sound.playHeartbeat(), 1450);

  showCenterBanner(
    `🔫 ${targetName.toUpperCase()} — COLPO ${chamberNumber}/6`,
    'Il tamburo gira…',
    true,
    1850
  );

  pubScene.animateRoulette(targetId, seatIndex, fired, (didFire) => {
    if (didFire) {
      sound.playGunshot();
      triggerScreenFlash('flash-red', 380);
      showCenterBanner('💥 BANG!', `${targetName} è stato eliminato!`, true, 2400);
      addChatMessage('', `💥 ${targetName} è stato eliminato al colpo ${chamberNumber}/6!`, true);
    } else {
      sound.playDryClick();
      showCenterBanner('CLICK… SALVO!', `${targetName} sopravvive (${chamberNumber}/6).`, false, 1800);
      addChatMessage('', `😮‍💨 ${targetName} sopravvive al colpo ${chamberNumber}/6.`, true);
    }
  });
});

socket.on('game:matchOver', (payload) => {
  if (currentState && (currentState.tableCount || 1) > 1 && typeof payload?.tableIndex === 'number') {
    const msg = `Tavolo ${payload.tableIndex + 1} concluso — Vince ${payload.winnerName || 'un giocatore'}!`;
    addChatMessage('', msg, true);
    if (payload.tableIndex !== currentState.viewingTableIndex) {
      showToast(msg);
    }
  }
});

socket.on('player:look', (payload) => {
  if (!isEventForViewedTable(payload)) return;
  const { playerId, yaw, pitch } = payload;
  pubScene.setRemoteLook(playerId, yaw, pitch);
});

socket.on('chat:message', ({ name, text }) => {
  addChatMessage(name, text, false);
});

socket.on('system:notice', ({ text }) => {
  addChatMessage('', text, true);
  showToast(text);
});

// Floating 3D-projected seat labels DOM pool
const labelPool = new Map();
function syncSeatLabels() {
  if (!currentState || currentState.phase === GAME_PHASES.LOBBY) {
    el.seatLabels.innerHTML = '';
    labelPool.clear();
    return;
  }

  const projected = pubScene.getProjectedSeatPositions(currentState.players, currentState.yourId);
  const seen = new Set();

  for (const item of projected) {
    const { player, x, y, visible } = item;
    seen.add(player.id);
    let node = labelPool.get(player.id);
    if (!node) {
      node = document.createElement('div');
      node.className = 'seat-label';
      el.seatLabels.appendChild(node);
      labelPool.set(player.id, node);
    }

    const speakLvl = voice.getSpeakingLevel(player.id);
    pubScene.setPlayerSpeakingLevel(player.id, speakLvl);

    const isTurn = currentState.phase === GAME_PHASES.PLAYING && currentState.currentTurnId === player.id;
    // Hide projected nameplates that drift behind side HUD panels (right roster or left edge)
    const inSafeViewport = visible && x >= 74 && x <= window.innerWidth - 260 && y >= 76 && y <= window.innerHeight - 150;
    node.style.display = inSafeViewport ? 'block' : 'none';
    if (inSafeViewport) {
      const rx = Math.round(x * 2) / 2;
      const inCenterBannerBand = x >= window.innerWidth * 0.24 && x <= window.innerWidth * 0.76;
      const minSafeY = inCenterBannerBand ? 168 : 96;
      const ry = Math.max(minSafeY, Math.round(y * 2) / 2);
      node.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
    }
    const cls = `seat-label ${isTurn ? 'is-turn' : ''} ${speakLvl > 0.12 ? 'is-speaking' : ''} ${!player.alive ? 'is-dead' : ''}`;
    if (node.className !== cls) node.className = cls;
    const isDice = currentState.gameMode === GAME_MODES.DICE;
    const variant = CHARACTER_VARIANTS[(player.variantIndex ?? 0) % CHARACTER_VARIANTS.length];
    const seatStat = isDice ? `Veleno ${player.poisonDrunk || 0}/2` : `Colpi ${player.chambersFired}/6`;
    const seatItems = isDice ? `${player.diceCount || 0} dadi` : `${player.cardCount} carte`;
    const speakDot = speakLvl > 0.12 ? '<span class="speaking-dot"></span>' : '';
    const html = `<div class="seat-label-name">${speakDot}<span class="variant-dot" style="background:${variant.badgeColor}"></span><span>${player.name}</span></div><div class="seat-label-meta"><span>${player.alive ? seatItems : 'ELIMINATO'}</span><span>•</span><span>${seatStat}</span></div>`;
    if (node.dataset.lastHtml !== html) {
      node.dataset.lastHtml = html;
      node.innerHTML = html;
    }
  }

  for (const [id, node] of labelPool.entries()) {
    if (!seen.has(id)) {
      node.remove();
      labelPool.delete(id);
    }
  }
}

// Start render loop
pubScene.animate((camera, forward) => {
  voice.updateListenerFromCamera(camera, forward);
  syncSeatLabels();
});
