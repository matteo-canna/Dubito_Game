import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameEngine.js';
import {
  GAME_PHASES,
  GAME_MODES,
  TABLE_LAYOUTS,
  CHARACTER_VARIANTS,
  getSeatPositions,
  getTableMetrics
} from '../shared/constants.js';

test('Dynamic circular seating and grand table metrics scale cleanly from 4 to 12 seats', () => {
  const s4 = getSeatPositions(4);
  assert.equal(s4.length, 4);
  assert.equal(getTableMetrics(4).tableScale, 1.0);

  const s12 = getSeatPositions(12);
  assert.equal(s12.length, 12);
  const m12 = getTableMetrics(12);
  assert.ok(m12.tableScale > 1.5);
  assert.ok(m12.seatRadius > 2.5);

  // Verify adjacent 12 seats have comfortable spacing (> 1.2m) and face center
  const dx = s12[1].x - s12[0].x;
  const dz = s12[1].z - s12[0].z;
  const chord = Math.hypot(dx, dz);
  assert.ok(chord > 1.2, `Expected seat spacing > 1.2m, got ${chord}`);
});

test('12-player Single Grand Table deals 60 unique scaled cards and 3 style variants per character', (t) => {
  const room = new GameRoom(
    'GRND',
    'p0',
    'Host',
    'scubby',
    true,
    () => {},
    () => {},
    GAME_MODES.DECK,
    { maxPlayers: 12, tableLayout: TABLE_LAYOUTS.SINGLE }
  );
  t.after(() => room.destroy());

  room.fillWithBots(12);
  assert.equal(room.players.length, 12);
  assert.equal(room.tables.length, 1);

  // Every character should have all 3 style variants assigned across the 12 players
  const combos = new Set(room.players.map((p) => `${p.characterId}:${p.variantIndex}`));
  assert.equal(combos.size, 12);
  assert.ok(room.players.every((p) => p.variantIndex >= 0 && p.variantIndex < CHARACTER_VARIANTS.length));

  // Starting match deals 5 cards to each of the 12 players = 60 unique cards (3 scaled decks)
  let finishDeal;
  room.schedule = (fn) => { finishDeal = fn; };
  assert.ok(room.startMatch('p0').ok);
  const allCards = room.players.flatMap((p) => p.hand);
  assert.equal(allCards.length, 60);
  assert.equal(new Set(allCards.map((c) => c.id)).size, 60);
  assert.ok(room.players.every((p) => p.hand.length === 5));

  // Advance dealing -> playing and execute a play + LIAR challenge cleanly
  finishDeal();
  assert.equal(room.phase, GAME_PHASES.PLAYING);
  const st = room.getStateForPlayer('p0');
  assert.equal(st.tableCount, 1);
  assert.equal(st.tableSeatCount, 12);
  assert.equal(st.players.length, 12);

  const starter = room.players.find((p) => p.id === room.currentTurnId);
  assert.ok(room.playCards(starter.id, [starter.hand[0].id]).ok);
  const nextId = room.currentTurnId;
  assert.notEqual(nextId, starter.id);
  assert.ok(room.callLiar(nextId).ok);
  assert.equal(room.phase, GAME_PHASES.REVEALING);
});

test('12-player Parallel Multi-Tables run 3 independent tables with live spectator switching', (t) => {
  const events = [];
  const room = new GameRoom(
    'PAR3',
    'h1',
    'Matteo',
    'foxy',
    false,
    () => {},
    (ev, data) => events.push({ ev, data }),
    GAME_MODES.DECK,
    { maxPlayers: 12, tableLayout: TABLE_LAYOUTS.MULTI }
  );
  t.after(() => room.destroy());

  // Add 2 more humans + fill remaining 9 seats with bots => 12 total across 3 tables (4+4+4)
  assert.ok(room.addPlayer('h2', 'Luca', 'foxy').ok);
  assert.ok(room.addPlayer('h3', 'Sara', 'foxy').ok);
  // 4th human choosing foxy should be rejected since max 3 variants per character
  assert.ok(room.addPlayer('h4', 'Giulia', 'scubby').ok);
  assert.equal(room.selectCharacter('h4', 'foxy').ok, false);

  room.fillWithBots(12);
  assert.equal(room.players.length, 12);
  assert.equal(room.tables.length, 3);
  for (let ti = 0; ti < 3; ti++) {
    assert.equal(room.getPlayersForTable(ti).length, 4);
  }

  // Attempting to move to a full table (4/4) in lobby is rejected
  const h1Table = room.players.find((p) => p.id === 'h1').tableIndex;
  const otherTable = (h1Table + 1) % 3;
  assert.equal(room.movePlayerToTable('h1', 'h1', otherTable).ok, false);

  // Start match -> all 3 tables start independently!
  assert.ok(room.startMatch('h1').ok);
  for (const tbl of room.tables) {
    tbl.clearTimers();
    tbl.phase = GAME_PHASES.PLAYING;
    assert.equal(tbl.roundNumber, 1);
    assert.equal(tbl.players.length, 4);
    assert.ok(tbl.players.every((p) => p.hand.length === 5));
  }

  // Force h1 to be currentTurn on h1's table, then spectate another table!
  const myTable = room.tables[h1Table];
  myTable.currentTurnId = 'h1';

  assert.ok(room.setSpectateTable('h1', otherTable).ok);
  const specState = room.getStateForPlayer('h1');
  assert.equal(specState.tableCount, 3);
  assert.equal(specState.myTableIndex, h1Table);
  assert.equal(specState.viewingTableIndex, otherTable);
  assert.equal(specState.isSpectatingOtherTable, true);
  assert.equal(specState.myTableNeedsAction, true);
  assert.deepEqual(specState.yourHand, [], 'Private hand must be hidden while spectating another table');
  assert.equal(specState.players.length, 4);
  assert.ok(specState.players.every((p) => p.tableIndex === otherTable));

  // Play a card on Table 0 while Table 1 and Table 2 stay completely unaffected
  const t0Starter = room.tables[0].players.find((p) => p.id === room.tables[0].currentTurnId);
  assert.ok(room.playCards(t0Starter.id, [t0Starter.hand[0].id]).ok);
  assert.equal(room.tables[0].tablePileCount, 1);
  assert.equal(room.tables[1].tablePileCount, 0);
  assert.equal(room.tables[2].tablePileCount, 0);

  // Finish Table 0 only -> room is NOT yet allTablesFinished, cannot rematch until all 3 finish
  room.tables[0].phase = GAME_PHASES.MATCH_OVER;
  room.tables[0].winnerId = room.tables[0].players[0].id;
  assert.equal(room.isAllTablesFinished(), false);
  assert.equal(room.startMatch('h1', { rematch: true }).ok, false);

  // Finish Tables 1 & 2 -> allTablesFinished becomes true and host can return to lobby!
  room.tables[1].phase = GAME_PHASES.MATCH_OVER;
  room.tables[1].winnerId = room.tables[1].players[0].id;
  room.tables[2].phase = GAME_PHASES.MATCH_OVER;
  room.tables[2].winnerId = room.tables[2].players[0].id;
  assert.equal(room.isAllTablesFinished(), true);
  assert.equal(room.getStateForPlayer('h1').allTablesFinished, true);
  assert.ok(room.returnToLobby('h1').ok);
  assert.equal(room.inMatch, false);
  assert.equal(room.phase, GAME_PHASES.LOBBY);
});

test('12-player Liar’s Dice scales total dice to 60 cleanly', (t) => {
  const room = new GameRoom(
    'DC12',
    'p0',
    'Host',
    'toar',
    false,
    () => {},
    () => {},
    GAME_MODES.DICE,
    { maxPlayers: 12, tableLayout: TABLE_LAYOUTS.SINGLE }
  );
  t.after(() => room.destroy());
  room.fillWithBots(12);
  room.schedule = () => {};
  assert.ok(room.startMatch('p0').ok);
  room.phase = GAME_PHASES.PLAYING;
  const starter = room.players.find((p) => p.id === room.currentTurnId);
  // 12 players x 5 dice = 60 total dice -> high bid like 25 x [4] is valid, 61 is rejected
  assert.ok(room.placeBid(starter.id, 25, 4).ok);
  const nextId = room.currentTurnId;
  assert.equal(room.placeBid(nextId, 61, 4).ok, false);
});
