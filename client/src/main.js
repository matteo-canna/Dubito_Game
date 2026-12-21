import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import { CHARACTERS, CARD_LABELS, GAME_PHASES, SEAT_POSITIONS } from '../../shared/constants.js';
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

// Socket connects to same origin (Vite proxies /socket.io in dev, Express serves directly in prod)
const socket = io();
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
  entryPanel: document.getElementById('entry-panel'),
  inviteWelcomeBox: document.getElementById('invite-welcome-box'),
  inviteRoomBadge: document.getElementById('invite-room-badge'),
  inviteNameInput: document.getElementById('invite-name-input'),
  btnInviteQuickJoin: document.getElementById('btn-invite-quick-join'),
  btnInviteDismiss: document.getElementById('btn-invite-dismiss'),
  entryStandardWrap: document.getElementById('entry-standard-wrap'),
  roomPanel: document.getElementById('room-panel'),
  playerNameInput: document.getElementById('player-name-input'),
  createDevilToggle: document.getElementById('create-devil-toggle'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  btnPlaySolo: document.getElementById('btn-play-solo'),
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
  btnAddBot: document.getElementById('btn-add-bot'),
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
  hudDevilPill: document.getElementById('hud-devil-pill'),
  btnHudQr: document.getElementById('btn-hud-qr'),
  btnFpsBadge: document.getElementById('btn-fps-badge'),
  qrModal: document.getElementById('qr-modal'),
  modalRoomCode: document.getElementById('modal-room-code'),
  modalQrCanvas: document.getElementById('modal-qr-canvas'),
  modalQrUrl: document.getElementById('modal-qr-url'),
  btnModalCopyUrl: document.getElementById('btn-modal-copy-url'),
  btnQrModalClose: document.getElementById('btn-qr-modal-close'),
  btnQualityToggle: document.getElementById('btn-quality-toggle'),
  btnMicToggle: document.getElementById('btn-mic-toggle'),
  micStatusText: document.getElementById('mic-status-text'),
  btnSfxToggle: document.getElementById('btn-sfx-toggle'),
  btnChatToggle: document.getElementById('btn-chat-toggle'),
  btnHudLeave: document.getElementById('btn-hud-leave'),

  turnIndicator: document.getElementById('turn-indicator'),
  turnText: document.getElementById('turn-text'),
  lastPlayText: document.getElementById('last-play-text'),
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

  hudHandTray: document.getElementById('hud-hand-tray'),
  actionHint: document.getElementById('action-hint'),
  btnPlayCards: document.getElementById('btn-play-cards'),
  btnCallLiar: document.getElementById('btn-call-liar'),

  matchOverOverlay: document.getElementById('match-over-overlay'),
  winnerTitle: document.getElementById('winner-title'),
  winnerSubtitle: document.getElementById('winner-subtitle'),
  btnRematch: document.getElementById('btn-rematch'),
  btnBackLobby: document.getElementById('btn-back-lobby'),
  btnExitMatch: document.getElementById('btn-exit-match'),
  matchOverWait: document.getElementById('match-over-wait')
};

const QUALITY_ORDER = ['high', 'balanced', 'turbo'];
let qualityIdx = 0;

const pubScene = new PubScene(el.canvas, {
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
    el.btnFpsBadge.classList.toggle('fps-mid', fps >= 30 && fps < 50);
    el.btnFpsBadge.classList.toggle('fps-low', fps < 30);
  }
});

el.btnQualityToggle.addEventListener('click', () => {
  qualityIdx = (qualityIdx + 1) % QUALITY_ORDER.length;
  const key = QUALITY_ORDER[qualityIdx];
  pubScene.setQuality(key);
  el.btnQualityToggle.textContent = `✨ ${QUALITY_PRESETS[key].label}`;
  showToast(`Qualità grafica: ${QUALITY_PRESETS[key].label}`);
});

el.btnFpsBadge.addEventListener('click', () => {
  el.btnFpsBadge.classList.toggle('hidden');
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

const savedPublicUrl = localStorage.getItem('liarsbar_public_url');
if (!isCurrentHostLocal) {
  el.qrPublicUrlInput.value = window.location.origin;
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
      return `${window.location.origin}/?room=${roomCode}`;
    }
  }

  // LAN mode (or fallback): use selected Mac LAN IP so phones on Wi-Fi can reach it!
  const chosenIp = el.qrIpSelect.value || serverLanIps[0];
  if (chosenIp && isCurrentHostLocal) {
    const portPart = serverPort ? `:${serverPort}` : '';
    return `http://${chosenIp}${portPart}/?room=${roomCode}`;
  }
  return `${window.location.origin}/?room=${roomCode}`;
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
  el.btnEnableMicLobby.textContent = active ? '🎙️ VOCE 3D ATTIVA' : voice.enabled ? '🔇 VOCE IN MUTO' : '🎙️ ATTIVA VOCE 3D';
}

async function handleToggleMic() {
  const res = await voice.toggleMute();
  if (!res.ok) {
    showToast(res.error || 'Impossibile attivare il microfono.');
  }
  updateMicUI();
}

// Entry Actions
el.btnCreateRoom.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.playerNameInput.value.trim() || 'Host';
  localStorage.setItem('liarsbar_name', playerName);
  socket.emit(
    'room:create',
    { playerName, devilMode: el.createDevilToggle.checked },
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
    { playerName, devilMode: el.createDevilToggle.checked, botCount: 3 },
    (res) => {
      if (!res?.ok) showError(el.entryError, res?.error || 'Errore avvio partita singola.');
    }
  );
});

el.btnAddBot.addEventListener('click', () => {
  socket.emit('room:addBot', {}, (res) => {
    if (!res?.ok) showError(el.lobbyError, res?.error || 'Impossibile aggiungere bot.');
  });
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
  pubScene.setMode('LOBBY', 0);
  pubScene.syncPlayers([], null);
  el.seatLabels.innerHTML = '';
  el.gameHud.classList.add('hidden');
  el.matchOverOverlay.classList.add('hidden');
  el.lobbyOverlay.classList.remove('hidden');
  el.entryPanel.classList.remove('hidden');
  el.roomPanel.classList.add('hidden');
}

el.btnLeaveRoom.addEventListener('click', leaveRoom);
el.btnHudLeave.addEventListener('click', leaveRoom);
el.btnExitMatch.addEventListener('click', leaveRoom);
el.btnEnableMicLobby.addEventListener('click', handleToggleMic);
el.btnMicToggle.addEventListener('click', handleToggleMic);

el.btnSfxToggle.addEventListener('click', () => {
  sound.setEnabled(!sound.enabled);
  el.btnSfxToggle.textContent = sound.enabled ? '🔊' : '🔇';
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
    if (!res?.ok) showToast(res?.error || 'Non puoi chiamare LIAR ora.');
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
  if (document.activeElement?.tagName === 'INPUT') return;
  if (e.key.toLowerCase() === 'v') {
    handleToggleMic();
  } else if (e.key.toLowerCase() === 'f') {
    el.btnFpsBadge.classList.toggle('hidden');
  } else if (e.key === 'Enter' && !el.btnPlayCards.disabled) {
    submitPlayCards();
  } else if ((e.key === ' ' || e.key.toLowerCase() === 'l') && !el.btnCallLiar.disabled) {
    e.preventDefault();
    submitCallLiar();
  }
});

// Render Lobby State
function renderLobby(state) {
  el.lobbyOverlay.classList.remove('hidden');
  el.entryPanel.classList.add('hidden');
  el.roomPanel.classList.remove('hidden');
  el.gameHud.classList.add('hidden');
  el.matchOverOverlay.classList.add('hidden');

  if (el.lobbyRoomCode.textContent !== state.code) {
    el.lobbyRoomCode.textContent = state.code;
    refreshServerInfo(state.code);
  }

  const isHost = state.hostId === state.yourId;
  const me = state.players.find((p) => p.id === state.yourId);
  el.lobbyPlayerCount.textContent = `${state.players.length} / 4 al tavolo`;

  // Devil mode & bot controls
  const hasBots = state.players.some((p) => p.isBot);
  el.btnAddBot.classList.toggle('hidden', !isHost || state.players.length >= 4);
  el.btnRemoveBot.classList.toggle('hidden', !isHost || !hasBots);
  el.lobbyDevilWrap.classList.toggle('hidden', !isHost);
  el.lobbyDevilToggle.checked = state.devilMode;
  el.lobbyDevilBadge.classList.toggle('hidden', isHost || !state.devilMode);

  // Character selection grid
  el.characterGrid.innerHTML = '';
  for (const ch of CHARACTERS) {
    const owner = state.players.find((p) => p.characterId === ch.id);
    const isMine = owner?.id === state.yourId;
    const isTakenByHuman = Boolean(owner && !isMine && !owner.isBot);

    const card = document.createElement('div');
    card.className = `char-card ${isMine ? 'selected' : ''} ${isTakenByHuman ? 'taken' : ''}`;
    const hex = `#${ch.furColor.toString(16).padStart(6, '0')}`;
    card.innerHTML = `
      <div class="char-swatch" style="background:${hex}">${CHAR_ICONS[ch.id] || '🎭'}</div>
      <div class="char-name">${ch.name}</div>
      <div class="char-species">${ch.species}</div>
      <div class="char-owner">${isMine ? '✓ Scelto da te' : owner ? (owner.isBot ? `🤖 ${owner.name}` : `Preso da ${owner.name}`) : 'Disponibile'}</div>
    `;
    if (!isTakenByHuman && !isMine) {
      card.addEventListener('click', () => {
        socket.emit('room:selectCharacter', { characterId: ch.id });
      });
    }
    el.characterGrid.appendChild(card);
  }

  // Seated players list
  el.lobbyPlayers.innerHTML = '';
  for (const p of state.players) {
    const ch = CHARACTERS.find((c) => c.id === p.characterId);
    const div = document.createElement('div');
    div.className = 'lobby-player-item';
    div.innerHTML = `
      <span>${CHAR_ICONS[p.characterId] || ''} <strong>${p.name}</strong> <span class="muted">(${ch?.name || ''})</span></span>
      ${p.id === state.hostId ? '<span class="badge-host">HOST</span>' : p.isBot ? '<span class="badge-host">BOT IA</span>' : '<span class="muted">Pronto</span>'}
    `;
    el.lobbyPlayers.appendChild(div);
  }

  // Start button
  el.btnStartMatch.classList.toggle('hidden', !isHost);
  el.waitingHostMsg.classList.toggle('hidden', isHost);
  if (isHost) {
    const canStart = state.players.length >= 2;
    el.btnStartMatch.disabled = !canStart;
    el.btnStartMatch.textContent = canStart
      ? `AVVIA PARTITA (${state.players.length} GIOCATORI)`
      : 'AVVIA PARTITA (servono almeno 2)';
  }

  pubScene.setMode('LOBBY', me?.seatIndex || 0);
  pubScene.syncPlayers(state.players, state.yourId);
}

function renderHandTray() {
  el.hudHandTray.innerHTML = '';
  if (!currentState || currentState.phase === GAME_PHASES.LOBBY) return;
  const hand = currentState.yourHand || [];
  const canPick =
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId &&
    !currentState.mustCallLiar;

  const symbols = { ACE: 'A ♠', KING: 'K ♚', QUEEN: 'Q ♛', JOKER: '★', DEVIL: 'Ψ' };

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
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId;
  const me = currentState.players.find((p) => p.id === currentState.yourId);
  const canCall = isMyTurn && Boolean(currentState.lastPlay) && currentState.lastPlay.playerId !== currentState.yourId;
  const mustCall = isMyTurn && currentState.mustCallLiar;

  const canPlay = isMyTurn && !mustCall && selectedCardIds.length >= 1 && selectedCardIds.length <= 3;

  el.btnPlayCards.disabled = !canPlay;
  el.btnPlayCards.textContent = `GIOCA CARTE (${selectedCardIds.length})`;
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
    el.actionHint.textContent = '⚠️ Tutti gli altri hanno finito le carte: DEVI chiamare LIAR!';
  } else if (isMyTurn) {
    el.actionHint.textContent = selectedCardIds.length > 0
      ? `Hai selezionato ${selectedCardIds.length} carta/e. Premi GIOCA CARTE o Invio.`
      : 'È il TUO turno! Clicca 1–3 carte (in 3D o qui sotto) per bluffare, oppure chiama LIAR!';
  } else {
    const cur = currentState.players.find((p) => p.id === currentState.currentTurnId);
    el.actionHint.textContent = cur ? `In attesa della mossa di ${cur.name}…` : 'In attesa…';
  }
}

function renderInGame(state) {
  el.lobbyOverlay.classList.add('hidden');
  el.gameHud.classList.remove('hidden');

  const isMatchOver = state.phase === GAME_PHASES.MATCH_OVER;
  el.matchOverOverlay.classList.toggle('hidden', !isMatchOver);

  const me = state.players.find((p) => p.id === state.yourId);
  const mySeat = me ? me.seatIndex : 0;

  pubScene.setMode('SEATED', mySeat, me?.characterId || 'scubby');
  pubScene.syncPlayers(state.players, state.yourId);
  pubScene.syncHand(state.yourHand, mySeat);

  // Heartbeat red tension vignette during Reveal & Roulette!
  const isTension = state.phase === GAME_PHASES.ROULETTE || state.phase === GAME_PHASES.REVEALING;
  el.vignette.classList.toggle('tension', isTension);

  // Sync 3D voice panner coordinates for each seated player
  for (const p of state.players) {
    const seat = SEAT_POSITIONS[p.seatIndex] || SEAT_POSITIONS[0];
    voice.setPlayerSeatPosition(p.id, seat.x, 1.4, seat.z);
  }

  // Top bar
  el.hudRoomCode.textContent = state.code;
  el.hudRound.textContent = `ROUND ${state.roundNumber}`;
  const tLabel = CARD_LABELS[state.tableCard];
  el.hudTableCard.textContent = TABLE_TITLES[state.tableCard] || 'PREPARAZIONE…';
  el.hudDevilPill.classList.toggle('hidden', !state.devilMode);

  // Turn indicator
  const curPlayer = state.players.find((p) => p.id === state.currentTurnId);
  const isMyTurn = state.phase === GAME_PHASES.PLAYING && state.currentTurnId === state.yourId;
  el.turnIndicator.classList.toggle('your-turn', isMyTurn);

  if (state.phase === GAME_PHASES.PLAYING) {
    el.turnText.textContent = isMyTurn ? '🔥 È IL TUO TURNO' : `Turno di ${curPlayer?.name || '…'}`;
  } else if (state.phase === GAME_PHASES.REVEALING) {
    el.turnText.textContent = '👀 RIVELAZIONE CARTE';
  } else if (state.phase === GAME_PHASES.ROULETTE) {
    el.turnText.textContent = `🔫 ROULETTE: ${state.currentRoulette?.targetName || ''}`;
  } else {
    el.turnText.textContent = `Round ${state.roundNumber}`;
  }

  if (state.lastPlay) {
    const lp = state.players.find((p) => p.id === state.lastPlay.playerId);
    const cardWord = state.lastPlay.count === 1 ? tLabel?.singular || 'carta' : tLabel?.name || 'carte';
    el.lastPlayText.textContent = `• ${lp?.name || '?'} dichiara ${state.lastPlay.count} ${cardWord}`;
  } else {
    el.lastPlayText.textContent = '';
  }

  // Roster sidebar
  el.hudRoster.innerHTML = '';
  for (const p of state.players) {
    const div = document.createElement('div');
    div.className = `roster-item ${p.id === state.currentTurnId && state.phase === GAME_PHASES.PLAYING ? 'turn' : ''} ${!p.alive ? 'dead' : ''}`;
    div.innerHTML = `
      <div class="roster-top">
        <span>${CHAR_ICONS[p.characterId] || ''} ${p.name}${p.id === state.yourId ? ' (Tu)' : ''}</span>
        <span>${p.alive ? `🔫 ${p.chambersFired}/6` : '💀'}</span>
      </div>
      <div class="roster-sub">
        <span>${p.alive ? `🃏 ${p.cardCount} carte` : 'Eliminato'}</span>
        <span>${p.muted ? '🔇' : '🎙️'}</span>
      </div>
    `;
    el.hudRoster.appendChild(div);
  }

  // Match over screen
  if (isMatchOver) {
    const winner = state.players.find((p) => p.id === state.winnerId);
    const isHost = state.hostId === state.yourId;
    el.winnerTitle.textContent = winner ? `🏆 ${winner.name.toUpperCase()} VINCE!` : 'PARTITA TERMINATA';
    el.winnerSubtitle.textContent = winner?.id === state.yourId
      ? 'Sei l’ultimo sopravvissuto del Liar’s Bar!'
      : `${winner?.name || 'Un giocatore'} ha dominato il tavolo.`;
    el.btnRematch.classList.toggle('hidden', !isHost);
    el.btnBackLobby.classList.toggle('hidden', !isHost);
    el.matchOverWait.classList.toggle('hidden', isHost);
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

socket.on('game:roundStart', ({ roundNumber, tableCard, devilMode }) => {
  pubScene.clearPile();
  selectedCardIds = [];
  sound.playCardThrow();
  const title = TABLE_TITLES[tableCard] || `TAVOLO ${tableCard}`;
  showCenterBanner(
    `ROUND ${roundNumber} — ${title}`,
    devilMode ? 'Attenzione: la Carta del Diavolo è nel mazzo!' : 'Bluffa o scopri chi mente.',
    false,
    2200
  );
});

socket.on('game:cardsPlayed', ({ playerId, playerName, seatIndex, count, tableCard }) => {
  sound.playCardThrow();
  pubScene.animateCardsPlayed(playerId, seatIndex, count);
  const word = count === 1 ? CARD_LABELS[tableCard]?.singular : CARD_LABELS[tableCard]?.name;
  addChatMessage('', `${playerName} gioca ${count} ${word || 'carte'}.`, true);
});

socket.on('game:liarCalled', ({ challengerId, accusedId, cards, outcome }) => {
  sound.playLiarCall();
  pubScene.triggerPlayerAccuse(challengerId);
  const challenger = currentState?.players.find((p) => p.id === challengerId);
  const accused = currentState?.players.find((p) => p.id === accusedId);

  showCenterBanner(
    `${challenger?.name?.toUpperCase() || 'QUALCUNO'} CHIAMA LIAR!`,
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

socket.on('game:roulette', ({ targetId, targetName, seatIndex, chamberNumber, fired }) => {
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

socket.on('player:look', ({ playerId, yaw, pitch }) => {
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
    node.style.display = visible ? 'block' : 'none';
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.className = `seat-label ${isTurn ? 'is-turn' : ''} ${speakLvl > 0.12 ? 'is-speaking' : ''} ${!player.alive ? 'is-dead' : ''}`;
    node.innerHTML = `
      <div class="seat-label-name">
        ${speakLvl > 0.12 ? '<span class="speaking-dot"></span>' : ''}
        <span>${player.name}</span>
      </div>
      <div class="seat-label-meta">
        <span>${player.alive ? `🃏 ${player.cardCount}` : '💀 Morto'}</span>
        <span>🔫 ${player.chambersFired}/6</span>
      </div>
    `;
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
