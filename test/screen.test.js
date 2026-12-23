import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { GameRoom } from '../server/gameEngine.js';
import { server, io } from '../server/index.js';
import { LightScene } from '../client/src/lightScene.js';
import { GAME_MODES, GAME_PHASES, TABLE_LAYOUTS } from '../shared/constants.js';

/* ---------- Motore ---------- */

function party(t, guests, { hostPlays = false, onEvent = () => {} } = {}) {
  const room = new GameRoom('FEST', 'mac', 'Salotto', 'velvet', false, () => {}, onEvent, GAME_MODES.DECK, { maxPlayers: 12, hostPlays });
  t.after(() => room.destroy());
  room.schedule = () => {};
  for (let i = 1; i <= guests; i += 1) assert.ok(room.addPlayer(`t${i}`, `Telefono ${i}`, 'foxy').ok);
  return room;
}
/** Porta un tavolo al momento in cui qualcuno dubita. */
function doubt(table) {
  table.phase = GAME_PHASES.PLAYING;
  const [a, b] = table.players;
  table.lastPlay = { playerId: a.id, count: 1, cards: [{ id: 'x', type: table.tableCard }] };
  table.currentTurnId = b.id;
  assert.ok(table.callLiar(b.id).ok);
}

test('Lo schermo va da solo al tavolo dove si dubita, prima che si scoprano le carte', (t) => {
  let seenAtReveal = null;
  const room = party(t, 8, { onEvent: (name) => { if (name === 'game:liarCalled') seenAtReveal = room.getViewingTable('mac'); } });
  room.startMatch('mac', { tableLayout: TABLE_LAYOUTS.MULTI });
  for (const x of room.tables) x.schedule = () => {};
  doubt(room.tables[1]);
  assert.equal(seenAtReveal, 1);
  doubt(room.tables[0]);
  assert.equal(room.getViewingTable('mac'), 1, 'non lascia a metà la scena in corso');
  assert.equal(room.getViewingTable('t1'), 0, 'i giocatori restano al loro tavolo');
});

test('Scegliere un tavolo a mano ferma la regia, che si riaccende con un comando', (t) => {
  const room = party(t, 8);
  room.startMatch('mac', { tableLayout: TABLE_LAYOUTS.MULTI });
  for (const x of room.tables) x.schedule = () => {};
  room.setSpectateTable('mac', 0);
  doubt(room.tables[1]);
  assert.equal(room.getViewingTable('mac'), 0);
  assert.equal(room.getStateForPlayer('mac').autoTable, false);
  assert.ok(room.setAutoTable('mac').ok);
  assert.equal(room.setAutoTable('t1').ok, false);
  room.tables[0].finishMatch();
  room.leaveFinishedTable(0);
  assert.equal(room.getViewingTable('mac'), 1, 'finito un tavolo si passa a quello ancora in gioco');
});

test('Chi ospita passa da schermo a giocatore e viceversa senza rifare la stanza', (t) => {
  const room = party(t, 2);
  assert.equal(room.setHostPlays('t1', true).ok, false);
  assert.ok(room.setHostPlays('mac', true).ok);
  const me = room.players.find((p) => p.id === 'mac');
  assert.deepEqual([me.name, me.characterId, room.spectators.length, room.hostId], ['Salotto', 'velvet', 0, 'mac']);
  assert.ok(room.setHostPlays('mac', false).ok);
  assert.equal(room.getStateForPlayer('mac').isScreen, true);
  assert.deepEqual(room.players.map((p) => p.id), ['t1', 't2']);
  room.startMatch('mac');
  assert.equal(room.setHostPlays('mac', true).ok, false, 'a partita iniziata i posti non cambiano');
});

test('Se cade il collegamento di tutti il turno aspetta, altrimenti gioca il banco', (t) => {
  const room = party(t, 3);
  room.startMatch('mac');
  const table = room.tables[0];
  table.phase = GAME_PHASES.PLAYING;
  table.currentTurnId = 't1';
  room.setConnected('t1', false);
  assert.ok(table.turnTotalMs <= 6000);
  room.holdSeats(300_000);
  assert.ok(table.turnTotalMs > 250_000);
});

/* ---------- Vista leggera ---------- */

test('Nella vista leggera si scelgono al massimo 3 carte e il Diavolo va da solo', () => {
  let picked = [];
  const scene = new LightScene({ onSelectionChange: (ids) => { picked = ids; } });
  scene.syncHand([...['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'ACE' })), { id: 'x', type: 'DEVIL' }]);
  for (const id of ['a', 'b', 'c', 'd']) scene.toggleCardSelectionById(id);
  assert.deepEqual(picked, ['a', 'b', 'c']);
  scene.toggleCardSelectionById('b');
  assert.deepEqual(picked, ['a', 'c']);
  scene.toggleCardSelectionById('x');
  assert.deepEqual(picked, ['x']);
  scene.toggleCardSelectionById('d');
  assert.deepEqual(picked, ['d']);
});

/* ---------- Rete ---------- */

let port;
const open = [];
before(() => new Promise((done) => { server.listen(0, () => { port = server.address().port; done(); }); }));
after(() => { for (const s of open) s.disconnect(); io.close(); });
async function person() {
  const s = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  open.push(s);
  s.on('room:state', (state) => { s.state = state; });
  await once(s, 'connect');
  return s;
}
const until = async (what, fn) => {
  for (let i = 0; i < 100; i += 1) {
    if (await fn()) return;
    await new Promise((r) => { setTimeout(r, 20); });
  }
  assert.fail(what);
};

test('Con un codice nuovo si riprende il posto lasciato, con le stesse carte', async () => {
  const mac = await person();
  const { code } = await mac.emitWithAck('room:create', { playerName: 'Salotto', hostPlays: false, resumable: true });
  const [ada, bruno] = [await person(), await person()];
  await ada.emitWithAck('room:join', { roomCode: code, playerName: 'Ada', characterId: 'corvo', resumable: true });
  await bruno.emitWithAck('room:join', { roomCode: code, playerName: 'Bruno', resumable: true });
  assert.ok((await mac.emitWithAck('room:start')).ok);
  await until('carte ad Ada', () => ada.state?.yourHand.length === 5);
  const { yourId, yourHand } = ada.state;

  const again = await person();
  assert.deepEqual((await again.emitWithAck('room:lostSeats', { roomCode: code })).seats, [], 'nessun posto da riprendere finché tutti sono collegati');
  assert.equal((await again.emitWithAck('room:reclaim', { roomCode: code, playerId: yourId })).ok, false);

  ada.disconnect();
  let seats = [];
  await until('posto di Ada libero', async () => { ({ seats } = await again.emitWithAck('room:lostSeats', { roomCode: code })); return seats.length; });
  assert.deepEqual(seats, [{ id: yourId, name: 'Ada', characterId: 'corvo' }]);
  assert.equal((await bruno.emitWithAck('room:hold')).ok, false, 'comanda solo chi ospita');
  assert.ok((await mac.emitWithAck('room:hold')).ok);
  assert.ok((await again.emitWithAck('room:reclaim', { roomCode: code, playerId: yourId })).ok);
  await until('stato ad Ada', () => again.state);
  assert.deepEqual([again.state.yourId, again.state.yourHand], [yourId, yourHand]);
  assert.equal((await bruno.emitWithAck('room:reclaim', { roomCode: code, playerId: yourId })).ok, false, 'un posto occupato non si prende');
  for (const s of [mac, bruno, again]) s.emit('room:leave');
});

test('Ai tavoli aperti a tutti nessuno può prendere il posto di un altro', async () => {
  const host = await person();
  const { code } = await host.emitWithAck('room:create', { playerName: 'Aperto', isPublic: true, resumable: true });
  const ada = await person();
  await ada.emitWithAck('room:join', { roomCode: code, playerName: 'Ada', resumable: true });
  ada.disconnect();
  await until('Ada fuori linea', () => host.state?.allPlayers.some((p) => !p.connected));
  const other = await person();
  assert.deepEqual((await other.emitWithAck('room:lostSeats', { roomCode: code })).seats, []);
  for (const bad of [undefined, null, 'x', {}, { roomCode: 7 }, { roomCode: 'ZZZZ' }]) {
    assert.deepEqual((await other.emitWithAck('room:lostSeats', bad)).seats, []);
    assert.equal((await other.emitWithAck('room:reclaim', bad)).ok, false);
  }
  host.emit('room:leave');
});
