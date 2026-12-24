import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Evening } from '../server/evening.js';
import { GameRoom } from '../server/gameEngine.js';
import { canSeeEvent } from '../server/roomCommands.js';

globalThis.window ??= globalThis;
globalThis.location ??= { hostname: 'localhost', href: 'http://localhost:3000/' };
const { Replay } = await import('../client/src/replay.js');

const person = (id, outRound, extra = {}) => ({ id, name: id, characterId: 'foxy', alive: outRound === null, isBot: false, stats: { bluffs: 0, caught: 0, goodCalls: 0, risks: 0, outRound, ...extra } });

test('Classifica: tre punti a chi vince, uno al secondo, i bot non ne prendono', () => {
  const evening = new Evening();
  evening.record({ players: [person('Ada', null, { bluffs: 4, caught: 1 }), person('Bruno', 3), person('Carla', 1), { ...person('Bot', 3), isBot: true }], winnerId: 'Ada', matchNo: 1 });
  const { rows, titles, matches } = evening.view(() => true);
  assert.deepEqual(rows.map((r) => [r.name, r.points, r.place]), [['Ada', 3, 1], ['Bruno', 1, 2], ['Carla', 0, 3]]);
  assert.deepEqual(titles, [{ id: 'BLUFF', names: ['Ada'], value: 3 }]);
  assert.equal(matches, 1);
});

test('Classifica: due tavoli insieme sono una partita sola e la finale vale il doppio', () => {
  const evening = new Evening();
  evening.record({ players: [person('Ada', null), person('Bruno', 2)], winnerId: 'Ada', matchNo: 1 });
  evening.record({ players: [person('Carla', null), person('Dino', 2)], winnerId: 'Carla', matchNo: 1 });
  assert.equal(evening.matches, 1);
  evening.record({ players: [person('Ada', 1), person('Carla', null)], winnerId: 'Carla', matchNo: 2, isFinal: true });
  const { rows } = evening.view(() => true);
  assert.deepEqual(rows.map((r) => [r.name, r.points, r.gained]), [['Carla', 9, 6], ['Ada', 5, 2], ['Bruno', 1, 0], ['Dino', 1, 0]]);
  assert.equal(rows[2].place, rows[3].place, 'a parità di punti il posto è lo stesso');
});

test('Classifica: chi rientra con lo stesso nome ritrova i punti, un omonimo presente no', () => {
  const evening = new Evening();
  evening.record({ players: [person('a1', null), person('b1', 1)].map((p, i) => ({ ...p, name: ['Ada', 'Bruno'][i] })), winnerId: 'a1', matchNo: 1 });
  evening.record({ players: [{ ...person('a2', null), name: 'ada ' }, { ...person('b2', 1), name: 'Bruno' }], winnerId: 'a2', matchNo: 2, isHere: (id) => id !== 'a1' });
  const rows = evening.view((id) => id !== 'a1').rows;
  assert.deepEqual(rows.map((r) => [r.id, r.points]), [['a2', 6], ['b1', 1], ['b2', 1]]);
});

const seat = (t, seats, options = {}, mode = 'DECK') => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const room = new GameRoom('SERA', 'u0', 'Umano 0', 'scubby', false, () => {}, () => {}, mode, { maxPlayers: 12, ...options });
  for (let i = 1; i < seats; i += 1) assert.ok(room.addPlayer(`u${i}`, `Umano ${i}`).ok);
  t.after(() => room.destroy?.());
  return room;
};
const playOut = (t, room, max = 40000) => {
  for (let i = 0; i < max && !room.tables.every((x) => x.phase === 'MATCH_OVER'); i += 1) t.mock.timers.tick(500);
  assert.ok(room.tables.every((x) => x.phase === 'MATCH_OVER'), 'la partita non finisce');
};

test('Torneo: dai due tavoli alla finale, col tabellone sempre completo e la classifica che resta', (t) => {
  const room = seat(t, 8);
  room.setRules('u0', { turnSeconds: 15, chambers: 2 });
  assert.ok(room.startMatch('u0', { tableLayout: 'MULTI' }).ok);
  assert.equal(room.tables.length, 2);
  assert.deepEqual(room.getBracket().tables.map((x) => [x.players.length, x.winnerId]), [[4, null], [4, null]]);
  playOut(t, room);
  const heats = room.getBracket();
  assert.ok(heats.tables.every((x) => x.players.some((p) => p.id === x.winnerId)));
  assert.equal(heats.championId ?? null, null);
  assert.ok(room.startFinal('u0').ok);
  assert.deepEqual(room.getBracket().tables, heats.tables);
  playOut(t, room);
  const { championId } = room.getBracket();
  const state = room.getStateForPlayer('u0');
  assert.equal(state.evening.rows[0].id, championId, 'chi vince la finale è in testa');
  assert.equal(state.evening.rows[0].points, 9);
  assert.equal(state.evening.matches, 2);
  assert.equal(room.resetEvening('u1').ok, false);
  assert.ok(room.resetEvening('u0').ok);
  assert.equal(room.getStateForPlayer('u0').evening, null);
});

test('Replay: vale il dubbio del tavolo che si guarda, anche se è cominciato prima di arrivarci', () => {
  const people = (dead) => ['a', 'b'].map((id) => ({ id, name: id, alive: id !== dead, cardCount: 2 }));
  const app = { scene: { startReplay() {} }, state: { code: 'X', isFinal: false, gameMode: 'DECK', tableSeatCount: 2, roundNumber: 3, viewingTableIndex: 0, players: people(), allTablesFinished: false } };
  const replay = Object.assign(Object.create(Replay.prototype), { app, moments: new Map(), busy: false });
  replay.note('game:liarCalled', { tableIndex: 1, challengerId: 'a', accusedId: 'b', cards: [] });
  replay.note('game:roulette', { tableIndex: 1, targetId: 'b', seatIndex: 1, fired: true });
  assert.equal(replay.ready, false);
  app.state = { ...app.state, viewingTableIndex: 1, players: people('b'), allTablesFinished: true };
  replay.onState({ ...app.state, phase: 'REVEALING' });
  assert.equal(replay.ready, true);
  assert.ok(replay.moment.players.every((p) => p.alive), 'nella recita chi è caduto è ancora seduto');
  replay.note('game:roulette', { tableIndex: 1, targetId: 'a', seatIndex: 0, fired: false });
  assert.equal(replay.moment.kill.targetId, 'b');
  app.state = { ...app.state, roundNumber: 1, isFinal: true };
  assert.equal(replay.ready, false, 'la finale non rivede il tavolo di prima');
});

test('Lo schermo di tutti riceve i momenti decisivi di ogni tavolo, chi gioca solo quelli del suo', (t) => {
  const room = seat(t, 9, { hostPlays: false });
  assert.ok(room.startMatch('u0', { tableLayout: 'MULTI' }).ok);
  assert.ok(room.tables.length > 1);
  const seen = (id, name) => room.tables.filter((_, tableIndex) => canSeeEvent(room, id, name, { tableIndex })).length;
  assert.equal(seen('u0', 'game:liarCalled'), room.tables.length);
  assert.equal(seen('u0', 'game:cardsPlayed'), 1);
  assert.equal(seen('u1', 'game:liarCalled'), 1);
});
