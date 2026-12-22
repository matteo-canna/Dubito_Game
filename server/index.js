import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { GameRoom, generateRoomCode } from './gameEngine.js';
import { EMOTES, GAME_MODES } from '../shared/constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

export function getLocalIPs() {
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

export function createGameServer(port = Number(process.env.PORT || 3000)) {
  const app = express();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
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
    io.to(room.code).emit(eventName, payload);
  }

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

  io.on('connection', (socket) => {
    console.log(`[Socket] Connected: ${socket.id}`);

    socket.on('room:create', ({ playerName, characterId, devilMode, gameMode } = {}, ack) => {
      leaveCurrentRoom(socket);
      const code = generateRoomCode(rooms);
      const room = new GameRoom(
        code,
        socket.id,
        playerName,
        characterId,
        devilMode,
        () => broadcastRoomState(room),
        (eventName, payload) => broadcastRoomEvent(room, eventName, payload),
        gameMode || GAME_MODES.DECK
      );
      rooms.set(code, room);
      socketToRoom.set(socket.id, code);
      socket.join(code);
      broadcastRoomState(room);
      ack?.({ ok: true, code });
      console.log(`[Room ${code}] Created (${room.gameMode}) by ${playerName || socket.id}`);
    });

    socket.on('room:createSolo', ({ playerName, characterId, devilMode, gameMode, botCount = 3 } = {}, ack) => {
      leaveCurrentRoom(socket);
      const code = generateRoomCode(rooms);
      const room = new GameRoom(
        code,
        socket.id,
        playerName,
        characterId,
        devilMode,
        () => broadcastRoomState(room),
        (eventName, payload) => broadcastRoomEvent(room, eventName, payload),
        gameMode || GAME_MODES.DECK
      );
      const totalSeats = Math.max(2, Math.min(4, 1 + Number(botCount || 3)));
      room.fillWithBots(totalSeats);
      rooms.set(code, room);
      socketToRoom.set(socket.id, code);
      socket.join(code);
      room.startMatch(socket.id);
      ack?.({ ok: true, code });
      console.log(`[Room ${code}] Solo ${room.gameMode} vs ${totalSeats - 1} Bots started by ${playerName || socket.id}`);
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

    socket.on('room:setGameMode', ({ gameMode } = {}, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      const res = room.setGameMode(socket.id, gameMode);
      if (res.ok) broadcastRoomState(room);
      ack?.(res);
    });

    socket.on('room:join', ({ roomCode, playerName, characterId } = {}, ack) => {
      const normalized = String(roomCode || '').trim().toUpperCase();
      const room = rooms.get(normalized);
      if (!room) {
        ack?.({ ok: false, error: `Stanza "${normalized}" non trovata.` });
        return;
      }

      leaveCurrentRoom(socket);
      const res = room.addPlayer(socket.id, playerName, characterId);
      if (!res.ok) {
        ack?.(res);
        return;
      }

      socketToRoom.set(socket.id, normalized);
      socket.join(normalized);
      broadcastRoomState(room);
      socket.to(normalized).emit('system:notice', { text: `${res.player.name} si è seduto al tavolo.` });
      ack?.({ ok: true, code: normalized });
    });

    socket.on('room:leave', () => leaveCurrentRoom(socket));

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
      if (room.hostId !== socket.id) return ack?.({ ok: false, error: 'Solo l’host può cambiare le regole.' });
      room.devilMode = Boolean(devilMode);
      broadcastRoomState(room);
      ack?.({ ok: true });
    });

    socket.on('room:start', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.startMatch(socket.id));
    });

    socket.on('room:rematch', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.startMatch(socket.id));
    });

    socket.on('room:returnLobby', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.returnToLobby(socket.id));
    });

    socket.on('game:playCards', ({ cardIds } = {}, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.playCards(socket.id, cardIds));
    });

    socket.on('game:placeBid', ({ quantity, face } = {}, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.placeBid(socket.id, quantity, face));
    });

    socket.on('game:callLiar', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.callLiar(socket.id));
    });

    socket.on('game:callSpotOn', (_data, ack) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return ack?.({ ok: false, error: 'Non sei in nessuna stanza.' });
      ack?.(room.callSpotOn(socket.id));
    });

    // Real-time 3D head tracking
    socket.on('player:look', ({ yaw, pitch } = {}) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      socket.volatile.to(code).emit('player:look', {
        playerId: socket.id,
        yaw: Number(yaw) || 0,
        pitch: Number(pitch) || 0
      });
    });

    // Real-time 3D table emotes (Slam, Point, Laugh, Sweat)
    socket.on('player:emote', ({ emote } = {}) => {
      const room = getRoomForSocket(socket.id);
      if (!room || !EMOTES[emote]) return;
      const player = room.players.find((p) => p.id === socket.id);
      if (!player || !player.alive) return;
      io.to(room.code).emit('player:emote', {
        playerId: socket.id,
        playerName: player.name,
        emote
      });
    });

    socket.on('chat:send', ({ text } = {}) => {
      const room = getRoomForSocket(socket.id);
      if (!room) return;
      const player = room.players.find((p) => p.id === socket.id);
      if (!player) return;
      const clean = String(text || '').trim().slice(0, 140);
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

// Auto-start when invoked directly via `node server/index.js`
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  createGameServer().start();
}
