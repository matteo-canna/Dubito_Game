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
after(() => new Promise(resolve => io.close(resolve)));

async function player(t) {
  const socket = connect(url, { forceNew: true, reconnection: false, extraHeaders: { Origin: url } });
  t.after(() => socket.close());
  socket.on('room:state', state => { socket.state = state; });
  await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  return socket;
}

const send = (socket, event, data = {}) => socket.timeout(3000).emitWithAck(event, data);

async function waitForState(socket, predicate) {
  const signal = AbortSignal.timeout(6000);
  while (!predicate(socket.state)) await once(socket, 'room:state', { signal });
}

test('Four seats, private hands, challenge and host transfer', async t => {
  const clients = await Promise.all(Array.from({ length: 5 }, () => player(t)));
  const [host, guest, third, fourth, reserve] = clients;
  const { code } = await send(host, 'room:create');
  for (const socket of [guest, third, fourth]) {
    assert.ok((await send(socket, 'room:join', { roomCode: code.toLowerCase() })).ok);
  }
  assert.equal((await send(reserve, 'room:join', { roomCode: code })).ok, false);
  assert.equal((await send(guest, 'room:start')).ok, false);
  assert.equal((await send(host, 'room:rematch')).ok, false);
  assert.ok((await send(host, 'room:start')).ok);
  assert.equal((await send(host, 'room:start')).ok, false);
  assert.equal((await send(host, 'room:toggleDevilMode', { devilMode: true })).ok, false);
  const seated = clients.slice(0, 4);
  await Promise.all(seated.map(s => waitForState(s, state => state.phase === 'PLAYING')));
  assert.equal(new Set(seated.flatMap(s => s.state.yourHand.map(c => c.id))).size, 20);
  for (const socket of seated) {
    assert.equal(socket.state.yourId, socket.id);
    assert.equal(socket.state.yourHand.length, 5);
    assert.ok(socket.state.players.every(p => !('hand' in p) && !('bulletChamber' in p)));
  }
  const starter = seated.find(s => s.id === host.state.currentTurnId);
  const card = starter.state.yourHand[0];
  assert.equal((await send(starter, 'game:playCards', { cardIds: [card.id, card.id] })).ok, false);
  assert.ok((await send(starter, 'game:playCards', { cardIds: [card.id] })).ok);
  await Promise.all(seated.map(s => waitForState(s, state => state.tablePileCount === 1)));
  for (const s of seated) assert.deepEqual(s.state.lastPlay, { playerId: starter.id, count: 1 });
  const next = seated.find(s => s.id === starter.state.currentTurnId);
  const reveal = once(guest, 'game:challenged', { signal: AbortSignal.timeout(3000) });
  assert.ok((await send(next, 'game:challenge')).ok);
  assert.deepEqual((await reveal)[0].cards, [card]);
  host.disconnect();
  await waitForState(guest, state => state.hostId === guest.id);
  assert.equal((await send(reserve, 'room:join', { roomCode: code })).ok, false);
});

test('Disconnect during dealing never strands the remaining players', async t => {
  const clients = await Promise.all([player(t), player(t), player(t)]);
  const { code } = await send(clients[0], 'room:create');
  for (const guest of clients.slice(1)) await send(guest, 'room:join', { roomCode: code });
  await send(clients[0], 'room:start');
  const first = clients[0].state.currentTurnId;
  clients.find(s => s.id === first).disconnect();
  const remaining = clients.filter(s => s.connected);
  await Promise.all(remaining.map(s => waitForState(s, state => state.phase === 'PLAYING')));
  const starter = remaining.find(s => s.id === remaining[0].state.currentTurnId);
  assert.ok(starter);
  assert.ok((await send(starter, 'game:playCards', { cardIds: [starter.state.yourHand[0].id] })).ok);
  starter.disconnect();
  const winner = remaining.find(s => s !== starter);
  await waitForState(winner, state => state.phase === 'MATCH_OVER');
  assert.equal(winner.state.winnerId, winner.id);
  assert.ok((await send(winner, 'room:returnLobby')).ok);
});

test('Room boundaries cover direct messages as well as chat', async t => {
  const [a, b, c] = await Promise.all([player(t), player(t), player(t)]);
  const { code } = await send(a, 'room:create');
  await send(b, 'room:join', { roomCode: code });
  await send(c, 'room:create');
  const received = [];
  b.on('rtc:offer', data => received.push(data.fromId));
  b.on('rtc:answer', data => received.push(data.fromId));
  b.on('rtc:ice', data => received.push(data.fromId));
  b.on('chat:message', data => received.push(data.playerId));
  for (const sender of [c, a]) {
    sender.emit('rtc:offer', { targetId: b.id, sdp: { type: 'offer' } });
    sender.emit('rtc:answer', { targetId: b.id, sdp: { type: 'answer' } });
    sender.emit('rtc:ice', { targetId: b.id, candidate: {} });
    sender.emit('chat:send', { text: 'Salve' });
    // The acknowledgement bounds processing of all earlier messages from this client.
    await send(sender, 'room:join', { roomCode: sender.state.code });
  }
  await send(b, 'room:join', { roomCode: code });
  assert.deepEqual(received, [a.id, a.id, a.id, a.id]);
  assert.equal(b.state.players.length, 2);
});

test('Invalid room data is rejected and bot acknowledgements keep game state private', async t => {
  const host = await player(t);
  assert.equal((await send(host, 'room:create', null)).ok, false);
  assert.ok((await send(host, 'room:create', { playerName: '<b>Test</b>' })).ok);
  assert.deepEqual(await send(host, 'room:addBot'), { ok: true });
  assert.equal(host.state.players[0].name, '<b>Test</b>');
  assert.equal(host.state.players[1].isBot, true);
  assert.equal((await send(host, 'room:join', { roomCode: 42 })).ok, false);
  assert.equal(host.state.players.length, 2);
  assert.ok((await send(host, 'room:removeBot')).ok);
});

test('Socket.IO rejects requests from a different host', async () => {
  const response = await fetch(url + '/socket.io/?EIO=4&transport=polling', {
    headers: { Origin: 'https://example.org' }
  });
  assert.equal(response.status, 403);
});

test('Public mode never publishes interface addresses', async t => {
  const previous = process.env.NODE_ENV;
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  process.env.NODE_ENV = 'production';
  const info = await fetch(url + '/api/server-info');
  assert.equal(info.status, 200);
  assert.deepEqual((await info.json()).ips, []);
});
