import { io } from 'socket.io-client';
import { GameRoom, generateRoomCode, normalizeRules } from '../../server/gameEngine.js';
import { COMMAND_NAMES, buildChat, buildEmote, canSeeEvent, cleanText, isPlainObject, runCommand } from '../../server/roomCommands.js';
import { GAME_MODES, MAX_PLAYERS, TABLE_LAYOUTS } from '../../shared/constants.js';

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
export class LocalSocketClient {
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
    if (room && room === this._getRoom()) this._dispatch('room:state', room.getStateForPlayer(this.id));
  }

  _leaveCurrentRoom() {
    const room = this._getRoom();
    if (!room) return;
    this.rooms.delete(this.currentRoomCode);
    this.currentRoomCode = null;
    if (!room.removePlayer(this.id)) room.destroy();
  }

  _openRoom(data, solo) {
    const d = isPlainObject(data) ? data : {};
    this._leaveCurrentRoom();
    const code = generateRoomCode(this.rooms);
    const seats = solo
      ? Math.max(2, Math.min(MAX_PLAYERS, Number(d.maxPlayers) || 1 + (Number(d.botCount) || 3)))
      : d.maxPlayers || 4;
    const room = new GameRoom(
      code, this.id, cleanText(d.playerName, 18), d.characterId, d.devilMode,
      () => this._broadcastState(room),
      (name, payload) => {
        if (canSeeEvent(room, this.id, name, payload)) this._dispatch(name, payload);
      },
      d.gameMode || GAME_MODES.DECK,
      {
        maxPlayers: seats,
        tableLayout: d.tableLayout || TABLE_LAYOUTS.SINGLE,
        rules: normalizeRules({ turnSeconds: 0, ...(isPlainObject(d.rules) ? d.rules : {}) })
      }
    );
    this.rooms.set(code, room);
    this.currentRoomCode = code;
    if (solo) {
      room.fillWithBots(seats);
      room.startMatch(this.id);
    } else {
      room.addBot(this.id);
      this._broadcastState(room);
    }
    return { ok: true, code };
  }

  _handle(event, data) {
    const room = this._getRoom();
    switch (event) {
      case 'room:create': return this._openRoom(data, false);
      case 'room:createSolo': return this._openRoom(data, true);
      case 'room:leave': this._leaveCurrentRoom(); return { ok: true };
      case 'rooms:list': return { ok: true, rooms: [] };
      case 'room:join':
      case 'room:quickMatch':
        return { ok: false, error: 'Questa versione gira nel tuo browser, senza server: puoi giocare solo contro i bot.' };
      case 'room:kick': {
        if (!room) return { ok: false, error: 'Non sei a nessun tavolo.' };
        const res = room.kickPlayer(this.id, data?.playerId);
        if (res.ok) this._broadcastState(room);
        return { ok: res.ok, error: res.error };
      }
      case 'player:emote': {
        const payload = buildEmote(room, this.id, data);
        if (payload) this._dispatch('player:emote', payload);
        return { ok: Boolean(payload) };
      }
      case 'chat:send': {
        const payload = buildChat(room, this.id, data);
        if (payload) this._dispatch('chat:message', payload);
        return { ok: Boolean(payload) };
      }
      default: {
        if (!COMMAND_NAMES.includes(event)) return { ok: true };
        const { silent, ...res } = runCommand(room, this.id, event, data);
        if (res.ok && !silent) this._broadcastState(room);
        return res;
      }
    }
  }

  emit(event, ...args) {
    const ack = typeof args.at(-1) === 'function' ? args.pop() : null;
    const res = this._handle(event, args[0]);
    ack?.(res);
    return this;
  }
}

export function createGameSocket() {
  if (detectStaticHost()) {
    return new LocalSocketClient();
  }
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const customServer = params?.get('server');
  if (customServer) {
    try {
      const url = new URL(/^https?:\/\//i.test(customServer) ? customServer : `https://${customServer}`);
      return io(url.origin);
    } catch {
      return new LocalSocketClient();
    }
  }
  return io();
}
