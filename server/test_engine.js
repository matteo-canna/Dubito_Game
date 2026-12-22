import assert from 'node:assert/strict';
import { GameRoom } from './gameEngine.js';
import { CARD_TYPES, GAME_PHASES, GAME_MODES } from '../shared/constants.js';

function testStandardFlow() {
  const events = [];
  const room = new GameRoom(
    'TEST',
    'p1',
    'Matteo',
    'scubby',
    false,
    () => {},
    (ev, data) => events.push({ ev, data })
  );

  assert.equal(room.players.length, 1);
  assert.equal(room.startMatch('p1').ok, false, 'Cannot start with 1 player');

  const join2 = room.addPlayer('p2', 'Luca', 'foxy');
  assert.equal(join2.ok, true);
  assert.equal(room.players.length, 2);

  // Character conflict check
  assert.equal(room.selectCharacter('p2', 'scubby').ok, false);
  assert.equal(room.selectCharacter('p2', 'toar').ok, true);

  // Start match
  const start = room.startMatch('p1');
  assert.equal(start.ok, true);
  assert.equal(room.roundNumber, 1);
  assert.equal(room.players[0].hand.length, 5);
  assert.equal(room.players[1].hand.length, 5);

  // Force PLAYING phase to avoid waiting for dealing timer
  room.clearTimers();
  room.phase = GAME_PHASES.PLAYING;

  const firstId = room.currentTurnId;
  const secondId = firstId === 'p1' ? 'p2' : 'p1';
  const firstPlayer = room.players.find((p) => p.id === firstId);

  // Inject deterministic lie card
  firstPlayer.hand[0] = { id: 'lie_1', type: room.tableCard === CARD_TYPES.ACE ? CARD_TYPES.KING : CARD_TYPES.ACE };

  // Play 1 card
  const playRes = room.playCards(firstId, ['lie_1']);
  assert.equal(playRes.ok, true);
  assert.equal(room.currentTurnId, secondId);
  assert.equal(room.tablePileCount, 1);

  // Call LIAR!
  const callRes = room.callLiar(secondId);
  assert.equal(callRes.ok, true);
  assert.equal(room.phase, GAME_PHASES.REVEALING);
  assert.equal(room.revealData.outcome, 'LIED');
  assert.deepEqual(room.revealData.victims, [firstId]);

  // Execute roulette deterministically
  room.clearTimers();
  firstPlayer.bulletChamber = 0;
  room.runNextRoulette();
  assert.equal(room.phase, GAME_PHASES.ROULETTE);
  assert.equal(room.currentRoulette.fired, true);
  assert.equal(firstPlayer.alive, false);

  room.clearTimers();
  room.afterRouletteStep();
  assert.equal(room.phase, GAME_PHASES.MATCH_OVER);
  assert.equal(room.winnerId, secondId);
  room.clearTimers();
  console.log('✓ Standard Liar\'s Deck flow passed');
}

function testDevilCardAndMustCallLiar() {
  const room = new GameRoom('DEVL', 'p1', 'Matteo', 'scubby', true);
  room.addPlayer('p2', 'Luca', 'foxy');
  room.addPlayer('p3', 'Sara', 'bristle');
  room.startMatch('p1');
  room.clearTimers();
  room.phase = GAME_PHASES.PLAYING;

  const p1 = room.players.find((p) => p.id === room.currentTurnId);
  const others = room.players.filter((p) => p.id !== p1.id);
  p1.hand = [
    { id: 'dev_1', type: CARD_TYPES.DEVIL },
    { id: 'reg_1', type: room.tableCard }
  ];

  // Devil card cannot be played with another card
  assert.equal(room.playCards(p1.id, ['dev_1', 'reg_1']).ok, false);

  // Devil card played alone succeeds
  assert.equal(room.playCards(p1.id, ['dev_1']).ok, true);

  // Next player calls LIAR -> triggers DEVIL against everyone except p1
  const nextId = room.currentTurnId;
  assert.equal(room.callLiar(nextId).ok, true);
  assert.equal(room.revealData.outcome, 'DEVIL');
  assert.equal(room.revealData.victims.length, 2);
  assert.equal(room.revealData.victims.includes(p1.id), false);
  assert.equal(room.revealData.victims.includes(others[0].id), true);
  assert.equal(room.revealData.victims.includes(others[1].id), true);
  room.clearTimers();
  console.log('✓ Devil Card multi-roulette trap passed');
}

function testMustCallLiarRule() {
  const room = new GameRoom('LAST', 'p1', 'A', 'scubby', false);
  room.addPlayer('p2', 'B', 'foxy');
  room.startMatch('p1');
  room.clearTimers();
  room.phase = GAME_PHASES.PLAYING;

  const first = room.players.find((p) => p.id === room.currentTurnId);
  const second = room.players.find((p) => p.id !== room.currentTurnId);

  // First player has 1 card left and plays it -> second player MUST call LIAR
  first.hand = [{ id: 'last_1', type: room.tableCard }];
  assert.equal(room.playCards(first.id, ['last_1']).ok, true);
  assert.equal(room.currentTurnId, second.id);
  assert.equal(room.mustCurrentPlayerCallLiar(), true);
  assert.equal(room.playCards(second.id, [second.hand[0].id]).ok, false, 'Must not be allowed to play when only holder left');
  assert.equal(room.callLiar(second.id).ok, true);
  assert.equal(room.revealData.outcome, 'TRUTH');
  assert.deepEqual(room.revealData.victims, [second.id]);
  room.clearTimers();
  console.log('✓ Last-player-must-call-LIAR rule passed');
}

function testLiarsDiceAndSpotOn() {
  const room = new GameRoom('DICE', 'p1', 'Matteo', 'scubby', false, () => {}, () => {}, GAME_MODES.DICE);
  room.addPlayer('p2', 'Luca', 'foxy');
  room.addPlayer('p3', 'Sara', 'bristle');
  room.startMatch('p1');
  room.clearTimers();
  room.phase = GAME_PHASES.PLAYING;

  const p1 = room.players.find((p) => p.id === room.currentTurnId);
  const others = room.players.filter((p) => p.id !== p1.id);
  assert.equal(p1.dice.length, 5);

  // Deterministic dice: total 4s (including 1s as wildcards) = 4
  p1.dice = [4, 1, 2, 3, 6]; // 2 matches (4 + wildcard 1)
  others[0].dice = [4, 2, 3, 5, 6]; // 1 match
  others[1].dice = [1, 2, 3, 5, 6]; // 1 match (wildcard 1)

  // Place valid bid: 4 x [4]
  assert.equal(room.placeBid(p1.id, 4, 4).ok, true);

  // Next player cannot bid lower or equal
  const nextId = room.currentTurnId;
  assert.equal(room.placeBid(nextId, 4, 4).ok, false);
  assert.equal(room.placeBid(nextId, 3, 6).ok, false);

  // Next player calls SPOT ON! -> exact match (4 === 4) -> all OTHER players drink poison!
  assert.equal(room.callSpotOn(nextId).ok, true);
  assert.equal(room.phase, GAME_PHASES.REVEALING);
  assert.equal(room.diceRevealData.actualCount, 4);
  assert.equal(room.diceRevealData.outcome, 'SPOT_ON_HIT');
  assert.equal(room.diceRevealData.victims.length, 2);
  assert.equal(room.diceRevealData.victims.includes(nextId), false);

  // Poison progression: 1st dose survives, 2nd dose eliminates!
  room.clearTimers();
  const victim = room.players.find((p) => p.id === room.diceRevealData.victims[0]);
  victim.poisonDrunk = 1;
  room.runNextPoison();
  assert.equal(room.phase, GAME_PHASES.POISON);
  assert.equal(room.currentPoison.fatal, true);
  assert.equal(victim.alive, false);

  room.clearTimers();
  console.log('✓ Liar\'s Dice bidding, wildcards, SPOT ON, and 2-dose poison passed');
}

testStandardFlow();
testDevilCardAndMustCallLiar();
testMustCallLiarRule();
testLiarsDiceAndSpotOn();
console.log('ALL GAME ENGINE TESTS PASSED!');
