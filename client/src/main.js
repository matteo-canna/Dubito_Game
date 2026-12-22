import { io } from 'socket.io-client';
import { CHARACTERS, CARD_LABELS, GAME_PHASES, SEAT_POSITIONS } from '../../shared/constants.js';
import { SoundEngine } from './soundEngine.js';
import { SpatialVoiceChat } from './voiceChat.js';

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
const socket = io({ autoConnect: false });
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
  connectionStatus: document.getElementById('connection-status'),
  btnRetry: document.getElementById('btn-retry'),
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
  btnFpsBadge: document.getElementById('btn-fps-badge'),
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
  btnChallenge: document.getElementById('btn-challenge'),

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

let pubScene;
let qualityPresets;
const sceneCallbacks = {
  onSelectionChange: (ids) => {
    selectedCardIds = ids;
    sound.playCardSelect();
    updateActionButtons();
  },
  onLookChange: (yaw, pitch) => {
    if (currentState && currentState.phase !== GAME_PHASES.LOBBY) {
      socket.volatile.emit('player:look', { yaw, pitch });
    }
  },
  onFpsUpdate: (fps) => {
    el.btnFpsBadge.textContent = `${fps} FPS`;
    el.btnFpsBadge.classList.toggle('fps-mid', fps >= 30 && fps < 50);
    el.btnFpsBadge.classList.toggle('fps-low', fps < 30);
  }
};

el.btnQualityToggle.addEventListener('click', () => {
  qualityIdx = (qualityIdx + 1) % QUALITY_ORDER.length;
  const key = QUALITY_ORDER[qualityIdx];
  pubScene.setQuality(key);
  el.btnQualityToggle.textContent = `✨ ${qualityPresets[key].label}`;
  showToast(`Qualità grafica: ${qualityPresets[key].label}`);
});

el.btnFpsBadge.addEventListener('click', () => {
  el.btnFpsBadge.classList.toggle('hidden');
});

// Pre-fill saved player name & URL ?room=XXXX (QR code direct invite experience!)
const savedName = localStorage.getItem('dubito_name');
if (savedName) {
  el.playerNameInput.value = savedName;
  el.inviteNameInput.value = savedName;
}

const urlParams = new URLSearchParams(window.location.search);
const inviteRoom = (urlParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
if (inviteRoom.length === 4) {
  el.roomCodeInput.value = inviteRoom;
  el.inviteRoomBadge.textContent = inviteRoom;
  el.inviteWelcomeBox.classList.remove('hidden');
  el.entryStandardWrap.classList.add('hidden');
  setTimeout(() => el.inviteNameInput.focus(), 120);
}

el.btnInviteQuickJoin.addEventListener('click', () => {
  sound.startAmbience();
  const playerName = el.inviteNameInput.value.trim() || 'Amico';
  localStorage.setItem('dubito_name', playerName);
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


const savedPublicUrl = localStorage.getItem('dubito_public_url');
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
  if (currentState?.phase !== GAME_PHASES.LOBBY) return;
  el.lanInfoBox.textContent = computeInviteUrl(currentState.code);
  if (el.tabPanelQr.classList.contains('hidden')) return;
  const activeInviteUrl = computeInviteUrl(currentState.code);
  el.qrActiveUrl.textContent = activeInviteUrl;
  const opts = {
    width: 230,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#140c08', light: '#ffffff' }
  };

  try {
    const { default: QRCode } = await import('qrcode');
    if (el.qrActiveUrl.textContent !== activeInviteUrl) return;
    await QRCode.toCanvas(el.lobbyQrCanvas, activeInviteUrl, opts);
    el.lobbyQrCanvas.classList.remove('hidden');
  } catch (err) {
    el.lobbyQrCanvas.classList.add('hidden');
    showError(el.lobbyError, 'QR non disponibile. Condividi il link di invito.');
  }
}

el.tabBtnTable.addEventListener('click', () => setLobbyTab('table'));
el.tabBtnQr.addEventListener('click', () => setLobbyTab('qr'));
el.btnJumpQr.addEventListener('click', () => setLobbyTab('qr'));
el.btnQrModeLan.addEventListener('click', () => setQrMode('lan'));
el.btnQrModeOnline.addEventListener('click', () => setQrMode('online'));
el.qrIpSelect.addEventListener('change', () => renderQrCodes());
el.qrPublicUrlInput.addEventListener('input', () => {
  localStorage.setItem('dubito_public_url', el.qrPublicUrlInput.value.trim());
  renderQrCodes();
});

async function copyCurrentInviteUrl(btnEl, defaultLabel) {
  if (currentState?.phase !== GAME_PHASES.LOBBY) return;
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
// Only loopback clients can select an address from the server's interfaces.
async function refreshServerInfo(roomCode) {
  el.qrIpSelect.replaceChildren();
  el.lanInfoBox.textContent = '';
  serverLanIps = [];
  if (isCurrentHostLocal) {
    try {
      const res = await fetch('/api/server-info');
      if (!res.ok) throw new Error('Server info unavailable');
      const data = await res.json();
      if (currentState?.code !== roomCode) return;
      serverPort = window.location.port || String(data.port || '3000');
      serverLanIps = Array.isArray(data.ips) ? data.ips : [];
    } catch {
      if (currentState?.code !== roomCode) return;
    }
  }

  for (const ip of serverLanIps) {
    el.qrIpSelect.add(new Option(`http://${ip}:${serverPort}`, ip));
  }
  const hasLan = serverLanIps.length > 0;
  el.btnQrModeLan.classList.toggle('hidden', !hasLan);
  if (!hasLan) {
    el.qrOnlineHelp.textContent = isCurrentHostLocal
      ? 'Per invitare altri dispositivi indica un indirizzo raggiungibile da loro.'
      : 'Condividi questo indirizzo solo con chi può raggiungerlo sulla tua rete o su Internet.';
  }
  setQrMode(hasLan ? qrMode : 'online');
  el.lanInfoBox.textContent = computeInviteUrl(roomCode);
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
  afterDelay(() => {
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
  if (el.chatMessages.childElementCount > 100) el.chatMessages.firstElementChild.remove();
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
  localStorage.setItem('dubito_name', playerName);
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
  localStorage.setItem('dubito_name', playerName);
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
  if (roomCode.length !== 4) {
    showError(el.entryError, 'Inserisci un codice di quattro caratteri.');
    return;
  }
  localStorage.setItem('dubito_name', playerName);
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
  if (socket.connected) socket.emit('room:leave');
  clearRoundUi();
  clearTimeout(toastTimer);
  el.toastBox.classList.add('hidden');
  el.chatMessages.replaceChildren();
  el.chatInput.value = '';
  setChatOpen(false);
  el.lobbyRoomCode.textContent = '----';
  el.lobbyError.classList.add('hidden');
  el.entryError.classList.add('hidden');
  el.inviteWelcomeBox.classList.add('hidden');
  el.entryStandardWrap.classList.remove('hidden');
  el.hudHandTray.replaceChildren();
  el.hudRoster.replaceChildren();
  el.btnPlayCards.disabled = el.btnChallenge.disabled = true;
  setLobbyTab('table');
  voice.disconnectAll();
  currentState = null;
  selectedCardIds = [];
  pubScene.setMode('LOBBY', 0);
  pubScene.syncPlayers([], null);
  el.seatLabels.replaceChildren();
  labelPool.clear();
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

function setChatOpen(open) {
  el.chatDrawer.classList.toggle('hidden', !open);
  el.btnChatToggle.setAttribute('aria-expanded', String(open));
  if (open) el.chatInput.focus();
}

el.btnChatToggle.addEventListener('click', () => setChatOpen(el.chatDrawer.classList.contains('hidden')));
el.btnChatClose.addEventListener('click', () => setChatOpen(false));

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

function submitChallenge() {
  if (!currentState) return;
  socket.emit('game:challenge', {}, (res) => {
    if (!res?.ok) showToast(res?.error || 'Non puoi contestare la giocata ora.');
  });
}

el.btnPlayCards.addEventListener('click', submitPlayCards);
el.btnChallenge.addEventListener('click', submitChallenge);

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
  if (e.key === 'Escape') setChatOpen(false);
  if (!currentState || e.repeat || e.target.matches('input, select, textarea')) return;
  if (e.target.closest('button') && ['Enter', ' '].includes(e.key)) return;
  if (e.key.toLowerCase() === 'v') {
    handleToggleMic();
  } else if (e.key.toLowerCase() === 'f') {
    el.btnFpsBadge.classList.toggle('hidden');
  } else if (e.key === 'Enter' && !el.btnPlayCards.disabled) {
    submitPlayCards();
  } else if ((e.key === ' ' || e.key.toLowerCase() === 'd') && !el.btnChallenge.disabled) {
    e.preventDefault();
    submitChallenge();
  }
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Render Lobby State
function renderLobby(state) {
  el.lobbyOverlay.classList.remove('hidden');
  el.entryPanel.classList.add('hidden');
  el.roomPanel.classList.remove('hidden');
  el.gameHud.classList.add('hidden');
  el.matchOverOverlay.classList.add('hidden');

  if (el.lobbyRoomCode.textContent !== state.code) {
    el.lobbyRoomCode.textContent = state.code;
    setQrMode(qrMode);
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
  const focused = document.activeElement?.dataset.character;
  el.characterGrid.replaceChildren();
  for (const ch of CHARACTERS) {
    const owner = state.players.find((p) => p.characterId === ch.id);
    const isMine = owner?.id === state.yourId;
    const isTakenByHuman = Boolean(owner && !isMine && !owner.isBot);

    const card = document.createElement('button');
    card.type = 'button';
    card.dataset.character = ch.id;
    card.setAttribute('aria-pressed', String(isMine));
    card.disabled = isTakenByHuman;
    card.className = `char-card ${isMine ? 'selected' : ''} ${isTakenByHuman ? 'taken' : ''}`;
    const swatch = element('span', 'char-swatch', CHAR_ICONS[ch.id] || '🎭');
    swatch.style.background = `#${ch.furColor.toString(16).padStart(6, '0')}`;
    const description = isMine ? '✓ Scelto da te' : owner
      ? (owner.isBot ? `🤖 ${owner.name}` : `Preso da ${owner.name}`) : 'Disponibile';
    card.append(swatch, element('span', 'char-name', ch.name), element('span', 'char-species', ch.species),
      element('span', 'char-owner', description));
    if (!isTakenByHuman && !isMine) {
      card.addEventListener('click', () => {
        socket.emit('room:selectCharacter', { characterId: ch.id }, (res) => {
          if (!res?.ok) showError(el.lobbyError, res?.error || 'Personaggio non disponibile.');
        });
      });
    }
    el.characterGrid.appendChild(card);
    if (focused === ch.id) card.focus({ preventScroll: true });
  }

  // Seated players list
  el.lobbyPlayers.replaceChildren();
  for (const p of state.players) {
    const ch = CHARACTERS.find((c) => c.id === p.characterId);
    const div = document.createElement('div');
    div.className = 'lobby-player-item';
    const name = element('span', '', `${CHAR_ICONS[p.characterId] || ''} `);
    name.append(element('strong', '', p.name), element('span', 'muted', ` (${ch?.name || ''})`));
    const role = p.id === state.hostId ? 'HOST' : p.isBot ? 'BOT IA' : 'Pronto';
    div.append(name, element('span', role === 'Pronto' ? 'muted' : 'badge-host', role));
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
  const focused = document.querySelector('.hand-card-btn:focus-visible')?.dataset.card;
  el.hudHandTray.replaceChildren();
  if (!currentState || currentState.phase === GAME_PHASES.LOBBY) return;
  const hand = currentState.yourHand || [];
  const canPick =
    currentState.phase === GAME_PHASES.PLAYING &&
    currentState.currentTurnId === currentState.yourId &&
    !currentState.mustChallenge;

  const symbols = { ACE: 'A ♠', KING: 'K ♚', QUEEN: 'Q ♛', JOKER: '★', DEVIL: 'Ψ' };

  for (const card of hand) {
    const btn = document.createElement('button');
    const isSelected = selectedCardIds.includes(card.id);
    const isMatch = card.type === currentState.tableCard || card.type === 'JOKER';
    const typeClass = card.type === 'JOKER' ? 'card-joker' : card.type === 'DEVIL' ? 'card-devil' : '';
    btn.className = `hand-card-btn ${typeClass} ${isSelected ? 'selected' : ''} ${isMatch ? 'is-match' : ''}`;
    btn.disabled = !canPick;
    btn.dataset.card = card.id;
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.append(element('span', 'hand-card-symbol', symbols[card.type] || card.type),
      element('span', 'hand-card-label', CARD_LABELS[card.type]?.singular || card.type));
    btn.addEventListener('click', () => {
      if (!canPick) return;
      pubScene.toggleCardSelectionById(card.id);
    });
    el.hudHandTray.appendChild(btn);
    if (focused === card.id) btn.focus({ preventScroll: true });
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
  const mustCall = isMyTurn && currentState.mustChallenge;

  const canPlay = isMyTurn && !mustCall && selectedCardIds.length >= 1 && selectedCardIds.length <= 3;

  el.btnPlayCards.disabled = !canPlay;
  el.btnPlayCards.textContent = `GIOCA CARTE (${selectedCardIds.length})`;
  el.btnChallenge.disabled = !canCall;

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
    el.actionHint.textContent = '⚠️ Tutti gli altri hanno finito le carte: premi DUBITO!';
  } else if (isMyTurn) {
    el.actionHint.textContent = selectedCardIds.length > 0
      ? 'Premi GIOCA CARTE per confermare.'
      : canCall ? 'Scegli da 1 a 3 carte oppure premi DUBITO!' : 'Scegli da 1 a 3 carte per iniziare.';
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
  el.hudRoster.replaceChildren();
  for (const p of state.players) {
    const div = document.createElement('div');
    div.className = `roster-item ${p.id === state.currentTurnId && state.phase === GAME_PHASES.PLAYING ? 'turn' : ''} ${!p.alive ? 'dead' : ''}`;
    const top = element('div', 'roster-top');
    top.append(element('span', '', `${CHAR_ICONS[p.characterId] || ''} ${p.name}${p.id === state.yourId ? ' (Tu)' : ''}`),
      element('span', '', p.alive ? `🔫 ${p.chambersFired}/6` : '💀'));
    const sub = element('div', 'roster-sub');
    sub.append(element('span', '', p.alive ? `🃏 ${p.cardCount} carte` : 'Eliminato'),
      element('span', '', p.muted ? '🔇' : '🎙️'));
    div.append(top, sub);
    el.hudRoster.appendChild(div);
  }

  // Match over screen
  if (isMatchOver) {
    const winner = state.players.find((p) => p.id === state.winnerId);
    const isHost = state.hostId === state.yourId;
    el.winnerTitle.textContent = winner ? `🏆 ${winner.name.toUpperCase()} VINCE!` : 'PARTITA TERMINATA';
    el.winnerSubtitle.textContent = winner?.id === state.yourId
      ? 'Sei l’ultimo sopravvissuto al tavolo!'
      : `${winner?.name || 'Un giocatore'} ha dominato il tavolo.`;
    el.btnRematch.classList.toggle('hidden', !isHost || state.players.length < 2);
    el.btnBackLobby.classList.toggle('hidden', !isHost);
    el.matchOverWait.classList.toggle('hidden', isHost);
  }

  updateActionButtons();
}

const roundTimers = new Set();

function afterDelay(callback, ms) {
  const timer = setTimeout(() => {
    roundTimers.delete(timer);
    callback();
  }, ms);
  roundTimers.add(timer);
}

function clearRoundUi() {
  for (const timer of roundTimers) clearTimeout(timer);
  roundTimers.clear();
  clearTimeout(bannerTimer);
  el.centerBanner.classList.add('hidden');
  el.screenFlash.className = '';
  el.vignette.classList.remove('tension');
  selectedCardIds = [];
  pubScene.setCanSelectCards(false);
}

function setEntryStatus(message, ready = false) {
  el.connectionStatus.textContent = message;
  el.connectionStatus.classList.toggle('hidden', !message);
  for (const button of [el.btnCreateRoom, el.btnJoinRoom, el.btnInviteQuickJoin, el.btnPlaySolo]) {
    button.disabled = !ready;
  }
}

// A socket owns its seat. Reconnecting with a new ID must never replay a stale turn.
let lostRoom = '';
socket.on('disconnect', () => {
  if (currentState) {
    lostRoom = currentState.code;
    el.roomCodeInput.value = lostRoom;
    leaveRoom();
  }
  setEntryStatus('Connessione interrotta. Riconnessione in corso…');
  el.btnRetry.classList.toggle('hidden', socket.active);
});
socket.on('connect_error', () => {
  setEntryStatus('Server non raggiungibile. Nuovo tentativo in corso…');
  el.btnRetry.classList.remove('hidden');
});
socket.on('connect', () => {
  voice.setMyId(socket.id);
  el.btnRetry.classList.add('hidden');
  setEntryStatus(lostRoom
    ? `Connessione ripristinata. Hai lasciato il tavolo ${lostRoom}. Puoi rientrare quando è in lobby.`
    : '', true);
  lostRoom = '';
});
el.btnRetry.addEventListener('click', () => window.location.reload());

socket.on('room:state', (state) => {
  if (!socket.connected || state.yourId !== socket.id) return;
  if (!currentState) setEntryStatus('', true);
  if (state.phase !== currentState?.phase && [GAME_PHASES.LOBBY, GAME_PHASES.MATCH_OVER, GAME_PHASES.DEALING].includes(state.phase)) {
    clearRoundUi();
    if (state.phase !== GAME_PHASES.DEALING) setChatOpen(false);
  }
  currentState = state;
  voice.setMyId(state.yourId);
  if (state.phase === GAME_PHASES.LOBBY) {
    renderLobby(state);
  } else {
    renderInGame(state);
  }
});

socket.on('game:roundStart', ({ roundNumber, tableCard, devilMode }) => {
  pubScene.resetRoundEffects();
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

socket.on('game:challenged', ({ challengerId, accusedId, cards, outcome }) => {
  sound.playChallenge();
  pubScene.triggerPlayerAccuse(challengerId);
  const challenger = currentState?.players.find((p) => p.id === challengerId);
  const accused = currentState?.players.find((p) => p.id === accusedId);

  showCenterBanner(
    `${challenger?.name?.toUpperCase() || 'QUALCUNO'} GRIDA «DUBITO!»`,
    `Si scoprono le carte di ${accused?.name || ''}…`,
    true,
    1800
  );

  pubScene.animateRevealCards(cards, () => {
    sound.playCardFlip();
  });

  const verdictDelay = 850 + cards.length * 450;
  afterDelay(() => {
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
  afterDelay(() => sound.playHeartbeat(), 850);
  afterDelay(() => sound.playHeartbeat(), 1450);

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
    if (labelPool.size) {
      el.seatLabels.replaceChildren();
      labelPool.clear();
    }
    return;
  }

  const projected = pubScene.getProjectedSeatPositions(currentState.players, currentState.yourId);
  const seen = new Set();

  for (const item of projected) {
    const { player, x, y, visible } = item;
    seen.add(player.id);
    let label = labelPool.get(player.id);
    if (!label) {
      const node = element('div', 'seat-label');
      const name = element('div', 'seat-label-name');
      name.append(element('span', 'speaking-dot'), element('span', '', player.name));
      const meta = element('div', 'seat-label-meta');
      const cards = element('span', '');
      const chambers = element('span', '');
      meta.append(cards, chambers);
      node.append(name, meta);
      el.seatLabels.appendChild(node);
      label = { node, cards, chambers };
      labelPool.set(player.id, label);
    }

    const { node, cards, chambers } = label;
    // Player objects change on room snapshots. Project only the position each frame.
    if (label.player !== player) {
      label.player = player;
      cards.textContent = player.alive ? `🃏 ${player.cardCount}` : '💀 Morto';
      chambers.textContent = `🔫 ${player.chambersFired}/6`;
      node.classList.toggle('is-turn', currentState.phase === GAME_PHASES.PLAYING && currentState.currentTurnId === player.id);
      node.classList.toggle('is-dead', !player.alive);
    }
    const speakLvl = voice.getSpeakingLevel(player.id);
    pubScene.setPlayerSpeakingLevel(player.id, speakLvl);
    node.classList.toggle('is-speaking', speakLvl > 0.12);
    node.hidden = !visible;
    if (visible) node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
  }

  for (const [id, label] of labelPool) {
    if (!seen.has(id)) {
      label.node.remove();
      labelPool.delete(id);
    }
  }
}

async function startClient() {
  try {
    const { PubScene, QUALITY_PRESETS } = await import('./pubScene.js');
    qualityPresets = QUALITY_PRESETS;
    pubScene = new PubScene(el.canvas, sceneCallbacks);
    qualityIdx = QUALITY_ORDER.indexOf(pubScene.qualityKey);
    el.btnQualityToggle.textContent = `✨ ${qualityPresets[pubScene.qualityKey].label}`;
    pubScene.animate((camera, forward) => {
      voice.updateListenerFromCamera(camera, forward);
      syncSeatLabels();
    });
  } catch (error) {
    console.error('Avvio della scena 3D fallito', error);
    setEntryStatus('Impossibile caricare il tavolo 3D. Verifica la connessione e il supporto WebGL 2. Attiva l’accelerazione grafica nel browser e riprova.');
    el.btnRetry.classList.remove('hidden');
    return;
  }
  setEntryStatus('Connessione al tavolo…');
  socket.connect();
}

startClient();
