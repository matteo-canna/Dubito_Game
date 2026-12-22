import { CARD_TYPES, TABLE_TYPES, CHARACTERS, GAME_PHASES } from '../shared/constants.js';
import { decideBotMove, getBotProfile } from './botAI.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(existingRooms) {
  const base = ROOM_CODE_CHARS.length;
  const capacity = base ** 4;
  if (existingRooms.size >= capacity) return null;
  const start = Math.floor(Math.random() * capacity);
  // Probe distinct four-character codes so a collision never replaces an active room.
  for (let attempt = 0; attempt <= existingRooms.size; attempt++) {
    let value = (start + attempt) % capacity;
    let code = '';
    for (let i = 0; i < 4; i++) {
      code = ROOM_CODE_CHARS[value % base] + code;
      value = Math.floor(value / base);
    }
    if (!existingRooms.has(code)) return code;
  }
  return null;
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class GameRoom {
  constructor(code, hostSocketId, hostName, preferredChar, devilMode = false, onStateChange = () => {}, onEvent = () => {}) {
    this.code = code;
    this.hostId = hostSocketId;
    this.devilMode = Boolean(devilMode);
    this.phase = GAME_PHASES.LOBBY;
    this.roundNumber = 0;
    this.tableCard = null;
    this.players = []; // { id, name, seatIndex, characterId, alive, chambersFired, bulletChamber, hand, muted, isBot }
    this.currentTurnId = null;
    this.lastPlay = null;
    this.tablePileCount = 0;
    this.revealData = null;
    this.rouletteQueue = [];
    this.currentRoulette = null;
    this.winnerId = null;
    this.lastLoserId = null;
    this.timers = [];
    this.botLookInterval = null;
    this.onStateChange = onStateChange;
    this.onEvent = onEvent;

    this.addPlayer(hostSocketId, hostName, preferredChar, false);
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  destroy() {
    this.clearTimers();
    if (this.botLookInterval) {
      clearInterval(this.botLookInterval);
      this.botLookInterval = null;
    }
  }

  schedule(fn, ms) {
    const t = setTimeout(() => {
      this.timers = this.timers.filter((x) => x !== t);
      fn();
    }, ms);
    this.timers.push(t);
    return t;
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
      if (this.phase === GAME_PHASES.LOBBY || this.phase === GAME_PHASES.MATCH_OVER) return;
      for (const bot of this.players) {
        if (!bot.isBot || !bot.alive) continue;
        // Look at either currentTurn player, lastPlay player, or glance at own cards
        const targetId =
          Math.random() < 0.55
            ? this.currentTurnId
            : this.lastPlay?.playerId || null;

        let yaw = (Math.random() - 0.5) * 0.9;
        let pitch = (Math.random() - 0.5) * 0.25;

        if (targetId && targetId !== bot.id) {
          const target = this.players.find((p) => p.id === targetId);
          if (target) {
            const diff = ((target.seatIndex - bot.seatIndex + 4) % 4);
            // Relative yaw from bot's forward (facing center): 1 = left (+PI/3), 2 = straight (0), 3 = right (-PI/3)
            if (diff === 1) yaw = 0.85 + (Math.random() - 0.5) * 0.15;
            else if (diff === 3) yaw = -0.85 + (Math.random() - 0.5) * 0.15;
            else yaw = (Math.random() - 0.5) * 0.2;
            pitch = -0.05;
          }
        } else if (targetId === bot.id) {
          // Glance down at own cards while thinking
          yaw = (Math.random() - 0.5) * 0.25;
          pitch = 0.32;
        }

        this.onEvent('player:look', { playerId: bot.id, yaw, pitch });
      }
    }, 1100);
  }

  getFreeSeatIndex() {
    const taken = new Set(this.players.map((p) => p.seatIndex));
    for (let i = 0; i < 4; i++) {
      if (!taken.has(i)) return i;
    }
    return -1;
  }

  getFreeCharacterId(preferred) {
    const taken = new Set(this.players.map((p) => p.characterId));
    if (preferred && CHARACTERS.some((c) => c.id === preferred) && !taken.has(preferred)) {
      return preferred;
    }
    const free = CHARACTERS.find((c) => !taken.has(c.id));
    return free ? free.id : CHARACTERS[0].id;
  }

  addPlayer(socketId, rawName, preferredChar, isBot = false) {
    if (this.phase !== GAME_PHASES.LOBBY) {
      return { ok: false, error: 'La partita è già in corso.' };
    }
    if (this.players.length >= 4) {
      return { ok: false, error: 'Il tavolo è pieno (massimo 4 giocatori).' };
    }
    const seatIndex = this.getFreeSeatIndex();
    const characterId = this.getFreeCharacterId(preferredChar);
    const fallbackName = isBot ? getBotProfile(characterId).name : `Giocatore ${this.players.length + 1}`;
    const name = (typeof rawName === 'string' && rawName.trim().slice(0, 18)) || fallbackName;

    const player = {
      id: socketId,
      name,
      seatIndex,
      characterId,
      alive: true,
      chambersFired: 0,
      bulletChamber: Math.floor(Math.random() * 6),
      hand: [],
      muted: isBot,
      isBot: Boolean(isBot)
    };

    this.players.push(player);
    this.players.sort((a, b) => a.seatIndex - b.seatIndex);
    this.ensureBotLookLoop();
    return { ok: true, player };
  }

  addBot(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo l’host può aggiungere bot.' };
    if (this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi aggiungere bot solo in lobby.' };
    if (this.players.length >= 4) return { ok: false, error: 'Il tavolo è già pieno (4/4).' };

    const freeChar = this.getFreeCharacterId();
    const profile = getBotProfile(freeChar);
    const botId = `bot_${freeChar}_${Math.random().toString(36).slice(2, 6)}`;
    return this.addPlayer(botId, profile.name, freeChar, true);
  }

  removeBot(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo l’host può rimuovere bot.' };
    if (this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Puoi rimuovere bot solo in lobby.' };
    const bot = [...this.players].reverse().find((p) => p.isBot);
    if (!bot) return { ok: false, error: 'Nessun bot presente al tavolo.' };
    this.players = this.players.filter((p) => p.id !== bot.id);
    this.ensureBotLookLoop();
    return { ok: true };
  }

  fillWithBots(targetCount = 4) {
    while (this.players.length < targetCount) {
      const res = this.addBot(this.hostId);
      if (!res.ok) break;
    }
  }

  selectCharacter(socketId, characterId) {
    if (this.phase !== GAME_PHASES.LOBBY) return { ok: false, error: 'Non puoi cambiare personaggio a partita iniziata.' };
    if (!CHARACTERS.some((c) => c.id === characterId)) return { ok: false, error: 'Personaggio non valido.' };
    const player = this.players.find((p) => p.id === socketId);
    if (!player) return { ok: false, error: 'Giocatore non trovato.' };

    // If a bot is holding the desired character, swap characters with the bot seamlessly!
    const holder = this.players.find((p) => p.id !== socketId && p.characterId === characterId);
    if (holder) {
      if (holder.isBot) {
        const oldChar = player.characterId;
        holder.characterId = oldChar;
        holder.name = getBotProfile(oldChar).name;
        player.characterId = characterId;
        return { ok: true };
      }
      return { ok: false, error: 'Personaggio già scelto da un altro giocatore.' };
    }
    player.characterId = characterId;
    return { ok: true };
  }

  removePlayer(socketId) {
    const idx = this.players.findIndex((p) => p.id === socketId);
    if (idx === -1) return false;

    const [removed] = this.players.splice(idx, 1);

    // If no human players remain, close the room!
    const humanPlayers = this.players.filter((p) => !p.isBot);
    if (humanPlayers.length === 0) {
      this.destroy();
      return true;
    }

    if (this.hostId === socketId) {
      this.hostId = humanPlayers[0].id;
    }

    if (this.phase !== GAME_PHASES.LOBBY && this.phase !== GAME_PHASES.MATCH_OVER) {
      const alive = this.getAlivePlayers();
      if (alive.length <= 1) {
        this.clearTimers();
        this.winnerId = alive[0]?.id || null;
        this.currentTurnId = null;
        this.currentRoulette = null;
        this.phase = GAME_PHASES.MATCH_OVER;
      } else if (this.phase === GAME_PHASES.DEALING && this.currentTurnId === socketId) {
        // Keep the existing hands and dealing timer. Give the next occupied seat the turn.
        const next = alive.find(p => p.seatIndex > removed.seatIndex) || alive[0];
        this.currentTurnId = next.id;
        this.onEvent('system:notice', { text: `${removed.name} ha lasciato il tavolo. Inizia ${next.name}.` });
      } else if (this.phase === GAME_PHASES.PLAYING) {
        if (this.currentTurnId === socketId || this.lastPlay?.playerId === socketId) {
          this.clearTimers();
          this.onEvent('system:notice', { text: `${removed.name} ha lasciato il tavolo. Nuovo round!` });
          this.startRound();
          return false;
        }
      } else if (this.phase === GAME_PHASES.ROULETTE) {
        this.rouletteQueue = this.rouletteQueue.filter((id) => id !== socketId);
        if (this.currentRoulette?.targetId === socketId) {
          this.clearTimers();
          this.afterRouletteStep();
          return false;
        }
      }
    }

    return false;
  }

  getAlivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  getActiveCardHolders() {
    return this.players.filter((p) => p.alive && p.hand.length > 0);
  }

  mustCurrentPlayerChallenge() {
    if (this.phase !== GAME_PHASES.PLAYING || !this.lastPlay || !this.currentTurnId) return false;
    const holders = this.getActiveCardHolders();
    return holders.length === 1 && holders[0].id === this.currentTurnId;
  }

  setDevilMode(requesterId, enabled) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo l’host può cambiare le regole.' };
    if (this.phase !== GAME_PHASES.LOBBY || typeof enabled !== 'boolean') {
      return { ok: false, error: 'Puoi scegliere la modalità solo in lobby.' };
    }
    this.devilMode = enabled;
    this.onStateChange();
    return { ok: true };
  }

  startMatch(requesterId, { rematch = false } = {}) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo l’host può avviare la partita.' };
    if (this.phase !== (rematch ? GAME_PHASES.MATCH_OVER : GAME_PHASES.LOBBY)) {
      return { ok: false, error: 'Non puoi avviare la partita in questa fase.' };
    }
    if (this.players.length < 2) return { ok: false, error: 'Servono almeno 2 giocatori al tavolo.' };

    this.clearTimers();
    this.roundNumber = 0;
    this.winnerId = null;
    this.lastLoserId = null;

    for (const p of this.players) {
      p.alive = true;
      p.chambersFired = 0;
      p.bulletChamber = Math.floor(Math.random() * 6);
      p.hand = [];
    }

    this.ensureBotLookLoop();
    this.startRound();
    return { ok: true };
  }

  returnToLobby(requesterId) {
    if (requesterId !== this.hostId) return { ok: false, error: 'Solo l’host può tornare in lobby.' };
    if (this.phase !== GAME_PHASES.MATCH_OVER) return { ok: false, error: 'La partita non è conclusa.' };
    this.clearTimers();
    this.phase = GAME_PHASES.LOBBY;
    this.roundNumber = 0;
    this.tableCard = null;
    this.currentTurnId = null;
    this.lastPlay = null;
    this.tablePileCount = 0;
    this.revealData = null;
    this.currentRoulette = null;
    this.rouletteQueue = [];
    this.winnerId = null;
    for (const p of this.players) {
      p.alive = true;
      p.chambersFired = 0;
      p.bulletChamber = Math.floor(Math.random() * 6);
      p.hand = [];
    }
    this.onStateChange();
    return { ok: true };
  }

  buildDeck(tableCard) {
    const types = [
      ...Array(6).fill(CARD_TYPES.ACE),
      ...Array(6).fill(CARD_TYPES.KING),
      ...Array(6).fill(CARD_TYPES.QUEEN),
      ...Array(2).fill(CARD_TYPES.JOKER)
    ];

    if (this.devilMode) {
      const idx = types.indexOf(tableCard);
      if (idx !== -1) types[idx] = CARD_TYPES.DEVIL;
    }

    const shuffled = shuffle(types);
    return shuffled.map((type, i) => ({
      id: `r${this.roundNumber}_c${i}_${Math.random().toString(36).slice(2, 6)}`,
      type
    }));
  }

  startRound() {
    this.clearTimers();
    const alive = this.getAlivePlayers();
    if (alive.length <= 1) {
      this.winnerId = alive[0]?.id || null;
      this.phase = GAME_PHASES.MATCH_OVER;
      this.onStateChange();
      return;
    }

    this.roundNumber += 1;
    this.tableCard = TABLE_TYPES[Math.floor(Math.random() * TABLE_TYPES.length)];
    this.lastPlay = null;
    this.tablePileCount = 0;
    this.revealData = null;
    this.currentRoulette = null;
    this.rouletteQueue = [];

    const deck = this.buildDeck(this.tableCard);
    for (const p of this.players) {
      p.hand = p.alive ? deck.splice(0, 5) : [];
    }

    const starter = alive.find((p) => p.id === this.lastLoserId) || alive[Math.floor(Math.random() * alive.length)];
    this.currentTurnId = starter.id;
    this.phase = GAME_PHASES.DEALING;
    this.onStateChange();
    this.onEvent('game:roundStart', {
      roundNumber: this.roundNumber,
      tableCard: this.tableCard,
      starterId: starter.id,
      devilMode: this.devilMode
    });

    this.schedule(() => {
      if (this.phase !== GAME_PHASES.DEALING) return;
      const holders = this.getActiveCardHolders();
      if (!holders.some(p => p.id === this.currentTurnId)) {
        if (!holders.length) return this.startRound();
        this.currentTurnId = holders[0].id;
      }
      this.phase = GAME_PHASES.PLAYING;
      this.onStateChange();
      this.maybeScheduleBotTurn();
    }, 1700);
  }

  maybeScheduleBotTurn() {
    if (this.phase !== GAME_PHASES.PLAYING) return;
    const current = this.players.find((p) => p.id === this.currentTurnId);
    if (!current || !current.isBot || !current.alive) return;

    const thinkMs = 1200 + Math.floor(Math.random() * 1100);
    this.schedule(() => {
      if (this.phase !== GAME_PHASES.PLAYING || this.currentTurnId !== current.id) return;
      const decision = decideBotMove(this, current);
      if (decision.taunt) {
        this.onEvent('chat:message', {
          playerId: current.id,
          name: current.name,
          text: decision.taunt,
          ts: Date.now()
        });
      }
      if (decision.action === 'CHALLENGE') {
        this.challenge(current.id);
      } else {
        this.playCards(current.id, decision.cardIds);
      }
    }, thinkMs);
  }

  getNextTurnPlayerId(fromPlayerId) {
    const idx = this.players.findIndex((p) => p.id === fromPlayerId);
    if (idx === -1) return null;
    for (let offset = 1; offset <= this.players.length; offset++) {
      const candidate = this.players[(idx + offset) % this.players.length];
      if (candidate.alive && candidate.hand.length > 0) {
        return candidate.id;
      }
    }
    return null;
  }

  playCards(socketId, cardIds) {
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non è il momento di giocare carte.' };
    }
    if (this.currentTurnId !== socketId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }
    if (this.mustCurrentPlayerChallenge()) {
      return { ok: false, error: 'Tutti gli altri hanno finito le carte: devi premere DUBITO!' };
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

    const nextId = this.getNextTurnPlayerId(socketId);

    this.onEvent('game:cardsPlayed', {
      playerId: socketId,
      playerName: player.name,
      seatIndex: player.seatIndex,
      count: selectedCards.length,
      tableCard: this.tableCard
    });

    if (!nextId) {
      this.triggerReveal(socketId, true);
      return { ok: true };
    }

    this.currentTurnId = nextId;
    this.onStateChange();
    this.maybeScheduleBotTurn();
    return { ok: true };
  }

  challenge(challengerId) {
    if (this.phase !== GAME_PHASES.PLAYING) {
      return { ok: false, error: 'Non puoi contestare la giocata adesso.' };
    }
    if (this.currentTurnId !== challengerId) {
      return { ok: false, error: 'Non è il tuo turno!' };
    }
    if (!this.lastPlay) {
      return { ok: false, error: 'Nessuno ha ancora giocato carte in questo round.' };
    }
    if (this.lastPlay.playerId === challengerId) {
      return { ok: false, error: 'Non puoi accusare te stesso!' };
    }

    this.triggerReveal(challengerId, false);
    return { ok: true };
  }

  triggerReveal(challengerId, autoReveal = false) {
    this.phase = GAME_PHASES.REVEALING;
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
    this.rouletteQueue = [...victims];
    this.lastLoserId = victims[0] || accusedId;

    this.onStateChange();
    this.onEvent('game:challenged', this.revealData);

    const revealDelay = 2600 + playedCards.length * 450;
    this.schedule(() => {
      this.runNextRoulette();
    }, revealDelay);
  }

  runNextRoulette() {
    const alive = this.getAlivePlayers();
    if (alive.length <= 1) {
      this.winnerId = alive[0]?.id || null;
      this.phase = GAME_PHASES.MATCH_OVER;
      this.currentRoulette = null;
      this.onStateChange();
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
      if (fired) {
        target.alive = false;
      }

      this.currentRoulette = {
        targetId: target.id,
        targetName: target.name,
        seatIndex: target.seatIndex,
        chamberNumber: target.chambersFired,
        fired,
        isDevil: this.revealData?.outcome === 'DEVIL'
      };

      this.onStateChange();
      this.onEvent('game:roulette', this.currentRoulette);

      this.schedule(() => {
        this.afterRouletteStep();
      }, fired ? 4200 : 3400);
      return;
    }

    this.startRound();
  }

  afterRouletteStep() {
    const alive = this.getAlivePlayers();
    if (alive.length <= 1) {
      this.winnerId = alive[0]?.id || null;
      this.phase = GAME_PHASES.MATCH_OVER;
      this.currentRoulette = null;
      this.onStateChange();
      this.onEvent('game:matchOver', {
        winnerId: this.winnerId,
        winnerName: alive[0]?.name || 'Nessuno'
      });
      return;
    }

    if (this.rouletteQueue.length > 0) {
      this.runNextRoulette();
    } else {
      this.startRound();
    }
  }

  getStateForPlayer(viewerId) {
    const viewer = this.players.find((p) => p.id === viewerId);
    return {
      code: this.code,
      hostId: this.hostId,
      devilMode: this.devilMode,
      phase: this.phase,
      roundNumber: this.roundNumber,
      tableCard: this.tableCard,
      currentTurnId: this.currentTurnId,
      mustChallenge: this.mustCurrentPlayerChallenge(),
      tablePileCount: this.tablePileCount,
      lastPlay: this.lastPlay
        ? {
            playerId: this.lastPlay.playerId,
            count: this.lastPlay.count
          }
        : null,
      revealData: this.revealData,
      currentRoulette: this.currentRoulette,
      winnerId: this.winnerId,
      yourId: viewerId,
      yourHand: viewer ? viewer.hand : [],
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        characterId: p.characterId,
        alive: p.alive,
        chambersFired: p.chambersFired,
        cardCount: p.hand.length,
        muted: p.muted,
        isBot: p.isBot
      }))
    };
  }
}
