import test from 'node:test';
import assert from 'node:assert/strict';
import '../server/test_engine.js';
import { GameRoom, generateRoomCode } from '../server/gameEngine.js';
import { GAME_PHASES } from '../shared/constants.js';

function setup(t, count) {
  const room = new GameRoom('TEST', 'a', 'Anna', 'scubby');
  t.after(() => room.destroy());
  for (const id of ['b', 'c', 'd'].slice(0, count - 1)) room.addPlayer(id, id);
  return room;
}

test('Room codes remain unique even with repeated random values', t => {
  t.mock.method(Math, 'random', () => 0);
  const codes = new Set();
  for (let i = 0; i < 105; i++) {
    const code = generateRoomCode(codes);
    assert.match(code, /^[A-Z2-9]{4}$/);
    assert.ok(!codes.has(code));
    codes.add(code);
  }
});

test('A departing starter passes the turn without redealing', t => {
  const room = setup(t, 3);
  let deal;
  room.schedule = fn => { deal = fn; };
  assert.ok(room.startMatch('a').ok);
  const hands = new Map(room.players.map(p => [p.id, p.hand]));
  room.removePlayer(room.currentTurnId);
  assert.equal(room.phase, GAME_PHASES.DEALING);
  assert.ok(room.players.some(p => p.id === room.currentTurnId));
  deal();
  assert.equal(room.phase, GAME_PHASES.PLAYING);
  for (const p of room.players) assert.equal(p.hand, hands.get(p.id));
  const player = room.players.find(p => p.id === room.currentTurnId);
  assert.ok(room.playCards(player.id, [player.hand[0].id]).ok);
});

test('Two remaining players can return to the lobby or rematch only after the end', t => {
  const room = setup(t, 3);
  assert.equal(room.startMatch('a', { rematch: true }).ok, false);
  assert.equal(room.setDevilMode('b', true).ok, false);
  assert.ok(room.setDevilMode('a', true).ok);
  assert.ok(room.startMatch('a').ok);
  const originalHand = room.players[0].hand;
  for (const phase of ['DEALING', 'PLAYING', 'REVEALING', 'ROULETTE']) {
    room.phase = phase;
    assert.equal(room.startMatch('a').ok, false);
    assert.equal(room.startMatch('a', { rematch: true }).ok, false);
    assert.equal(room.returnToLobby('a').ok, false);
    assert.equal(room.setDevilMode('a', false).ok, false);
    assert.equal(room.players[0].hand, originalHand);
    assert.equal(room.devilMode, true);
  }
  room.players[1].alive = false;
  room.removePlayer('c');
  assert.equal(room.winnerId, 'a');
  assert.equal(room.phase, GAME_PHASES.MATCH_OVER);
  assert.equal(room.timers.length, 0);
  assert.equal(room.startMatch('a').ok, false);
  assert.equal(room.startMatch('b', { rematch: true }).ok, false);
  assert.ok(room.startMatch('a', { rematch: true }).ok);
  assert.equal(room.getAlivePlayers().length, 2);
  room.removePlayer('a');
  assert.equal(room.hostId, 'b');
  assert.equal(room.timers.length, 0);
  assert.ok(room.returnToLobby('b').ok);
  assert.equal(room.phase, GAME_PHASES.LOBBY);
});
