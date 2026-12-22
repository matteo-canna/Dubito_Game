import { io } from 'socket.io-client';
import { GameRoom, generateRoomCode } from '../../server/gameEngine.js';
import { EMOTES, GAME_MODES } from '../../shared/constants.js';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Detects whether the app is served from a static host (like GitHub Pages)
 * with no Socket.IO backend unless an explicit `?server=` URL is provided.
 */
export function detectStaticHost() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('server')) return false;
  if (params.get('offline') === '1') return true;
  const host = window.location.hostname || '';
  return (
    window.location.protocol === 'file:' ||
    host.endsWith('.github.io') ||
    host === 'github.io'
  );
}

/**
 * In-browser Socket.IO-compatible client backed directly by server/gameEngine.js.
 * Enables full Solo vs 3 Bots (Liar's Deck + Devil Card + Liar's Dice), custom
 * lobby setup, emotes, chat, and 3D animations on GitHub Pages with zero backend.
 */
class LocalSocketClient {
  constructor() {
    this.id = 'local-player-1';
    this.connected = true;
    this.isLocalEngine = true;
    this.listeners = new Map();
    this.rooms = new Map();
    this.currentRoomCode = null;
    this.volatile = {
      emit: (event, payload, ack) => this.emit(event, payload, ack)
    };

    queueMicrotask(() => this._dispatch('connect'));
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return this;
  }

  off(event, fn) {
    if (!this.listeners.has(event)) return this;
    if (fn) this.listeners.get(event).delete(fn);
    else this.listeners.delete(event);
    return this;
  }

  _dispatch(event, ...args) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error(`[LocalEngine] Listener error on "${event}":`, err);
      }
    }
  }

  _getRoom() {
    return this.currentRoomCode ? this.rooms.get(this.currentRoomCode) || null : null;
  }

  _broadcastState(room) {
    if (!room) return;
    const state = room.getStateForPlayer(this.id);
    if (state) this._dispatch('room:state', state);
  }

  _leaveCurrentRoom() {
    const room = this._getRoom();
    if (!room) return;
    const code = this.currentRoomCode;
    this.currentRoomCode = null;
    const isEmpty = room.removePlayer(this.id);
    if (isEmpty) {
      room.clearTimers?.();
      this.rooms.delete(code);
    }
  }

  emit(event, payload, maybeAck) {
    let data = payload;
    let ack = maybeAck;
    if (typeof payload === 'function') {
      ack = payload;
      data = undefined;
    }

    switch (event) {
      case 'room:create': {
        const { playerName, characterId, devilMode, gameMode } = isPlainObject(data) ? data : {};
        this._leaveCurrentRoom();
        const code = generateRoomCode(this.rooms);
        const room = new GameRoom(
          code,
          this.id,
          playerName,
          characterId,
          devilMode,
          () => this._broadcastState(room),
          (evName, evData) => this._dispatch(evName, evData),
          gameMode || GAME_MODES.DECK
        );
        // Pre-fill 1 bot in GitHub Pages custom room so the player can tweak or start quickly
        room.addBot(this.id);
        this.rooms.set(code, room);
        this.currentRoomCode = code;
        this._broadcastState(room);
        ack?.({ ok: true, code });
        return this;
      }

      case 'room:createSolo': {
        const { playerName, characterId, devilMode, gameMode, botCount = 3 } = isPlainObject(data) ? data : {};
        this._leaveCurrentRoom();
        const code = generateRoomCode(this.rooms);
        const room = new GameRoom(
          code,
          this.id,
          playerName,
          characterId,
          devilMode,
          () => this._broadcastState(room),
          (evName, evData) => this._dispatch(evName, evData),
          gameMode || GAME_MODES.DECK
        );
        const totalSeats = Math.max(2, Math.min(4, 1 + Number(botCount || 3)));
        room.fillWithBots(totalSeats);
        this.rooms.set(code, room);
        this.currentRoomCode = code;
        room.startMatch(this.id);
        ack?.({ ok: true, code });
        return this;
      }

      case 'room:join': {
        ack?.({
          ok: false,
          error: 'Su GitHub Pages il gioco gira direttamente nel browser in modalità Solo / Bot. Clicca "GIOCA VS 3 BOT" o "CREA STANZA"!'
        });
        return this;
      }

      case 'room:leave': {
        this._leaveCurrentRoom();
        return this;
      }

      case 'room:addBot': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        const res = room.addBot(this.id);
        if (res.ok) this._broadcastState(room);
        ack?.(res);
        return this;
      }

      case 'room:removeBot': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        const res = room.removeBot(this.id);
        if (res.ok) this._broadcastState(room);
        ack?.(res);
        return this;
      }

      case 'room:setGameMode': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return ack?.({ ok: false, error: 'Dati non validi.' }), this;
        const res = room.setGameMode(this.id, data.gameMode);
        if (res.ok) this._broadcastState(room);
        ack?.(res);
        return this;
      }

      case 'room:selectCharacter': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return ack?.({ ok: false, error: 'Dati non validi.' }), this;
        const res = room.selectCharacter(this.id, data.characterId);
        if (res.ok) this._broadcastState(room);
        ack?.(res);
        return this;
      }

      case 'room:toggleDevilMode': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return ack?.({ ok: false, error: 'Dati non validi.' }), this;
        const res = room.setDevilMode(this.id, data.devilMode);
        if (res.ok) this._broadcastState(room);
        ack?.(res);
        return this;
      }

      case 'room:start': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        ack?.(room.startMatch(this.id));
        return this;
      }

      case 'room:rematch': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        ack?.(room.startMatch(this.id, { rematch: true }));
        return this;
      }

      case 'room:returnLobby': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        ack?.(room.returnToLobby(this.id));
        return this;
      }

      case 'game:playCards': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return ack?.({ ok: false, error: 'Dati non validi.' }), this;
        ack?.(room.playCards(this.id, data.cardIds));
        return this;
      }

      case 'game:placeBid': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return ack?.({ ok: false, error: 'Dati non validi.' }), this;
        ack?.(room.placeBid(this.id, data.quantity, data.face));
        return this;
      }

      case 'game:callLiar':
      case 'game:challenge': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        ack?.(room.callLiar(this.id));
        return this;
      }

      case 'game:callSpotOn': {
        const room = this._getRoom();
        if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' }), this;
        ack?.(room.callSpotOn(this.id));
        return this;
      }

      case 'player:emote': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data) || !EMOTES[data.emote]) return this;
        const player = room.players.find((p) => p.id === this.id);
        if (!player || !player.alive) return this;
        this._dispatch('player:emote', {
          playerId: this.id,
          playerName: player.name,
          emote: data.emote
        });
        return this;
      }

      case 'chat:send': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return this;
        const player = room.players.find((p) => p.id === this.id);
        if (!player) return this;
        const clean = String(data.text || '').trim().slice(0, 140);
        if (!clean) return this;
        this._dispatch('chat:message', {
          playerId: player.id,
          name: player.name,
          text: clean,
          ts: Date.now()
        });
        return this;
      }

      case 'rtc:mute': {
        const room = this._getRoom();
        if (!room || !isPlainObject(data)) return this;
        const player = room.players.find((p) => p.id === this.id);
        if (player) {
          player.muted = Boolean(data.muted);
          this._broadcastState(room);
        }
        return this;
      }

      default:
        return this;
    }
  }
}

export function createGameSocket() {
  if (detectStaticHost()) {
    return new LocalSocketClient();
  }
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const customServer = params?.get('server');
  return customServer ? io(customServer) : io();
}
