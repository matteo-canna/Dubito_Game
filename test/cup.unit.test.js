import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideBotMove } from '../server/botAI.js';
import { GameRoom } from '../server/gameEngine.js';
import { runCommand } from '../server/roomCommands.js';
import { BLITZ, CUP_VALUES, RULE_LIMITS, TWISTS, cupRank, cupValue } from '../shared/constants.js';

const seat = (t, seats, rules = {}, mode = 'CUP') => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const events = [];
  const room = new GameRoom('CUPP', 'u0', 'Umano 0', 'scubby', false, () => {}, (name, data) => events.push([name, data]), mode, { maxPlayers: 8 });
  for (let i = 1; i < seats; i += 1) room.addPlayer(`u${i}`, `Umano ${i}`);
  assert.ok(room.setRules('u0', rules).ok);
  t.after(() => room.destroy?.());
  return { room, events };
};
const deal = (t, room) => {
  assert.ok(room.startMatch('u0').ok);
  const table = room.tables[0];
  for (let i = 0; i < 100 && table.phase !== 'PLAYING'; i += 1) t.mock.timers.tick(200);
  assert.equal(table.phase, 'PLAYING');
  return table;
};
const other = (table) => table.players.find((p) => p.id !== table.currentTurnId).id;

test('Il bicchiere: ventuno numeri diversi, dal 31 al 21', () => {
  assert.equal(new Set(CUP_VALUES).size, 21);
  const rolls = new Set();
  for (let a = 1; a <= 6; a += 1) for (let b = 1; b <= 6; b += 1) rolls.add(cupValue([a, b]));
  assert.deepEqual([...rolls].sort(), [...CUP_VALUES].sort());
  assert.ok(cupRank(21) > cupRank(66) && cupRank(11) > cupRank(65) && cupRank(32) > cupRank(31));
});

test('Il bicchiere: si dichiara, si crede, si deve superare, e sopra il 21 si può solo dubitare', (t) => {
  const { room } = seat(t, 2);
  const table = deal(t, room);
  const first = table.currentTurnId;
  const second = other(table);
  assert.equal(room.callLiar(first).ok, false, 'non c’è ancora niente da dubitare');
  assert.equal(room.believeCup(first).ok, false);
  for (const bad of [12, 0, '21; drop', null, undefined]) assert.equal(room.declareCup(first, bad).ok, false, String(bad));
  assert.equal(room.declareCup(second, 31).ok, false, 'non è il suo turno');
  assert.ok(room.declareCup(first, 54).ok);
  assert.equal(room.declareCup(second, 61).ok, false, 'prima decide se crederci');
  assert.ok(room.believeCup(second).ok);
  assert.equal(room.declareCup(second, 54).ok, false, 'bisogna superarlo');
  assert.ok(room.declareCup(second, 21).ok);
  assert.equal(table.mustCurrentPlayerCallLiar(), true);
  assert.equal(room.believeCup(first).ok, false);
  assert.ok(room.callLiar(first).ok);
  assert.equal(table.phase, 'REVEALING');
});

test('Il bicchiere: i dadi li vede solo chi li ha tirati, fino alla scoperta', (t) => {
  const { room, events } = seat(t, 3);
  const table = deal(t, room);
  const holder = table.currentTurnId;
  const see = () => table.players.filter((p) => room.getStateForPlayer(p.id).yourCup).map((p) => p.id);
  assert.deepEqual(see(), [holder]);
  room.declareCup(holder, 21);
  assert.deepEqual(see(), [holder], 'chi lo riceve non sa cosa c’è sotto');
  for (const p of table.players) if (p.id !== holder) assert.ok(!('dice' in room.getStateForPlayer(p.id).cup));
  assert.ok(events.filter(([name]) => name !== 'game:cupReveal').every(([, data]) => !data?.dice));
  table.cup.dice = [3, 1];
  room.callLiar(table.currentTurnId);
  const reveal = events.find(([name]) => name === 'game:cupReveal')[1];
  assert.deepEqual([reveal.outcome, reveal.victims, reveal.actual], ['LIED', [holder], 31]);
});

test('Il bicchiere: chi dubita della verità rischia, e la partita coi bot arriva in fondo', (t) => {
  const { room } = seat(t, 2, { chambers: 2, turnSeconds: 15 });
  const table = deal(t, room);
  const [first, second] = [table.currentTurnId, other(table)];
  table.cup.dice = [6, 6];
  room.declareCup(first, 65);
  room.callLiar(second);
  assert.deepEqual([table.cupRevealData.outcome, table.cupRevealData.victims], ['TRUTH', [second]]);
  for (let i = 0; i < 20000 && table.phase !== 'MATCH_OVER'; i += 1) t.mock.timers.tick(500);
  assert.equal(table.phase, 'MATCH_OVER', 'anche se nessuno si muove il banco porta a termine la partita');
});

test('I comandi del bicchiere e della serata non si fidano di quello che arriva', (t) => {
  const { room } = seat(t, 2);
  deal(t, room);
  for (const data of [null, undefined, 7, 'x', [], { value: {} }, { value: [54] }, { value: NaN }]) {
    for (const command of ['game:declareCup', 'room:botTemper']) assert.notEqual(runCommand(room, room.currentTurnId ?? 'u0', command, data)?.ok, true, `${command} ${JSON.stringify(data)}`);
  }
});

const withTwist = (table, id) => { table.twist = id; };

test('Colpi di scena: mai nel primo giro, mai se sono spenti', (t) => {
  t.mock.method(Math, 'random', () => 0.1);
  const { room } = seat(t, 3, { twists: true });
  const table = deal(t, room);
  assert.equal(table.twist, null);
  table.roundNumber = 2;
  const drawn = table.drawTwist();
  assert.ok(Object.hasOwn(TWISTS, drawn));
  withTwist(table, drawn);
  assert.notEqual(table.drawTwist(), drawn, 'mai due volte di fila');
  table.rules.twists = false;
  assert.equal(table.drawTwist(), null);
});

test('Colpi di scena: ognuno fa quello che dice', (t) => {
  const { room } = seat(t, 4, { turnSeconds: 45 });
  const table = deal(t, room);
  const order = table.players.map((p) => p.id);
  const at = order.indexOf(table.currentTurnId);
  assert.equal(table.getNextTurnPlayerId(order[at]), order[(at + 1) % 4]);
  withTwist(table, TWISTS.REVERSE.id);
  assert.equal(table.getNextTurnPlayerId(order[at]), order[(at + 3) % 4]);
  withTwist(table, TWISTS.DOUBLE.id);
  assert.deepEqual(table.riskFor(['u1']), ['u1', 'u1']);
  withTwist(table, TWISTS.RELIEF.id);
  assert.equal(table.giveRelief('u1'), null, 'chi non ha ancora rischiato non guadagna niente');
  table.players[1].chambersFired = 2;
  assert.equal(table.giveRelief('u1'), 'u1');
  assert.equal(table.players[1].chambersFired, 1);
  withTwist(table, TWISTS.OPEN.id);
  assert.equal(room.getStateForPlayer(order[(at + 1) % 4]).cup.shown, table.cup.dice[0]);
  withTwist(table, null);
  assert.equal(room.getStateForPlayer(order[(at + 1) % 4]).cup.shown, null);
});

test('Partita lampo: regole fisse, e spegnendola tornano quelle di sempre', (t) => {
  const { room } = seat(t, 2, { blitz: true, chambers: 9 });
  assert.deepEqual([room.rules.chambers, room.rules.vials, room.rules.turnSeconds], [BLITZ.chambers, BLITZ.vials, BLITZ.turnSeconds]);
  room.setRules('u0', { blitz: false });
  assert.deepEqual([room.rules.chambers, room.rules.vials, room.rules.turnSeconds], ['chambers', 'vials', 'turnSeconds'].map((k) => RULE_LIMITS[k].def));
  room.setRules('u0', { venue: '__proto__' });
  assert.equal(room.rules.venue, 'PUB');
  room.setRules('u0', { venue: 'ROOF' });
  assert.equal(room.rules.venue, 'ROOF');
});

test('Caratteri dei bot: tutti diversi finché si può, e li cambia solo chi ospita', (t) => {
  const { room } = seat(t, 1);
  room.fillWithBots(6);
  const bots = room.players.filter((p) => p.isBot);
  assert.equal(new Set(bots.map((b) => b.temper)).size, 5);
  assert.ok(room.setBotTemper('u0', bots[0].id, 'LIAR').ok);
  assert.equal(room.getStateForPlayer('u0').allPlayers.find((p) => p.id === bots[0].id).temper, 'LIAR');
  assert.equal(room.setBotTemper(bots[1].id, bots[0].id, 'HONEST').ok, false);
  assert.equal(room.setBotTemper('u0', bots[0].id, 'constructor').ok, false);
  assert.equal(room.setBotTemper('u0', 'u0', 'LIAR').ok, false);
});

test('Caratteri dei bot: il bugiardo mente più dell’onesto, il diffidente dubita di più', (t) => {
  const { room } = seat(t, 2);
  const table = deal(t, room);
  const rate = (temper, cup, hit) => {
    const bot = { ...table.players[0], id: 'bot', temper };
    let n = 0;
    for (let i = 0; i < 1500; i += 1) n += hit(decideBotMove(Object.assign(Object.create(table), { cup, currentTurnId: 'bot' }), bot)) ? 1 : 0;
    return n / 1500;
  };
  const lies = (temper) => rate(temper, { stage: 'DECLARE', dice: [6, 1], claim: 43, claimerId: 'u1', floor: -1 }, (m) => cupRank(m.value) > cupRank(61));
  const doubts = (temper) => rate(temper, { stage: 'ANSWER', dice: [6, 1], claim: 65, claimerId: 'u1', floor: cupRank(54) }, (m) => m.action === 'CALL_LIAR');
  assert.equal(lies('HONEST'), 0, 'col numero buono in mano l’onesto dice la verità');
  assert.ok(lies('LIAR') > 0.15, String(lies('LIAR')));
  assert.ok(doubts('SKEPTIC') > doubts('HONEST') + 0.1, `${doubts('SKEPTIC')} ${doubts('HONEST')}`);
});
