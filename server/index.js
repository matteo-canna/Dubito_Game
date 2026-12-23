import express from 'express';
import compression from 'compression';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameRoom, generateRoomCode, normalizeRules } from './gameEngine.js';
import { APP_ORIGINS, GAME_MODES, MAX_PLAYERS, TABLE_LAYOUTS } from '../shared/constants.js';
import {
  COMMAND_NAMES, buildChat, buildEmote, buildLook, canSeeEvent, cleanText, isPlainObject, runCommand
} from './roomCommands.js';

const MAX_ROOMS = Number(process.env.MAX_ROOMS || 500);
const RECONNECT_GRACE_MS = Number(process.env.RECONNECT_GRACE_MS || 180_000);
// Quando cade il collegamento di chi ospita serve il tempo di mostrare un codice nuovo e inquadrarlo
const HOLD_MS = 300_000;
// Limite di messaggi per connessione: [ricarica al secondo, scorta massima]
const LIMITS = { chat: [1, 5], signal: [40, 200], look: [20, 40], default: [12, 40] };
const MAX_DROPPED = 600;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

export function getLocalIPs() {
  if (process.env.NODE_ENV === 'production') return [];
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

const EXTRA_ORIGINS = new Set([
  ...APP_ORIGINS,
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean)
]);

function iceServers() {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL) {
    list.push({
      urls: process.env.TURN_URL.split(',').map((u) => u.trim()),
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }
  return list;
}

const isLocalName = (name) => name === 'localhost' || name === '127.0.0.1';

function isOriginAllowed(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || !host) return true;
  if (EXTRA_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    // Allow same host (or localhost dev Vite proxy port)
    const hostNameOnly = host.split(':')[0];
    return parsed.host === host || (parsed.hostname === hostNameOnly && isLocalName(hostNameOnly));
  } catch {
    return false;
  }
}

export function createGameServer(port = Number(process.env.PORT || 3000)) {
  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    maxHttpBufferSize: 64 * 1024,
    cors: { origin: [...EXTRA_ORIGINS] },
    allowRequest: (req, callback) => callback(null, isOriginAllowed(req))
  });

  const rooms = new Map();
  // Un posto = un giocatore. Sopravvive al socket: se cade la linea, il posto resta suo per un po'.
  const seats = new Map(); // playerId -> { playerId, code, token, socket, resumable, timer }
  const tokens = new Map(); // token -> playerId

  app.disable('x-powered-by');
  app.get('/api/server-info', (req, res) => {
    const addr = server.address();
    if (EXTRA_ORIGINS.has(req.headers.origin)) res.set('Access-Control-Allow-Origin', req.headers.origin);
    res.json({
      port: typeof addr === 'object' && addr ? addr.port : port,
      // gli indirizzi di casa servono solo al computer che ospita, non a chi entra dal link
      ips: isLocalName(req.hostname) ? getLocalIPs() : [],
      roomsCount: rooms.size,
      iceServers: iceServers()
    });
  });

  if (fs.existsSync(DIST_DIR)) {
    // i personaggi in 3D pesano: compressi, un telefono scarica un terzo in meno
    app.use(compression());
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  const toPlayer = (playerId) => io.to(`p:${playerId}`);
  const everyone = (room) => [...room.players.filter((p) => !p.isBot), ...room.spectators.filter((p) => !p.isBot)];

  function broadcastRoomState(room) {
    for (const p of everyone(room)) toPlayer(p.id).emit('room:state', room.getStateForPlayer(p.id));
  }

  function broadcastRoomEvent(room, eventName, payload, { exceptId = null, volatile = false } = {}) {
    for (const p of everyone(room)) {
      if (p.id === exceptId || !canSeeEvent(room, p.id, eventName, payload)) continue;
      const target = toPlayer(p.id);
      (volatile ? target.volatile : target).emit(eventName, payload);
    }
  }

  function openRoom(playerId, payload, { solo = false } = {}) {
    if (rooms.size >= MAX_ROOMS) return null;
    const { playerName, characterId, devilMode, gameMode, botCount, maxPlayers, tableLayout, rules, isPublic, hostPlays } = payload;
    const code = generateRoomCode(rooms);
    const seatCount = solo
      ? Math.max(2, Math.min(MAX_PLAYERS, Number(maxPlayers) || 1 + (Number(botCount) || 3)))
      : maxPlayers;
    const room = new GameRoom(
      code, playerId, cleanText(playerName, 18), characterId, devilMode,
      () => broadcastRoomState(room),
      (eventName, data) => broadcastRoomEvent(room, eventName, data),
      gameMode || GAME_MODES.DECK,
      {
        maxPlayers: seatCount,
        tableLayout: tableLayout || TABLE_LAYOUTS.SINGLE,
        // in solitaria nessuna fretta, salvo richiesta esplicita
        rules: normalizeRules(solo ? { turnSeconds: 0, ...(isPlainObject(rules) ? rules : {}) } : rules),
        isPublic: !solo && isPublic,
        hostPlays: solo || hostPlays !== false
      }
    );
    rooms.set(code, room);
    return room;
  }

  const nameOf = (room, playerId) => [...room.players, ...room.spectators].find((p) => p.id === playerId)?.name;

  function startGrace(s, room) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      const name = nameOf(room, s.playerId);
      vacate(s, name ? `${name} non è tornato al tavolo.` : null);
    }, Math.max(RECONNECT_GRACE_MS, room.holdUntil - Date.now()));
    s.timer.unref?.();
  }

  function vacate(s, notice) {
    if (!s || seats.get(s.playerId) !== s) return;
    clearTimeout(s.timer);
    seats.delete(s.playerId);
    tokens.delete(s.token);
    s.socket?.leave(`p:${s.playerId}`);
    s.socket?.leave(`r:${s.code}`);
    s.release?.();
    io.to(`r:${s.code}`).emit('rtc:peerLeft', { peerId: s.playerId });
    const room = rooms.get(s.code);
    if (!room) return;
    if (room.removePlayer(s.playerId)) {
      rooms.delete(s.code);
      return;
    }
    if (notice) broadcastRoomEvent(room, 'system:notice', { text: notice });
    broadcastRoomState(room);
  }

  /**
   * Posti di chi ha perso la linea. Un codice QR nuovo è un sito nuovo per il telefono, che non ha più il
   * gettone: si riprende il posto scegliendo chi si era. Mai ai tavoli aperti a sconosciuti.
   */
  const lostSeats = (room) => (!room || room.isPublic ? [] : [...room.players, ...room.spectators.filter((p) => !p.screen)]
    .filter((p) => !p.isBot && p.connected === false && seats.get(p.id)?.socket === null)
    .map((p) => ({ id: p.id, name: p.name, characterId: p.characterId || null })));

  const findRoom = (payload) => (isPlainObject(payload) && typeof payload.roomCode === 'string'
    ? rooms.get(payload.roomCode.trim().toUpperCase().slice(0, 8)) : undefined);

  const listPublicRooms = () => [...rooms.values()]
    .filter((r) => r.isPublic && everyone(r).some((p) => p.connected !== false))
    .slice(0, 40)
    .map((r) => ({
      code: r.code,
      host: everyone(r).find((p) => p.id === r.hostId)?.name || 'Tavolo aperto',
      gameMode: r.gameMode,
      players: r.players.length,
      maxPlayers: r.maxPlayers,
      inMatch: r.inMatch
    }));

  io.on('connection', (socket) => {
    let seat = null;
    const buckets = new Map();
    let dropped = 0;

    const allow = (kind) => {
      const [rate, burst] = LIMITS[kind];
      const now = Date.now();
      const b = buckets.get(kind) || { tokens: burst, at: now };
      b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
      b.at = now;
      buckets.set(kind, b);
      if (b.tokens < 1) {
        if (++dropped > MAX_DROPPED) socket.disconnect(true);
        return false;
      }
      b.tokens -= 1;
      return true;
    };

    /** Registra un evento: limiti, risposta sempre sicura, nessuna eccezione che esca dal gestore. */
    const on = (event, handler, kind = 'default') => {
      socket.on(event, (...args) => {
        const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
        if (!allow(kind)) return ack({ ok: false, error: 'Troppe richieste: aspetta un momento.' });
        try {
          const res = handler(args[0]);
          ack(res ?? { ok: true });
        } catch (err) {
          console.error(`[${event}]`, err);
          ack({ ok: false, error: 'Qualcosa è andato storto al tavolo. Riprova.' });
        }
      });
    };

    const myRoom = () => (seat ? rooms.get(seat.code) || null : null);

    const attach = (s) => {
      seat = s;
      clearTimeout(s.timer);
      s.timer = null;
      s.socket = socket;
      s.release = () => { seat = null; };
      socket.join(`p:${s.playerId}`);
      socket.join(`r:${s.code}`);
    };

    const takeSeat = (code, resumable) => {
      const s = { playerId: socket.id, code, token: randomUUID(), resumable, timer: null };
      seats.set(s.playerId, s);
      tokens.set(s.token, s.playerId);
      attach(s);
      return s;
    };

    // Un socket può sedersi una volta sola: il suo id è già in uso se ha un posto in sospeso altrove.
    const freshSeatPossible = () => !seats.has(socket.id) || seats.get(socket.id) === seat;

    const createRoom = (payload, solo) => {
      if (payload !== undefined && !isPlainObject(payload)) return { ok: false, error: 'Dati del tavolo non validi.' };
      if (!freshSeatPossible()) return { ok: false, error: 'Ricarica la pagina e riprova.' };
      vacate(seat);
      const room = openRoom(socket.id, payload || {}, { solo });
      if (!room) return { ok: false, error: 'Il locale è pieno: troppi tavoli aperti. Riprova tra poco.' };
      const s = takeSeat(room.code, payload?.resumable === true);
      if (solo) {
        room.fillWithBots(room.maxPlayers);
        room.startMatch(socket.id);
      } else {
        broadcastRoomState(room);
      }
      return { ok: true, code: room.code, token: s.token };
    };

    const joinRoom = (payload) => {
      if (!isPlainObject(payload) || typeof payload.roomCode !== 'string') {
        return { ok: false, error: 'Codice del tavolo non valido.' };
      }
      const code = payload.roomCode.trim().toUpperCase().slice(0, 8);
      const room = rooms.get(code);
      if (!room) return { ok: false, error: `Nessun tavolo con il codice ${code}.` };
      if (seat?.code === code) {
        broadcastRoomState(room);
        return { ok: true, code, token: seat.token };
      }
      if (!freshSeatPossible()) return { ok: false, error: 'Ricarica la pagina e riprova.' };
      const name = cleanText(payload.playerName, 18);
      const wantsToWatch = payload.spectate === true;
      if (!wantsToWatch) {
        const full = room.players.length >= room.maxPlayers;
        if (room.inMatch) return { ok: false, error: 'La partita è già in corso.', canSpectate: true };
        if (full) return { ok: false, error: `Il tavolo è pieno (massimo ${room.maxPlayers} giocatori).`, canSpectate: true };
      }
      vacate(seat);
      const res = wantsToWatch && (room.inMatch || room.players.length >= room.maxPlayers)
        ? room.addSpectator(socket.id, name)
        : room.addPlayer(socket.id, name, payload.characterId);
      if (!res.ok) return { ok: false, error: res.error };
      const s = takeSeat(code, payload.resumable === true);
      broadcastRoomState(room);
      broadcastRoomEvent(room, 'system:notice', {
        text: res.spectating ? `${res.player.name} osserva la partita.` : `${res.player.name} si è seduto al tavolo.`
      }, { exceptId: socket.id });
      return { ok: true, code, token: s.token, spectating: Boolean(res.spectating) };
    };

    on('room:create', (payload) => createRoom(payload, false));
    on('room:createSolo', (payload) => createRoom(payload, true));
    on('room:join', joinRoom);
    on('room:leave', () => vacate(seat, null));
    on('rooms:list', () => ({ ok: true, rooms: listPublicRooms() }));

    on('room:quickMatch', (payload) => {
      const data = isPlainObject(payload) ? payload : {};
      const open = listPublicRooms()
        .filter((r) => !r.inMatch && r.players < r.maxPlayers && r.code !== seat?.code)
        .sort((a, b) => b.players - a.players)[0];
      return open
        ? joinRoom({ ...data, roomCode: open.code })
        : createRoom({ ...data, isPublic: true }, false);
    });

    on('room:resume', (payload) => {
      const s = isPlainObject(payload) && typeof payload.token === 'string'
        ? seats.get(tokens.get(payload.token))
        : null;
      return resume(s);
    });

    on('room:lostSeats', (payload) => ({ ok: true, seats: lostSeats(findRoom(payload)) }));

    on('room:reclaim', (payload) => {
      const room = findRoom(payload);
      if (!lostSeats(room).some((p) => p.id === payload.playerId)) return { ok: false, error: 'Quel posto non è più libero.' };
      const res = resume(seats.get(payload.playerId));
      const name = nameOf(room, payload.playerId);
      if (res.ok) broadcastRoomEvent(room, 'system:notice', { text: `${name} è tornato al tavolo.` }, { exceptId: payload.playerId });
      return res;
    });

    on('room:hold', () => {
      const room = myRoom();
      if (!room || room.hostId !== seat.playerId) return { ok: false, error: 'Dati non validi.' };
      room.holdSeats(HOLD_MS);
      for (const s of seats.values()) if (s.code === room.code && !s.socket) startGrace(s, room);
      broadcastRoomState(room);
      return { ok: true };
    });

    function resume(s) {
      const room = s && rooms.get(s.code);
      if (!room) return { ok: false, error: 'Il tavolo non esiste più.' };
      if (seat && seat !== s) vacate(seat);
      if (s.socket && s.socket !== socket) {
        // stesso posto aperto altrove: vince l'ultimo arrivato
        s.release?.();
        s.socket.leave(`p:${s.playerId}`);
        s.socket.leave(`r:${s.code}`);
        s.socket.emit('room:replaced');
      }
      attach(s);
      room.setConnected(s.playerId, true);
      broadcastRoomState(room);
      return { ok: true, code: s.code, token: s.token };
    }

    on('room:kick', (payload) => {
      const room = myRoom();
      if (!room || !isPlainObject(payload)) return { ok: false, error: 'Dati non validi.' };
      if (room.hostId !== seat.playerId || payload.playerId === seat.playerId) {
        return { ok: false, error: 'Solo chi ha aperto il tavolo può allontanare un giocatore.' };
      }
      const target = [...room.players, ...room.spectators].find((p) => p.id === payload.playerId);
      if (!target) return { ok: false, error: 'Giocatore non trovato.' };
      if (target.isBot) {
        const res = room.kickPlayer(seat.playerId, target.id);
        broadcastRoomState(room);
        return { ok: res.ok, error: res.error };
      }
      toPlayer(target.id).emit('room:kicked');
      vacate(seats.get(target.id), `${target.name} è stato allontanato dal tavolo.`);
      return { ok: true };
    });

    for (const name of COMMAND_NAMES) {
      on(name, (payload) => {
        const room = myRoom();
        const { silent, ...res } = runCommand(room, seat?.playerId, name, payload);
        if (res.ok && !silent) broadcastRoomState(room);
        return res;
      });
    }

    on('player:look', (payload) => {
      const room = myRoom();
      const look = buildLook(room, seat?.playerId, payload);
      if (look) broadcastRoomEvent(room, 'player:look', look, { exceptId: seat.playerId, volatile: true });
    }, 'look');

    on('player:emote', (payload) => {
      const room = myRoom();
      const emote = buildEmote(room, seat?.playerId, payload);
      if (emote) broadcastRoomEvent(room, 'player:emote', emote);
    });

    on('chat:send', (payload) => {
      const room = myRoom();
      const msg = buildChat(room, seat?.playerId, payload);
      if (msg) broadcastRoomEvent(room, 'chat:message', msg);
      return { ok: Boolean(msg) };
    }, 'chat');

    // Voce: il server passa solo i messaggi di segnalazione, e solo tra persone della stessa stanza.
    on('rtc:ready', () => {
      if (seat) socket.to(`r:${seat.code}`).emit('rtc:peerReady', { peerId: seat.playerId });
    }, 'signal');
    const relay = (event, field) => on(event, (payload) => {
      if (!seat || !isPlainObject(payload) || typeof payload.targetId !== 'string' || !isPlainObject(payload[field])) return;
      if (payload.targetId === seat.playerId || seats.get(payload.targetId)?.code !== seat.code) return;
      toPlayer(payload.targetId).emit(event, { fromId: seat.playerId, [field]: payload[field] });
    }, 'signal');
    relay('rtc:offer', 'sdp');
    relay('rtc:answer', 'sdp');
    relay('rtc:ice', 'candidate');

    socket.on('disconnect', () => {
      const s = seat;
      if (!s || s.socket !== socket) return;
      const room = rooms.get(s.code);
      s.socket = null;
      if (!s.resumable || !room) {
        vacate(s);
        return;
      }
      room.setConnected(s.playerId, false);
      io.to(`r:${s.code}`).emit('rtc:peerLeft', { peerId: s.playerId });
      broadcastRoomState(room);
      startGrace(s, room);
    });
  });

  // Server spento: nessuna partita deve continuare a girare da sola
  server.on('close', () => {
    for (const s of seats.values()) clearTimeout(s.timer);
    for (const room of rooms.values()) room.destroy();
    rooms.clear();
    seats.clear();
    tokens.clear();
  });

  /** Persone collegate oltre a chi ospita: chiudendo il gioco resterebbero senza tavolo. */
  const guests = () => [...rooms.values()].reduce((n, room) => n + Math.max(0, everyone(room).filter((p) => p.connected !== false).length - 1), 0);

  function start() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '0.0.0.0', () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        const ips = getLocalIPs();
        console.log(`\n🃏 Dubito! — server attivo`);
        console.log(`   Local:   http://localhost:${actualPort}`);
        for (const ip of ips) {
          console.log(`   LAN:     http://${ip}:${actualPort}`);
        }
        console.log('');
        resolve({ server, io, port: actualPort, ips, guests });
      });
    });
  }

  return { app, server, io, start };
}

// Default exported instance for unit/network tests (does NOT listen automatically on import)
const defaultInstance = createGameServer();
export const { app, server, io } = defaultInstance;

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  defaultInstance.start();
}
