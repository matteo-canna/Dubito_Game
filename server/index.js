import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameRoom, generateRoomCode } from './gameEngine.js';
import { EMOTES, GAME_MODES, MAX_PLAYERS, TABLE_LAYOUTS } from '../shared/constants.js';

const TABLE_SCOPED_EVENTS = new Set([
  'game:roundStart',
  'game:cardsPlayed',
  'game:liarCalled',
  'game:challenged',
  'game:roulette',
  'game:bidPlaced',
  'game:diceReveal',
  'game:poison',
  'player:look',
  'player:emote'
]);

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

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isOriginAllowed(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || !host) return true;
  try {
    const parsed = new URL(origin);
    // Allow same host (or localhost dev Vite proxy port)
    const hostNameOnly = host.split(':')[0];
    return parsed.host === host || (parsed.hostname === hostNameOnly && (hostNameOnly === 'localhost' || hostNameOnly === '127.0.0.1'));
  } catch {
    return false;
  }
}

export function createGameServer(port = Number(process.env.PORT || 3000)) {
  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    allowRequest: (req, callback) => {
      callback(null, isOriginAllowed(req));
    }
  });

  const rooms = new Map();
  const socketToRoom = new Map();

  app.get('/api/server-info', (_req, res) => {
    const addr = server.address();
    res.json({
      port: typeof addr === 'object' && addr ? addr.port : port,
      ips: getLocalIPs(),
      roomsCount: rooms.size
    });
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  function broadcastRoomState(room) {
    for (const player of room.players) {
      if (player.isBot) continue;
      io.to(player.id).emit('room:state', room.getStateForPlayer(player.id));
    }
  }

  function broadcastRoomEvent(room, eventName, payload) {
    if (
      TABLE_SCOPED_EVENTS.has(eventName) &&
      payload &&
      typeof payload.tableIndex === 'number' &&
      room.tables.length > 1
    ) {
      for (const player of room.players) {
        if (player.isBot) continue;
        const viewing = room.spectateMap.has(player.id)
          ? room.spectateMap.get(player.id)
          : player.tableIndex;
        if (viewing === payload.tableIndex) {
          io.to(player.id).emit(eventName, payload);
        }
      }
      return;
    }
    io.to(room.code).emit(eventName, payload);
  }

  function getRoomForSocket(socketId) {
    const code = socketToRoom.get(socketId);
    return code ? rooms.get(code) : null;
  }

  function sameRoom(socketA, socketB) {
    const roomA = socketToRoom.get(socketA);
    return Boolean(roomA && roomA === socketToRoom.get(socketB));
  }

  function leaveCurrentRoom(socket) {
    const code = socketToRoom.get(socket.id);
    if (!code) return;
    socketToRoom.delete(socket.id);
    socket.leave(code);
    socket.to(code).emit('rtc:peerLeft', { peerId: socket.id });

    const room = rooms.get(code);
    if (!room) return;

    const isEmpty = room.removePlayer(socket.id);
    if (isEmpty) {
      rooms.delete(code);
    } else {
      broadcastRoomState(room);
    }
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      if (payload !== undefined && !isPlainObject(payload)) {
        return ack?.({ ok: false, error: 'Dati stanza non validi.' });
      }
      const { playerName, characterId, devilMode, gameMode, maxPlayers, tableLayout } = payload || {};
      leaveCurrentRoom(socket);
      const code = generateRoomCode(rooms);
      const room = new GameRoom(
        code,
        socket.id,
        playerName,
        characterId,
        devilMode,
        () => broadcastRoomState(room),
        (eventName, data) => broadcastRoomEvent(room, eventName, data),
        gameMode || GAME_MODES.DECK,
        { maxPlayers, tableLayout }
      );
      rooms.set(code, room);
      socketToRoom.set(socket.id, code);
      socket.join(code);
      broadcastRoomState(room);
      ack?.({ ok: true, code });
    });

    socket.on('room:createSolo', (payload, ack) => {
      if (payload !== undefined && !isPlainObject(payload)) {
        return ack?.({ ok: false, error: 'Dati non validi.' });
      }
      const {
        playerName,
        characterId,
        devilMode,
        gameMode,
        botCount = 3,
        maxPlayers,
        tableLayout = TABLE_LAYOUTS.SINGLE
      } = payload || {};
      leaveCurrentRoom(socket);
      const code = generateRoomCode(rooms);
      const totalSeats = Math.max(2, Math.min(MAX_PLAYERS, Number(maxPlayers) || (1 + Number(botCount || 3))));
      const room = new GameRoom(
        code,
        socket.id,
        playerName,
        characterId,
        devilMode,
        () => broadcastRoomState(room),
        (eventName, data) => broadcastRoomEvent(room, eventName, data),
        gameMode || GAME_MODES.DECK,
        { maxPlayers: totalSeats, tableLayout }
      );
      room.fillWithBots(totalSeats);
      rooms.set(code, room);
      socketToRoom.set(socket.id, code);
      socket.join(code);
      room.startMatch(socket.id);
      ack?.({ ok: true, code });
    });

    socket.on('room:setMaxPlayers', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setMaxPlayers(socket.id, payload.maxPlayers);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:setTableLayout', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setTableLayout(socket.id, payload.tableLayout);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:moveTable', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.movePlayerToTable(socket.id, payload.playerId, payload.tableIndex);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:spectateTable', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setSpectateTable(socket.id, payload.tableIndex);
      if (res.ok) {
        io.to(socket.id).emit('room:state', room.getStateForPlayer(socket.id));
      }
      ack?.(res);
    });

    socket.on('room:fillBots', (payload, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      if (room.hostId !== socket.id) return ack?.({ ok: false, error: 'Solo l’host può aggiungere bot.' });
      room.fillWithBots(payload?.targetCount || room.maxPlayers);
      broadcastRoomState(room);
      ack?.({ ok: true });
    });

    socket.on('room:addBot', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.addBot(socket.id);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:removeBot', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.removeBot(socket.id);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:setGameMode', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setGameMode(socket.id, payload.gameMode);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:join', (payload, ack) => {
      if (!isPlainObject(payload) || typeof payload.roomCode !== 'string') {
        return ack?.({ ok: false, error: 'Codice stanza non valido.' });
      }
      const { roomCode, playerName, characterId } = payload;
      const normalized = roomCode.trim().toUpperCase();
      const room = rooms.get(normalized);
      if (!room) {
        return ack?.({ ok: false, error: `Stanza "${normalized}" non trovata.` });
      }

      // Already seated in this exact room -> clean idempotent no-op
      if (socketToRoom.get(socket.id) === normalized) {
        broadcastRoomState(room);
        return ack?.({ ok: true, code: normalized });
      }

      leaveCurrentRoom(socket);
      const res = room.addPlayer(socket.id, playerName, characterId);
      if (!res.ok) {
        return ack?.(res);
      }

      socketToRoom.set(socket.id, normalized);
      socket.join(normalized);
      broadcastRoomState(room);
      socket.to(normalized).emit('system:notice', { text: `${res.player.name} si è seduto al tavolo.` });
      ack?.({ ok: true, code: normalized });
    });

    socket.on('room:leave', () => leaveCurrentRoom(socket));

    socket.on('room:selectCharacter', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.selectCharacter(socket.id, payload.characterId);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:toggleDevilMode', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setDevilMode(socket.id, payload.devilMode);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:start', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.startMatch(socket.id));
    });

    socket.on('room:rematch', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.startMatch(socket.id, { rematch: true }));
    });

    socket.on('room:returnLobby', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.returnToLobby(socket.id));
    });

    socket.on('game:playCards', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.playCards(socket.id, payload.cardIds));
    });

    socket.on('game:placeBid', (payload, ack) => {
      if (!isPlainObject(payload)) return ack?.({ ok: false, error: 'Dati non validi.' });
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.placeBid(socket.id, payload.quantity, payload.face));
    });

    const handleCallLiar = (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.callLiar(socket.id));
    };
    socket.on('game:callLiar', handleCallLiar);
    socket.on('game:challenge', handleCallLiar);

    socket.on('game:callSpotOn', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.callSpotOn(socket.id));
    });

    socket.on('player:look', (payload) => {
      if (!isPlainObject(payload)) return;
      const room = getRoomForSocket(socket.id);
      if (!room) return;
      const sender = room.players.find((p) => p.id === socket.id);
      if (!sender) return;
      const lookPayload = {
        playerId: socket.id,
        yaw: Number(payload.yaw) || 0,
        pitch: Number(payload.pitch) || 0,
        tableIndex: sender.tableIndex
      };
      for (const p of room.players) {
        if (p.isBot || p.id === socket.id) continue;
        const viewing = room.spectateMap.has(p.id) ? room.spectateMap.get(p.id) : p.tableIndex;
        if (viewing === sender.tableIndex) {
          io.to(p.id).volatile.emit('player:look', lookPayload);
        }
      }
    });

    socket.on('player:emote', (payload) => {
      if (!isPlainObject(payload) || !EMOTES[payload.emote]) return;
      const room = getRoomForSocket(socket.id);
      if (!room) return;
      const player = room.players.find((p) => p.id === socket.id);
      if (!player || !player.alive) return;
      broadcastRoomEvent(room, 'player:emote', {
        playerId: socket.id,
        playerName: player.name,
        emote: payload.emote,
        tableIndex: player.tableIndex
      });
    });

    socket.on('chat:send', (payload) => {
      if (!isPlainObject(payload)) return;
      const room = getRoomForSocket(socket.id);
      if (!room) return;
      const player = room.players.find((p) => p.id === socket.id);
      if (!player) return;
      const clean = String(payload.text || '').trim().slice(0, 140);
      if (!clean) return;
      io.to(room.code).emit('chat:message', {
        playerId: player.id,
        name: player.name,
        text: clean,
        ts: Date.now()
      });
    });

    // WebRTC Voice Chat signaling (strictly bounded to players in the SAME room!)
    socket.on('rtc:ready', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      socket.to(code).emit('rtc:peerReady', { peerId: socket.id });
    });

    socket.on('rtc:offer', (payload) => {
      if (!isPlainObject(payload) || !payload.targetId || !payload.sdp) return;
      if (!sameRoom(socket.id, payload.targetId)) return;
      io.to(payload.targetId).emit('rtc:offer', { fromId: socket.id, sdp: payload.sdp });
    });

    socket.on('rtc:answer', (payload) => {
      if (!isPlainObject(payload) || !payload.targetId || !payload.sdp) return;
      if (!sameRoom(socket.id, payload.targetId)) return;
      io.to(payload.targetId).emit('rtc:answer', { fromId: socket.id, sdp: payload.sdp });
    });

    socket.on('rtc:ice', (payload) => {
      if (!isPlainObject(payload) || !payload.targetId || !payload.candidate) return;
      if (!sameRoom(socket.id, payload.targetId)) return;
      io.to(payload.targetId).emit('rtc:ice', { fromId: socket.id, candidate: payload.candidate });
    });

    socket.on('rtc:mute', (payload) => {
      if (!isPlainObject(payload)) return;
      const room = getRoomForSocket(socket.id);
      if (!room) return;
      const player = room.players.find((p) => p.id === socket.id);
      if (!player) return;
      player.muted = Boolean(payload.muted);
      broadcastRoomState(room);
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket);
    });
  });

  function start() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '0.0.0.0', () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        const ips = getLocalIPs();
        console.log(`\n🃏 LIAR'S BAR DEMO SERVER running!`);
        console.log(`   Local:   http://localhost:${actualPort}`);
        for (const ip of ips) {
          console.log(`   LAN:     http://${ip}:${actualPort}`);
        }
        console.log('');
        resolve({ server, io, port: actualPort, ips });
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
