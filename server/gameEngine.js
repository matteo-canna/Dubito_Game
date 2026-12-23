import {
  CARD_TYPES,
  TABLE_TYPES,
  CHARACTERS,
  CHARACTER_VARIANTS,
  GAME_PHASES,
  GAME_MODES,
  MAX_PLAYERS,
  DEFAULT_MAX_PLAYERS,
  MAX_PLAYERS_PER_PARALLEL_TABLE,
  TABLE_LAYOUTS,
  BOT_LEVELS,
  RULE_LIMITS,
  splitTables
} from '../shared/constants.js';
import { decideBotMove, getBotProfile } from './botAI.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  // Deterministic base-32 fallback guaranteed to match /^[A-Z2-9]{4}$/ and remain unique
  const base = ROOM_CODE_CHARS.length;
  for (let n = 0; n < base ** 4; n++) {
    let val = n;
    let code = '';
    for (let i = 0; i < 4; i++) {
      code = ROOM_CODE_CHARS[val % base] + code;
      val = Math.floor(val / base);
    }
    if (!existingRooms.has(code)) return code;
  }
  return 'AAAA';
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function rollFiveDice() {
  return Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6));
}

// Tempi (ms) allineati alle animazioni del client: l'esito si vede solo dopo lo sparo o il sorso.
const ROULETTE_REVEAL_MS = 2100;
const POISON_REVEAL_MS = 1900;
const AWAY_TURN_MS = 6000;
const FAST_FORWARD_SPEED = 5;
const WINNER_ON_SCREEN_MS = 6500;
const DRAMA = new Set([GAME_PHASES.REVEALING, GAME_PHASES.ROULETTE, GAME_PHASES.POISON]);

/** Un errore in una transizione non deve fermare il server né gli altri tavoli. */
const guarded = (fn) => {
  try {
    fn();
  } catch (err) {
    console.error('[tavolo]', err);
  }
};

const newStats = () => ({
  plays: 0, bluffs: 0, caught: 0, goodCalls: 0, badCalls: 0, risks: 0, outRound: null
});

export function normalizeRules(raw = {}, base = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const [key, { min, max, def }] of Object.entries(RULE_LIMITS)) {
    const n = Math.floor(Number(src[key] ?? base?.[key] ?? def));
    out[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : (base?.[key] ?? def);
  }
  if (out.turnSeconds > 0 && out.turnSeconds < 10) out.turnSeconds = 10;
  const level = src.botLevel ?? base?.botLevel;
  out.botLevel = Object.hasOwn(BOT_LEVELS, String(level)) ? level : 'NORMAL';
  out.teams = Boolean(src.teams ?? base?.teams ?? false);
  return out;
}

function clampMaxPlayers(val) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return DEFAULT_MAX_PLAYERS;
  return Math.max(2, Math.min(MAX_PLAYERS, n));
}

/**
 * Independent playable table engine.
 * In SINGLE layout there is 1 TableEngine holding 2..12 players.
 * In MULTI layout there are 2..3 parallel TableEngines (max 4 players each) running simultaneously.
 */
class TableEngine {
  constructor(room, tableIndex) {
    this.room = room;
    this.tableIndex = tableIndex;
    this.phase = GAME_PHASES.LOBBY;
    this.roundNumber = 0;

    // Deck state
    this.tableCard = null;
    this.lastPlay = null;
    this.tablePileCount = 0;

    // Dice state
    this.currentBid = null;
    this.diceRevealData = null;
    this.currentPoison = null;
    this.poisonQueue = [];

    // Shared state
    this.currentTurnId = null;
    this.revealData = null;
    this.rouletteQueue = [];
    this.currentRoulette = null;
    this.winnerId = null;
    this.lastLoserId = null;
    this.winnerTeam = null;
    this.timers = [];

    // Orologio del turno: separato dai timer delle transizioni
    this.turnTimer = null;
    this.turnEndsAt = null;
    this.turnTotalMs = 0;
  }

  get rules() {
    return this.room.rules;
  }

  /** La partita al tavolo è decisa: un solo vivo, o una sola squadra. */
  isDecided(alive = this.getAlivePlayers()) {
    if (alive.length <= 1) return true;
    return this.room.teamsActive && new Set(alive.map((p) => p.team)).size === 1;
  }

  finishMatch(announce = true) {
    const alive = this.getAlivePlayers();
    this.clearTurnTimer();
    this.winnerId = alive[0]?.id || null;
    this.winnerTeam = this.room.teamsActive && alive[0] ? alive[0].team : null;
    this.phase = GAME_PHASES.MATCH_OVER;
    this.currentRoulette = null;
    this.currentPoison = null;
    for (const p of this.players) p.dying = p.rolling = false;
    this.endedAt = Date.now();
    if (this.room.tables.length > 1) this.schedule(() => this.room.leaveFinishedTable(this.tableIndex), WINNER_ON_SCREEN_MS);
    if (!announce) return;
    this.room.onStateChange();
    this.emitEvent('game:matchOver', {
      winnerId: this.winnerId,
      winnerTeam: this.winnerTeam,
      winnerName: alive[0]?.name || 'Nessuno'
    });
  }

  clearTurnTimer() {
    clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnEndsAt = null;
    this.turnTotalMs = 0;
  }

  /** Avvia il conto alla rovescia di chi deve muovere (mai per i bot). */
  armTurn() {
    this.clearTurnTimer();
    if (this.phase !== GAME_PHASES.PLAYING) return;
    const p = this.players.find((x) => x.id === this.currentTurnId);
    if (!p || p.isBot || !p.alive) return;
    const away = p.connected === false;
    // se è caduto il collegamento di tutti, si aspetta che rientrino invece di giocare al posto loro
    const limit = away ? Math.max(AWAY_TURN_MS, this.room.holdUntil - Date.now()) : this.rules.turnSeconds * 1000;
    if (!limit) return;
    this.turnTotalMs = limit;
    this.turnEndsAt = Date.now() + limit;
    this.turnTimer = setTimeout(() => guarded(() => this.autoPlay(p.id)), limit + 250);
    this.turnTimer.unref?.();
  }

  /** Mossa automatica quando il tempo scade: la più semplice tra quelle valide. */
  autoPlay(playerId) {
    if (this.phase !== GAME_PHASES.PLAYING || this.currentTurnId !== playerId) return;
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    this.emitEvent('game:autoPlayed', { playerId, playerName: p.name, away: p.connected === false });
    if (this.gameMode === GAME_MODES.DICE) {
      const bid = this.currentBid;
      const total = this.getAlivePlayers().length * 5;
      if (!bid) this.placeBid(playerId, 1, p.dice.find((d) => d !== 1) || 2);
      else if (bid.quantity >= Math.ceil(total * 0.4)) this.callLiar(playerId);
      else if (bid.face < 6) this.placeBid(playerId, bid.quantity, bid.face + 1);
      else this.placeBid(playerId, bid.quantity + 1, 2);
      return;
    }
    if (this.mustCurrentPlayerCallLiar()) {
      this.callLiar(playerId);
      return;
    }
    const card = p.hand.find((c) => c.type === this.tableCard || c.type === CARD_TYPES.JOKER) || p.hand[0];
    if (card) this.playCards(playerId, [card.id]);
  }

  get players() {
    return this.room.getPlayersForTable(this.tableIndex);
  }

  get gameMode() {
    return this.room.gameMode;
  }

  get devilMode() {
    return this.room.devilMode;
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.clearTurnTimer();
  }

  schedule(fn, baseMs) {
    const ms = baseMs / this.room.speed;
    if (this.tableIndex === 0 && this.room.tables.length === 1) {
      return this.room.schedule(fn, ms);
    }
    const t = setTimeout(() => {
      this.timers = this.timers.filter((x) => x !== t);
      guarded(fn);
    }, ms);
    this.timers.push(t);
    return t;
  }

  emitEvent(eventName, payload) {
    this.room.onEvent(eventName, { ...payload, tableIndex: this.tableIndex });
  }

  resetStateToLobby() {
    this.clearTimers();
    this.phase = GAME_PHASES.LOBBY;
    this.roundNumber = 0;
    this.tableCard = null;
    this.currentTurnId = null;
    this.lastPlay = null;
    this.tablePileCount = 0;
    this.currentBid = null;
    this.revealData = null;
    this.diceRevealData = null;
    this.currentRoulette = null;
    this.currentPoison = null;
    this.rouletteQueue = [];
    this.poisonQueue = [];
    this.winnerId = null;
    this.winnerTeam = null;
    this.lastLoserId = null;
  }

  getAlivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  getActiveCardHolders() {
    return this.players.filter((p) => p.alive && p.hand.length > 0);
  }

  mustCurrentPlayerCallLiar() {
    if (this.gameMode !== GAME_MODES.DECK) return false;
    if (this.phase !== GAME_PHASES.PLAYING || !this.lastPlay || !this.currentTurnId) return false;
    const holders = this.getActiveCardHolders();
    return holders.length === 1 && holders[0].id === this.currentTurnId;
  }

  buildDeck(tableCard) {
    const aliveCount = this.getAlivePlayers().length;
    // Scale deck cleanly: 1 deck (20 cards) for 2-4p, 2 decks (40 cards) for 5-8p, 3 decks (60 cards) for 9-12p
    const deckCount = Math.max(1, Math.ceil(aliveCount / 4));
    const types = [
      ...Array(6 * deckCount).fill(CARD_TYPES.ACE),
      ...Array(6 * deckCount).fill(CARD_TYPES.KING),
      ...Array(6 * deckCount).fill(CARD_TYPES.QUEEN),
      ...Array(this.rules.jokers * deckCount).fill(CARD_TYPES.JOKER)
    ];

    if (this.devilMode) {
      const idx = types.indexOf(tableCard);
      if (idx !== -1) types[idx] = CARD_TYPES.DEVIL;
    }

    const shuffled = shuffle(types);
    return shuffled.map((type, i) => ({
      id: `t${this.tableIndex}_r${this.roundNumber}_c${i}_${Math.random().toString(36).slice(2, 6)}`,
      type
    }));
  }

  startMatchOnTable() {
    this.clearTimers();
    this.roundNumber = 0;
    this.winnerId = null;
    this.winnerTeam = null;
    this.lastLoserId = null;

    this.players.forEach((p, i) => {
      this.room.resetPlayer(p);
      p.team = i % 2;
    });

    this.startRound();
  }

  startRound() {
    this.clearTimers();
    const alive = this.getAlivePlayers();
    if (this.isDecided(alive)) {
      this.finishMatch();
      return;
    }

    this.roundNumber += 1;
    this.lastPlay = null;
    this.tablePileCount = 0;
    this.currentBid = null;
    this.revealData = null;
    this.diceRevealData = null;
    this.currentRoulette = null;
    this.currentPoison = null;
    this.rouletteQueue = [];
    this.poisonQueue = [];

    if (this.gameMode === GAME_MODES.DICE) {
      this.tableCard = null;
      for (const p of this.players) {
        p.hand = [];
        p.dice = p.alive ? rollFiveDice() : [];
      }
    } else {
      this.tableCard = TABLE_TYPES[Math.floor(Math.random() * TABLE_TYPES.length)];
      const deck = this.buildDeck(this.tableCard);
      for (const p of this.players) {
        p.dice = [];
        p.hand = p.alive ? deck.splice(0, 5) : [];
      }
    }

    const starter = alive.find((p) => p.id === this.lastLoserId) || alive[Math.floor(Math.random() * alive.length)];
    this.currentTurnId = starter.id;
    this.phase = GAME_PHASES.DEALING;
    this.room.onStateChange();
    this.emitEvent('game:roundStart', {
      gameMode: this.gameMode,
      roundNumber: this.roundNumber,
      tableCard: this.tableCard,
      starterId: starter.id,
      devilMode: this.devilMode
    });

    this.schedule(() => {
      if (this.phase !== GAME_PHASES.DEALING) return;
      const aliveNow = this.getAlivePlayers();
      if (!aliveNow.some((p) => p.id === this.currentTurnId)) {
        this.currentTurnId = aliveNow[0]?.id || null;
      }
      this.phase = GAME_PHASES.PLAYING;
      this.armTurn();
      this.room.onStateChange();
      this.maybeScheduleBotTurn();
    }, 1700);
  }

  maybeScheduleBotTurn() {
    if (this.phase !== GAME_PHASES.PLAYING) return;
    const current = this.players.find((p) => p.id === this.currentTurnId);
    if (!current || !current.isBot || !current.alive) return;

    // Slightly brisker bot thinking in large tables (5-12p) so rounds keep a lively pace!
    const baseMs = this.players.length > 6 ? 850 : 1200;
    const jitterMs = this.players.length > 6 ? 650 : 1100;
    const thinkMs = baseMs + Math.floor(Math.random() * jitterMs);

    this.schedule(() => {
      if (this.phase !== GAME_PHASES.PLAYING || this.currentTurnId !== current.id) return;
      const decision = decideBotMove(this, current);
      if (decision.taunt) {
        this.emitEvent('chat:message', {
          playerId: current.id,
          name: current.name,
          text: decision.taunt,
          ts: Date.now()
        });
      }
      if (decision.action === 'CALL_LIAR') {
        this.callLiar(current.id);
      } else if (decision.action === 'CALL_SPOT_ON') {
        this.callSpotOn(current.id);
      } else if (decision.action === 'PLACE_BID') {
        this.placeBid(current.id, decision.quantity, decision.face);
      } else {
        this.playCards(current.id, decision.cardIds);
      }
    }, thinkMs);
  }

  getNextTurnPlayerId(fromPlayerId) {
    const list = this.players;
    const idx = list.findIndex((p) => p.id === fromPlayerId);
    if (idx === -1) return null;
    for (let offset = 1; offset <= list.length; offset++) {
      const candidate = list[(idx + offset) % list.length];
      if (!candidate.alive) continue;
      if (this.gameMode === GAME_MODES.DICE || candidate.hand.length > 0) {
        return candidate.id;
      }
    }
    return null;
  }

  playCards(socketId, cardIds) {
    if (this.gameMode !== GAME_MODES.DECK) {
      return { ok: false, error: 'A questo tavolo si gioca a dadi.' };
    }
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non è il momento di giocare carte.' };
    }
    if (this.currentTurnId !== socketId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }
    if (this.mustCurrentPlayerCallLiar()) {
      return { ok: false, error: 'Tutti gli altri hanno finito le carte: devi dubitare!' };
    }
    if (!Array.isArray(cardIds) || cardIds.length < 1 || cardIds.length > 3) {
      return { ok: false, error: 'Puoi giocare da 1 a 3 carte.' };
    }

    const uniqueIds = [...new Set(cardIds)];
    if (uniqueIds.length !== cardIds.length) {
      return { ok: false, error: 'Carte duplicate non valide.' };
    }

    const player = this.players.find((p) => p.id === socketId);
    if (!player || !player.alive) return { ok: false, error: 'Giocatore non attivo.' };

    const selectedCards = [];
    for (const cid of uniqueIds) {
      const found = player.hand.find((c) => c.id === cid);
      if (!found) return { ok: false, error: 'Carta non trovata nella tua mano.' };
      selectedCards.push(found);
    }

    const hasDevil = selectedCards.some((c) => c.type === CARD_TYPES.DEVIL);
    if (hasDevil && selectedCards.length > 1) {
      return { ok: false, error: 'La Carta del Diavolo può essere giocata solo da sola!' };
    }

    const idSet = new Set(uniqueIds);
    player.hand = player.hand.filter((c) => !idSet.has(c.id));

    this.lastPlay = {
      playerId: socketId,
      cards: selectedCards,
      count: selectedCards.length
    };
    this.tablePileCount += selectedCards.length;
    player.stats.plays += 1;
    if (!hasDevil && selectedCards.some((c) => c.type !== this.tableCard && c.type !== CARD_TYPES.JOKER)) {
      player.stats.bluffs += 1;
    }

    const nextId = this.getNextTurnPlayerId(socketId);

    this.emitEvent('game:cardsPlayed', {
      playerId: socketId,
      playerName: player.name,
      seatIndex: player.seatIndex,
      count: selectedCards.length,
      tableCard: this.tableCard
    });

    if (!nextId) {
      this.triggerDeckReveal(socketId, true);
      return { ok: true };
    }

    this.currentTurnId = nextId;
    this.armTurn();
    this.room.onStateChange();
    this.maybeScheduleBotTurn();
    return { ok: true };
  }

  placeBid(socketId, rawQuantity, rawFace) {
    if (this.gameMode !== GAME_MODES.DICE) {
      return { ok: false, error: 'A questo tavolo si gioca a carte.' };
    }
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non è il momento di puntare.' };
    }
    if (this.currentTurnId !== socketId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }

    const quantity = Math.floor(Number(rawQuantity));
    const face = Math.floor(Number(rawFace));
    const totalDice = this.getAlivePlayers().length * 5;

    if (!Number.isFinite(quantity) || quantity < 1 || quantity > totalDice) {
      return { ok: false, error: `Quantità non valida (1–${totalDice}).` };
    }
    if (!Number.isFinite(face) || face < 1 || face > 6) {
      return { ok: false, error: 'Faccia del dado non valida (1–6).' };
    }

    if (this.currentBid) {
      const higherQty = quantity > this.currentBid.quantity;
      const sameQtyHigherFace = quantity === this.currentBid.quantity && face > this.currentBid.face;
      if (!higherQty && !sameQtyHigherFace) {
        return {
          ok: false,
          error: `Devi superare la puntata: ${this.currentBid.quantity} dadi da ${this.currentBid.face}.`
        };
      }
    }

    const player = this.players.find((p) => p.id === socketId);
    if (!player || !player.alive) return { ok: false, error: 'Giocatore non attivo.' };

    this.currentBid = {
      playerId: socketId,
      playerName: player.name,
      seatIndex: player.seatIndex,
      quantity,
      face
    };

    const nextId = this.getNextTurnPlayerId(socketId);
    this.currentTurnId = nextId || socketId;
    player.stats.plays += 1;
    if (player.dice.filter((d) => d === face || (face !== 1 && d === 1)).length === 0) player.stats.bluffs += 1;
    this.armTurn();

    this.emitEvent('game:bidPlaced', this.currentBid);
    this.room.onStateChange();
    this.maybeScheduleBotTurn();
    return { ok: true };
  }

  callSpotOn(challengerId) {
    if (this.gameMode !== GAME_MODES.DICE) {
      return { ok: false, error: '«Esatto!» vale solo ai dadi.' };
    }
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non puoi chiamare «Esatto!» adesso.' };
    }
    if (this.currentTurnId !== challengerId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }
    if (!this.currentBid || this.currentBid.playerId === challengerId) {
      return { ok: false, error: 'Non c’è ancora nessuna puntata.' };
    }

    this.triggerDiceReveal(challengerId, true);
    return { ok: true };
  }

  callLiar(challengerId) {
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non puoi dubitare adesso.' };
    }
    if (this.currentTurnId !== challengerId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }

    if (this.gameMode === GAME_MODES.DICE) {
      if (!this.currentBid || this.currentBid.playerId === challengerId) {
        return { ok: false, error: 'Non c’è ancora nessuna puntata.' };
      }
      this.triggerDiceReveal(challengerId, false);
      return { ok: true };
    }

    if (!this.lastPlay) {
      return { ok: false, error: 'Nessuno ha ancora giocato carte in questo giro.' };
    }
    if (this.lastPlay.playerId === challengerId) {
      return { ok: false, error: 'Non puoi accusare te stesso!' };
    }

    this.triggerDeckReveal(challengerId, false);
    return { ok: true };
  }

  triggerDeckReveal(challengerId, autoReveal = false) {
    this.phase = GAME_PHASES.REVEALING;
    this.room.cueScreens(this.tableIndex);
    this.clearTurnTimer();
    const accusedId = this.lastPlay.playerId;
    const playedCards = this.lastPlay.cards;

    const isDevil =
      !autoReveal &&
      playedCards.length === 1 &&
      playedCards[0].type === CARD_TYPES.DEVIL;

    let outcome = 'TRUTH';
    let victims = [];

    if (isDevil) {
      outcome = 'DEVIL';
      victims = this.getAlivePlayers()
        .filter((p) => p.id !== accusedId)
        .map((p) => p.id);
    } else {
      const allValid = playedCards.every(
        (c) => c.type === this.tableCard || c.type === CARD_TYPES.JOKER
      );
      if (allValid) {
        outcome = 'TRUTH';
        victims = [challengerId];
      } else {
        outcome = 'LIED';
        victims = [accusedId];
      }
    }

    this.revealData = {
      challengerId,
      accusedId,
      cards: playedCards,
      tableCard: this.tableCard,
      outcome,
      victims
    };
    if (this.room.teamsActive && isDevil) {
      const team = this.players.find((p) => p.id === accusedId)?.team;
      victims = victims.filter((id) => this.players.find((p) => p.id === id)?.team !== team);
      this.revealData.victims = victims;
    }
    this.rouletteQueue = [...victims];
    if (!autoReveal) this.scoreCall(challengerId, accusedId, outcome === 'LIED');
    this.lastLoserId = victims[0] || accusedId;

    this.room.onStateChange();
    this.emitEvent('game:liarCalled', this.revealData);
    this.emitEvent('game:challenged', this.revealData);

    const revealDelay = 2600 + playedCards.length * 450;
    this.schedule(() => {
      this.runNextRoulette();
    }, revealDelay);
  }

  scoreCall(callerId, accusedId, wasLie) {
    const caller = this.players.find((p) => p.id === callerId);
    const accused = this.players.find((p) => p.id === accusedId);
    if (caller) caller.stats[wasLie ? 'goodCalls' : 'badCalls'] += 1;
    if (accused && wasLie) accused.stats.caught += 1;
  }

  /** Mostra l'esito (vivo o morto) solo quando il client ha finito l'animazione, poi prosegue. */
  scheduleOutcome(target, revealMs, afterMs, next) {
    this.schedule(() => {
      target.dying = false;
      target.rolling = false;
      this.room.onStateChange();
      this.schedule(next, afterMs);
    }, revealMs);
  }

  runNextRoulette() {
    if (this.isDecided()) {
      this.finishMatch();
      return;
    }

    while (this.rouletteQueue.length > 0) {
      const nextTargetId = this.rouletteQueue.shift();
      const target = this.players.find((p) => p.id === nextTargetId && p.alive);
      if (!target) continue;

      this.phase = GAME_PHASES.ROULETTE;
      const chamberBefore = target.chambersFired;
      const fired = chamberBefore === target.bulletChamber;
      target.chambersFired += 1;
      target.stats.risks += 1;
      target.rolling = true;
      if (fired) {
        target.alive = false;
        target.dying = true;
        target.stats.outRound = this.roundNumber;
      }

      this.currentRoulette = {
        targetId: target.id,
        targetName: target.name,
        seatIndex: target.seatIndex,
        chamberNumber: target.chambersFired,
        fired,
        isDevil: this.revealData?.outcome === 'DEVIL'
      };

      this.room.onStateChange();
      this.emitEvent('game:roulette', this.currentRoulette);

      this.scheduleOutcome(target, ROULETTE_REVEAL_MS, fired ? 2100 : 1300, () => this.afterRouletteStep());
      return;
    }

    this.startRound();
  }

  afterRouletteStep() {
    for (const p of this.players) p.dying = p.rolling = false;
    if (this.isDecided()) {
      this.finishMatch();
      return;
    }

    if (this.rouletteQueue.length > 0) {
      this.runNextRoulette();
    } else {
      this.startRound();
    }
  }

  triggerDiceReveal(challengerId, isSpotOn = false) {
    this.phase = GAME_PHASES.REVEALING;
    this.room.cueScreens(this.tableIndex);
    this.clearTurnTimer();
    const bidderId = this.currentBid.playerId;
    const targetFace = this.currentBid.face;
    const bidQty = this.currentBid.quantity;

    const alive = this.getAlivePlayers();
    let actualCount = 0;
    const allDice = {};

    for (const p of alive) {
      allDice[p.id] = [...p.dice];
      for (const d of p.dice) {
        if (d === targetFace || (targetFace !== 1 && d === 1)) {
          actualCount += 1;
        }
      }
    }

    let outcome = 'LIED';
    let victims = [];

    if (isSpotOn) {
      if (actualCount === bidQty) {
        outcome = 'SPOT_ON_HIT';
        const team = this.room.teamsActive ? alive.find((p) => p.id === challengerId)?.team : null;
        victims = alive.filter((p) => p.id !== challengerId && (team === null || p.team !== team)).map((p) => p.id);
      } else {
        outcome = 'SPOT_ON_MISS';
        victims = [challengerId];
      }
    } else if (actualCount >= bidQty) {
      outcome = 'TRUTH';
      victims = [challengerId];
    } else {
      outcome = 'LIED';
      victims = [bidderId];
    }

    this.diceRevealData = {
      challengerId,
      bidderId,
      quantity: bidQty,
      face: targetFace,
      actualCount,
      allDice,
      outcome,
      victims
    };
    this.poisonQueue = [...victims];
    if (!isSpotOn) this.scoreCall(challengerId, bidderId, outcome === 'LIED');
    else {
      const caller = this.players.find((p) => p.id === challengerId);
      if (caller) caller.stats[outcome === 'SPOT_ON_HIT' ? 'goodCalls' : 'badCalls'] += 1;
    }
    this.lastLoserId = victims[0] || bidderId;

    this.room.onStateChange();
    this.emitEvent('game:diceReveal', this.diceRevealData);

    this.schedule(() => {
      this.runNextPoison();
    }, 3600);
  }

  runNextPoison() {
    if (this.isDecided()) {
      this.finishMatch();
      return;
    }

    while (this.poisonQueue.length > 0) {
      const nextTargetId = this.poisonQueue.shift();
      const target = this.players.find((p) => p.id === nextTargetId && p.alive);
      if (!target) continue;

      this.phase = GAME_PHASES.POISON;
      target.poisonDrunk += 1;
      const fatal = target.poisonDrunk >= this.rules.vials;
      target.stats.risks += 1;
      target.rolling = true;
      if (fatal) {
        target.alive = false;
        target.dying = true;
        target.stats.outRound = this.roundNumber;
      }

      this.currentPoison = {
        targetId: target.id,
        targetName: target.name,
        seatIndex: target.seatIndex,
        poisonNumber: target.poisonDrunk,
        fatal,
        isSpotOn: this.diceRevealData?.outcome === 'SPOT_ON_HIT'
      };

      this.room.onStateChange();
      this.emitEvent('game:poison', this.currentPoison);

      this.scheduleOutcome(target, POISON_REVEAL_MS, fatal ? 2100 : 1300, () => this.afterPoisonStep());
      return;
    }

    this.startRound();
  }

  afterPoisonStep() {
    for (const p of this.players) p.dying = p.rolling = false;
    if (this.isDecided()) {
      this.finishMatch();
      return;
    }

    if (this.poisonQueue.length > 0) {
      this.runNextPoison();
    } else {
      this.startRound();
    }
  }

  handlePlayerRemoved(removed, wasCurrentTurn, nextCandidateId) {
    if (this.phase === GAME_PHASES.LOBBY || this.phase === GAME_PHASES.MATCH_OVER) return;
    const alive = this.getAlivePlayers();
    if (this.isDecided(alive)) {
      this.clearTimers();
      this.finishMatch(false);
      return;
    }

    if (this.phase === GAME_PHASES.DEALING) {
      if (wasCurrentTurn) {
        this.currentTurnId =
          (nextCandidateId && this.players.some((p) => p.id === nextCandidateId && p.alive)
            ? nextCandidateId
            : alive[0]?.id) || null;
      }
      return;
    }

    if (this.phase === GAME_PHASES.PLAYING) {
      if (
        wasCurrentTurn ||
        this.lastPlay?.playerId === removed.id ||
        this.currentBid?.playerId === removed.id
      ) {
        this.clearTimers();
        this.emitEvent('system:notice', { text: `${removed.name} ha lasciato il tavolo. Si ricomincia il giro.` });
        this.startRound();
        return;
      }
    } else if (this.phase === GAME_PHASES.ROULETTE) {
      this.rouletteQueue = this.rouletteQueue.filter((id) => id !== removed.id);
      if (this.currentRoulette?.targetId === removed.id) {
        this.clearTimers();
        this.afterRouletteStep();
      }
    } else if (this.phase === GAME_PHASES.POISON) {
      this.poisonQueue = this.poisonQueue.filter((id) => id !== removed.id);
      if (this.currentPoison?.targetId === removed.id) {
        this.clearTimers();
        this.afterPoisonStep();
      }
    }
  }
}

export class GameRoom {
  constructor(
    code,
    hostSocketId,
    hostName,
    preferredChar,
    devilMode = false,
    onStateChange = () => {},
    onEvent = () => {},
    gameMode = GAME_MODES.DECK,
    options = {}
  ) {
    this.code = code;
    this.hostId = hostSocketId;
    this.gameMode = gameMode === GAME_MODES.DICE ? GAME_MODES.DICE : GAME_MODES.DECK;
    this.devilMode = Boolean(devilMode);
    this.maxPlayers = clampMaxPlayers(options?.maxPlayers ?? DEFAULT_MAX_PLAYERS);
    this.tableLayout = options?.tableLayout === TABLE_LAYOUTS.MULTI ? TABLE_LAYOUTS.MULTI : TABLE_LAYOUTS.SINGLE;
    this.inMatch = false;
    this.rules = normalizeRules({ turnSeconds: 0, ...(options?.rules || {}) });
    this.isPublic = Boolean(options?.isPublic);
    this.speed = 1;
    this.holdUntil = 0;

    this.players = [];
    this.spectators = []; // chi guarda: arrivati a partita iniziata, o esclusi dalla finale
    this.isFinal = false;
    this.tables = [new TableEngine(this, 0)];
    this.spectateMap = new Map(); // viewerId -> viewingTableIndex
    this.botLookInterval = null;
    this.onStateChange = onStateChange;
    this.onEvent = onEvent;

    // un computer che fa da schermo per tutti comanda la stanza ma non si siede mai
    if (options?.hostPlays === false) {
      Object.assign(this.addSpectator(hostSocketId, hostName).player, { screen: true, autoTable: true, characterId: preferredChar });
    } else this.addPlayer(hostSocketId, hostName, preferredChar, false);
  }

  // Backward-compatible accessors proxied to primary table (table 0)
  get phase() { return this.tables[0].phase; }
  set phase(v) { this.tables[0].phase = v; }
  get roundNumber() { return this.tables[0].roundNumber; }
  set roundNumber(v) { this.tables[0].roundNumber = v; }
  get tableCard() { return this.tables[0].tableCard; }
  set tableCard(v) { this.tables[0].tableCard = v; }
  get lastPlay() { return this.tables[0].lastPlay; }
  set lastPlay(v) { this.tables[0].lastPlay = v; }
  get tablePileCount() { return this.tables[0].tablePileCount; }
  set tablePileCount(v) { this.tables[0].tablePileCount = v; }
  get currentBid() { return this.tables[0].currentBid; }
  set currentBid(v) { this.tables[0].currentBid = v; }
  get currentTurnId() { return this.tables[0].currentTurnId; }
  set currentTurnId(v) { this.tables[0].currentTurnId = v; }
  get revealData() { return this.tables[0].revealData; }
  set revealData(v) { this.tables[0].revealData = v; }
  get diceRevealData() { return this.tables[0].diceRevealData; }
  set diceRevealData(v) { this.tables[0].diceRevealData = v; }
  get rouletteQueue() { return this.tables[0].rouletteQueue; }
  set rouletteQueue(v) { this.tables[0].rouletteQueue = v; }
  get currentRoulette() { return this.tables[0].currentRoulette; }
  set currentRoulette(v) { this.tables[0].currentRoulette = v; }
  get poisonQueue() { return this.tables[0].poisonQueue; }
  set poisonQueue(v) { this.tables[0].poisonQueue = v; }
  get currentPoison() { return this.tables[0].currentPoison; }
  set currentPoison(v) { this.tables[0].currentPoison = v; }
  get winnerId() { return this.tables[0].winnerId; }
  set winnerId(v) { this.tables[0].winnerId = v; }
  get lastLoserId() { return this.tables[0].lastLoserId; }
  set lastLoserId(v) { this.tables[0].lastLoserId = v; }
  get timers() { return this.tables[0].timers; }
  set timers(v) { this.tables[0].timers = v; }

  get teamsActive() {
    return this.rules.teams && this.inMatch && this.tables.length === 1 && this.players.length >= 4 && this.players.length % 2 === 0;
  }

  resetPlayer(p) {
    p.alive = true;
    p.dying = false;
    p.rolling = false;
    p.chambersFired = 0;
    p.bulletChamber = Math.floor(Math.random() * this.rules.chambers);
    p.poisonDrunk = 0;
    p.hand = [];
    p.dice = [];
    p.stats = newStats();
  }

  setRules(requesterId, raw) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può cambiare le regole.' };
    if (this.inMatch) return { ok: false, error: 'Puoi cambiare le regole solo prima di iniziare.' };
    this.rules = normalizeRules(raw, this.rules);
    if (raw && 'isPublic' in raw) this.isPublic = Boolean(raw.isPublic);
    return { ok: true };
  }

  addSpectator(id, name) {
    if (this.spectators.filter((s) => !s.screen).length >= 12) return { ok: false, error: 'Ci sono già troppi spettatori.' };
    const spectator = { id, name: String(name || '').trim().slice(0, 18) || 'Spettatore', connected: true, isBot: false };
    this.spectators.push(spectator);
    return { ok: true, player: spectator, spectating: true };
  }

  /** Rimette al tavolo gli spettatori finché ci sono posti. Chi era già seduto ha la precedenza. */
  seatSpectators() {
    const waiting = this.spectators.filter((s) => !s.screen);
    this.spectators = this.spectators.filter((s) => s.screen);
    waiting.sort((a, b) => Number(Boolean(b.seated)) - Number(Boolean(a.seated)));
    for (const s of waiting) {
      if (this.players.length >= this.maxPlayers) {
        if (!s.isBot) {
          const bot = this.players.findLastIndex((p) => p.isBot);
          if (bot === -1) { this.spectators.push(s); continue; }
          this.players.splice(bot, 1);
        } else continue;
      }
      if (s.seated) {
        s.seated.connected = s.connected;
        this.players.push(s.seated);
      } else {
        const res = this.addPlayer(s.id, s.name, s.characterId, s.isBot);
        if (res.ok) res.player.connected = s.connected;
      }
    }
  }

  setConnected(id, connected) {
    const person = this.players.find((p) => p.id === id) || this.spectators.find((p) => p.id === id);
    if (!person) return false;
    person.connected = connected;
    const table = this.getTableForPlayer(id);
    if (table?.currentTurnId === id) table.armTurn();
    return true;
  }

  /** Il computer che ospita passa da giocatore a schermo per tutti, o viceversa, senza rifare la stanza. */
  setHostPlays(requesterId, plays) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può scegliere se giocare o guardare.' };
    if (this.inMatch) return { ok: false, error: 'Puoi cambiare solo prima di iniziare.' };
    const seated = this.players.find((p) => p.id === requesterId);
    if (Boolean(seated) === Boolean(plays)) return { ok: true };
    if (seated) {
      const res = this.addSpectator(requesterId, seated.name);
      if (!res.ok) return res;
      Object.assign(res.player, { screen: true, autoTable: true, characterId: seated.characterId });
      this.players = this.players.filter((p) => p !== seated);
      this.syncLobbyTables(false);
      return { ok: true };
    }
    const watching = this.spectators.find((s) => s.id === requesterId);
    const res = this.addPlayer(requesterId, watching?.name, watching?.characterId);
    if (res.ok) this.spectators = this.spectators.filter((s) => s !== watching);
    return res.ok ? { ok: true } : res;
  }

  /** Il collegamento di tutti è caduto: per un po' nessun posto si perde e nessun turno si gioca da solo. */
  holdSeats(ms) {
    this.holdUntil = Date.now() + ms;
    for (const table of this.tables) {
      if (this.players.find((p) => p.id === table.currentTurnId)?.connected === false) table.armTurn();
    }
  }

  /** Lo schermo per tutti va dove succede qualcosa, ma non lascia a metà la scena che sta mostrando. */
  cueScreens(tableIndex) {
    if (this.tables.length < 2) return;
    for (const s of this.spectators) {
      if (!s.screen || !s.autoTable) continue;
      const seen = this.tables[this.getViewingTable(s.id)];
      const busy = DRAMA.has(seen.phase) || (seen.phase === GAME_PHASES.MATCH_OVER && Date.now() - seen.endedAt < WINNER_ON_SCREEN_MS);
      if (seen.tableIndex === tableIndex || !busy) this.spectateMap.set(s.id, tableIndex);
    }
  }

  leaveFinishedTable(tableIndex) {
    const next = this.tables.find((t) => t.phase !== GAME_PHASES.MATCH_OVER);
    if (!next) return;
    for (const s of this.spectators) {
      if (s.screen && s.autoTable && this.getViewingTable(s.id) === tableIndex) this.spectateMap.set(s.id, next.tableIndex);
    }
    this.onStateChange();
  }

  setAutoTable(viewerId) {
    const screen = this.spectators.find((s) => s.id === viewerId && s.screen);
    if (!screen) return { ok: false, error: 'Giocatore non trovato.' };
    screen.autoTable = true;
    if (this.tables[this.getViewingTable(viewerId)]?.phase === GAME_PHASES.MATCH_OVER) this.leaveFinishedTable(this.getViewingTable(viewerId));
    return { ok: true };
  }

  getViewingTable(viewerId) {
    if (this.spectateMap.has(viewerId)) return this.spectateMap.get(viewerId);
    return this.players.find((p) => p.id === viewerId)?.tableIndex ?? 0;
  }

  kickPlayer(requesterId, targetId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può allontanare un giocatore.' };
    if (targetId === requesterId) return { ok: false, error: 'Non puoi allontanare te stesso.' };
    const target = this.players.find((p) => p.id === targetId) || this.spectators.find((p) => p.id === targetId);
    if (!target) return { ok: false, error: 'Giocatore non trovato.' };
    this.removePlayer(targetId);
    return { ok: true, target };
  }

  silencePlayer(requesterId, targetId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può silenziare un giocatore.' };
    const target = this.players.find((p) => p.id === targetId) || this.spectators.find((p) => p.id === targetId);
    if (!target || targetId === requesterId) return { ok: false, error: 'Giocatore non trovato.' };
    target.silenced = !target.silenced;
    return { ok: true };
  }

  /** Se nessun umano è più in gioco, il resto della partita scorre veloce. */
  canFastForward() {
    if (!this.inMatch || this.speed > 1 || this.isAllTablesFinished()) return false;
    return !this.players.some((p) => !p.isBot && (p.alive || p.dying) &&
      this.tables[p.tableIndex]?.phase !== GAME_PHASES.MATCH_OVER);
  }

  fastForward(requesterId) {
    if (![...this.players, ...this.spectators].some((p) => p.id === requesterId)) {
      return { ok: false, error: 'Non sei a nessun tavolo.' };
    }
    if (!this.canFastForward()) return { ok: false, error: 'C’è ancora qualcuno in gioco: niente avanti veloce.' };
    this.speed = FAST_FORWARD_SPEED;
    return { ok: true };
  }

  /** Torneo: i vincitori dei tavoli paralleli si sfidano a un tavolo solo. */
  startFinal(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può avviare la finale.' };
    const winners = this.tables.map((t) => t.players.find((p) => p.id === t.winnerId)).filter(Boolean);
    if (!this.canStartFinal()) return { ok: false, error: 'La finale si gioca quando tutti i tavoli hanno un vincitore.' };
    this.clearTimers();
    this.spectateMap.clear();
    for (const p of this.players) {
      if (winners.includes(p)) continue;
      this.spectators.push({ id: p.id, name: p.name, connected: p.connected, isBot: p.isBot, seated: p, silenced: p.silenced });
    }
    this.players = winners;
    winners.forEach((p, i) => { p.tableIndex = 0; p.seatIndex = i; });
    this.tables.length = 1;
    this.isFinal = true;
    this.speed = 1;
    this.tables[0].resetStateToLobby();
    this.tables[0].startMatchOnTable();
    return { ok: true };
  }

  canStartFinal() {
    return this.inMatch && this.tables.length > 1 && this.isAllTablesFinished() &&
      this.tables.filter((t) => t.winnerId).length > 1;
  }

  clearTimers() {
    for (const t of this.tables) t.clearTimers();
  }

  destroy() {
    this.clearTimers();
    if (this.botLookInterval) {
      clearInterval(this.botLookInterval);
      this.botLookInterval = null;
    }
  }

  schedule(fn, ms) {
    const table0 = this.tables[0];
    const t = setTimeout(() => {
      table0.timers = table0.timers.filter((x) => x !== t);
      guarded(fn);
    }, ms);
    table0.timers.push(t);
    return t;
  }

  getPlayersForTable(tableIndex) {
    return this.players
      .filter((p) => p.tableIndex === tableIndex)
      .sort((a, b) => a.seatIndex - b.seatIndex);
  }

  getTableForPlayer(playerId) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return this.tables[0];
    return this.tables[p.tableIndex] || this.tables[0];
  }

  computeDesiredTableCount(playerCount = this.players.length) {
    if (this.tableLayout !== TABLE_LAYOUTS.MULTI) return 1;
    return splitTables(playerCount).length;
  }

  syncLobbyTables(rebalanceAll = false) {
    const desiredCount = this.computeDesiredTableCount(this.players.length);
    while (this.tables.length < desiredCount) {
      this.tables.push(new TableEngine(this, this.tables.length));
    }
    while (this.tables.length > desiredCount) {
      const removed = this.tables.pop();
      removed.clearTimers();
    }

    if (this.tableLayout === TABLE_LAYOUTS.SINGLE) {
      this.players.forEach((p, idx) => {
        p.tableIndex = 0;
        p.seatIndex = idx;
      });
      return;
    }

    if (rebalanceAll) {
      // Distribute evenly round-robin across active tables so tables are balanced (e.g. 4+4+4 or 3+3+2)
      const counters = Array(desiredCount).fill(0);
      this.players.forEach((p, idx) => {
        const ti = idx % desiredCount;
        p.tableIndex = ti;
        p.seatIndex = counters[ti]++;
      });
      return;
    }

    // Clamp out-of-range tableIndex and ensure no table exceeds 4 seats
    const buckets = Array.from({ length: desiredCount }, () => []);
    for (const p of this.players) {
      let ti = Math.max(0, Math.min(desiredCount - 1, p.tableIndex || 0));
      if (buckets[ti].length >= MAX_PLAYERS_PER_PARALLEL_TABLE) {
        // Find table with fewest players
        ti = buckets.reduce((best, arr, idx) => (arr.length < buckets[best].length ? idx : best), 0);
      }
      p.tableIndex = ti;
      buckets[ti].push(p);
    }
    for (let ti = 0; ti < buckets.length; ti++) {
      buckets[ti].forEach((p, sIdx) => {
        p.seatIndex = sIdx;
      });
    }
  }

  ensureBotLookLoop() {
    const hasBots = this.players.some((p) => p.isBot);
    if (!hasBots) {
      if (this.botLookInterval) {
        clearInterval(this.botLookInterval);
        this.botLookInterval = null;
      }
      return;
    }
    if (this.botLookInterval) return;

    this.botLookInterval = setInterval(() => {
      if (!this.inMatch) return;
      for (const table of this.tables) {
        if (table.phase === GAME_PHASES.LOBBY || table.phase === GAME_PHASES.MATCH_OVER) continue;
        const tPlayers = table.players;
        const n = Math.max(2, tPlayers.length);

        for (const bot of tPlayers) {
          if (!bot.isBot || !bot.alive) continue;
          const targetId =
            Math.random() < 0.55
              ? table.currentTurnId
              : table.lastPlay?.playerId || table.currentBid?.playerId || null;

          let yaw = (Math.random() - 0.5) * 0.9;
          let pitch = (Math.random() - 0.5) * 0.25;

          if (targetId && targetId !== bot.id) {
            const target = tPlayers.find((p) => p.id === targetId);
            if (target) {
              // Generalized angular offset around any N-seat circular table
              const rel = ((target.seatIndex - bot.seatIndex + n) % n) / n; // 0..1
              const signed = rel <= 0.5 ? rel : rel - 1; // -0.5..0.5
              yaw = Math.max(-1.15, Math.min(1.15, signed * 2.1 + (Math.random() - 0.5) * 0.14));
              pitch = -0.05;
            }
          } else if (targetId === bot.id) {
            yaw = (Math.random() - 0.5) * 0.25;
            pitch = 0.32;
          }

          this.onEvent('player:look', { playerId: bot.id, yaw, pitch, tableIndex: table.tableIndex });
        }
      }
    }, 1100);
  }

  getFreeSeatIndex(tableIndex = 0) {
    const limit = this.tableLayout === TABLE_LAYOUTS.MULTI ? MAX_PLAYERS_PER_PARALLEL_TABLE : this.maxPlayers;
    const taken = new Set(this.players.filter((p) => p.tableIndex === tableIndex).map((p) => p.seatIndex));
    for (let i = 0; i < limit; i++) {
      if (!taken.has(i)) return i;
    }
    return -1;
  }

  pickTargetTableForNewPlayer() {
    if (this.tableLayout !== TABLE_LAYOUTS.MULTI) return 0;
    const desiredCount = this.computeDesiredTableCount(this.players.length + 1);
    while (this.tables.length < desiredCount) {
      this.tables.push(new TableEngine(this, this.tables.length));
    }
    // Put new player at the table with the fewest players (balanced fill)
    let bestTable = 0;
    let bestCount = Infinity;
    for (let ti = 0; ti < desiredCount; ti++) {
      const c = this.players.filter((p) => p.tableIndex === ti).length;
      if (c < MAX_PLAYERS_PER_PARALLEL_TABLE && c < bestCount) {
        bestCount = c;
        bestTable = ti;
      }
    }
    return bestTable;
  }

  getFreeVariantForCharacter(characterId, excludePlayerId = null) {
    const usedVariants = new Set(
      this.players
        .filter((p) => p.id !== excludePlayerId && p.characterId === characterId)
        .map((p) => p.variantIndex ?? 0)
    );
    for (let v = 0; v < CHARACTER_VARIANTS.length; v++) {
      if (!usedVariants.has(v)) return v;
    }
    return this.players.filter((p) => p.characterId === characterId).length % CHARACTER_VARIANTS.length;
  }

  getFreeCharacterAndVariant(preferred) {
    const countByChar = new Map(CHARACTERS.map((c) => [c.id, 0]));
    for (const p of this.players) {
      countByChar.set(p.characterId, (countByChar.get(p.characterId) || 0) + 1);
    }

    if (preferred && CHARACTERS.some((c) => c.id === preferred)) {
      const maxPerChar = this.maxPlayers <= 4 ? 1 : CHARACTER_VARIANTS.length;
      if ((countByChar.get(preferred) || 0) < maxPerChar) {
        return {
          characterId: preferred,
          variantIndex: this.getFreeVariantForCharacter(preferred)
        };
      }
    }

    // Pick the least-used character first for maximum visual diversity around the table
    const minCount = Math.min(...countByChar.values());
    const least = CHARACTERS.filter((c) => countByChar.get(c.id) === minCount);
    const bestChar = least[Math.floor(Math.random() * least.length)].id;
    return {
      characterId: bestChar,
      variantIndex: this.getFreeVariantForCharacter(bestChar)
    };
  }

  addPlayer(socketId, rawName, preferredChar, isBot = false) {
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'La partita è già in corso.', canSpectate: true };
    }
    if (this.players.length >= this.maxPlayers) {
      return { ok: false, error: `Il tavolo è pieno (massimo ${this.maxPlayers} giocatori).` };
    }

    const tableIndex = this.pickTargetTableForNewPlayer();
    const seatIndex = this.getFreeSeatIndex(tableIndex);
    const { characterId, variantIndex } = this.getFreeCharacterAndVariant(preferredChar);
    const fallbackName = isBot
      ? getBotProfile(characterId, variantIndex).name
      : `Giocatore ${this.players.length + 1}`;
    const name = String(rawName || '').trim().slice(0, 18) || fallbackName;

    const player = {
      id: socketId,
      name,
      tableIndex,
      seatIndex: seatIndex >= 0 ? seatIndex : this.players.filter((p) => p.tableIndex === tableIndex).length,
      characterId,
      variantIndex,
      alive: true,
      chambersFired: 0,
      bulletChamber: 0,
      poisonDrunk: 0,
      hand: [],
      dice: [],
      team: 0,
      connected: true,
      silenced: false,
      stats: newStats(),
      // bot sempre muti; gli umani finché non accendono il microfono
      muted: true,
      isBot: Boolean(isBot)
    };

    this.players.push(player);
    this.syncLobbyTables(false);
    this.players.sort((a, b) => (a.tableIndex - b.tableIndex) || (a.seatIndex - b.seatIndex));
    this.ensureBotLookLoop();
    return { ok: true, player };
  }

  setMaxPlayers(requesterId, rawMax) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può cambiare la capienza.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'Puoi cambiare la capienza solo prima di iniziare.' };
    }
    const nextMax = clampMaxPlayers(rawMax);
    const humans = this.players.filter((p) => !p.isBot).length;
    if (nextMax < humans) {
      return { ok: false, error: `Ci sono già ${humans} persone al tavolo.` };
    }
    this.maxPlayers = nextMax;
    // Trim excess bots if maxPlayers decreased
    while (this.players.length > this.maxPlayers) {
      const botIdx = [...this.players].reverse().findIndex((p) => p.isBot);
      if (botIdx === -1) break;
      const realIdx = this.players.length - 1 - botIdx;
      this.players.splice(realIdx, 1);
    }
    this.syncLobbyTables(true);
    this.ensureBotLookLoop();
    return { ok: true, maxPlayers: this.maxPlayers };
  }

  setTableLayout(requesterId, layout) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può cambiare disposizione tavoli.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'Puoi cambiare disposizione tavoli solo prima di iniziare.' };
    }
    if (layout !== TABLE_LAYOUTS.SINGLE && layout !== TABLE_LAYOUTS.MULTI) {
      return { ok: false, error: 'Disposizione tavoli non valida.' };
    }
    this.tableLayout = layout;
    this.syncLobbyTables(true);
    return { ok: true, tableLayout: this.tableLayout };
  }

  movePlayerToTable(requesterId, targetPlayerId, targetTableIndex) {
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'Puoi cambiare tavolo solo prima di iniziare.' };
    }
    if (this.tableLayout !== TABLE_LAYOUTS.MULTI) {
      return { ok: false, error: 'Siete tutti sullo stesso tavolo unico.' };
    }
    const playerId = targetPlayerId || requesterId;
    if (playerId !== requesterId && requesterId !== this.hostId) {
      return { ok: false, error: 'Solo chi ha aperto il tavolo può spostare gli altri giocatori.' };
    }
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'Giocatore non trovato.' };

    const ti = Math.floor(Number(targetTableIndex));
    if (!Number.isFinite(ti) || ti < 0 || ti >= this.tables.length) {
      return { ok: false, error: 'Tavolo di destinazione non valido.' };
    }
    if (player.tableIndex === ti) return { ok: true };

    const targetCount = this.players.filter((p) => p.tableIndex === ti).length;
    if (targetCount >= MAX_PLAYERS_PER_PARALLEL_TABLE) {
      return { ok: false, error: `Tavolo ${ti + 1} è già pieno (4/4).` };
    }

    player.tableIndex = ti;
    this.syncLobbyTables(false);
    this.players.sort((a, b) => (a.tableIndex - b.tableIndex) || (a.seatIndex - b.seatIndex));
    return { ok: true };
  }

  setSpectateTable(viewerId, targetTableIndex) {
    const ti = Math.floor(Number(targetTableIndex));
    if (!Number.isFinite(ti) || ti < 0 || ti >= this.tables.length) {
      return { ok: false, error: 'Tavolo non valido.' };
    }
    const viewer = this.players.find((p) => p.id === viewerId);
    const watching = this.spectators.find((p) => p.id === viewerId);
    if (!viewer && !watching) return { ok: false, error: 'Giocatore non trovato.' };
    if (watching) watching.autoTable = false;
    if (ti === (viewer?.tableIndex ?? 0)) {
      this.spectateMap.delete(viewerId);
    } else {
      this.spectateMap.set(viewerId, ti);
    }
    return { ok: true, viewingTableIndex: ti };
  }

  setDevilMode(requesterId, devilMode) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può cambiare le regole.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi cambiare le regole solo prima di iniziare.' };
    this.devilMode = Boolean(devilMode);
    return { ok: true };
  }

  setGameMode(requesterId, mode) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può cambiare modalità.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi cambiare modalità solo prima di iniziare.' };
    if (mode !== GAME_MODES.DECK && mode !== GAME_MODES.DICE) {
      return { ok: false, error: 'Modalità non valida.' };
    }
    this.gameMode = mode;
    return { ok: true };
  }

  addBot(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può aggiungere bot.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi aggiungere bot solo prima di iniziare.' };
    if (this.players.length >= this.maxPlayers) {
      return { ok: false, error: `Il tavolo è già pieno (${this.maxPlayers}/${this.maxPlayers}).` };
    }

    const { characterId, variantIndex } = this.getFreeCharacterAndVariant();
    const profile = getBotProfile(characterId, variantIndex);
    const botId = `bot_${characterId}_${variantIndex}_${Math.random().toString(36).slice(2, 6)}`;
    const res = this.addPlayer(botId, profile.name, characterId, true);
    return res.ok ? { ok: true } : res;
  }

  removeBot(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può rimuovere bot.' };
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi rimuovere bot solo prima di iniziare.' };
    const bot = [...this.players].reverse().find((p) => p.isBot);
    if (!bot) return { ok: false, error: 'Nessun bot presente al tavolo.' };
    this.players = this.players.filter((p) => p.id !== bot.id);
    this.syncLobbyTables(false);
    this.ensureBotLookLoop();
    return { ok: true };
  }

  fillWithBots(targetCount = this.maxPlayers) {
    const goal = Math.min(this.maxPlayers, Math.max(2, Number(targetCount) || this.maxPlayers));
    while (this.players.length < goal) {
      const res = this.addBot(this.hostId);
      if (!res.ok) break;
    }
    if (this.tableLayout === TABLE_LAYOUTS.MULTI) {
      this.syncLobbyTables(true);
    }
  }

  selectCharacter(socketId, characterId) {
    if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'Non puoi cambiare personaggio a partita iniziata.' };
    }
    if (!CHARACTERS.some((c) => c.id === characterId)) {
      return { ok: false, error: 'Personaggio non valido.' };
    }
    const player = this.players.find((p) => p.id === socketId);
    if (!player) return { ok: false, error: 'Giocatore non trovato.' };

    // Classic 4-seat mode keeps strict 1-human-per-character rule
    if (this.maxPlayers <= 4) {
      const holder = this.players.find((p) => p.id !== socketId && p.characterId === characterId);
      if (holder) {
        if (holder.isBot) {
          const oldChar = player.characterId;
          holder.characterId = oldChar;
          holder.variantIndex = 0;
          holder.name = getBotProfile(oldChar, 0).name;
          player.characterId = characterId;
          player.variantIndex = 0;
          return { ok: true };
        }
        return { ok: false, error: 'Personaggio già scelto da un altro giocatore.' };
      }
      player.characterId = characterId;
      player.variantIndex = 0;
      return { ok: true };
    }

    // Extended 5-12 player mode allows up to 3 distinct style variants per character!
    const sameCharHumans = this.players.filter((p) => p.id !== socketId && !p.isBot && p.characterId === characterId);
    if (sameCharHumans.length >= CHARACTER_VARIANTS.length) {
      return { ok: false, error: `Tutte e ${CHARACTER_VARIANTS.length} le varianti di questo personaggio sono già occupate.` };
    }

    // If all 3 variants are taken including a bot, swap one bot to player's old character
    const sameCharAll = this.players.filter((p) => p.id !== socketId && p.characterId === characterId);
    if (sameCharAll.length >= CHARACTER_VARIANTS.length) {
      const botHolder = sameCharAll.find((p) => p.isBot);
      if (botHolder) {
        const oldChar = player.characterId;
        const oldVar = player.variantIndex;
        botHolder.characterId = oldChar;
        botHolder.variantIndex = oldVar;
        botHolder.name = getBotProfile(oldChar, oldVar).name;
      }
    }

    player.characterId = characterId;
    player.variantIndex = this.getFreeVariantForCharacter(characterId, socketId);
    return { ok: true };
  }

  removePlayer(socketId) {
    const watching = this.spectators.findIndex((p) => p.id === socketId);
    if (watching !== -1) {
      this.spectators.splice(watching, 1);
      this.spectateMap.delete(socketId);
      return this.settleRoomAfterExit(socketId);
    }
    const idx = this.players.findIndex((p) => p.id === socketId);
    if (idx === -1) return false;

    const table = this.getTableForPlayer(socketId);
    const wasCurrentTurn = table.currentTurnId === socketId;
    const nextCandidateId = wasCurrentTurn ? table.getNextTurnPlayerId(socketId) : null;
    const [removed] = this.players.splice(idx, 1);
    this.spectateMap.delete(socketId);

    if (this.settleRoomAfterExit(socketId)) return true;

    if (!this.inMatch) {
      this.syncLobbyTables(false);
    } else {
      table.handlePlayerRemoved(removed, wasCurrentTurn, nextCandidateId);
    }

    return false;
  }

  /** Passa il ruolo di host o chiude la stanza. Restituisce true se è rimasta vuota. */
  settleRoomAfterExit(leftId) {
    const humans = [...this.players, ...this.spectators].filter((p) => !p.isBot);
    if (humans.length === 0) {
      this.destroy();
      return true;
    }
    if (this.hostId === leftId) {
      this.hostId = (humans.find((p) => p.connected !== false) || humans[0]).id;
    }
    return false;
  }

  isAllTablesFinished() {
    return this.tables.length > 0 && this.tables.every((t) => t.phase === GAME_PHASES.MATCH_OVER);
  }

  getAlivePlayers() {
    return this.tables[0].getAlivePlayers();
  }

  getActiveCardHolders() {
    return this.tables[0].getActiveCardHolders();
  }

  mustCurrentPlayerCallLiar() {
    return this.tables[0].mustCurrentPlayerCallLiar();
  }

  startMatch(requesterId, { rematch = false, tableLayout = null } = {}) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può avviare la partita.' };
    if (tableLayout && !Object.hasOwn(TABLE_LAYOUTS, String(tableLayout))) return { ok: false, error: 'Disposizione tavoli non valida.' };
    if (rematch) {
      if (this.tableLayout === TABLE_LAYOUTS.MULTI) {
        if (!this.isAllTablesFinished()) {
          return { ok: false, error: 'Attendi che tutti i tavoli terminino la partita per la rivincita.' };
        }
      } else if (this.phase !== GAME_PHASES.MATCH_OVER) {
        return { ok: false, error: 'Puoi chiedere la rivincita solo a partita conclusa.' };
      }
    } else if (this.inMatch || this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'La partita è già in corso.' };
    }
    const waiting = rematch ? this.spectators.filter((s) => !s.screen).length : 0;
    if (this.players.length + waiting < 2) return { ok: false, error: 'Servono almeno 2 giocatori al tavolo.' };
    if (waiting) {
      // chi guardava si siede prima della rivincita
      this.inMatch = false;
      this.tables[0].phase = GAME_PHASES.LOBBY;
      this.seatSpectators();
      this.syncLobbyTables(this.isFinal);
    }
    this.isFinal = false;
    this.speed = 1;
    if (tableLayout && tableLayout !== this.tableLayout) {
      this.tableLayout = tableLayout;
      this.syncLobbyTables(true);
    }

    // Ensure every active table has at least 2 players before starting
    if (this.tableLayout === TABLE_LAYOUTS.MULTI) {
      const desired = this.computeDesiredTableCount(this.players.length);
      const anyUnderfilled =
        this.tables.length !== desired ||
        this.tables.some((t) => this.getPlayersForTable(t.tableIndex).length < 2);
      if (anyUnderfilled) {
        this.syncLobbyTables(true);
      }
    } else {
      this.syncLobbyTables(false);
    }

    this.clearTimers();
    this.spectateMap.clear();
    for (const s of this.spectators) if (s.screen) s.autoTable = true;
    this.inMatch = true;
    this.ensureBotLookLoop();

    for (const table of this.tables) {
      table.startMatchOnTable();
    }

    return { ok: true };
  }

  returnToLobby(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo chi ha aperto il tavolo può tornare alla sala d’attesa.' };
    if (this.tableLayout === TABLE_LAYOUTS.MULTI) {
      if (this.inMatch && !this.isAllTablesFinished()) {
        return { ok: false, error: 'Puoi tornare alla sala d’attesa solo quando tutti i tavoli hanno concluso.' };
      }
    } else if (this.phase !== GAME_PHASES.MATCH_OVER && this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'Puoi tornare alla sala d’attesa solo a partita conclusa.' };
    }

    this.clearTimers();
    this.spectateMap.clear();
    this.inMatch = false;
    this.isFinal = false;
    this.speed = 1;

    for (const table of this.tables) {
      table.resetStateToLobby();
    }

    for (const p of this.players) {
      this.resetPlayer(p);
    }
    this.seatSpectators();

    this.syncLobbyTables(false);
    this.onStateChange();
    return { ok: true };
  }

  // Delegate per-table gameplay methods cleanly (supporting both direct unit tests and multi-table matches)
  buildDeck(tableCard) { return this.tables[0].buildDeck(tableCard); }
  startRound() { return this.tables[0].startRound(); }
  maybeScheduleBotTurn() { return this.tables[0].maybeScheduleBotTurn(); }
  getNextTurnPlayerId(fromId) { return this.getTableForPlayer(fromId).getNextTurnPlayerId(fromId); }
  runNextRoulette() { return this.tables[0].runNextRoulette(); }
  afterRouletteStep() { return this.tables[0].afterRouletteStep(); }
  runNextPoison() { return this.tables[0].runNextPoison(); }
  afterPoisonStep() { return this.tables[0].afterPoisonStep(); }

  playCards(socketId, cardIds) {
    return this.getTableForPlayer(socketId).playCards(socketId, cardIds);
  }

  placeBid(socketId, rawQuantity, rawFace) {
    return this.getTableForPlayer(socketId).placeBid(socketId, rawQuantity, rawFace);
  }

  callSpotOn(challengerId) {
    return this.getTableForPlayer(challengerId).callSpotOn(challengerId);
  }

  challenge(challengerId) {
    return this.callLiar(challengerId);
  }

  callLiar(challengerId) {
    return this.getTableForPlayer(challengerId).callLiar(challengerId);
  }

  serializePlayer(p) {
    return {
      id: p.id,
      name: p.name,
      tableIndex: p.tableIndex,
      seatIndex: p.seatIndex,
      characterId: p.characterId,
      variantIndex: p.variantIndex ?? 0,
      // l'esito resta nascosto finché l'animazione non lo mostra
      alive: p.alive || Boolean(p.dying),
      chambersFired: p.chambersFired - (p.rolling && this.gameMode === GAME_MODES.DECK ? 1 : 0),
      poisonDrunk: p.poisonDrunk - (p.rolling && this.gameMode === GAME_MODES.DICE ? 1 : 0),
      team: this.teamsActive ? p.team : null,
      connected: p.connected !== false,
      silenced: Boolean(p.silenced),
      cardCount: p.hand.length,
      diceCount: p.dice.length,
      muted: p.muted,
      isBot: p.isBot
    };
  }

  getTablesSummary() {
    return this.tables.map((t) => {
      const tPlayers = t.players;
      const aliveCount = tPlayers.filter((p) => p.alive || p.dying).length;
      const winner = t.winnerId ? tPlayers.find((p) => p.id === t.winnerId) : null;
      return {
        tableIndex: t.tableIndex,
        label: `Tavolo ${t.tableIndex + 1}`,
        phase: t.phase,
        roundNumber: t.roundNumber,
        aliveCount,
        totalCount: tPlayers.length,
        tableCard: t.tableCard,
        currentTurnId: t.currentTurnId,
        currentBid: t.currentBid,
        winnerId: t.winnerId,
        winnerName: winner?.name || null,
        players: tPlayers.map((p) => this.serializePlayer(p))
      };
    });
  }

  getStateForPlayer(viewerId) {
    const viewer = this.players.find((p) => p.id === viewerId);
    const myTableIndex = viewer ? viewer.tableIndex : 0;
    const rawViewing = this.spectateMap.has(viewerId) ? this.spectateMap.get(viewerId) : myTableIndex;
    const viewingTableIndex = this.inMatch
      ? Math.max(0, Math.min(this.tables.length - 1, rawViewing))
      : myTableIndex;

    const viewedTable = this.tables[viewingTableIndex] || this.tables[0];
    const myTable = this.tables[myTableIndex] || this.tables[0];
    const isSpectatingOtherTable = this.inMatch && (!viewer || viewingTableIndex !== myTableIndex);
    const myTableNeedsAction =
      isSpectatingOtherTable &&
      myTable.phase === GAME_PHASES.PLAYING &&
      myTable.currentTurnId === viewerId;

    const visiblePlayers = this.inMatch
      ? viewedTable.players.map((p) => this.serializePlayer(p))
      : this.players.map((p) => this.serializePlayer(p));

    const tableSeatCount = this.inMatch
      ? (this.tableLayout === TABLE_LAYOUTS.SINGLE && viewedTable.players.length > 4
          ? viewedTable.players.length
          : 4)
      : (this.tableLayout === TABLE_LAYOUTS.SINGLE && this.players.length > 4
          ? this.players.length
          : 4);

    const hideOutcome = ({ fired, fatal, ...rest }) => rest;
    const recap = this.inMatch && viewedTable.phase === GAME_PHASES.MATCH_OVER
      ? viewedTable.players
        .map((p) => ({ id: p.id, name: p.name, characterId: p.characterId, variantIndex: p.variantIndex ?? 0, isBot: p.isBot, alive: p.alive, team: this.teamsActive ? p.team : null, ...p.stats }))
        .sort((a, b) => Number(b.alive) - Number(a.alive) || (b.outRound ?? 0) - (a.outRound ?? 0))
      : null;

    return {
      code: this.code,
      rules: this.rules,
      isPublic: this.isPublic,
      speed: this.speed,
      isFinal: this.isFinal,
      isSpectator: !viewer,
      isScreen: this.spectators.some((s) => s.id === viewerId && s.screen),
      autoTable: this.spectators.some((s) => s.id === viewerId && s.autoTable),
      spectators: this.spectators.filter((s) => !s.isBot).map((s) => ({ id: s.id, name: s.name, connected: s.connected !== false, silenced: Boolean(s.silenced), screen: Boolean(s.screen) })),
      canFastForward: this.canFastForward(),
      canStartFinal: this.canStartFinal(),
      teamsActive: this.teamsActive,
      winnerTeam: viewedTable.winnerTeam,
      turnMsLeft: viewedTable.turnEndsAt ? Math.max(0, viewedTable.turnEndsAt - Date.now()) : null,
      turnTotalMs: viewedTable.turnTotalMs || null,
      recap,
      hostId: this.hostId,
      gameMode: this.gameMode,
      devilMode: this.devilMode,
      maxPlayers: this.maxPlayers,
      tableLayout: this.tableLayout,
      tableCount: this.tables.length,
      tableSeatCount,
      myTableIndex,
      viewingTableIndex,
      isSpectatingOtherTable,
      myTablePhase: myTable.phase,
      myTableNeedsAction,
      allTablesFinished: this.inMatch ? this.isAllTablesFinished() : false,
      phase: this.inMatch ? viewedTable.phase : GAME_PHASES.LOBBY,
      roundNumber: viewedTable.roundNumber,
      tableCard: viewedTable.tableCard,
      currentTurnId: viewedTable.currentTurnId,
      mustCallLiar: isSpectatingOtherTable ? false : viewedTable.mustCurrentPlayerCallLiar(),
      tablePileCount: viewedTable.tablePileCount,
      lastPlay: viewedTable.lastPlay
        ? { playerId: viewedTable.lastPlay.playerId, count: viewedTable.lastPlay.count }
        : null,
      currentBid: viewedTable.currentBid,
      revealData: viewedTable.revealData,
      diceRevealData: viewedTable.diceRevealData,
      currentRoulette: viewedTable.currentRoulette && hideOutcome(viewedTable.currentRoulette),
      currentPoison: viewedTable.currentPoison && hideOutcome(viewedTable.currentPoison),
      winnerId: viewedTable.winnerId,
      yourId: viewerId,
      yourHand: !isSpectatingOtherTable && viewer ? viewer.hand : [],
      yourDice: !isSpectatingOtherTable && viewer ? viewer.dice : [],
      players: visiblePlayers,
      allPlayers: this.players.map((p) => this.serializePlayer(p)),
      tablesSummary: this.getTablesSummary()
    };
  }
}
