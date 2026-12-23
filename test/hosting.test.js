import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import http from 'node:http';
import { io as connect } from 'socket.io-client';
import { GameRoom } from '../server/gameEngine.js';
import { server, io } from '../server/index.js';
import { GAME_MODES, GAME_PHASES, TABLE_LAYOUTS, splitTables } from '../shared/constants.js';

/* ---------- Motore ---------- */

function party(t, guests, { hostPlays = false } = {}) {
  const room = new GameRoom('FEST', 'mac', 'Salotto', 'scubby', false, () => {}, () => {}, GAME_MODES.DECK, { maxPlayers: 12, hostPlays });
  t.after(() => room.destroy());
  room.schedule = () => {};
  for (let i = 1; i <= guests; i += 1) assert.ok(room.addPlayer(`t${i}`, `Telefono ${i}`, 'foxy').ok);
  return room;
}
const sizes = (room) => room.tables.map((x) => x.players.length);
const finish = (room) => { for (const x of room.tables) { x.phase = GAME_PHASES.MATCH_OVER; x.winnerId = x.players[0].id; } };

test('Fino a 4 si sta a un tavolo solo, poi i tavoli si dividono senza superare 4 posti', () => {
  assert.deepEqual(splitTables(4), [4]);
  assert.deepEqual(splitTables(5), [3, 2]);
  assert.deepEqual(splitTables(8), [4, 4]);
  assert.deepEqual(splitTables(10), [4, 3, 3]);
  for (let n = 2; n <= 12; n += 1) {
    assert.equal(splitTables(n).reduce((a, b) => a + b), n);
    assert.ok(splitTables(n).every((x) => x >= 2 && x <= 4), `${n} persone`);
  }
});

test('Il computer spettatore apre il tavolo senza occupare un posto e senza vedere le carte', (t) => {
  const room = party(t, 4);
  assert.equal(room.players.length, 4);
  assert.equal(room.startMatch('t1').ok, false, 'comanda solo chi ha creato la partita');
  assert.ok(room.startMatch('mac').ok);
  assert.deepEqual(sizes(room), [4]);
  const state = room.getStateForPlayer('mac');
  assert.equal(state.isScreen, true);
  assert.equal(state.hostId, 'mac');
  assert.deepEqual(state.yourHand, []);
  assert.ok(state.players.every((p) => !('hand' in p)));
  assert.equal(room.getStateForPlayer('t1').isScreen, false);
});

test('Il computer spettatore resta spettatore anche alla rivincita, chi aspettava si siede', (t) => {
  const room = party(t, 2);
  room.startMatch('mac');
  room.addSpectator('tardi', 'In ritardo');
  finish(room);
  assert.ok(room.startMatch('mac', { rematch: true }).ok);
  assert.deepEqual(room.players.map((p) => p.id), ['t1', 't2', 'tardi']);
  finish(room);
  assert.ok(room.returnToLobby('mac').ok);
  assert.deepEqual(room.spectators.map((p) => p.id), ['mac']);
});

test('Senza abbastanza giocatori la partita non parte e la stanza resta com’era', (t) => {
  const room = party(t, 2);
  room.startMatch('mac');
  finish(room);
  room.removePlayer('t2');
  assert.equal(room.startMatch('mac', { rematch: true }).ok, false);
  assert.equal(room.phase, GAME_PHASES.MATCH_OVER);
  assert.ok(room.returnToLobby('mac').ok);
  assert.equal(room.startMatch('mac').ok, false);
});

test('Alla partenza si sceglie fra tavolo unico e più tavoli', (t) => {
  const many = party(t, 7);
  assert.equal(many.startMatch('mac', { tableLayout: 'A CASO' }).ok, false);
  assert.ok(many.startMatch('mac', { tableLayout: TABLE_LAYOUTS.MULTI }).ok);
  assert.deepEqual(sizes(many), [4, 3]);
  assert.ok(many.setSpectateTable('mac', 1).ok);
  assert.equal(many.getStateForPlayer('mac').viewingTableIndex, 1);
  finish(many);
  assert.ok(many.startMatch('mac', { rematch: true, tableLayout: TABLE_LAYOUTS.SINGLE }).ok);
  assert.deepEqual(sizes(many), [7]);

  const single = party(t, 7);
  assert.ok(single.startMatch('mac', { tableLayout: TABLE_LAYOUTS.SINGLE }).ok);
  assert.deepEqual(sizes(single), [7]);
});

test('Se il computer che ospita esce, comanda un’altra persona', (t) => {
  const room = party(t, 2);
  assert.equal(room.removePlayer('mac'), false);
  assert.equal(room.hostId, 't1');
});

/* ---------- Server ---------- */

let url;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => io.close(resolve)));

async function client(t, headers = { Origin: url }) {
  const socket = connect(url, { forceNew: true, reconnection: false, transports: ['websocket'], extraHeaders: headers });
  t.after(() => socket.close());
  socket.on('room:state', (state) => { socket.state = state; });
  await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  return socket;
}
const send = (socket, event, data = {}) => socket.timeout(3000).emitWithAck(event, data);
async function until(socket, ok) {
  const signal = AbortSignal.timeout(6000);
  while (!socket.state || !ok(socket.state)) await once(socket, 'room:state', { signal });
  return socket.state;
}

test('Il Mac ospita da spettatore, i telefoni entrano dal link pubblico e si gioca', async (t) => {
  const mac = await client(t);
  const { ok, code } = await send(mac, 'room:create', { playerName: 'Salotto', maxPlayers: 12, hostPlays: false });
  assert.ok(ok);
  // come arrivano le richieste attraverso il collegamento pubblico
  const outside = { Host: 'prova-dubito.trycloudflare.com', Origin: 'https://prova-dubito.trycloudflare.com' };
  const phones = await Promise.all(Array.from({ length: 5 }, () => client(t, outside)));
  for (const phone of phones) assert.ok((await send(phone, 'room:join', { roomCode: code, playerName: 'Ospite', characterId: 'foxy' })).ok);
  await until(mac, (s) => s.allPlayers.length === 5);
  assert.ok((await send(mac, 'room:start', { tableLayout: TABLE_LAYOUTS.MULTI })).ok);
  assert.equal((await until(mac, (s) => s.phase !== 'LOBBY')).tableCount, 2);
  const hand = (await until(phones[0], (s) => s.phase === 'PLAYING')).yourHand;
  assert.equal(hand.length, 5);
});

const get = (path, headers = {}) => new Promise((resolve, reject) => {
  http.get(url + path, { headers }, (res) => {
    const parts = [];
    res.on('data', (d) => parts.push(d));
    res.on('end', () => resolve({ headers: res.headers, body: Buffer.concat(parts) }));
  }).on('error', reject);
});

test('Gli indirizzi della rete di casa non escono dal computer che ospita', async () => {
  const outside = await get('/api/server-info', { Host: 'prova-dubito.trycloudflare.com' });
  assert.deepEqual(JSON.parse(outside.body).ips, []);
});
