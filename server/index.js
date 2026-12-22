import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameRoom, generateRoomCode } from './gameEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const PORT = Number(process.env.PORT || 3000);
const app = express();
export const server = http.createServer(app);

export const io = new Server(server, {
  // Both production and the Vite proxy serve the app and Socket.IO on the same host.
  allowRequest(req, done) {
    const origin = req.headers.origin;
    if (!origin) return done(null, true);
    try {
      const url = new URL(origin);
      done(null, ['https:', 'http:'].includes(url.protocol) && url.host === req.headers.host);
    } catch {
      done(null, false);
    }
  }
});

function getLocalIPs() {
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

app.get('/api/server-info', (req, res) => {
  const local = process.env.NODE_ENV !== 'production'
    && ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname)
    && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    && !req.headers['x-forwarded-for'] && !req.headers.forwarded;
  res.set('Cache-Control', 'no-store');
  res.json({
    port: server.address().port,
    ips: local ? getLocalIPs() : [],
    roomsCount: rooms.size
  });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const rooms = new Map(); // code -> GameRoom
const socketToRoom = new Map(); // socketId -> code

function broadcastRoomState(room) {
  for (const player of room.players) {
    if (player.isBot) continue;
    io.to(player.id).emit('room:state', room.getStateForPlayer(player.id));
  }
}

function broadcastRoomEvent(room, eventName, payload) {
  io.to(room.code).emit(eventName, payload);
}

io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  socket.use(([event, data, ack], next) => {
    if (data !== undefined && typeof data !== 'function' &&
        (!data || typeof data !== 'object' || Array.isArray(data))) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Dati non validi.' });
      return;
    }
    if (ack !== undefined && typeof ack !== 'function') return;
    // Apply the same room boundary to direct messages as to broadcasts.
    if (['rtc:offer', 'rtc:answer', 'rtc:ice'].includes(event)) {
      const room = getRoomForSocket(socket.id);
      if (!room || !room.players.some(p => !p.isBot && p.id === data?.targetId && p.id !== socket.id)) return;
    }
    next();
  });

  socket.on('room:create', ({ playerName, characterId, devilMode } = {}, ack) => {
    const code = generateRoomCode(rooms);
    if (!code) return ack?.({ ok: false, error: 'Nessuna stanza disponibile.' });
    leaveCurrentRoom(socket);
    const room = new GameRoom(
      code,
      socket.id,
      playerName,
      characterId,
      devilMode,
      () => broadcastRoomState(room),
      (eventName, payload) => broadcastRoomEvent(room, eventName, payload)
    );
    rooms.set(code, room);
    socketToRoom.set(socket.id, code);
    socket.join(code);
    broadcastRoomState(room);
    if (typeof ack === 'function') ack({ ok: true, code });
    console.log(`[Room ${code}] Created by ${socket.id}`);
  });

  socket.on('room:createSolo', ({ playerName, characterId, devilMode, botCount = 3 } = {}, ack) => {
    const code = generateRoomCode(rooms);
    if (!code) return ack?.({ ok: false, error: 'Nessuna stanza disponibile.' });
    leaveCurrentRoom(socket);
    const room = new GameRoom(
      code,
      socket.id,
      playerName,
      characterId,
      devilMode,
      () => broadcastRoomState(room),
      (eventName, payload) => broadcastRoomEvent(room, eventName, payload)
    );
    const totalSeats = Number.isInteger(botCount) ? Math.max(2, Math.min(4, 1 + botCount)) : 4;
    room.fillWithBots(totalSeats);
    rooms.set(code, room);
    socketToRoom.set(socket.id, code);
    socket.join(code);
    room.startMatch(socket.id);
    if (typeof ack === 'function') ack({ ok: true, code });
    console.log(`[Room ${code}] Solo vs ${totalSeats - 1} Bots started by ${socket.id}`);
  });

  socket.on('room:addBot', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.addBot(socket.id);
    if (res.ok) broadcastRoomState(room);
    ack?.(res.ok ? { ok: true } : res);
  });

  socket.on('room:removeBot', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.removeBot(socket.id);
    if (res.ok) broadcastRoomState(room);
    ack?.(res);
  });

  socket.on('room:join', ({ roomCode, playerName, characterId } = {}, ack) => {
    const normalized = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
    const room = rooms.get(normalized);
    if (!room) {
      if (typeof ack === 'function') ack({ ok: false, error: `Stanza "${normalized}" non trovata.` });
      return;
    }

    if (getRoomForSocket(socket.id) === room) {
      socket.emit('room:state', room.getStateForPlayer(socket.id));
      return ack?.({ ok: true, code: normalized });
    }
    const res = room.addPlayer(socket.id, playerName, characterId);
    if (!res.ok) {
      if (typeof ack === 'function') ack(res);
      return;
    }

    leaveCurrentRoom(socket);
    socketToRoom.set(socket.id, normalized);
    socket.join(normalized);
    broadcastRoomState(room);
    socket.to(normalized).emit('system:notice', { text: `${res.player.name} si è seduto al tavolo.` });
    if (typeof ack === 'function') ack({ ok: true, code: normalized });
  });

  socket.on('room:leave', () => {
    leaveCurrentRoom(socket);
  });

  socket.on('room:selectCharacter', ({ characterId } = {}, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.selectCharacter(socket.id, characterId);
    if (res.ok) broadcastRoomState(room);
    ack?.(res);
  });

  socket.on('room:toggleDevilMode', ({ devilMode } = {}, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.setDevilMode(socket.id, devilMode);
    ack?.(res);
  });

  socket.on('room:start', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.startMatch(socket.id);
    ack?.(res);
  });

  socket.on('room:rematch', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.startMatch(socket.id, { rematch: true });
    ack?.(res);
  });

  socket.on('room:returnLobby', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.returnToLobby(socket.id);
    ack?.(res);
  });

  socket.on('game:playCards', ({ cardIds } = {}, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.playCards(socket.id, cardIds);
    ack?.(res);
  });

  socket.on('game:challenge', (_data, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
    const res = room.challenge(socket.id);
    ack?.(res);
  });

  // Real-time 3D head tracking (volatile = drops stale frames automatically)
  socket.on('player:look', ({ yaw, pitch } = {}) => {
    const code = socketToRoom.get(socket.id);
    if (!code || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    socket.volatile.to(code).emit('player:look', {
      playerId: socket.id,
      yaw,
      pitch
    });
  });

  // Table chat / quick taunts
  socket.on('chat:send', ({ text } = {}) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    const clean = typeof text === 'string' && text.trim().slice(0, 140);
    if (!clean) return;
    io.to(room.code).emit('chat:message', {
      playerId: player.id,
      name: player.name,
      text: clean,
      ts: Date.now()
    });
  });

  // WebRTC Voice Chat signaling
  socket.on('rtc:ready', () => {
    const code = socketToRoom.get(socket.id);
    if (!code) return;
    socket.to(code).emit('rtc:peerReady', { peerId: socket.id });
  });

  socket.on('rtc:offer', ({ targetId, sdp } = {}) => {
    if (!targetId || !sdp) return;
    io.to(targetId).emit('rtc:offer', { fromId: socket.id, sdp });
  });

  socket.on('rtc:answer', ({ targetId, sdp } = {}) => {
    if (!targetId || !sdp) return;
    io.to(targetId).emit('rtc:answer', { fromId: socket.id, sdp });
  });

  socket.on('rtc:ice', ({ targetId, candidate } = {}) => {
    if (!targetId || !candidate) return;
    io.to(targetId).emit('rtc:ice', { fromId: socket.id, candidate });
  });

  socket.on('rtc:mute', ({ muted } = {}) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    player.muted = Boolean(muted);
    broadcastRoomState(room);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Disconnected: ${socket.id}`);
    leaveCurrentRoom(socket);
  });
});

function getRoomForSocket(socketId) {
  const code = socketToRoom.get(socketId);
  return code ? rooms.get(code) : null;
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
    console.log(`[Room ${code}] Closed (empty)`);
  } else {
    broadcastRoomState(room);
  }
}

if (process.argv[1] === __filename) server.listen(PORT, '0.0.0.0', () => {
  const ips = process.env.NODE_ENV === 'production' ? [] : getLocalIPs();
  console.log(`\n🃏 Dubito! — server attivo`);
  console.log(`   Local:   http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`   LAN:     http://${ip}:${PORT}`);
  }
  console.log('');
});
