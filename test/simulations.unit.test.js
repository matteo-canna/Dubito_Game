import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameEngine.js';
import { decideBotMove } from '../server/botAI.js';

test('Partite complete con 2, 3 e 4 posti in entrambe le modalità', (t) => {
  let seed = 12345678;
  const originalRandom = Math.random;
  t.after(() => { Math.random = originalRandom; });
  Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stats = { partite: 0, turni: 0, round: 0, accuse: 0, trappole: 0 };
  for (const seats of [2, 3, 4]) {
    for (const devilMode of [false, true]) {
      for (let i = 0; i < 200; i++) {
        const queue = [];
        const room = new GameRoom('TEST', 'human', 'Host', 'scubby', devilMode, () => {}, (event, data) => {
          if (event === 'game:challenged') {
            stats.accuse++;
            if (data.outcome === 'DEVIL') stats.trappole++;
          }
        });
        // Esegue le transizioni in sequenza evitando le attese delle animazioni.
        room.schedule = (fn) => queue.push(fn);
        try {
          room.fillWithBots(seats);
          assert.ok(room.startMatch('human').ok);
          let steps = 0;
          while (room.phase !== 'MATCH_OVER') {
            assert.ok(++steps < 1000, 'Partita oltre il limite di transizioni');
            if (room.phase === 'PLAYING') {
              const player = room.players.find(p => p.id === room.currentTurnId);
              assert.ok(player?.alive && player.hand.length);
              const inHands = room.players.reduce((sum, p) => sum + p.hand.length, 0);
              assert.equal(inHands + room.tablePileCount, room.getAlivePlayers().length * 5);
              assert.ok(room.players.every(p => p.chambersFired >= 0 && p.chambersFired <= 6));
              stats.turni++;
              if (!player.isBot) {
                // Il posto umano usa la stessa strategia dei bot per generare mosse.
                const move = decideBotMove(room, player);
                const result = move.action === 'PLAY_CARDS'
                  ? room.playCards(player.id, move.cardIds) : room.challenge(player.id);
                assert.ok(result.ok, result.error);
                continue;
              }
            }
            assert.equal(queue.length, 1, 'Deve esserci una sola transizione in attesa');
            queue.shift()();
          }
          assert.deepEqual(room.getAlivePlayers().map(p => p.id), [room.winnerId]);
          stats.partite++;
          stats.round += room.roundNumber;
          assert.ok(room.returnToLobby('human').ok);
          assert.ok(room.players.every(p => p.alive && p.hand.length === 0));
        } finally {
          room.destroy();
        }
      }
    }
  }
  assert.equal(stats.partite, 1200);
  assert.ok(stats.trappole > 0);
  t.diagnostic(JSON.stringify(stats));
});
