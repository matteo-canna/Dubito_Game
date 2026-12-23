import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAME_MODES, GAME_PHASES } from '../shared/constants.js';

// Piccolo DOM finto per eseguire Tutorial in Node senza browser
function createNode(tag = 'div') {
  const listeners = new Map();
  return {
    tag,
    hidden: false,
    className: '',
    dataset: {},
    children: [],
    style: { setProperty() {} },
    setAttribute() {},
    addEventListener(type, fn) { listeners.set(type, fn); },
    click() { listeners.get('click')?.(); },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = [...items]; }
  };
}

if (!globalThis.window) {
  globalThis.window = globalThis;
}
if (!globalThis.location) {
  globalThis.location = { hostname: 'localhost', href: 'http://localhost:3000/' };
}
if (!globalThis.document) {
  globalThis.document = {
    createElement: (tag) => createNode(tag),
    createElementNS: (_ns, tag) => createNode(tag)
  };
}

const { setLang } = await import('../client/src/i18n.js');
const { Tutorial } = await import('../client/src/tutorial.js');
setLang('it');

function makeApp() {
  const coach = createNode('div');
  let finished = 0;
  return {
    hud: { coach },
    finishTutorial() { finished += 1; },
    get finished() { return finished; }
  };
}

function drainMessages(tutorial) {
  const messages = [];
  while (tutorial.current) {
    messages.push(tutorial.current);
    tutorial.next();
  }
  return messages;
}

const basePlayers = (alive = true) => [
  { id: 'me', name: 'Tu', alive },
  { id: 'bot1', name: 'Foxy', alive: true }
];

test('Il percorso guidato ai dadi spiega dadi, jolly, rialzo, Dubito!, Esatto!, veleno e fine partita', () => {
  const app = makeApp();
  const tut = new Tutorial(app);

  // Inizio turno di apertura: propri dadi, 1 jolly e apertura giro
  tut.onState({
    gameMode: GAME_MODES.DICE,
    phase: GAME_PHASES.PLAYING,
    yourId: 'me',
    currentTurnId: 'me',
    currentBid: null,
    yourDice: [1, 3, 4, 4, 6],
    players: basePlayers(true)
  });
  const opening = drainMessages(tut);
  assert.equal(opening.length, 3);
  assert.match(opening[0], /5 dadi/);
  assert.match(opening[1], /jolly/i);
  assert.match(opening[2], /aprire il giro/i);

  // Ripetere lo stesso stato non duplica i consigli già visti
  tut.onState({
    gameMode: GAME_MODES.DICE,
    phase: GAME_PHASES.PLAYING,
    yourId: 'me',
    currentTurnId: 'me',
    currentBid: null,
    yourDice: [1, 3, 4, 4, 6],
    players: basePlayers(true)
  });
  assert.equal(tut.current, null);

  // Turno dopo una puntata avversaria: rialzo, Dubito! e Esatto!
  tut.onState({
    gameMode: GAME_MODES.DICE,
    phase: GAME_PHASES.PLAYING,
    yourId: 'me',
    currentTurnId: 'me',
    currentBid: { playerId: 'bot1', quantity: 3, face: 4 },
    yourDice: [1, 3, 4, 4, 6],
    players: basePlayers(true)
  });
  const response = drainMessages(tut);
  assert.equal(response.length, 3);
  assert.match(response[0], /alzare la puntata/i);
  assert.match(response[1], /Dubito!/);
  assert.match(response[2], /Esatto!/);

  // Fase veleno
  tut.onState({
    gameMode: GAME_MODES.DICE,
    phase: GAME_PHASES.POISON,
    yourId: 'me',
    currentTurnId: 'bot1',
    players: basePlayers(true)
  });
  const poison = drainMessages(tut);
  assert.equal(poison.length, 1);
  assert.match(poison[0], /veleno/i);

  // Eliminazione e fine partita
  tut.onState({
    gameMode: GAME_MODES.DICE,
    phase: GAME_PHASES.MATCH_OVER,
    yourId: 'me',
    currentTurnId: 'bot1',
    players: basePlayers(false)
  });
  const ending = drainMessages(tut);
  assert.equal(ending.length, 2);
  assert.match(ending[0], /Partita finita/i);
  assert.match(ending[1], /Avanti veloce/);
  assert.equal(app.finished, 1);
});

test('Il percorso guidato delle carte resta invariato e stop nasconde la guida', () => {
  const app = makeApp();
  const tut = new Tutorial(app);

  tut.onState({
    gameMode: GAME_MODES.DECK,
    phase: GAME_PHASES.PLAYING,
    yourId: 'me',
    currentTurnId: 'me',
    tableCard: 'ACE',
    yourHand: [{ id: 'c1', type: 'ACE' }, { id: 'c2', type: 'KING' }],
    lastPlay: { playerId: 'bot1', count: 1 },
    mustCallLiar: false,
    players: basePlayers(true)
  });
  assert.equal(app.hud.coach.hidden, false);
  const deckMsgs = drainMessages(tut);
  assert.equal(deckMsgs.length, 3);
  assert.match(deckMsgs[0], /carta del giro/i);
  assert.match(deckMsgs[1], /carte giuste/i);
  assert.match(deckMsgs[2], /Dubito!/);

  tut.onState({
    gameMode: GAME_MODES.DECK,
    phase: GAME_PHASES.MATCH_OVER,
    yourId: 'me',
    players: basePlayers(true)
  });
  assert.equal(app.finished, 1);
  tut.stop();
  assert.equal(tut.current, null);
  assert.equal(app.hud.coach.hidden, true);
});
