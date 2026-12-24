import { GAME_MODES, GAME_PHASES } from '../../shared/constants.js';
import { h, icon, show } from './dom.js';
import { cardsText, cupText, diceText } from './hudView.js';
import { t } from './i18n.js';

/** Secondi veri: la recita al rallentatore dura circa nove secondi. */
const CHEER = 2400;
const DOUBTS = { 'game:liarCalled': 'cards', 'game:diceReveal': 'dice', 'game:cupReveal': 'cup' };

/**
 * Il momento decisivo: si registra l'ultimo dubbio e il colpo che chiude la partita, poi la scena li
 * recita da capo, al rallentatore e con la camera addosso. Parte da solo sullo schermo che guardano tutti.
 */
export class Replay {
  constructor(app) {
    this.app = app;
    this.moments = new Map(); // tavolo → il suo ultimo dubbio
    this.busy = false; // in attesa o in corso: la classifica aspetta
    this.playing = false;
    this.timers = new Set();
    this.root = h('div', { class: 'replay', hidden: true });
    document.body.append(this.root);
  }

  /** Si annota ogni tavolo, anche quello che non si sta guardando: la partita può decidersi lì. */
  note(event, payload) {
    const { state } = this.app;
    const table = payload.tableIndex ?? state.viewingTableIndex;
    const kind = DOUBTS[event];
    if (kind) {
      this.moments.set(table, { kind, payload, challengerId: payload.challengerId, accusedId: payload.accusedId ?? payload.bidderId, gameMode: state.gameMode, match: this.matchKey(state), players: null, kill: null });
      this.sit(state);
    }
    const kill = event === 'game:roulette' && payload.fired ? 'shot' : event === 'game:poison' && payload.fatal ? 'poison' : null;
    const moment = kill && this.moments.get(table);
    if (moment) moment.kill = { kind: kill, targetId: payload.targetId, seatIndex: payload.seatIndex };
  }

  /** Chi c'era, appena si vede quel tavolo: chi è caduto nel frattempo torna seduto per la recita. */
  sit(state) {
    const m = this.moments.get(state.viewingTableIndex);
    if (!m || m.players || m.match !== this.matchKey(state)) return;
    Object.assign(m, { round: state.roundNumber, seats: state.tableSeatCount, players: state.players.map((p) => ({ ...p, alive: p.alive || p.id === m.kill?.targetId })) });
  }

  get moment() { return this.moments.get(this.app.state?.viewingTableIndex); }

  matchKey(state) { return `${state.code}:${state.isFinal}`; }

  /** C'è un finale da rivedere, e un locale in cui recitarlo. */
  get ready() {
    const { state, scene } = this.app;
    const m = this.moment;
    return Boolean(m?.kill && m.players && !this.busy && scene.startReplay && state?.allTablesFinished && m.match === this.matchKey(state) && m.round === state.roundNumber
      && state.players.every((p) => m.players.some((q) => q.id === p.id)));
  }

  after(ms, fn) {
    const timer = setTimeout(() => { this.timers.delete(timer); fn(); }, ms);
    this.timers.add(timer);
  }

  /** A fine partita, sullo schermo di tutti: prima l'esultanza, poi il replay, poi la classifica. */
  auto() {
    if (!this.app.state.isScreen || this.app.state.speed > 1 || !this.ready) return;
    this.busy = true;
    this.after(CHEER, () => this.play());
  }

  play() {
    this.busy = false;
    if (!this.ready) { this.app.render(); return; }
    this.busy = this.playing = true;
    const { app, moment: m } = this;
    const { hud, scene, sound } = app;
    const name = (id) => m.players.find((p) => p.id === id)?.name || '…';
    const caption = h('p', { 'aria-live': 'polite' });
    const say = (text) => { caption.textContent = text; };
    const skip = h('button', { type: 'button', class: 'btn btn-small', onClick: () => this.stop() }, icon('forward'), t('Salta'));
    this.root.replaceChildren(h('div', { class: 'bar' }, h('strong', {}, t('Il momento decisivo'))), h('div', { class: 'bar' }, caption, skip));
    hud.renderOver(app.state);
    hud.root.classList.add('is-replay');
    show(this.root, true);
    skip.focus({ preventScroll: true });
    sound.setMusicMood('tense');
    say(this.claim(name));
    scene.startReplay(m);
    this.after(900, () => {
      sound.playLiarCall();
      scene.triggerPlayerAccuse(m.challengerId, m.accusedId);
      say(m.payload.outcome?.startsWith('SPOT_ON') ? t('{name}: «Esatto!»', { name: name(m.challengerId) }) : t('{name}: «Dubito!»', { name: name(m.challengerId) }));
    });
    this.after(2700, () => { scene.replayReveal(m, () => sound.playCardFlip()); });
    this.after(3900, () => say(this.verdict()));
    const { kill } = m;
    this.after(5300, () => {
      say(name(kill.targetId));
      scene.replayRisk(kill, () => {
        if (!this.busy) return;
        if (kill.kind === 'shot') { sound.playGunshot(); app.flash('is-shot', 380); } else { sound.playPoisonDrink(true); app.flash('is-poison', 550); }
        this.after(500, () => say(t('{name} è fuori.', { name: name(kill.targetId) })));
        this.after(2600, () => this.stop());
      });
      if (kill.kind === 'shot') sound.playCylinderSpin();
      for (const ms of [900, 1700, 2500]) this.after(ms, () => sound.playHeartbeat());
    });
    this.after(16000, () => this.stop()); // se la scena si inceppa, la classifica arriva lo stesso
  }

  claim(name) {
    const { gameMode, payload: p, accusedId } = this.moment;
    const who = name(accusedId);
    if (gameMode === GAME_MODES.DICE) return t('{name} punta {bid}', { name: who, bid: diceText(p.quantity, p.face) });
    if (gameMode === GAME_MODES.CUP) return t('{name} dichiara {n}', { name: who, n: cupText(p.claim) });
    return t('{name} dice: {cards}', { name: who, cards: cardsText(p.cards.length, p.tableCard) });
  }

  verdict() {
    const { outcome } = this.moment.payload;
    if (outcome === 'DEVIL') return t('Carta del Diavolo!');
    if (outcome === 'SPOT_ON_HIT') return t('Era esatto');
    if (outcome === 'SPOT_ON_MISS') return t('Non era esatto');
    return outcome === 'LIED' ? t('Era una bugia') : t('Era la verità');
  }

  /** Finito, saltato o interrotto da una nuova partita. */
  stop() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    const was = this.busy;
    this.busy = this.playing = false;
    show(this.root, false);
    this.app.hud.root.classList.remove('is-replay');
    if (!was) return;
    this.app.scene.stopReplay?.();
    if (this.app.state) this.app.render();
  }

  /** Lo stato cambia mentre si guarda: se si riparte, il replay si toglie di mezzo. */
  onState(state) {
    this.sit(state);
    if (state.phase === GAME_PHASES.MATCH_OVER) return;
    if (this.busy) this.stop();
    if (state.phase === GAME_PHASES.LOBBY) this.moments.clear();
  }
}
