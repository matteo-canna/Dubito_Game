import '@fontsource/limelight/latin-400.css';
import '@fontsource/limelight/latin-ext-400.css';
import '@fontsource-variable/jost/wght.css';
import '../style.css';
import {
  APP_VERSION, BOT_LEVELS, CHARACTERS, EMOTES, GAME_MODES, GAME_PHASES, MAX_PLAYERS, RULE_LIMITS, TABLE_LAYOUTS, TWISTS, VENUES, getSeatPositions
} from '../../shared/constants.js';
import { Net } from './net.js';
import { SoundEngine } from './soundEngine.js';
import { SpatialVoiceChat } from './voiceChat.js';
import { LightScene } from './lightScene.js';
import { TurnAlert } from './turnAlert.js';
import { applyMatch, loadProfile, resetProfile, saveProfile } from './profile.js';
import { h, isPhone, setText, show } from './dom.js';
import { getLang, setLang, t, tServer } from './i18n.js';
import { QUALITIES, isModalOpen, loadServerInfo, openProfile, openTableChoice, watchTunnel } from './panels.js';
import { renderTitle } from './titleView.js';
import { renderLobby } from './lobbyView.js';
import { EMOTE_TEXT, Hud, TABLE_NAME, cardPlural, cardsText, cupText, diceText } from './hudView.js';
import { Replay } from './replay.js';
import { Tutorial } from './tutorial.js';

const DEFAULT_SETTINGS = { quality: 'balanced', showFps: false, sensitivity: 1, sfxEnabled: true, sfxVolume: 85, musicEnabled: true, musicVolume: 70, voiceVolume: 100, turnAlert: true, scene3d: null };
const DEFAULT_RULES = { turnSeconds: 0, chambers: RULE_LIMITS.chambers.def, vials: RULE_LIMITS.vials.def, jokers: RULE_LIMITS.jokers.def, botLevel: 'NORMAL', teams: false, twists: false, blitz: false, venue: 'PUB' };
const DEFAULT_PREFS = { name: '', character: 'scubby', mode: GAME_MODES.DECK, seats: 4, layout: TABLE_LAYOUTS.SINGLE, devil: false, hostPlays: true, rules: DEFAULT_RULES };

const read = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* memoria bloccata: si gioca lo stesso */ }
};
const readText = (key) => {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
};

function loadPrefs() {
  const raw = read('dubito_prefs');
  const p = { ...DEFAULT_PREFS, name: readText('liarsbar_name'), character: readText('liarsbar_char') || 'scubby', ...raw, rules: { ...DEFAULT_RULES, ...raw.rules } };
  if (!CHARACTERS.some((c) => c.id === p.character)) p.character = 'scubby';
  if (!Object.hasOwn(BOT_LEVELS, String(p.rules.botLevel))) p.rules.botLevel = 'NORMAL';
  if (!Object.hasOwn(GAME_MODES, String(p.mode))) p.mode = GAME_MODES.DECK;
  if (!Object.hasOwn(VENUES, String(p.rules.venue))) p.rules.venue = 'PUB';
  if (![2, 3, 4, 6, 8, 10, 12].includes(p.seats)) p.seats = 4;
  p.name = String(p.name).slice(0, 18);
  return p;
}

const $ = (id) => document.getElementById(id);
const sheetRoot = $('sheet-root');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

class App {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS, ...read('dubito_settings_v1') };
    this.prefs = loadPrefs();
    this.profile = loadProfile();
    this.state = null;
    this.titlePage = 'home';
    this.lobbyTab = 'table';
    this.rulesOpen = false;
    this.update = null;
    this.tutorial = null;
    this.spotOns = 0;
    this.lastCounted = readText('dubito_last_match');
    this.freshAchievements = [];
    this.timers = new Set();
    this.lastTable = 0;

    const room = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    this.invite = room.length >= 2 ? room : '';

    this.sound = new SoundEngine();
    this.net = new Net({
      onStatus: (status) => this.onNetStatus(status),
      onLost: () => { this.toTitle(); this.toast(t('Il tavolo non esiste più: il server è ripartito o sei rimasto fuori troppo a lungo.')); }
    });
    this.voice = new SpatialVoiceChat(this.net, this.sound);
    this.turnAlert = new TurnAlert(this);
    this.sceneEvents = {
      onSelectionChange: (ids) => { this.hud.selected = ids; this.sound.playCardSelect(); this.hud.refreshActions(); },
      onReveal: (what) => this.hud.showTray(what),
      onLookChange: (yaw, pitch) => {
        if (this.state?.phase !== GAME_PHASES.LOBBY && this.state && !this.net.isLocal && !this.state.isSpectatingOtherTable) this.net.emit('player:look', { yaw, pitch });
      },
      onFpsUpdate: (fps) => setText(this.hud.fps, `${fps} fps`)
    };
    this.scene = new LightScene(this.sceneEvents);
    this.replay = new Replay(this);
    document.body.dataset.scene = 'light';
    this.hud = new Hud(this);
    document.body.append(this.hud.root);
    this.bindSocket();
    watchTunnel(this);
    this.applySettings(this.settings, false);
    this.applyCosmetics();
    this.setLanguageOnPage();
    window.addEventListener('keydown', (e) => {
      if (!this.hud.root.hidden) this.hud.onKey(e);
      else if (e.key === 'Escape' && !isModalOpen() && !this.state && this.titlePage !== 'home') this.goTitle('home');
    });
    window.addEventListener('resize', () => this.frameScene());
    // il blocco dello schermo acceso si perde quando la pagina va in secondo piano
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.awake) { this.awake = false; this.keepAwake(true); } });
    // L'audio può partire solo dopo un gesto della persona.
    window.addEventListener('pointerdown', () => this.sound.startAmbience(), { once: true });
    this.scene.animate(() => this.hud.frame());
    this.start();
  }

  /* ---------- Avvio ---------- */

  boot(k) {
    const bar = $('boot-fill');
    if (bar) bar.style.transform = `scaleX(${Math.min(1, k).toFixed(3)})`;
  }

  async start() {
    this.render();
    if (this.net.hasServer) loadServerInfo(this);
    await Promise.race([Promise.all([this.loading3d, document.fonts.ready]), wait(20000)]);
    this.booted = true;
    this.boot(1);
    $('boot').classList.add('is-gone');
    setTimeout(() => $('boot').remove(), 700);
    this.checkUpdate();
    if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then(() => navigator.serviceWorker.ready).then((reg) => {
        const files = [...new Set(performance.getEntriesByType('resource').map((r) => r.name))];
        reg.active?.postMessage({ keep: files.filter((f) => f.startsWith(location.origin)) });
      }).catch(() => { /* senza service worker si gioca lo stesso, solo con la rete */ });
    }
  }

  /**
   * Il locale in 3D pesa: sul telefono non si carica finché non si sa se serve. Chi entra dal codice QR
   * aspetta di sapere se c'è già uno schermo che mostra il tavolo a tutti.
   */
  needs3d() {
    if (!isPhone()) return true;
    if (this.settings.scene3d !== null) return this.settings.scene3d;
    if (this.state) return !this.state.spectators.some((s) => s.screen);
    return !this.invite && !this.net.token;
  }

  load3d() {
    this.loading3d ||= (async () => {
      try {
        const { PubScene } = await import('./pubScene.js');
        const events = { ...this.sceneEvents, onAssetProgress: (done, total) => this.boot(done / Math.max(1, total)) };
        let scene;
        const ready = new Promise((resolve) => { scene = new PubScene($('scene-canvas'), { ...events, onAssetsReady: resolve }); });
        // a partita iniziata si cambia vista solo quando il locale è pronto
        if (this.booted) await ready;
        this.scene.stop();
        this.scene = scene;
        document.body.dataset.scene = '3d';
        this.hud.showTray(null);
        this.applySettings(this.settings, false);
        this.applyCosmetics();
        this.render();
        scene.animate((camera, forward) => {
          this.voice.updateListenerFromCamera(camera, forward);
          this.hud.frame();
        });
        await ready;
      } catch (err) {
        console.error('[3D]', err); // senza grafica 3D si gioca lo stesso, con la vista leggera
      }
    })();
  }

  setScene3d(on) {
    this.applySettings({ ...this.settings, scene3d: on });
    if (on) this.render();
    else if (this.state && this.net.isLocal) this.toast(t('La vista leggera parte dalla prossima volta che apri il gioco.'));
    else location.reload(); // il posto al tavolo resta e la memoria del 3D si libera davvero
  }

  async checkUpdate() {
    const desktop = window.dubitoDesktop;
    if (desktop?.isDesktop) {
      const res = await desktop.checkForUpdates().catch(() => null);
      if (!res?.updateAvailable) return;
      // si scarica mentre si gioca: se nessuno preme l'avviso, entra in funzione alla prossima apertura
      const { ready } = await desktop.prepareUpdate();
      const text = ready ? 'La versione {v} è pronta: riavvia adesso' : 'È uscita la versione {v}: aggiorna adesso';
      this.offerUpdate(res.latestDisplay, async () => {
        if (!ready) this.toast(t('Scarico l’aggiornamento: l’app si riavvia da sola.'));
        const done = await desktop.performAutoUpdate();
        if (!done?.restarting) this.toast(t(done?.openedBrowser ? 'Non riesco ad aggiornarmi da sola: scarica la nuova versione dalla pagina che si è aperta.' : 'Aggiornamento non riuscito. Riprova più tardi.'));
      }, text);
      return;
    }
    try {
      const remote = await (await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })).json();
      if (isNewer(remote.version, APP_VERSION)) this.offerUpdate(remote.displayVersion || remote.version, () => location.reload());
    } catch { /* senza rete resta la versione che c'è */ }
  }

  offerUpdate(version, run, text = 'È uscita la versione {v}: aggiorna adesso') {
    this.update = { text: t(text, { v: version }), run };
    if (!this.state) this.render();
  }

  applyUpdate() { this.update?.run(); }

  /* ---------- Preferenze ---------- */

  savePrefs(patch) {
    Object.assign(this.prefs, patch);
    write('dubito_prefs', this.prefs);
  }

  applySettings(next, persist = true) {
    const s = this.settings = { ...DEFAULT_SETTINGS, ...next };
    if (!Object.hasOwn(QUALITIES, String(s.quality))) s.quality = 'balanced';
    if (typeof s.scene3d !== 'boolean') s.scene3d = null;
    this.scene.setQuality(s.quality);
    this.scene.setLookSensitivity(s.sensitivity);
    this.sound.setEnabled(s.sfxEnabled);
    this.sound.setSfxVolume(s.sfxVolume / 100);
    this.sound.setMusicEnabled(s.musicEnabled);
    this.sound.setMusicVolume(s.musicVolume / 100);
    this.voice.setVolume(s.voiceVolume / 100);
    if (!s.turnAlert) this.turnAlert.set(false);
    this.hud.setMusic(s.musicEnabled);
    show(this.hud.fps, s.showFps);
    if (persist) write('dubito_settings_v1', s);
  }

  toggleMusic() {
    this.sound.startAmbience();
    this.applySettings({ ...this.settings, musicEnabled: !this.settings.musicEnabled });
  }

  setLanguageOnPage() { document.documentElement.lang = getLang(); }

  changeLanguage(lang) {
    setLang(lang);
    this.setLanguageOnPage();
    const { selected, bid } = this.hud;
    this.hud.root.remove();
    this.hud = new Hud(this);
    Object.assign(this.hud, { selected, bid });
    document.body.append(this.hud.root);
    this.applySettings(this.settings, false);
    this.updateMic();
    this.render();
  }

  applyCosmetics() { this.scene.setCosmetics({ felt: this.profile.felt, back: this.profile.back }); }
  setCosmetic(kind, id) {
    this.profile[kind] = id;
    saveProfile(this.profile);
    this.applyCosmetics();
  }
  resetProfile() {
    this.profile = resetProfile();
    this.applyCosmetics();
    openProfile(this);
  }

  /* ---------- Schermate ---------- */

  render() {
    if (this.needs3d()) this.load3d();
    const inMatch = this.state && this.state.phase !== GAME_PHASES.LOBBY;
    document.body.dataset.view = inMatch ? 'match' : this.state ? 'lobby' : 'title';
    if (inMatch) {
      sheetRoot.replaceChildren();
      this.hud.update(this.state);
    } else {
      this.hud.root.hidden = true;
      this.swapSheet(this.state ? renderLobby(this) : renderTitle(this));
    }
    this.syncScene();
    this.frameScene();
    this.keepAwake(Boolean(this.state) && !this.net.isLocal);
  }

  /** Durante una partita con altri lo schermo non si spegne: chi guarda o aspetta non tocca nulla per minuti. */
  async keepAwake(on) {
    if (on === Boolean(this.awake)) return;
    this.awake = on;
    if (on) {
      const lock = await navigator.wakeLock?.request('screen').catch(() => null);
      if (this.awake) this.wakeLock = lock;
      else lock?.release();
    } else {
      this.wakeLock?.release();
      this.wakeLock = null;
    }
  }

  /** Cambia pannello senza perdere scorrimento e fuoco da tastiera quando la pagina è la stessa. */
  swapSheet(next) {
    const key = this.state ? `lobby:${this.lobbyTab}` : this.titlePage;
    const old = sheetRoot.firstElementChild;
    const same = key === this.sheetKey && old;
    const focusables = (root) => [...root.querySelectorAll('button, input, summary, a')];
    const at = same ? focusables(old).indexOf(document.activeElement) : -1;
    const scrolls = same ? [old, ...old.querySelectorAll('.sheet-scroll')].map((n) => n.scrollTop) : [];
    this.sheetKey = key;
    if (!same) next.classList.add('is-entering');
    sheetRoot.replaceChildren(next);
    [next, ...next.querySelectorAll('.sheet-scroll')].forEach((n, i) => { n.scrollTop = scrolls[i] || 0; });
    if (at >= 0) focusables(next)[at]?.focus({ preventScroll: true });
  }

  goTitle(page) {
    this.titlePage = page;
    this.sound.playCardSelect();
    this.render();
  }

  toTitle() {
    clearTimeout(this.verdictTimer);
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.replay.stop();
    this.replay.moments.clear();
    this.tutorial?.stop();
    this.tutorial = null;
    this.voice.disconnectAll();
    this.updateMic();
    this.state = null;
    this.turnAlert.set(false);
    this.wasMine = false;
    this.spotOns = 0;
    this.lastTable = 0;
    this.titlePage = 'home';
    this.lobbyTab = 'table';
    this.hud.reset();
    this.scene.setFastMode(false);
    this.scene.setTensionMode(false);
    this.sound.setMusicMood('calm');
    $('vignette').className = '';
    this.render();
  }

  leave() {
    this.net.leave();
    this.toTitle();
  }

  /** Sposta l'inquadratura nella parte di schermo lasciata libera dai pannelli. */
  frameScene() {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    // dove le carte sono pulsanti (telefoni), quelle in 3D coprirebbero solo il tavolo
    this.scene.handGroup.visible = window.matchMedia('(min-width: 900px) and (min-height: 501px)').matches;
    const sheet = sheetRoot.firstElementChild?.getBoundingClientRect();
    if (sheet) {
      if (sheet.width < w * 0.75) this.scene.setViewShift(sheet.right / 2 / w, 0);
      else this.scene.setViewShift(0, -Math.max(0, hgt - sheet.top) / 2 / hgt);
    } else {
      this.scene.setViewShift(0, w < 760 ? -0.09 : -0.02);
    }
  }

  syncScene() {
    const { scene, state } = this;
    if (this.replay.playing) return;
    scene.setVenue((state || this.prefs).rules.venue);
    scene.setCloseup(!state);
    if (!state) {
      // Schermata iniziale: il personaggio scelto siede di fronte, col bancone alle spalle.
      const rest = CHARACTERS.filter((c) => c.id !== this.prefs.character);
      const cast = [[rest[(this.titleSeed ??= Math.floor(Math.random() * rest.length))], 1], [rest[(this.titleSeed + 2) % rest.length], 3]];
      const players = [{ id: 'eroe', characterId: this.prefs.character, seatIndex: 2 }, ...cast.map(([c, seatIndex], i) => ({ id: `ospite${i}`, characterId: c.id, seatIndex }))];
      scene.setMode('LOBBY', 0, this.prefs.character, this.prefs.mode, 4, 0);
      scene.syncPlayers(players.map((p) => ({ name: '', variantIndex: 0, alive: true, cardCount: 0, poisonDrunk: 0, ...p })), null, 4);
      return;
    }
    scene.setVialCount(state.rules.vials);
    scene.chamberCount = state.rules.chambers;
    if (state.phase === GAME_PHASES.LOBBY) {
      const me = state.allPlayers.find((p) => p.id === state.yourId);
      const multi = state.tableLayout === TABLE_LAYOUTS.MULTI && state.tablesSummary.length > 1;
      const list = multi ? state.tablesSummary[me?.tableIndex ?? 0].players : state.allPlayers;
      const slots = multi ? 4 : Math.max(4, list.length);
      const mySeat = me?.seatIndex ?? 0;
      scene.setMode('LOBBY', 0, me?.characterId, state.gameMode, slots, me?.variantIndex || 0);
      // chi guarda lo schermo siede di fronte alla camera
      scene.syncPlayers(list.map((p) => ({ ...p, seatIndex: (p.seatIndex - mySeat + Math.floor(slots / 2) + slots) % slots })), state.yourId, slots);
      return;
    }
    const watching = state.isSpectatingOtherTable;
    if (state.viewingTableIndex !== this.lastTable) {
      this.lastTable = state.viewingTableIndex;
      scene.clearPile();
      scene.clearRevealedDice();
      this.hud.selected = [];
    }
    const me = state.allPlayers.find((p) => p.id === state.yourId);
    const slots = state.tableSeatCount;
    scene.setFastMode(state.speed > 1);
    scene.setMode(watching ? 'SPECTATE' : 'SEATED', me?.seatIndex || 0, me?.characterId || 'scubby', state.gameMode, slots, me?.variantIndex || 0);
    scene.syncPlayers(state.players, state.yourId, slots, state.phase === GAME_PHASES.PLAYING ? state.currentTurnId : null);
    if (state.gameMode === GAME_MODES.CUP) {
      // il bicchiere sta davanti a chi deve decidere; scoperto lo vedono tutti, coperto solo chi ha tirato
      const shown = state.cupRevealData;
      const mine = !watching && state.cup?.stage === 'DECLARE' && state.currentTurnId === state.yourId;
      const over = state.phase === GAME_PHASES.MATCH_OVER;
      scene.syncCup(over ? null : shown ? shown.challengerId : state.currentTurnId, shown ? shown.dice : mine ? state.yourCup : null, Boolean(shown) || (mine && this.hud.peeking));
    }
    if (watching || state.gameMode === GAME_MODES.CUP) scene.clearHand();
    else if (state.gameMode === GAME_MODES.DICE) {
      scene.syncMyDice(state.yourDice, state.diceRevealData?.face ?? null);
      scene.setPeekingDice(this.hud.peeking);
    } else scene.syncHand(state.yourHand, me.seatIndex);
    const tense = [GAME_PHASES.ROULETTE, GAME_PHASES.POISON, GAME_PHASES.REVEALING].includes(state.phase) && state.speed === 1;
    scene.setTensionMode(tense);
    // la musica si fa cupa quando si rischia e per tutto il duello finale
    const duel = state.players.length > 2 && state.players.filter((p) => p.alive).length <= 2;
    this.sound.setMusicMood(tense || (duel && state.phase !== GAME_PHASES.MATCH_OVER) ? 'tense' : 'calm');
    $('vignette').classList.toggle('is-tense', tense);
    const seats = getSeatPositions(slots);
    for (const p of state.players) {
      const seat = seats[p.seatIndex] || seats[0];
      this.voice.setPlayerSeatPosition(p.id, seat.x, 1.4, seat.z);
    }
  }

  /* ---------- Entrare a un tavolo ---------- */

  playerName() { return this.prefs.name || t('Ospite'); }

  async enter(event, payload) {
    if (this.entering) return null;
    this.entering = true;
    document.body.classList.add('is-busy');
    this.sound.startAmbience();
    this.voice.disconnectAll();
    const res = await this.net.enter(event, { playerName: this.playerName(), characterId: this.prefs.character, ...payload });
    this.entering = false;
    document.body.classList.remove('is-busy');
    if (!res.ok) this.toast(tServer(res.error), res.canSpectate ? { label: t('Guarda la partita'), run: () => this.join(payload.roomCode, true) } : null);
    else if (this.invite) {
      this.invite = '';
      const url = new URL(location.href);
      url.searchParams.delete('room');
      history.replaceState(null, '', url);
    }
    return res;
  }

  /** Riprende il posto lasciato quando è caduta la linea: il codice nuovo non sa chi eravamo. */
  reclaim({ id, name, characterId }) {
    this.savePrefs({ name: this.prefs.name || name, character: characterId || this.prefs.character });
    return this.enter('room:reclaim', { roomCode: this.invite, playerId: id });
  }

  playSolo() {
    const { mode, seats, layout, devil, rules } = this.prefs;
    if (!this.net.online) this.net.goLocal();
    return this.enter('room:createSolo', { gameMode: mode, maxPlayers: seats, tableLayout: seats > 4 ? layout : TABLE_LAYOUTS.SINGLE, devilMode: devil && mode === GAME_MODES.DECK, rules });
  }

  startTutorial(gameMode = GAME_MODES.DECK) {
    if (this.state) this.leave();
    this.net.goLocal();
    this.tutorial = new Tutorial(this);
    return this.enter('room:createSolo', { gameMode, maxPlayers: 3, devilMode: false, rules: { ...DEFAULT_RULES, botLevel: 'EASY', venue: this.prefs.rules.venue } });
  }

  finishTutorial() {
    this.profile.tutorialDone = true;
    saveProfile(this.profile);
  }

  /** Posti per tutti: come sedersi si decide alla partenza, quando si sa in quanti si è. */
  async createRoom() {
    this.lobbyTab = 'invite';
    const res = await this.enter('room:create', { gameMode: this.prefs.mode, maxPlayers: MAX_PLAYERS, hostPlays: this.prefs.hostPlays, devilMode: false, rules: { botLevel: this.prefs.rules.botLevel, venue: this.prefs.rules.venue } });
    if (!res?.ok) this.lobbyTab = 'table';
  }

  /** Dà le carte. Da 5 persone in su chiede prima se stare a un tavolo unico o dividersi. */
  deal(event = 'room:start') {
    const { state } = this;
    const again = event === 'room:rematch';
    const late = again ? state.spectators.filter((s) => !s.screen).length : 0;
    const people = Math.min(state.maxPlayers, state.allPlayers.length + late);
    const send = async (tableLayout) => {
      this.sound.startAmbience();
      const res = await this.net.ask(event, tableLayout ? { tableLayout } : {});
      if (!res.ok) this.toast(tServer(res.error));
    };
    // alla rivincita si richiede solo se chi aspettava fa superare i 4 posti
    const already = again && (state.isFinal || state.allPlayers.length > 4);
    if (this.net.isLocal || people <= 4 || already) send();
    else openTableChoice(people, send);
  }

  quickMatch() { return this.enter('room:quickMatch', { gameMode: this.prefs.mode, maxPlayers: 4 }); }
  join(code, spectate = false) {
    if (code.length < 2) {
      this.toast(t('Scrivi il codice di 4 caratteri che ti ha dato chi ha aperto il tavolo.'));
      return null;
    }
    return this.enter('room:join', { roomCode: code, spectate });
  }

  /* ---------- Microfono ---------- */

  async toggleMic() {
    const res = await this.voice.toggleMute();
    if (!res.ok) this.toast(t(res.error));
    this.syncVoicePeople();
    this.updateMic();
    if (this.state?.phase === GAME_PHASES.LOBBY) this.render();
  }

  updateMic() { this.hud.setMic(this.voice.enabled && !this.voice.muted); }

  syncVoicePeople() {
    if (!this.state || this.net.isLocal) return;
    this.voice.syncPeople([...this.state.allPlayers.filter((p) => !p.isBot), ...this.state.spectators]);
  }

  /* ---------- Avvisi ---------- */

  toast(text, action = null) {
    const box = $('toast');
    box.replaceChildren(h('span', {}, text), ...(action ? [h('button', { type: 'button', class: 'link', onClick: () => { show(box, false); action.run(); } }, action.label)] : []));
    // dentro il livello superiore, altrimenti una finestra aperta lo coprirebbe
    (document.querySelector('dialog[open]') || document.body).append(box);
    show(box, true);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { show(box, false); document.body.append(box); }, action ? 9000 : 3000 + text.length * 35);
  }

  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.toast(t('Link copiato.'));
    } catch {
      this.toast(text);
    }
  }

  onNetStatus(status) {
    const box = $('connection');
    if (status === 'online') show(box, false);
    else if (status === 'resuming') {
      setText(box, t('Connessione persa. Ti tengo il posto e riprovo…'));
      show(box, true);
    } else if (!this.state) {
      setText(box, t('Il server non risponde: per ora puoi giocare contro i bot.'));
      show(box, true);
    }
    if (status === 'online') loadServerInfo(this);
  }

  flash(kind, ms) {
    const node = $('flash');
    node.className = kind;
    setTimeout(() => { node.className = ''; }, ms);
  }

  later(ms, fn) {
    const timer = setTimeout(() => { this.timers.delete(timer); fn(); }, this.state?.speed > 1 ? ms / 5 : ms);
    this.timers.add(timer);
  }

  /* ---------- Eventi di gioco ---------- */

  person(id) { return this.state?.players.find((p) => p.id === id); }
  nameOf(id) { return this.person(id)?.name || '…'; }

  bindSocket() {
    const { net, sound } = this;
    const on = (event, fn) => net.on(event, (payload = {}) => {
      if (!this.state) return;
      this.replay.note(event, payload);
      if (typeof payload.tableIndex === 'number' && this.state.tableCount > 1 && payload.tableIndex !== this.state.viewingTableIndex) return;
      fn(payload);
    });
    const isMe = (id) => id === this.state.yourId;

    net.on('room:state', (state) => {
      const was = this.state;
      this.state = state;
      if (was && was.phase !== GAME_PHASES.LOBBY && state.phase === GAME_PHASES.LOBBY) this.hud.reset();
      this.voice.setMyId(state.yourId);
      this.syncVoicePeople();
      this.countMatch(state);
      this.replay.onState(state);
      if (was && !was.allTablesFinished && state.allTablesFinished) this.replay.auto();
      this.render();
      if (state.isFinal && !was?.isFinal) this.hud.announceFinal(state.players);
      this.tutorial?.onState(state);
      const mine = this.hud.isMyTurn(state) || state.myTableNeedsAction;
      if (this.settings.turnAlert && !net.isLocal) this.turnAlert.set(mine, t('Tocca a te'));
      else if (mine && !this.wasMine) sound.playCardSelect();
      this.wasMine = mine;
    });
    net.on('room:kicked', () => { this.net.setToken(null); this.toTitle(); this.toast(t('Chi ha aperto il tavolo ti ha allontanato.')); });
    net.on('room:replaced', () => { this.net.setToken(null); this.toTitle(); this.toast(t('Hai ripreso la partita in un’altra finestra.')); });
    net.on('chat:message', ({ playerId, name, text: raw }) => {
      if (!this.state) return;
      // le battute dei bot si traducono, le parole delle persone mai
      const text = this.state.allPlayers.find((p) => p.id === playerId)?.isBot ? tServer(raw) : raw;
      this.hud.log(text, name);
      this.hud.bubble(playerId, text);
    });
    net.on('system:notice', ({ text }) => {
      if (!this.state) return;
      this.hud.log(tServer(text));
      this.toast(tServer(text));
    });
    on('player:look', ({ playerId, yaw, pitch }) => this.scene.setRemoteLook(playerId, yaw, pitch));
    on('player:emote', ({ playerId, emote }) => {
      if (!EMOTES[emote]) return;
      sound.playEmoteSfx(emote);
      this.scene.triggerPlayerEmote(playerId, emote);
      if (emote !== 'SLAM') this.hud.bubble(playerId, t(EMOTE_TEXT[emote]), 'is-gesture');
    });

    on('game:roundStart', ({ gameMode, roundNumber, tableCard, twist }) => {
      this.scene.clearPile();
      this.scene.clearRevealedDice();
      this.scene.recenterCamera(false);
      this.scene.startRound();
      this.hud.selected = [];
      if (gameMode === GAME_MODES.DICE) {
        sound.playDiceShake();
        this.hud.setPeek(true);
        this.hud.banner(t('Giro {n}', { n: roundNumber }), t('Dadi sotto il bicchiere. L’uno vale come jolly.'));
      } else if (gameMode === GAME_MODES.CUP) {
        sound.playDiceShake();
        this.hud.setPeek(true);
        this.hud.banner(t('Giro {n}', { n: roundNumber }), t('Un bicchiere, due dadi: ogni numero deve superare il precedente.'));
      } else {
        sound.playCardDealRiffle(5);
        this.hud.banner(t(TABLE_NAME[tableCard]), t('Giro {n}: si giura solo su {cards}.', { n: roundNumber, cards: cardPlural(tableCard) }));
      }
      if (twist) {
        sound.playTwist();
        const { label, hint } = TWISTS[twist];
        this.hud.banner(t(label), t(hint), 'is-twist', 3400);
        this.hud.log(`${t(label)}. ${t(hint)}`);
      }
    });

    on('game:cardsPlayed', ({ playerId, playerName, seatIndex, count, tableCard }) => {
      sound.playCardThrow();
      this.scene.animateCardsPlayed(playerId, seatIndex, count);
      const cards = cardsText(count, tableCard);
      this.hud.bubble(playerId, `${cards}.`);
      this.hud.log(t('{name} dice: {cards}', { name: playerName, cards }));
    });

    on('game:bidPlaced', ({ playerId, playerName, quantity, face }) => {
      this.scene.react(playerId, 'bid');
      sound.playCardSelect();
      const bid = diceText(quantity, face);
      this.hud.bubble(playerId, `${bid}.`);
      this.hud.log(t('{name} punta {bid}', { name: playerName, bid }));
    });

    on('game:cupDeclared', ({ playerId, playerName, value }) => {
      this.scene.react(playerId, 'bid');
      sound.playCardThrow();
      this.hud.bubble(playerId, `${cupText(value)}!`);
      this.hud.log(t('{name} dichiara {n}', { name: playerName, n: cupText(value) }));
    });

    on('game:cupRolled', ({ playerId }) => {
      sound.playDiceShake();
      if (isMe(playerId)) this.hud.setPeek(true);
      this.scene.shakeCup(playerId);
      this.hud.bubble(playerId, t('Ci credo.'));
      this.hud.log(t('{name} ci crede e tira.', { name: this.nameOf(playerId) }));
    });

    /** Boccata d'aria: chi aveva ragione si toglie un rischio. */
    const relief = (id) => {
      if (!id) return;
      this.hud.bubble(id, t('Un rischio in meno!'), 'is-gesture');
      this.hud.log(t('{name} aveva ragione e cancella un rischio.', { name: this.nameOf(id) }));
    };

    on('game:cupReveal', (data) => {
      const { challengerId, accusedId, claim, dice, actual, outcome } = data;
      sound.playLiarCall();
      this.scene.triggerPlayerAccuse(challengerId, accusedId);
      this.scene.reactRoom('liar');
      this.hud.bubble(challengerId, t('Dubito!'), 'is-red');
      this.hud.banner(isMe(challengerId) ? t('Hai dubitato!') : t('{name} dubita!', { name: this.nameOf(challengerId) }), t('{name} aveva dichiarato {n}', { name: this.nameOf(accusedId), n: cupText(claim) }), 'is-red', 1500);
      this.scene.animateCupReveal(challengerId, dice);
      this.later(1500, () => {
        const lied = outcome === 'LIED';
        const loser = this.nameOf(lied ? accusedId : challengerId);
        sound.playCardFlip();
        this.scene.react(lied ? accusedId : challengerId, 'caught');
        this.scene.react(lied ? challengerId : accusedId, 'gloat', 0.25);
        this.hud.banner(lied ? t('Era una bugia') : t('Era la verità'), `${t('Sotto c’era {n}.', { n: cupText(actual) })} ${t('Il revolver passa a {name}.', { name: loser })}`, lied ? 'is-red' : '', 2100);
        this.hud.log(lied ? t('{name} ha mentito.', { name: this.nameOf(accusedId) }) : t('{name} diceva la verità.', { name: this.nameOf(accusedId) }));
        relief(data.relief);
      });
    });

    on('game:autoPlayed', ({ playerId, playerName, away }) => {
      const text = isMe(playerId) ? t('Tempo scaduto: il banco ha giocato per te.') : away ? t('{name} è assente: gioca il banco.', { name: playerName }) : t('Tempo scaduto per {name}: gioca il banco.', { name: playerName });
      this.hud.log(text);
      if (isMe(playerId)) this.toast(text);
    });

    on('game:liarCalled', (data) => {
      const { challengerId, accusedId, cards, outcome } = data;
      sound.playLiarCall();
      this.scene.triggerPlayerAccuse(challengerId, accusedId);
      this.scene.reactRoom('liar');
      this.hud.bubble(challengerId, t('Dubito!'), 'is-red');
      this.hud.banner(isMe(challengerId) ? t('Hai dubitato!') : t('{name} dubita!', { name: this.nameOf(challengerId) }), t('Si scoprono le carte di {name}', { name: this.nameOf(accusedId) }), 'is-red', 1800);
      this.scene.animateRevealCards(cards, () => sound.playCardFlip());
      this.later(850 + cards.length * 450, () => {
        const accused = this.nameOf(accusedId);
        const challenger = this.nameOf(challengerId);
        this.scene.react(outcome === 'LIED' ? accusedId : challengerId, 'caught');
        this.scene.react(outcome === 'LIED' ? challengerId : accusedId, 'gloat', 0.25);
        if (outcome === 'DEVIL') {
          sound.playDevilStinger();
          this.flash('is-devil', 550);
          this.hud.banner(t('Carta del Diavolo!'), t('Era una trappola di {name}: sparano tutti gli altri.', { name: accused }), 'is-red', 2400);
        } else if (outcome === 'LIED') this.hud.banner(t('Era una bugia'), t('Il revolver passa a {name}.', { name: accused }), 'is-red', 2100);
        else this.hud.banner(t('Era la verità'), t('Il revolver passa a {name}.', { name: challenger }), '', 2100);
        this.hud.log(outcome === 'TRUE' || outcome === 'TRUTH' ? t('{name} diceva la verità.', { name: accused }) : t('{name} ha mentito.', { name: accused }));
        relief(data.relief);
      });
    });

    on('game:diceReveal', (data) => {
      const { challengerId, bidderId, quantity, face, actualCount, allDice, outcome } = data;
      this.later(2000, () => relief(data.relief));
      const challenger = this.nameOf(challengerId);
      const bidder = this.nameOf(bidderId);
      const spot = outcome.startsWith('SPOT_ON');
      this.scene.triggerPlayerAccuse(challengerId, bidderId);
      this.scene.animateDiceReveal(allDice, face, this.state.yourId);
      this.hud.bubble(challengerId, spot ? t('Esatto!') : t('Dubito!'), 'is-red');
      const real = t('Puntati {bid}, ce ne sono {n}.', { bid: quantity, n: actualCount });
      if (outcome === 'SPOT_ON_HIT') {
        sound.playSpotOn();
        if (isMe(challengerId)) this.spotOns += 1;
        this.hud.banner(t('Esatto!'), `${real} ${t('Bevono tutti tranne {name}.', { name: challenger })}`, 'is-red', 3200);
      } else {
        sound.playLiarCall();
        this.scene.reactRoom('liar');
        const loser = outcome === 'LIED' ? bidder : challenger;
        this.scene.react(outcome === 'LIED' ? bidderId : challengerId, 'caught', 2.4);
        this.hud.banner(spot ? t('Non era esatto') : outcome === 'LIED' ? t('Era una bugia') : t('Era la verità'), `${real} ${t('Beve {name}.', { name: loser })}`, 'is-red', 3200);
      }
    });

    on('game:roulette', ({ targetId, targetName, seatIndex, chamberNumber, fired }) => {
      const max = this.state.rules.chambers;
      sound.playCylinderSpin();
      if (this.state.speed === 1) {
        this.later(850, () => sound.playHeartbeat());
        this.later(1450, () => sound.playHeartbeat());
      }
      this.hud.banner(isMe(targetId) ? t('Tocca a te premere') : t('{name} preme il grilletto', { name: targetName }), t('Colpo {n} di {max}', { n: chamberNumber, max }), 'is-red', 1850);
      this.scene.animateRoulette(targetId, seatIndex, fired, (shot) => {
        if (!this.state) return;
        if (shot) {
          sound.playGunshot();
          this.flash('is-shot', 380);
          this.hud.banner('BANG', isMe(targetId) ? t('Sei fuori.') : t('{name} è fuori.', { name: targetName }), 'is-red', 2400);
          this.hud.log(t('{name} è fuori.', { name: targetName }));
        } else {
          sound.playDryClick();
          this.hud.banner('Click', isMe(targetId) ? t('Salvo, per ora.') : t('{name} si salva.', { name: targetName }), '', 1800);
          this.hud.log(t('{name} si salva.', { name: targetName }));
        }
      });
    });

    on('game:poison', ({ targetId, targetName, seatIndex, poisonNumber, fatal }) => {
      const max = this.state.rules.vials;
      this.hud.banner(isMe(targetId) ? t('Tocca a te bere') : t('{name} beve', { name: targetName }), t('Fiala {n} di {max}', { n: poisonNumber, max }), 'is-green', 1800);
      this.scene.animatePoison(targetId, seatIndex, fatal, (dead) => {
        if (!this.state) return;
        sound.playPoisonDrink(dead);
        this.flash('is-poison', dead ? 550 : 320);
        const text = dead ? (isMe(targetId) ? t('Sei fuori.') : t('{name} è fuori.', { name: targetName })) : isMe(targetId) ? t('Reggi, per ora.') : t('{name} regge il colpo.', { name: targetName });
        this.hud.banner(dead ? t('Avvelenato') : t('Ancora in piedi'), text, dead ? 'is-green' : '', 2000);
        this.hud.log(dead ? t('{name} è fuori.', { name: targetName }) : t('{name} regge il colpo.', { name: targetName }));
      });
    });

    net.on('game:matchOver', ({ tableIndex, winnerId, winnerName }) => {
      if (this.state && (this.state.tableCount <= 1 || tableIndex === this.state.viewingTableIndex)) {
        this.scene.react(winnerId, 'cheers', 0.9);
        this.scene.reactRoom('win');
      }
      if (this.state?.tableCount > 1 && tableIndex !== this.state.viewingTableIndex) this.toast(t('Tavolo {n}: vince {name}.', { n: tableIndex + 1, name: winnerName }));
    });
  }

  /** Aggiorna il profilo una volta sola per partita. */
  countMatch(state) {
    if (state.phase !== GAME_PHASES.MATCH_OVER) {
      if (!state.isSpectatingOtherTable) this.freshAchievements = [];
      return;
    }
    const me = state.recap?.find((r) => r.id === state.yourId);
    const key = JSON.stringify([state.code, state.yourId, state.roundNumber, state.recap]);
    if (!me || this.tutorial || key === this.lastCounted) return;
    this.lastCounted = key;
    try { localStorage.setItem('dubito_last_match', key); } catch { /* memoria bloccata */ }
    const won = state.teamsActive ? state.winnerTeam === me.team : state.winnerId === me.id;
    this.freshAchievements = applyMatch(this.profile, { recap: state.recap, yourId: state.yourId, gameMode: state.gameMode, rules: state.rules, spotOns: this.spotOns, isFinal: state.isFinal, won });
    this.spotOns = 0;
    saveProfile(this.profile);
  }
}

function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => String(v || '').split('.').map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

const app = new App();
// Solo in sviluppo: comodo per provare le schermate dalla console.
if (import.meta.env.DEV) window.dubito = app;
