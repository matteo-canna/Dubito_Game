import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { server, io } from '../server/index.js';

let url;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port;
});
after(() => new Promise((resolve) => io.close(resolve)));

async function player(t) {
  const socket = connect(url, { forceNew: true, reconnection: false, extraHeaders: { Origin: url } });
  t.after(() => socket.close());
  socket.on('room:state', (state) => { socket.state = state; });
  await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  return socket;
}
const send = (socket, event, data = {}) => socket.timeout(3000).emitWithAck(event, data);
async function waitForState(socket, predicate) {
  const signal = AbortSignal.timeout(6000);
  while (!socket.state || !predicate(socket.state)) await once(socket, 'room:state', { signal });
  return socket.state;
}

test('Chi perde la connessione ritrova posto e carte', async (t) => {
  const [host, guest] = await Promise.all([player(t), player(t)]);
  const { code } = await send(host, 'room:create', { playerName: 'Ada', resumable: true });
  const seat = await send(guest, 'room:join', { roomCode: code, playerName: 'Bruno', resumable: true });
  await send(host, 'room:start');
  const before = await waitForState(guest, (s) => s.phase === 'PLAYING');
  guest.disconnect();
  await waitForState(host, (s) => s.players.some((p) => p.name === 'Bruno' && p.connected === false));
  assert.equal(host.state.phase, 'PLAYING', 'la partita continua ad aspettare');

  const back = await player(t);
  assert.ok((await send(back, 'room:resume', { token: seat.token })).ok);
  const after = await waitForState(back, (s) => s.phase === 'PLAYING');
  assert.equal(after.yourId, before.yourId);
  assert.deepEqual(after.yourHand, before.yourHand);
  assert.equal((await send(back, 'room:resume', { token: 'inventato' })).ok, false);
});

test('Lo stesso posto aperto due volte passa all’ultima finestra', async (t) => {
  const first = await player(t);
  const seat = await send(first, 'room:create', { resumable: true });
  const replaced = once(first, 'room:replaced', { signal: AbortSignal.timeout(3000) });
  const second = await player(t);
  assert.ok((await send(second, 'room:resume', { token: seat.token })).ok);
  await replaced;
  assert.equal((await send(first, 'room:addBot')).ok, false, 'la vecchia finestra non comanda più');
  assert.ok((await send(second, 'room:addBot')).ok);
});

test('Allontanare e silenziare spettano solo a chi ha aperto il tavolo', async (t) => {
  const [host, guest, other] = await Promise.all([player(t), player(t), player(t)]);
  const { code } = await send(host, 'room:create');
  for (const s of [guest, other]) await send(s, 'room:join', { roomCode: code });
  assert.equal((await send(guest, 'room:kick', { playerId: other.id })).ok, false);
  assert.equal((await send(guest, 'room:silence', { playerId: other.id })).ok, false);
  assert.ok((await send(host, 'room:silence', { playerId: guest.id })).ok);
  assert.equal((await send(guest, 'chat:send', { text: 'mi sentite?' })).ok, false);
  const kicked = once(other, 'room:kicked', { signal: AbortSignal.timeout(3000) });
  assert.ok((await send(host, 'room:kick', { playerId: other.id })).ok);
  await kicked;
  await waitForState(host, (s) => s.allPlayers.length === 2);
});

test('I tavoli pubblici si vedono, quelli privati no, e «trovami un posto» li usa', async (t) => {
  const [open, closed, seeker] = await Promise.all([player(t), player(t), player(t)]);
  const pub = await send(open, 'room:create');
  const priv = await send(closed, 'room:create');
  await send(open, 'room:setRules', { isPublic: true });
  const codes = (await send(seeker, 'rooms:list')).rooms.map((r) => r.code);
  assert.ok(codes.includes(pub.code));
  assert.ok(!codes.includes(priv.code));
  assert.equal((await send(seeker, 'room:quickMatch')).code, pub.code);
});

test('A partita iniziata si può solo guardare, senza vedere le carte', async (t) => {
  const [host, guest, watcher] = await Promise.all([player(t), player(t), player(t)]);
  const { code } = await send(host, 'room:create');
  await send(guest, 'room:join', { roomCode: code });
  await send(host, 'room:start');
  const refused = await send(watcher, 'room:join', { roomCode: code });
  assert.equal(refused.ok, false);
  assert.equal(refused.canSpectate, true);
  assert.ok((await send(watcher, 'room:join', { roomCode: code, spectate: true })).ok);
  const state = await waitForState(watcher, (s) => s.phase === 'PLAYING');
  assert.equal(state.isSpectator, true);
  assert.equal(state.yourHand.length, 0);
  assert.ok(state.players.every((p) => !('hand' in p)));
  assert.equal((await send(watcher, 'game:callLiar')).ok, false);
});

test('Una raffica di messaggi viene fermata e il server resta in piedi', async (t) => {
  const [spammer, victim] = await Promise.all([player(t), player(t)]);
  const { code } = await send(spammer, 'room:create');
  await send(victim, 'room:join', { roomCode: code });
  let received = 0;
  victim.on('chat:message', () => { received += 1; });
  for (let i = 0; i < 100; i += 1) spammer.emit('chat:send', { text: `spam ${i}` });
  spammer.emit('room:create', null, 'non una funzione');
  spammer.emit('game:playCards', 'spazzatura');
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(received > 0 && received < 12, `consegnati ${received}`);
  const fresh = await player(t);
  assert.ok((await send(fresh, 'room:create')).ok);
});

test('La versione pubblicata su GitHub Pages può collegarsi al server', async () => {
  const res = await fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: 'https://matteo-canna.github.io', Connection: 'close' } });
  await res.text();
  assert.equal(res.status, 200);
});
