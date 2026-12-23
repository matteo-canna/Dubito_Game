import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GameRoom } from '../server/gameEngine.js';

const until = (t, room, done, max = 4000) => {
  for (let i = 0; i < max && !done(); i += 1) t.mock.timers.tick(500);
  assert.ok(done(), `la partita è ferma in ${room.phase}`);
};
function table(t, humans, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const events = [];
  const room = new GameRoom('TEST', 'u0', 'Umano 0', 'scubby', false, () => {}, (name, data) => events.push([name, data]), 'DECK', options);
  for (let i = 1; i < humans; i += 1) room.addPlayer(`u${i}`, `Umano ${i}`);
  t.after(() => room.destroy?.());
  return { room, events };
}

test('Tempo scaduto: il banco gioca al posto di chi non si muove', (t) => {
  const { room, events } = table(t, 2);
  assert.ok(room.setRules('u0', { turnSeconds: 15 }).ok);
  room.startMatch('u0');
  until(t, room, () => events.some(([name]) => name === 'game:autoPlayed'), 200);
});

test('Le regole restano nei limiti anche con valori assurdi', (t) => {
  const { room } = table(t, 1);
  room.setRules('u0', { chambers: 999, vials: -4, jokers: 'x', turnSeconds: 1e9, botLevel: '__proto__' });
  const { chambers, vials, jokers, turnSeconds, botLevel } = room.rules;
  assert.ok(chambers >= 2 && chambers <= 12, String(chambers));
  assert.ok(vials >= 1 && vials <= 6, String(vials));
  assert.ok(Number.isInteger(jokers));
  assert.ok(turnSeconds <= 600);
  assert.ok(['EASY', 'NORMAL', 'EXPERT'].includes(botLevel));
  assert.equal(room.setRules('u9', { chambers: 3 }).ok, false);
});

test('Avanti veloce solo quando restano i bot, e la partita finisce', (t) => {
  const { room } = table(t, 1);
  room.setRules('u0', { chambers: 2 });
  room.fillWithBots(4);
  room.startMatch('u0');
  assert.equal(room.fastForward('u0').ok, false);
  const me = room.players.find((p) => p.id === 'u0');
  until(t, room, () => {
    const s = room.getStateForPlayer('u0');
    if (s.phase === 'PLAYING' && s.currentTurnId === 'u0' && !room.callLiar('u0').ok) room.playCards('u0', [s.yourHand[0].id]);
    return !me.alive || s.phase === 'MATCH_OVER';
  });
  // finché il colpo non è esploso sullo schermo, lo stato non anticipa l'esito
  if (me.dying) assert.equal(room.fastForward('u0').ok, false);
  const state = () => room.getStateForPlayer('u0');
  until(t, room, () => state().canFastForward || state().phase === 'MATCH_OVER');
  if (state().canFastForward) assert.ok(room.fastForward('u0').ok);
  until(t, room, () => room.getStateForPlayer('u0').phase === 'MATCH_OVER');
});

test('A squadre vince una squadra intera e il riepilogo la riporta', (t) => {
  const { room } = table(t, 1);
  room.setRules('u0', { teams: true, chambers: 2, turnSeconds: 15 });
  room.fillWithBots(4);
  room.startMatch('u0');
  assert.equal(room.getStateForPlayer('u0').teamsActive, true);
  until(t, room, () => room.getStateForPlayer('u0').phase === 'MATCH_OVER');
  const { winnerTeam, recap } = room.getStateForPlayer('u0');
  assert.ok(winnerTeam === 0 || winnerTeam === 1);
  assert.equal(recap.length, 4);
  assert.ok(recap.filter((r) => r.alive).every((r) => r.team === winnerTeam));
});

test('Torneo: i vincitori dei tavoli giocano la finale', (t) => {
  const { room } = table(t, 1, { maxPlayers: 8, tableLayout: 'MULTI' });
  room.setRules('u0', { chambers: 2, turnSeconds: 15 });
  room.fillWithBots(8);
  room.startMatch('u0');
  const state = () => room.getStateForPlayer('u0');
  assert.equal(state().tableCount, 2);
  assert.equal(room.startFinal('u0').ok, false);
  until(t, room, () => state().allTablesFinished);
  assert.equal(state().canStartFinal, true);
  assert.ok(room.startFinal('u0').ok);
  assert.equal(state().isFinal, true);
  until(t, room, () => state().phase === 'MATCH_OVER');
});
