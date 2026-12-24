import { CARD_LABELS, CHARACTER_VARIANTS, CUP_VALUES, EMOTES, GAME_MODES, GAME_PHASES, TWISTS, cupRank, cupValue } from '../../shared/constants.js';
import { h, icon, iconButton, portrait, setText, show } from './dom.js';
import { t, tServer } from './i18n.js';
import { bracketView, eveningBoard, hasEvening } from './eveningView.js';
import { isModalOpen, miniInvite, openInvite, openPlayerCard, openSettings, confirmModal } from './panels.js';

const SYMBOL = { ACE: 'A', KING: 'K', QUEEN: 'Q', JOKER: '★', DEVIL: 'Ψ' };
export const TABLE_NAME = { ACE: 'Tavolo degli assi', KING: 'Tavolo dei re', QUEEN: 'Tavolo delle regine' };
const TAUNTS = ['Non ci credo neanche un po’.', 'Ti trema la zampa.', 'Tocca a te, coraggio.', 'Questa la paghi.', 'Bella mossa.'];
const EMOTE_ICON = { SLAM: 'fist', POINT: 'point', LAUGH: 'laugh', SWEAT: 'sweat' };
export const EMOTE_TEXT = { SLAM: 'Sbatte il pugno', POINT: 'Sospetta', LAUGH: 'Ride', SWEAT: 'Suda freddo' };
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

const variantColor = (p) => CHARACTER_VARIANTS[(p.variantIndex || 0) % CHARACTER_VARIANTS.length].badgeColor;

/** «2 re», «1 asso»… nella lingua scelta. */
const CARD_COUNTS = { ACE: ['1 asso', '{n} assi'], KING: ['1 re', '{n} re'], QUEEN: ['1 regina', '{n} regine'] };
const CARD_PLURALS = { ACE: 'assi', KING: 're', QUEEN: 'regine' };

/** «1 asso», «3 regine»: quello che si dichiara posando le carte. */
export const cardsText = (n, type) => t(CARD_COUNTS[type][n === 1 ? 0 : 1], { n });
export const cardPlural = (type) => t(CARD_PLURALS[type]);

/** «3 dadi da 5», «1 dado da 2», «2 jolly». */
export function diceText(n, face) {
  if (face === 1) return t('{n} jolly', { n });
  return n === 1 ? t('1 dado da {face}', { face }) : t('{n} dadi da {face}', { n, face });
}

/** «64», «doppio 3», «21»: come si legge un tiro sotto il bicchiere. */
export const cupText = (value) => (value % 11 ? String(value) : t('doppio {n}', { n: value / 11 }));

export function dieFace(value, small = false, plain = false) {
  return h('span', { class: `die ${value === 1 && !plain ? 'die-wild' : ''} ${small ? 'die-small' : ''}`, role: 'img', 'aria-label': value === 1 && !plain ? t('uno, jolly') : String(value) },
    PIPS[value].map((cell) => h('i', { style: { '--c': String(((cell - 1) % 3) + 1), '--r': String(Math.floor((cell - 1) / 3) + 1) } })));
}

/** Vite rimaste: camere del tamburo già provate, oppure fiale bevute. */
function lives(p, state) {
  const dice = state.gameMode === GAME_MODES.DICE;
  const total = dice ? state.rules.vials : state.rules.chambers;
  const used = Math.min(total, dice ? p.poisonDrunk : p.chambersFired);
  return h('span', { class: `lives ${dice ? 'lives-vials' : ''}`, role: 'img', 'aria-label': dice ? t('Fiale bevute: {n} su {max}', { n: used, max: total }) : t('Colpi tentati: {n} su {max}', { n: used, max: total }) },
    Array.from({ length: total }, (_, i) => h('i', { class: i < used ? 'used' : '' })));
}

export class Hud {
  constructor(app) {
    this.app = app;
    this.selected = [];
    this.bid = { quantity: 1, face: 2 };
    this.lastBidKey = '';
    this.peeking = true;
    this.unread = 0;
    this.labels = new Map();
    this.bubbles = new Map();
    this.turnEndsAt = 0;
    this.turnTotal = 0;
    this.hiddenOver = false;
    this.overTab = 'match';
    this.cupPick = 0;
    this.build();
  }

  build() {
    const { app } = this;
    this.plaqueSymbol = h('span', { class: 'plaque-symbol', 'aria-hidden': 'true' });
    this.plaqueTitle = h('strong', {});
    this.plaqueSub = h('span', { 'aria-live': 'polite' });
    this.turnBar = h('span', { class: 'turn-bar', 'aria-hidden': 'true' });
    this.twist = h('p', { class: 'twist', hidden: true });
    this.plaque = h('div', { class: 'plaque' }, this.plaqueSymbol, h('div', { class: 'plaque-text' }, this.plaqueTitle, this.plaqueSub), this.turnBar, this.twist);

    this.micBtn = iconButton('micOff', t('Accendi il microfono'), () => app.toggleMic());
    this.chatBadge = h('span', { class: 'badge', hidden: true });
    this.chatBtn = iconButton('chat', t('Chat'), () => this.toggleChat());
    this.chatBtn.append(this.chatBadge);
    this.musicBtn = iconButton('music', t('Musica'), () => app.toggleMusic());
    this.inviteBtn = iconButton('invite', t('Invita'), () => openInvite(app));
    this.fps = h('span', { class: 'fps', hidden: true });
    this.round = h('span', { class: 'round' });

    this.roster = h('ul', { class: 'roster', 'aria-label': t('Giocatori') });
    this.tables = h('div', { class: 'tables', hidden: true });
    this.watchBar = h('div', { class: 'watch-bar', hidden: true });
    this.tray = h('div', { class: 'tray', hidden: true });
    this.corner = h('div', { class: 'corner', hidden: true });

    this.hint = h('p', { class: 'hint', 'aria-live': 'polite' });
    this.hand = h('div', { class: 'hand', role: 'group', 'aria-label': t('Le tue carte') });
    this.playBtn = h('button', { type: 'button', class: 'btn btn-brass btn-act', onClick: () => this.playCards() });
    this.liarBtn = h('button', { type: 'button', class: 'btn btn-red btn-act', onClick: () => this.callLiar() }, t('Dubito!'));
    this.deckDock = h('div', { class: 'dock-row' }, this.hand, this.playBtn);

    this.myDice = h('div', { class: 'my-dice', role: 'group', 'aria-label': t('I tuoi dadi') });
    this.peekBtn = iconButton('eyeOff', t('Copri i dadi'), () => this.setPeek(!this.peeking));
    this.qty = h('output', {});
    this.faces = h('div', { class: 'faces', role: 'radiogroup', 'aria-label': t('Numero sul dado') }, [1, 2, 3, 4, 5, 6].map((f) =>
      h('button', { type: 'button', role: 'radio', onClick: () => { this.bid.face = f; this.refreshActions(); } }, dieFace(f, true))));
    this.bidBtn = h('button', { type: 'button', class: 'btn btn-brass btn-act', onClick: () => this.placeBid() });
    this.spotBtn = h('button', { type: 'button', class: 'btn btn-act', title: t('Se la puntata è precisa bevono tutti gli altri'), onClick: () => this.callSpot() }, t('Esatto!'));
    this.diceOwn = h('div', { class: 'dice-own' }, this.myDice, this.peekBtn);
    this.diceDock = h('div', { class: 'dock-row' },
      h('div', { class: 'bid' },
        h('div', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': t('Meno dadi'), onClick: () => this.stepQty(-1) }, icon('remove')), this.qty,
          h('button', { type: 'button', 'aria-label': t('Più dadi'), onClick: () => this.stepQty(1) }, icon('add'))),
        this.faces),
      this.bidBtn, this.spotBtn);

    this.ladder = h('div', { class: 'ladder', role: 'radiogroup', 'aria-label': t('Numeri dal più debole al più forte') }, CUP_VALUES.map((v) =>
      h('button', { type: 'button', role: 'radio', 'aria-label': cupText(v), onClick: () => { this.cupPick = v; this.refreshActions(); } }, String(v))));
    this.declareBtn = h('button', { type: 'button', class: 'btn btn-brass btn-act btn-declare', onClick: () => this.declare() });
    this.believeBtn = h('button', { type: 'button', class: 'btn btn-brass btn-act', onClick: () => this.believe() }, t('Ci credo, tiro io'));
    this.cupDock = h('div', { class: 'dock-row dock-cup' }, this.ladder, this.declareBtn, this.believeBtn);
    this.fastBtn = h('button', { type: 'button', class: 'btn btn-act', hidden: true, onClick: () => app.net.ask('room:fastForward') }, icon('forward'), t('Avanti veloce'));
    this.dock = h('section', { class: 'dock', 'aria-label': t('Le tue mosse') }, this.hint, this.diceOwn, h('div', { class: 'dock-main' }, this.deckDock, this.diceDock, this.cupDock, this.liarBtn, this.fastBtn));

    this.emotes = h('div', { class: 'emotes', role: 'group', 'aria-label': t('Gesti') }, Object.keys(EMOTES).map((id) =>
      iconButton(EMOTE_ICON[id], `${t(EMOTE_TEXT[id])} (${EMOTES[id].key})`, () => app.net.emit('player:emote', { emote: id }))));

    this.chatLog = h('div', { class: 'chat-log', role: 'log', 'aria-label': t('Messaggi') });
    this.chatInput = h('input', { type: 'text', maxlength: '140', autocomplete: 'off', 'aria-label': t('Scrivi un messaggio'), placeholder: t('Scrivi un messaggio') });
    this.chat = h('aside', { class: 'chat', hidden: true, 'aria-label': t('Chat') },
      h('header', { class: 'row' }, h('h2', {}, t('Al tavolo')), iconButton('close', t('Chiudi la chat'), () => this.toggleChat(false))),
      this.chatLog,
      h('div', { class: 'taunts' }, TAUNTS.map((x) => h('button', { type: 'button', onClick: () => this.say(t(x)) }, t(x)))),
      h('form', { onSubmit: (e) => { e.preventDefault(); this.say(this.chatInput.value); this.chatInput.value = ''; } }, this.chatInput, h('button', { type: 'submit', class: 'btn btn-small' }, t('Invia'))));

    this.bannerNode = h('div', { class: 'banner', role: 'status', hidden: true });
    this.labelLayer = h('div', { class: 'labels' });
    this.over = h('div', { class: 'over', hidden: true });
    this.finale = h('div', { class: 'finale', role: 'status', hidden: true });
    this.coach = h('div', { class: 'coach', hidden: true, role: 'status' });

    this.root = h('div', { class: 'hud', hidden: true },
      this.labelLayer,
      h('header', { class: 'topbar' },
        h('div', { class: 'topbar-left' }, iconButton('back', t('Lascia la partita'), () => this.askLeave()), this.round, this.fps),
        this.plaque,
        h('div', { class: 'topbar-right' }, this.micBtn, this.chatBtn, this.inviteBtn, this.musicBtn, iconButton('gear', t('Impostazioni'), () => openSettings(app)))),
      this.tables, this.watchBar, this.roster, this.tray, this.corner, this.bannerNode, this.emotes, this.coach, this.dock, this.chat, this.finale, this.over);
  }

  askLeave() {
    const { state } = this.app;
    const alive = state.players.find((p) => p.id === state.yourId)?.alive && state.phase !== GAME_PHASES.MATCH_OVER;
    if (state.isScreen && !state.allTablesFinished) confirmModal(t('Lasciare la partita?'), t('Gli altri possono continuare finché il gioco resta aperto su questo computer. A comandare sarà uno di loro.'), t('Lascia la partita'), () => this.app.leave());
    else if (!alive) this.app.leave();
    else confirmModal(t('Lasciare la partita?'), t('Il tuo posto si libera e non puoi rientrare in questa partita.'), t('Lascia la partita'), () => this.app.leave());
  }

  /* ---------- Stato ---------- */

  update(state) {
    this.root.hidden = false;
    const dice = state.gameMode === GAME_MODES.DICE;
    const cup = state.gameMode === GAME_MODES.CUP;
    const watching = state.isSpectatingOtherTable;
    const me = state.players.find((p) => p.id === state.yourId);
    this.turnTotal = state.turnMsLeft === null ? 0 : state.turnTotalMs;
    this.turnEndsAt = performance.now() + (state.turnMsLeft || 0);

    this.renderPlaque(state);
    show(this.twist, Boolean(state.twist) && state.phase !== GAME_PHASES.MATCH_OVER);
    if (state.twist) { setText(this.twist, t(TWISTS[state.twist].label)); this.twist.title = t(TWISTS[state.twist].hint); }
    setText(this.round, state.isFinal ? t('Finale, giro {n}', { n: state.roundNumber }) : t('Giro {n}', { n: state.roundNumber }));
    show(this.inviteBtn, !this.app.net.isLocal);
    show(this.micBtn, !this.app.net.isLocal);
    show(this.chatBtn, !this.app.net.isLocal);
    this.renderRoster(state);
    this.renderTables(state);

    const alive = Boolean(me?.alive) && !watching;
    const declaring = cup && this.isMyTurn(state) && state.cup?.stage === 'DECLARE';
    show(this.deckDock, alive && !dice && !cup);
    show(this.diceDock, alive && dice);
    show(this.diceOwn, alive && (dice || Boolean(cup && state.yourCup && state.phase === GAME_PHASES.PLAYING)));
    show(this.cupDock, alive && cup && this.isMyTurn(state));
    show(this.liarBtn, alive && !declaring);
    show(this.emotes, alive);
    show(this.fastBtn, state.canFastForward && state.phase !== GAME_PHASES.MATCH_OVER);
    this.fastBtn.disabled = state.speed > 1;

    if (dice && alive) {
      this.renderMyDice(state);
      const key = `${state.roundNumber}:${state.currentBid?.quantity}:${state.currentBid?.face}`;
      if (key !== this.lastBidKey) {
        this.lastBidKey = key;
        const b = state.currentBid;
        const total = this.totalDice(state);
        if (!b) this.bid = { quantity: Math.max(1, Math.round(total / 4)), face: 2 };
        else if (b.face < 6) this.bid = { quantity: b.quantity, face: b.face + 1 };
        else this.bid = { quantity: Math.min(total, b.quantity + 1), face: 2 };
      }
    } else if (cup && alive) {
      this.renderMyDice(state);
      const key = `${state.roundNumber}:${state.cup?.stage}:${state.cup?.claim}:${state.yourCup}`;
      if (declaring && key !== this.lastCupKey) {
        this.lastCupKey = key;
        // di partenza il numero vero, se basta; altrimenti la bugia più piccola
        const floor = cupRank(state.cup.claim) + 1;
        this.cupPick = CUP_VALUES[Math.max(floor, cupRank(cupValue(state.yourCup)))];
      }
    } else if (alive) {
      const ids = new Set(state.yourHand.map((c) => c.id));
      this.selected = this.selected.filter((id) => ids.has(id));
    }
    this.refreshActions();
    this.renderOver(state);
  }

  totalDice(state) { return state.players.filter((p) => p.alive).length * 5; }
  isMyTurn(state = this.app.state) {
    return Boolean(state) && !state.isSpectatingOtherTable && state.phase === GAME_PHASES.PLAYING && state.currentTurnId === state.yourId;
  }

  renderPlaque(state) {
    const mode = state.gameMode;
    const turn = state.players.find((p) => p.id === state.currentTurnId);
    const mine = this.isMyTurn(state);
    this.plaque.classList.toggle('is-mine', mine);
    let claim = '';
    this.plaqueSymbol.classList.toggle('is-pair', mode === GAME_MODES.CUP);
    if (mode === GAME_MODES.DICE) {
      const bid = state.currentBid;
      this.plaqueSymbol.replaceChildren(bid ? dieFace(bid.face) : dieFace(1));
      setText(this.plaqueTitle, bid ? diceText(bid.quantity, bid.face) : t('Nessuna puntata'));
      claim = bid && t('Puntata di {name}', { name: bid.playerName });
    } else if (mode === GAME_MODES.CUP) {
      const { claim: value = null, claimerId, shown } = state.cup || {};
      this.plaqueSymbol.replaceChildren(...(value ? [Math.floor(value / 10), value % 10] : [2, 1]).map((d) => dieFace(d, true, true)));
      setText(this.plaqueTitle, value ? cupText(value) : t('Il bicchiere'));
      claim = [value && t('Dichiarato da {name}', { name: state.players.find((p) => p.id === claimerId)?.name || '…' }), shown && t('sotto c’è un {n}', { n: shown })].filter(Boolean).join(', ');
    } else {
      const last = state.lastPlay && state.players.find((p) => p.id === state.lastPlay.playerId);
      setText(this.plaqueSymbol, SYMBOL[state.tableCard] || '');
      setText(this.plaqueTitle, t(TABLE_NAME[state.tableCard] || 'Si danno le carte'));
      claim = last && t('{name} dice: {cards}', { name: last.name, cards: cardsText(state.lastPlay.count, state.tableCard) });
    }
    let sub = '';
    if (state.phase === GAME_PHASES.PLAYING) sub = [claim, mine ? t('Tocca a te') : t('Tocca a {name}', { name: turn?.name || '…' })].filter(Boolean).join('. ');
    else if (state.phase === GAME_PHASES.REVEALING) sub = mode === GAME_MODES.DICE ? t('Si alzano i bicchieri') : mode === GAME_MODES.CUP ? t('Si alza il bicchiere') : t('Si scoprono le carte');
    else if (state.phase === GAME_PHASES.ROULETTE) sub = t('{name} ha il revolver', { name: state.currentRoulette?.targetName || '' });
    else if (state.phase === GAME_PHASES.POISON) sub = t('{name} beve', { name: state.currentPoison?.targetName || '' });
    setText(this.plaqueSub, sub);
  }

  renderRoster(state) {
    const mode = state.gameMode;
    this.roster.classList.toggle('is-crowded', state.players.length > 6);
    this.roster.replaceChildren(...state.players.map((p) => {
      const turn = state.phase === GAME_PHASES.PLAYING && p.id === state.currentTurnId;
      const stat = !p.alive ? t('fuori') : !p.connected ? t('sta tornando…') : mode === GAME_MODES.DECK ? t('{n} carte', { n: p.cardCount }) : mode === GAME_MODES.CUP && turn ? t('bicchiere') : '';
      const cls = [turn && 'is-turn', !p.alive && 'is-dead', !p.connected && 'is-away', p.team !== null && `team-${p.team}`].filter(Boolean).join(' ');
      return h('li', { class: cls, dataset: { id: p.id } },
        h('button', { type: 'button', onClick: () => openPlayerCard(this.app, p) },
          portrait(p.characterId, { variant: variantColor(p) }),
          h('span', { class: 'roster-text' },
            h('strong', {}, p.id === state.yourId ? t('{name} (tu)', { name: p.name }) : p.name),
            p.shown && p.alive ? h('small', { class: 'shown' }, stat, typeof p.shown === 'number' ? dieFace(p.shown, true) : h('b', { class: `card-${p.shown.toLowerCase()}`, 'aria-label': t('mostra {card}', { card: t(CARD_LABELS[p.shown].singular) }) }, SYMBOL[p.shown])) : h('small', {}, stat),
            lives(p, state))));
    }));
  }

  renderTables(state) {
    show(this.tables, state.tableCount > 1);
    show(this.watchBar, state.isSpectatingOtherTable && !state.isScreen);
    show(this.corner, state.isScreen);
    if (state.isScreen && this.corner.firstElementChild?.dataset.code !== state.code) this.corner.replaceChildren(miniInvite(this.app, state.code));
    if (state.tableCount > 1) {
      this.tables.replaceChildren(...state.tablesSummary.map((tb) => h('button', {
        type: 'button', class: tb.tableIndex === state.viewingTableIndex ? 'is-current' : '', 'aria-pressed': String(tb.tableIndex === state.viewingTableIndex),
        onClick: () => this.app.net.ask('room:spectateTable', { tableIndex: tb.tableIndex })
      }, h('strong', {}, t('Tavolo {n}', { n: tb.tableIndex + 1 })),
      h('small', {}, tb.phase === GAME_PHASES.MATCH_OVER ? t('Vince {name}', { name: tb.winnerName || '–' }) : t('{n} in gioco', { n: tb.aliveCount })))),
      ...(state.isScreen ? [h('button', { type: 'button', class: `auto ${state.autoTable ? 'is-current' : ''}`, 'aria-pressed': String(state.autoTable), onClick: () => this.app.net.ask('room:autoTable') },
        h('strong', {}, t('Regia automatica')), h('small', {}, state.autoTable ? t('Va dove si dubita') : t('Premi per riaccenderla')))] : []));
    }
    if (state.isSpectatingOtherTable) {
      this.watchBar.classList.toggle('is-urgent', state.myTableNeedsAction);
      this.watchBar.replaceChildren(
        h('span', {}, state.isSpectator ? t('Stai guardando la partita. Alla prossima puoi sederti.') : state.myTableNeedsAction ? t('Al tuo tavolo tocca a te!') : t('Stai guardando un altro tavolo.')),
        ...(state.isSpectator ? [] : [h('button', { type: 'button', class: 'btn btn-small', onClick: () => this.app.net.ask('room:spectateTable', { tableIndex: state.myTableIndex }) }, t('Torna al tuo tavolo'))]));
    }
  }

  renderMyDice(state) {
    const cup = state.gameMode === GAME_MODES.CUP;
    const dice = cup ? state.yourCup || [] : state.yourDice;
    const sig = `${this.peeking}:${dice.join()}`;
    if (this.diceSig === sig) return;
    this.diceSig = sig;
    this.myDice.replaceChildren(...(this.peeking ? dice.map((d) => dieFace(d, false, cup)) : dice.map(() => h('span', { class: 'die die-covered', 'aria-hidden': 'true' }))));
  }

  setPeek(on) {
    this.peeking = on;
    this.app.scene.setPeekingDice(on);
    const label = on ? t('Copri i dadi') : t('Sbircia sotto il bicchiere');
    this.peekBtn.replaceChildren(icon(on ? 'eyeOff' : 'eye'));
    this.peekBtn.setAttribute('aria-label', label);
    this.peekBtn.title = label;
    if (this.app.state && this.app.state.gameMode !== GAME_MODES.DECK) this.renderMyDice(this.app.state);
  }

  stepQty(d) {
    this.bid.quantity = Math.max(1, Math.min(this.totalDice(this.app.state), this.bid.quantity + d));
    this.refreshActions();
  }

  refreshActions() {
    const { state, scene } = this.app;
    if (!state || state.phase === GAME_PHASES.LOBBY) return;
    const mine = this.isMyTurn(state);
    const me = state.players.find((p) => p.id === state.yourId);
    const turn = state.players.find((p) => p.id === state.currentTurnId);
    const dice = state.gameMode === GAME_MODES.DICE;
    let hint = '';
    if (state.speed > 1) hint = t('Avanti veloce: i bot finiscono la partita.');
    else if (!me && !state.isSpectatingOtherTable) hint = '';
    else if (me && !me.alive) hint = t('Sei fuori. Resta a guardare chi la spunta.');

    if (dice) {
      const cur = state.currentBid;
      const { quantity, face } = this.bid;
      const higher = !cur || quantity > cur.quantity || (quantity === cur.quantity && face > cur.face);
      setText(this.qty, String(quantity));
      [...this.faces.children].forEach((b, i) => b.setAttribute('aria-checked', String(i + 1 === face)));
      this.bidBtn.replaceChildren(t('Punta {n} ×', { n: quantity }), dieFace(face, true));
      this.bidBtn.disabled = !mine || !higher;
      this.liarBtn.disabled = this.spotBtn.disabled = !mine || !cur || cur.playerId === state.yourId;
      if (!hint && mine) hint = !cur ? t('Apri tu: quanti dadi uguali ci sono in tutto il tavolo?') : higher ? t('Alza la puntata, dubita o chiama «Esatto!».') : t('La puntata deve superare {n} ×{face}.', { n: cur.quantity, face: cur.face });
    } else if (state.gameMode === GAME_MODES.CUP) {
      hint ||= this.refreshCup(state, mine);
    } else {
      const must = mine && state.mustCallLiar;
      const n = this.selected.length;
      const chosen = state.yourHand.filter((c) => this.selected.includes(c.id));
      const bluff = chosen.some((c) => c.type !== state.tableCard && c.type !== 'JOKER');
      this.playBtn.disabled = !mine || must || n < 1 || n > 3;
      setText(this.playBtn, n && state.tableCard ? (bluff ? t('Bluffa: {cards}', { cards: cardsText(n, state.tableCard) }) : t('Gioca {cards}', { cards: cardsText(n, state.tableCard) })) : t('Scegli le carte'));
      this.liarBtn.disabled = !mine || !state.lastPlay || state.lastPlay.playerId === state.yourId;
      scene.setSelectedCardIds(this.selected);
      scene.setCanSelectCards(mine && !must);
      this.renderHand(state, mine && !must);
      if (!hint && must) hint = t('Gli altri hanno finito le carte: devi dubitare.');
      else if (!hint && mine) hint = n ? '' : this.liarBtn.disabled ? t('Scegli da 1 a 3 carte da giocare.') : t('Scegli da 1 a 3 carte, oppure dubita di chi ha giocato prima.');
    }
    if (!hint && !mine && state.phase === GAME_PHASES.PLAYING && turn) hint = t('{name} sta pensando…', { name: turn.name });
    setText(this.hint, hint);
    show(this.hint, Boolean(hint));
    this.liarBtn.classList.toggle('is-forced', mine && state.mustCallLiar);
    this.dock.classList.toggle('is-mine', mine);
  }

  /** Il bicchiere: chi lo riceve ci crede o dubita, chi ha tirato dichiara un numero più alto. */
  refreshCup(state, mine) {
    const { stage, claim = null, claimerId } = state.cup || {};
    const declaring = mine && stage === 'DECLARE' && Boolean(state.yourCup);
    const answering = mine && stage === 'ANSWER';
    const floor = cupRank(claim);
    const real = declaring ? cupValue(state.yourCup) : null;
    show(this.declareBtn, declaring);
    show(this.believeBtn, answering);
    [...this.ladder.children].forEach((b, i) => {
      b.disabled = !declaring || i <= floor;
      b.className = CUP_VALUES[i] === real ? 'is-real' : CUP_VALUES[i] === claim ? 'is-claim' : '';
      b.setAttribute('aria-checked', String(declaring && CUP_VALUES[i] === this.cupPick));
    });
    this.believeBtn.disabled = !answering || state.mustCallLiar;
    this.liarBtn.disabled = !answering;
    this.declareBtn.disabled = !declaring || cupRank(this.cupPick) <= floor;
    if (declaring) {
      const n = cupText(this.cupPick);
      setText(this.declareBtn, cupRank(this.cupPick) > cupRank(real) ? t('Bluffa: {n}', { n }) : t('Dichiara {n}', { n }));
      if (claim === null) return t('Hai {n}. Dichiara quello che vuoi: chi segue dovrà superarlo.', { n: cupText(real) });
      return cupRank(real) > floor ? t('Hai {n} e batte {claim}: di’ la verità o alza ancora.', { n: cupText(real), claim: cupText(claim) }) : t('Hai solo {n} e devi superare {claim}: tocca mentire.', { n: cupText(real), claim: cupText(claim) });
    }
    if (!answering) return '';
    if (state.mustCallLiar) return t('Il 21 è il numero più alto: puoi solo dubitare.');
    return t('{name} dichiara {n}. Se ci credi tiri tu e devi superarlo.', { name: this.app.nameOf(claimerId), n: cupText(claim) });
  }

  renderHand(state, canPick) {
    const sig = JSON.stringify([state.yourHand.map((c) => c.id), this.selected, canPick, state.tableCard]);
    if (sig === this.handSig) return;
    this.handSig = sig;
    const focused = document.activeElement?.dataset?.card;
    this.hand.replaceChildren(...state.yourHand.map((c) => h('button', {
      type: 'button', disabled: !canPick, 'aria-pressed': String(this.selected.includes(c.id)), dataset: { card: c.id },
      class: `card card-${c.type.toLowerCase()} ${c.type === state.tableCard || c.type === 'JOKER' ? 'is-good' : ''}`,
      onMouseenter: () => this.app.scene.setExternalHoverCardId(c.id),
      onMouseleave: () => this.app.scene.setExternalHoverCardId(null),
      onClick: () => this.app.scene.toggleCardSelectionById(c.id)
    }, h('b', {}, SYMBOL[c.type]), h('small', {}, t(CARD_LABELS[c.type].singular)))));
    if (focused) this.hand.querySelector(`[data-card="${CSS.escape(focused)}"]`)?.focus();
  }

  /** Vista leggera: le carte o i dadi scoperti compaiono al centro, dove il 3D non c'è. */
  showTray(what) {
    show(this.tray, Boolean(what));
    if (!what) return;
    const { state } = this.app;
    this.tray.classList.toggle('tray-dice', Boolean(what.dice));
    if (what.cup) {
      this.tray.replaceChildren(...what.cup.map((d) => dieFace(d, false, true)));
      return;
    }
    if (what.cards) {
      this.tray.replaceChildren(...what.cards.map((c, i) => h('div', { class: `card card-${c.type.toLowerCase()} ${c.type === state.tableCard || c.type === 'JOKER' ? 'is-good' : 'is-lie'}`, style: { '--i': String(i) } },
        h('b', {}, SYMBOL[c.type]), h('small', {}, t(CARD_LABELS[c.type].singular)))));
      return;
    }
    this.tray.replaceChildren(...state.players.filter((p) => what.dice[p.id]).map((p) => h('p', {}, h('span', {}, p.name),
      h('span', { class: 'tray-row' }, what.dice[p.id].map((d) => {
        const die = dieFace(d, true);
        die.classList.toggle('is-off', d !== what.face && d !== 1);
        return die;
      })))));
  }

  /* ---------- Mosse ---------- */

  async act(event, payload) {
    const res = await this.app.net.ask(event, payload);
    if (!res.ok) this.app.toast(tServer(res.error));
    return res.ok;
  }

  async playCards() {
    if (this.playBtn.disabled) return;
    const cardIds = [...this.selected];
    this.playBtn.disabled = true;
    if (await this.act('game:playCards', { cardIds })) this.selected = [];
    this.refreshActions();
  }

  callLiar() { if (!this.liarBtn.disabled) this.act('game:callLiar'); }
  callSpot() { if (!this.spotBtn.disabled) this.act('game:callSpotOn'); }
  declare() { if (!this.declareBtn.disabled && !this.declareBtn.hidden) this.act('game:declareCup', { value: this.cupPick }); }
  believe() { if (!this.believeBtn.disabled && !this.believeBtn.hidden) this.act('game:believeCup'); }
  placeBid() { if (!this.bidBtn.disabled) this.act('game:placeBid', { ...this.bid }); }

  /* ---------- Chat, fumetti, annunci ---------- */

  toggleChat(open = this.chat.hidden) {
    show(this.chat, open);
    if (!open) return;
    this.unread = 0;
    show(this.chatBadge, false);
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
    this.chatInput.focus();
  }

  say(text) {
    if (text.trim()) this.app.net.emit('chat:send', { text });
  }

  log(text, name = null) {
    this.chatLog.append(h('p', { class: name ? '' : 'note' }, name && h('strong', {}, `${name}: `), text));
    while (this.chatLog.childElementCount > 150) this.chatLog.firstElementChild.remove();
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
    if (name && this.chat.hidden) {
      this.unread += 1;
      setText(this.chatBadge, this.unread > 9 ? '9+' : String(this.unread));
      show(this.chatBadge, true);
    }
  }

  bubble(playerId, text, tone = '') {
    this.bubbles.set(playerId, { text, tone, until: performance.now() + 1600 + text.length * 45 });
  }

  banner(title, sub = '', tone = '', ms = 2200) {
    clearTimeout(this.bannerTimer);
    this.bannerNode.className = `banner ${tone}`;
    this.bannerNode.replaceChildren(h('strong', {}, title), ...(sub ? [h('span', {}, sub)] : []));
    show(this.bannerNode, true);
    this.bannerTimer = setTimeout(() => show(this.bannerNode, false), this.app.state?.speed > 1 ? Math.min(ms, 700) : ms);
  }

  setMic(on) {
    this.micBtn.replaceChildren(icon(on ? 'mic' : 'micOff'));
    this.micBtn.classList.toggle('is-on', on);
    const label = on ? t('Spegni il microfono') : t('Accendi il microfono');
    this.micBtn.setAttribute('aria-label', label);
    this.micBtn.title = label;
  }

  setMusic(on) { this.musicBtn.replaceChildren(icon(on ? 'music' : 'musicOff')); }

  /** A ogni fotogramma: nomi e fumetti sopra le teste, tempo che scorre. */
  frame() {
    const { state, scene, voice } = this.app;
    if (this.root.hidden || !state) return;
    const now = performance.now();
    const k = this.turnTotal ? Math.max(0, Math.min(1, (this.turnEndsAt - now) / this.turnTotal)) : 0;
    this.turnBar.style.transform = `scaleX(${k.toFixed(3)})`;
    this.turnBar.classList.toggle('is-late', k > 0 && k < 0.25);

    const seen = new Set();
    const w = window.innerWidth;
    // mai sotto la targa in alto
    const minY = (talking) => (window.innerHeight < 500 ? 112 : talking ? 168 : 124);
    // né sotto la colonna dei giocatori a destra
    const right = w > 760 ? this.roster.offsetWidth + 24 : 0;
    for (const { player, x, y, visible } of scene.getProjectedSeatPositions(state.players, state.yourId)) {
      seen.add(player.id);
      let node = this.labels.get(player.id);
      if (!node) {
        node = h('div', { class: 'label' }, h('p', { class: 'bubble', hidden: true }), h('span', {}));
        this.labels.set(player.id, node);
        this.labelLayer.append(node);
      }
      const [bubbleNode, nameNode] = node.children;
      const level = voice.getSpeakingLevel(player.id);
      scene.setPlayerSpeakingLevel(player.id, level);
      const bubble = this.bubbles.get(player.id);
      const talking = Boolean(bubble && bubble.until > now);
      if (bubble && !talking) this.bubbles.delete(player.id);
      const inside = visible && x > -40 && x < w + 40 && y > 60;
      show(node, inside);
      if (!inside) continue;
      const half = talking ? 90 : 50;
      // un nome spinto sul bordo finirebbe addosso a un altro: lì basta la colonna dei giocatori
      if (!talking && (x < half - 40 || x > w - right - half + 20)) { show(node, false); continue; }
      const px = Math.max(half, Math.min(w - half - right, x));
      node.style.transform = `translate(${px.toFixed(1)}px, ${Math.max(minY(talking), y).toFixed(1)}px) translate(-50%, -100%)`;
      setText(nameNode, player.name);
      show(bubbleNode, talking);
      if (talking) {
        setText(bubbleNode, bubble.text);
        bubbleNode.className = `bubble ${bubble.tone}`;
      }
      node.classList.toggle('is-turn', state.phase === GAME_PHASES.PLAYING && state.currentTurnId === player.id);
      node.classList.toggle('is-speaking', level > 0.12);
      node.classList.toggle('is-dead', !player.alive);
    }
    for (const [id, node] of this.labels) {
      if (seen.has(id)) continue;
      node.remove();
      this.labels.delete(id);
    }
  }

  /* ---------- Fine partita ---------- */

  renderOver(state) {
    const done = state.phase === GAME_PHASES.MATCH_OVER;
    if (!done) this.hiddenOver = false;
    const visible = done && !this.hiddenOver && !this.app.replay.busy;
    show(this.over, visible);
    this.root.classList.toggle('is-over', visible);
    if (!visible) return;
    const isHost = state.hostId === state.yourId;
    const dice = state.gameMode === GAME_MODES.DICE;
    const winner = state.players.find((p) => p.id === state.winnerId);
    const mine = winner?.id === state.yourId;
    const teamWon = state.teamsActive && state.winnerTeam !== null;
    const allDone = state.allTablesFinished;
    const mates = teamWon ? state.players.filter((p) => p.team === state.winnerTeam).map((p) => p.name).join(', ') : '';
    const cupWon = state.isFinal && winner;
    const heats = state.canStartFinal && state.bracket?.tables.map((tb) => tb.players.find((p) => p.id === tb.winnerId)?.name).filter(Boolean);
    const title = heats?.length > 1 ? t('In finale: {names}', { names: heats.join(', ') }) : cupWon ? (mine ? t('Hai vinto il torneo') : t('{name} vince il torneo', { name: winner.name })) : teamWon ? t('Vince la squadra di {names}', { names: mates }) : mine ? t('Sei l’ultimo in piedi') : winner ? t('{name} resta in piedi', { name: winner.name }) : t('Non resta nessuno');
    const ask = (event) => () => this.act(event);
    const fresh = this.app.freshAchievements || [];
    const evening = hasEvening(state) && allDone;
    const tab = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.overTab === id), onClick: () => { this.overTab = id; this.renderOver(this.app.state); } }, label);
    this.over.replaceChildren(h('section', { class: `over-card ${evening ? 'has-evening' : ''}`, dataset: { tab: this.overTab }, 'aria-label': t('Fine partita') },
      winner && h('div', { class: 'over-winner' }, portrait(winner.characterId, { variant: variantColor(winner) })),
      h('h1', {}, title),
      h('p', { class: 'muted' }, state.isFinal ? t('Finale conclusa. Giri giocati: {n}.', { n: state.roundNumber }) : state.tableCount > 1 && !allDone ? t('Gli altri tavoli giocano ancora.') : t('Giri giocati: {n}.', { n: state.roundNumber })),
      fresh.length > 0 && h('ul', { class: 'fresh' }, fresh.map((a) => h('li', {}, icon('check'), h('span', {}, h('strong', {}, t(a.title)), ' ', t(a.text), a.gift && ` ${t('Trovi il premio nel profilo.')}`)))),
      state.bracket && bracketView(state),
      evening && h('div', { class: 'tabs over-tabs', role: 'tablist' }, tab('match', t('Questa partita')), tab('evening', t('La serata'))),
      state.recap && h('div', { class: 'table-wrap' }, evening && h('h2', {}, t('Questa partita')), h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, t('Giocatore')), h('th', {}, t('Bluff')), h('th', {}, t('Scoperti')), h('th', {}, t('Dubbi giusti')), h('th', {}, dice ? t('Fiale') : t('Colpi')), h('th', {}, t('Uscita')))),
        h('tbody', {}, state.recap.map((r) => h('tr', { class: r.id === state.yourId ? 'is-you' : '' },
          h('td', {}, r.name), h('td', {}, String(r.bluffs)), h('td', {}, String(r.caught)), h('td', {}, `${r.goodCalls}/${r.goodCalls + r.badCalls}`), h('td', {}, String(r.risks)),
          h('td', {}, r.alive ? t('in piedi') : t('giro {n}', { n: r.outRound ?? '–' }))))))),
      evening && h('div', { class: 'evening-wrap' }, h('h2', {}, t('La serata')), eveningBoard(state)),
      h('div', { class: 'actions' },
        isHost && state.canStartFinal && h('button', { type: 'button', class: 'btn btn-red', onClick: ask('room:startFinal') }, t('Gioca la finale')),
        isHost && allDone && h('button', { type: 'button', class: `btn ${state.canStartFinal ? '' : 'btn-red'}`, onClick: () => this.app.deal('room:rematch') }, t('Rivincita')),
        isHost && allDone && h('button', { type: 'button', class: 'btn', onClick: ask('room:returnLobby') }, t('Cambia regole')),
        state.tableCount > 1 && !allDone && h('button', { type: 'button', class: 'btn', onClick: () => this.watchOther(state) }, t('Guarda gli altri tavoli')),
        this.app.replay.ready && h('button', { type: 'button', class: 'btn', onClick: () => this.app.replay.play() }, icon('forward'), t('Rivedi il momento')),
        h('button', { type: 'button', class: 'btn', onClick: () => this.app.leave() }, t('Esci'))),
      !isHost && allDone && h('p', { class: 'waiting' }, t('Chi ha aperto il tavolo può far ripartire la partita.'))));
  }

  /** I vincitori dei tavoli si presentano prima della finale. */
  announceFinal(players) {
    this.finale.replaceChildren(h('strong', {}, t('La finale')), h('ul', {}, players.map((p) => h('li', {}, portrait(p.characterId, { variant: variantColor(p) }), h('span', {}, p.name)))));
    show(this.finale, true);
    clearTimeout(this.finaleTimer);
    this.finaleTimer = setTimeout(() => show(this.finale, false), 3800);
  }

  watchOther(state) {
    const other = state.tablesSummary.find((x) => x.phase !== GAME_PHASES.MATCH_OVER);
    this.hiddenOver = true;
    if (other) this.app.net.ask('room:spectateTable', { tableIndex: other.tableIndex });
    show(this.over, false);
  }

  /* ---------- Tastiera ---------- */

  onKey(e) {
    if (isModalOpen() || this.root.hidden) return;
    const typing = e.target.closest?.('input, textarea, select');
    if (e.key === 'Escape') {
      if (!this.chat.hidden) this.toggleChat(false);
      else openSettings(this.app);
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    // Con un pulsante a fuoco, Invio e Spazio premono quel pulsante e nient'altro.
    const onButton = e.target.closest?.('button, a, summary');
    const emote = Object.values(EMOTES).find((m) => m.key === e.key);
    const key = e.key.toLowerCase();
    if (emote) this.app.net.emit('player:emote', { emote: emote.id });
    else if (key === 'v' && !this.app.net.isLocal) this.app.toggleMic();
    else if (key === 'm') this.app.toggleMusic();
    else if (key === 'c') this.app.scene.recenterCamera(false);
    else if (key === 't' && !this.app.net.isLocal) { e.preventDefault(); this.toggleChat(true); }
    else if (key === 'l' || (e.key === ' ' && !onButton)) { e.preventDefault(); if (!this.root.classList.contains('is-over')) this.callLiar(); }
    else if (e.key === 'Enter' && !onButton) {
      if (this.app.state?.gameMode === GAME_MODES.DICE) this.placeBid();
      else if (this.app.state?.gameMode === GAME_MODES.CUP) this.declareBtn.hidden ? this.believe() : this.declare();
      else this.playCards();
    }
  }

  reset() {
    this.root.hidden = true;
    this.selected = [];
    this.handSig = this.diceSig = this.lastBidKey = '';
    this.bubbles.clear();
    this.chatLog.replaceChildren();
    this.unread = 0;
    show(this.chatBadge, false);
    show(this.chat, false);
    show(this.coach, false);
    show(this.over, false);
    show(this.finale, false);
    clearTimeout(this.finaleTimer);
    this.overTab = 'match';
    show(this.bannerNode, false);
    this.showTray(null);
  }
}
